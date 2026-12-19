// Regression tests for the search redesign (docs/SEARCH-PLAN.md §6): the
// candidate ledger, premises evidence, competitor semantics, scoring,
// diversity, opportunity areas and the adversarial cases in the plan.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyze,
  auditSearch,
  counts,
  ledger,
  sites,
  profileFor,
  inspectAll,
  missingCredit,
  defaults,
  weightsFor,
} from '../server/analysis.js'
import { competitorsFor, premisesTraits, similar } from '../server/measures.js'
import { nameMatcher, normalizeName } from '../server/model.js'
import { initialSearch, updateSearch } from '../server/search.js'
import { connect } from '../server/tools.js'

const coffee = { ...defaults, business: 'Coffee shop' }
const statuses = new Set([
  'verified',
  'measured',
  'inferred',
  'unknown',
  'conflicting',
])

test('every parcel and survey record is a candidate or has an exclusion reason', () => {
  const parcels = ledger.parcels
  const kept = Object.values(parcels.candidates).reduce((a, n) => a + n, 0)
  const dropped = Object.values(parcels.excluded).reduce((a, n) => a + n, 0)
  assert.equal(parcels.records, 99662)
  assert.equal(kept + dropped, parcels.records)
  // The QGIS selection is reproduced exactly before anything is added.
  assert.equal(parcels.candidates.reviewed, counts.qgisBuild)
  assert.equal(ledger.survey.records, 9610)
  assert.equal(
    counts.lease,
    ledger.survey.candidates.vacant +
      ledger.survey.candidates.underConstruction,
  )
  assert.equal(counts.build, kept)
  assert.equal(new Set(sites.map((s) => s.id)).size, sites.length)
  // Grid coverage is explicit about what it left out.
  assert.ok(ledger.grid.cells > 1000 && ledger.grid.skipped.outsideCity > 0)
})

test('premises facts carry a status and never infer unit area, floor or availability', () => {
  for (const s of sites) {
    const facts = analyze({
      ...coffee,
      mode: s.mode,
      limit: 1,
    }).results[0].premises.facts
    for (const f of facts) assert.ok(statuses.has(f.status), f.id)
    break
  }
  const leases = sites.filter((s) => s.mode === 'lease')
  const inspected = inspectAll(
    leases.map((s) => s.id),
    { ...coffee, mode: 'lease' },
  )
  for (const [i, s] of leases.entries()) {
    const r = inspected[i]
    const ids = new Map(r.premises.facts.map((f) => [f.id, f.status]))
    assert.equal(ids.get('availability'), 'unknown', s.id)
    assert.equal(ids.get('floorUnknown'), 'unknown', s.id)
    assert.equal(ids.get('unitAreaUnknown'), 'unknown', s.id)
    // Frontage is inferred, unknown or conflicting, never verified.
    const frontage = r.premises.facts.find((f) => f.id.startsWith('frontage'))
    assert.notEqual(frontage.status, 'verified')
  }
})

test('shopping-centre boundaries and street frontage drive premises requirements', () => {
  const lease = { ...coffee, mode: 'lease', limit: 30 }
  const malls = sites.filter((s) => s.mode === 'lease' && s.evidence?.mall)
  assert.ok(malls.length >= 10)
  const sinclair = malls.find((s) => s.evidence.mall.name === 'Sinclair Centre')
  assert.ok(sinclair)
  const avoid = auditSearch({ ...lease, premises: { shoppingCentre: 'avoid' } })
  const row = avoid.rows.find((r) => r.id === sinclair.id)
  assert.equal(row.reason, 'premises')
  assert.equal(row.feature, 'shoppingCentre')
  const only = analyze({ ...lease, premises: { shoppingCentre: 'require' } })
  assert.ok(only.results.length > 0)
  assert.ok(only.results.every((s) => s.premises.mall))
  // A required street front keeps inferred sites, marked unverified, and
  // drops unknown ones only when asked.
  const street = analyze({ ...lease, premises: { streetFront: 'require' } })
  assert.ok(
    street.results.every((s) =>
      s.unverified?.some((u) => u.requirement === 'streetFront'),
    ),
  )
  const strict = analyze({
    ...lease,
    premises: { streetFront: 'require', unknown: 'exclude' },
  })
  assert.ok(strict.eligible < street.eligible)
  assert.ok(
    strict.results.every((s) => s.premises.frontage.value === 'streetLikely'),
  )
})

test('preferring an empty parcel scores parcels only and leaves leases unaffected', () => {
  const r = analyze({
    ...coffee,
    mode: 'all',
    premises: { emptyParcel: 'prefer' },
    limit: 12,
  })
  const factor = (s) => s.factors.find((f) => f.id === 'emptyParcel')
  assert.ok(r.results.some((s) => s.mode === 'build'))
  for (const s of r.results) {
    const f = factor(s)
    assert.ok(f, s.id)
    if (s.mode === 'lease') assert.ok(f.na && f.weight === 0 && f.points === 0)
    else
      assert.equal(
        f.value,
        { yes: 1, no: 0, unknown: null }[s.traits.emptyParcel],
      )
    // Potentially vacant needs no mapped building and no survey record.
    if (f.value === 1) {
      const o = s.premises.occupancy
      assert.equal(o.active + o.vacant + o.underConstruction, 0)
      assert.equal(s.premises.buildings.count, 0)
    }
  }
  // Without the preference the measurement is not weighted.
  const plain = analyze({ ...coffee, mode: 'all', limit: 6 })
  assert.ok(plain.results.every((s) => !factor(s)))
})
test('a vacant unit and the parcel containing it are one place per premises', () => {
  const parcelOf = (id) => sites.find((s) => s.id === id)?.evidence?.parcel?.id
  // Leases whose parcel is also a candidate.
  const pairs = sites.filter(
    (s) =>
      s.mode === 'lease' &&
      s.evidence?.parcel &&
      sites.some((p) => p.id === 'P' + s.evidence.parcel.id),
  )
  assert.ok(pairs.length > 0)
  const ids = (r) => new Set(r.results.map((s) => s.id))
  const together = (r) =>
    r.results.some(
      (s) => s.mode === 'lease' && ids(r).has('P' + parcelOf(s.id)),
    )
  const config = { ...coffee, mode: 'all', limit: 30, diversity: 'off' }
  const premises = analyze(config)
  assert.equal(premises.results.length, 30)
  assert.ok(!together(premises))
  // Grouping by map point keeps the unit and the parcel apart, and in this
  // snapshot both reach the shortlist.
  assert.ok(together(analyze({ ...config, distinct: 'point' })))
})
test('units under construction can be included, excluded or searched alone', () => {
  const lease = { ...coffee, mode: 'lease' }
  const all = analyze(lease)
  const none = analyze({ ...lease, premises: { underConstruction: 'exclude' } })
  const only = analyze({ ...lease, premises: { underConstruction: 'only' } })
  assert.equal(none.eligible + only.eligible, all.eligible)
  // Units with a named incoming business are left out unless included.
  const incoming = sites.filter((s) => s.evidence?.survey?.incoming)
  assert.equal(incoming.length, counts.incoming)
  assert.equal(
    only.eligible,
    ledger.survey.candidates.underConstruction -
      incoming.filter((s) => s.status === 'Vacant UC').length,
  )
  const withIncoming = analyze({
    ...lease,
    premises: { underConstruction: 'only', incoming: 'include' },
  })
  assert.equal(
    withIncoming.eligible,
    ledger.survey.candidates.underConstruction,
  )
  for (const s of only.results) {
    assert.equal(s.status, 'Vacant UC')
    assert.ok(s.premises.facts.some((f) => f.id === 'surveyUnderConstruction'))
  }
})

test('competitor names match whole words, stems and brands, not substrings', () => {
  const names = (business) =>
    new Set(
      competitorsFor(profileFor(business).competitors).points.map(
        (p) => p.name,
      ),
    )
  const bubble = names('Bubble tea shop')
  for (const wrong of [
    'The Keg Steakhouse + Bar',
    "Teacher's Tutoring Service",
  ])
    assert.ok(!bubble.has(wrong), wrong)
  const gaming = names('Gaming café')
  for (const n of gaming) assert.doesNotMatch(n, /Lan Zhang|VR Beyond|Golf/)
  assert.ok(![...names('Pet supply store')].some((n) => /Petro/.test(n)))
  assert.ok(
    ![...names('Convenience store')].some((n) => /Money Mart|Martial/.test(n)),
  )
  const physio = names('Physiotherapy clinic')
  assert.ok(physio.has('FloPhysio') && physio.has('PhysioGuru'))
  const nails = names('Nail salon')
  assert.ok(nails.has('EuroNails') && nails.has('iNail Spa'))
  // Barber shops are not hair salons unless the name says hair.
  assert.ok(
    ![...names('Hair salon')].some((n) => /^Crypto Barbershop$/.test(n)),
  )
  const match = nameMatcher({ terms: ['tea'], exclude: ['steak'] })
  assert.ok(match('Tea House') && !match('Steakhouse') && !match('Teacher'))
})

test('a place in the survey and in OpenStreetMap counts once', () => {
  const set = competitorsFor(profileFor('Coffee shop').competitors)
  assert.equal(set.counts.total, set.points.length)
  assert.ok(set.counts.surveyConfirmedByOsm > 0 && set.counts.osmOnly > 0)
  const osm = set.points.filter((p) => p.source === 'osm')
  for (const p of osm)
    for (const q of set.points)
      if (q !== p && normalizeName(q.name) === normalizeName(p.name))
        assert.ok(Math.hypot(q.x - p.x, q.y - p.y) >= 25, p.name)
})

test('scores are full-precision weighted percentiles with explicit missing data', () => {
  const a = analyze({ ...coffee, diversity: 'off', limit: 30 })
  for (const [i, s] of a.results.entries()) {
    const sum = s.factors.reduce((t, f) => t + f.points, 0)
    assert.ok(Math.abs(sum - s.exactScore) < 0.05)
    assert.ok(Math.abs(s.factors.reduce((t, f) => t + f.weight, 0) - 100) < 0.5)
    if (i) assert.ok(a.results[i - 1].exactScore >= s.exactScore)
    for (const f of s.factors)
      if (f.percentile == null)
        assert.ok(Math.abs(f.points - (missingCredit * f.weight) / 100) < 0.05)
  }
  // Pedestrian counts are missing for most sites: they lower coverage
  // and earn the low credit instead of scoring as perfect.
  const walk = auditSearch({
    ...coffee,
    weights: [{ measure: 'pedestrians', weight: 50 }],
  })
  const factor = (r) => r.factors?.find(([id]) => id === 'pedestrians')
  const missing = walk.rows.filter((r) => factor(r) && factor(r)[1] == null)
  const measured = walk.rows.filter((r) => factor(r) && factor(r)[1] != null)
  assert.ok(missing.length > 100 && measured.length > 100)
  for (const r of missing) {
    assert.equal(factor(r)[2], null)
    assert.ok(r.coverage < 100)
  }
  assert.ok(
    Math.min(...measured.map((r) => r.rank)) <
      Math.min(...missing.map((r) => r.rank)),
  )
})

test('profiles differ by business and edits change only what was edited', () => {
  const top = (business, mode) =>
    analyze({ ...defaults, business, mode })
      .results.map((s) => s.id)
      .join()
  const lists = new Set(
    [
      'Gaming café',
      'Physiotherapy clinic',
      'Photo studio',
      'Bowling alley',
      'Pottery studio',
      'Board game lounge',
      'Piano school',
    ].map((b) => top(b, 'lease')),
  )
  assert.equal(lists.size, 7)
  const edited = analyze({
    ...coffee,
    weights: [
      { measure: 'competition', weight: 0 },
      { measure: 'parks', weight: 20 },
    ],
  })
  assert.equal(edited.profile.origin.competition, 'removed')
  assert.equal(edited.profile.origin.parks, 'edited')
  for (const s of edited.results) {
    assert.ok(!s.factors.some((f) => f.id === 'competition'))
    assert.ok(s.factors.some((f) => f.id === 'parks'))
  }
  const base = profileFor('Coffee shop').weights
  assert.deepEqual(edited.profile.base, base)
})

test('custom businesses use an editable archetype and stay unreviewed for zoning', () => {
  const a = analyze({ ...defaults, business: 'Pottery studio' })
  assert.equal(a.profile.builtIn, false)
  assert.equal(a.profile.archetype, 'studio')
  assert.ok(a.profile.competitors.terms.includes('pottery'))
  assert.ok(a.results.every((s) => s.rule.status === 'Needs review'))
  const leisure = analyze({
    ...defaults,
    business: 'Pottery studio',
    archetype: 'leisure',
  })
  assert.notDeepEqual(leisure.profile.weights, a.profile.weights)
  const words = analyze({
    ...defaults,
    business: 'Pottery studio',
    competitors: { terms: ['ceramic*', 'pottery'] },
  })
  assert.deepEqual(words.profile.competitors.stems, ['ceramic'])
})

test('diversity spreads neighbourhoods, keeps raw rank and never shortens lists', () => {
  const spread = analyze({ ...coffee, limit: 6 })
  const per = {}
  for (const s of spread.results) per[s.area] = (per[s.area] ?? 0) + 1
  assert.ok(Object.values(per).every((n) => n <= 2))
  assert.ok(
    spread.results.every((s, i) => !i || spread.results[i - 1].rank < s.rank),
  )
  const strict = analyze({ ...coffee, limit: 6, diversity: 'off' })
  assert.equal(strict.results[0].id, spread.results[0].id)
  // One neighbourhood only: spreading cannot apply, so the list stays full.
  const one = analyze({ ...coffee, area: 'Kitsilano', limit: 12 })
  assert.equal(one.results.length, 12)
  // Pages after the first can return to a neighbourhood.
  const page2 = analyze({ ...coffee, limit: 6, offset: 6 })
  assert.equal(page2.results.length, 6)
})

test('opportunity areas are scored grid cells, spaced apart and never premises', () => {
  const a = analyze({ ...coffee, opportunityAreas: 5 })
  assert.equal(a.areas.results.length, 5)
  for (const [i, x] of a.areas.results.entries()) {
    assert.equal(x.mode, 'area')
    assert.ok(!sites.some((s) => s.id === x.id))
    for (const y of a.areas.results.slice(0, i))
      assert.ok(Math.hypot(x.x - y.x, x.y - y.y) >= 750)
  }
  assert.ok(a.areas.excluded.landUse > 0)
  assert.equal(analyze({ ...coffee, opportunityAreas: 0 }).areas, null)
})

test('strict thresholds give an honest empty result', () => {
  const none = analyze({ ...coffee, minResidents: 10000000 })
  assert.equal(none.results.length, 0)
  assert.equal(none.eligible, 0)
  assert.equal(none.excluded.residents, none.total - counts.incoming)
  assert.equal(none.excluded.premises, counts.incoming)
  assert.equal(none.areas.results.length, 0)
})

test('sequential edits keep unrelated requirements', () => {
  let c = updateSearch(initialSearch, { business: 'Gym' })
  c = updateSearch(c, { premises: { streetFront: 'require' } })
  c = updateSearch(c, { radius: 1000 })
  c = updateSearch(c, { weights: [{ measure: 'parking', weight: 30 }] })
  c = updateSearch(c, { premises: { shoppingCentre: 'avoid' } })
  assert.equal(c.radius, 1000)
  assert.equal(c.premises.streetFront, 'require')
  assert.equal(c.premises.shoppingCentre, 'avoid')
  assert.deepEqual(c.weights, [{ measure: 'parking', weight: 30 }])
  c = updateSearch(c, { weights: [{ measure: 'parks', weight: 5 }] })
  assert.equal(c.weights.length, 2)
})

test('a 300 m² gym near main roads and away from homes keeps unknown sizes visible', () => {
  const c = updateSearch(initialSearch, {
    business: 'Gym',
    floor: 300,
    distances: [
      { target: 'residential building', relation: 'far', required: true },
      { target: 'main road', relation: 'near' },
    ],
  })
  const a = analyze(c)
  assert.ok(a.results.length > 0)
  for (const s of a.results) {
    assert.ok(s.proximity[0].metres >= c.distances[0].metres)
    if (s.mode === 'lease')
      assert.ok(
        s.unverified.some(
          (u) => u.requirement === 'floor' && u.reason === 'unitAreaUnknown',
        ),
      )
    else if (s.rule.fsr) assert.ok(s.lot * s.rule.fsr >= 300)
    else assert.ok(s.unverified.some((u) => u.requirement === 'floor'))
  }
  const strict = analyze({ ...c, premises: { unknown: 'exclude' } })
  assert.ok(strict.results.every((s) => s.mode === 'build' && s.rule.fsr))
})

test('chat, MCP, inspection and the competitor map share one calculation', async (t) => {
  const m = await connect()
  t.after(() => m.client.close())
  const settings = {
    ...coffee,
    radius: 800,
    premises: { streetFront: 'prefer' },
  }
  const ranked = await m.invoke('rank_sites', settings)
  const ids = ranked.results.map((s) => s.id)
  const compared = await m.invoke('compare_sites', {
    ids,
    business: 'Coffee shop',
    settings,
  })
  assert.deepEqual(
    compared.map(({ decision, ...s }) => s),
    ranked.results,
  )
  const layer = await m.invoke('map_competitors', {
    ids,
    business: 'Coffee shop',
    radius: 800,
  })
  assert.deepEqual(
    layer.candidates.map((c) => c.inside),
    ranked.results.map((s) => s.competition),
  )
  const audit = auditSearch(settings)
  assert.deepEqual(
    audit.analysis.results.map((s) => s.id),
    ids,
  )
  // The same settings always give the same answer.
  assert.deepEqual(
    analyze(settings).results.map((s) => s.stability),
    ranked.results.map((s) => s.stability),
  )
})

// ---------------------------------------------------------------------------
// Regressions from the independent review of the redesign.

test('requiring potentially vacant land returns parcels only, never confirmed bare', () => {
  // The exact failing call: it used to return four existing leases.
  const a = analyze({ ...coffee, premises: { emptyParcel: 'require' } })
  assert.ok(a.results.length > 0)
  for (const s of a.results) {
    assert.equal(s.mode, 'build')
    assert.equal(s.traits.emptyParcel, 'yes')
    assert.equal(s.traits.occupancy, 'potentiallyVacant')
    assert.ok(
      s.unverified.some(
        (u) => u.requirement === 'emptyParcel' && u.reason === 'inferred',
      ),
    )
    const fact = s.premises.facts.find(
      (f) => f.id === 'parcelPotentiallyVacant',
    )
    assert.equal(fact.status, 'inferred')
  }
  assert.ok(a.excluded.premises >= counts.lease)
  // No active survey business is not empty land: most such parcels carry
  // buildings or other survey records.
  const parcels = sites.filter((s) => s.mode === 'build')
  const noActive = parcels.filter((s) => !s.evidence.occupancy.active)
  assert.equal(noActive.length, 1890)
  const vacant = parcels.filter((s) => premisesTraits(s).emptyParcel === 'yes')
  assert.ok(vacant.length > 0 && vacant.length < 200)
  for (const s of vacant) {
    const { occupancy: o, buildings: b } = s.evidence
    assert.equal(o.active + o.vacant + o.underConstruction, 0, s.id)
    assert.equal(b.count, 0, s.id)
    assert.ok(b.anyCoverage <= 0.02, s.id)
  }
  const built = noActive.find((s) => s.evidence.buildings.count >= 2)
  assert.equal(premisesTraits(built).emptyParcel, 'no')
  assert.equal(premisesTraits(built).occupancy, 'builtNoStorefront')
  // A preference never makes a lease look like land.
  const prefer = analyze({ ...coffee, premises: { emptyParcel: 'prefer' } })
  for (const s of prefer.results)
    if (s.mode === 'lease')
      assert.ok(s.factors.find((f) => f.id === 'emptyParcel').na)
})

test('units under construction only returns units in a mixed search', () => {
  const a = analyze({ ...coffee, premises: { underConstruction: 'only' } })
  assert.ok(a.results.length > 0)
  for (const s of a.results) {
    assert.equal(s.mode, 'lease')
    assert.equal(s.status, 'Vacant UC')
    assert.equal(s.traits.occupancy, 'underConstruction')
  }
  const rows = auditSearch({
    ...coffee,
    premises: { underConstruction: 'only' },
  }).rows
  assert.ok(
    rows
      .filter((r) => r.mode === 'build')
      .every(
        (r) => r.reason === 'premises' && r.feature === 'underConstruction',
      ),
  )
})

test('a known incoming business is not ranked as available by default', () => {
  const incoming = sites.filter((s) => s.evidence?.survey?.incoming)
  assert.ok(incoming.length > 0)
  const { rows } = auditSearch({ ...coffee, mode: 'lease' })
  for (const s of incoming) {
    const row = rows.find((r) => r.id === s.id)
    assert.equal(row.reason, 'premises')
    assert.equal(row.feature, 'incoming')
  }
  const kept = inspectAll(
    incoming.map((s) => s.id),
    { ...coffee, mode: 'lease', premises: { incoming: 'include' } },
  )
  for (const r of kept) {
    assert.notEqual(r.decision, 'excluded')
    assert.equal(r.traits.occupancy, 'incomingTenant')
    assert.equal(
      r.premises.facts.find((f) => f.id === 'incomingTenant').status,
      'verified',
    )
  }
})

test('main street evidence that is missing never passes', () => {
  const s = sites.find((x) => x.mode === 'lease' && x.evidence)
  const copy = {
    ...s,
    evidence: {
      ...s.evidence,
      street: { ...s.evidence.street, arterialMetres: null },
    },
  }
  assert.equal(premisesTraits(copy).mainStreet, 'unknown')
  assert.equal(premisesTraits(s).mainStreet === 'unknown', false)
})

test('outside a mapped shopping centre is unknown, not proof', () => {
  const lease = { ...coffee, mode: 'lease', limit: 30 }
  const only = analyze({ ...lease, premises: { shoppingCentre: 'require' } })
  assert.ok(only.results.length > 0)
  // Strict or not, a required centre admits only mapped centres.
  for (const unknown of ['keep', 'exclude']) {
    const r = analyze({
      ...lease,
      premises: { shoppingCentre: 'require', unknown },
    })
    assert.equal(r.eligible, only.eligible)
    assert.ok(r.results.every((s) => s.traits.shoppingCentre === 'yes'))
  }
  const avoid = analyze({ ...lease, premises: { shoppingCentre: 'avoid' } })
  assert.ok(avoid.results.length > 0)
  for (const s of avoid.results) {
    assert.ok(!s.premises.mall)
    assert.ok(
      s.unverified.some(
        (u) => u.requirement === 'shoppingCentre' && u.reason === 'unmapped',
      ),
    )
    assert.equal(
      s.premises.facts.find((f) => f.id === 'shoppingCentreUnknown').status,
      'unknown',
    )
  }
  // Strict avoidance cannot confirm any site is outside every centre.
  const strict = analyze({
    ...lease,
    premises: { shoppingCentre: 'avoid', unknown: 'exclude' },
  })
  assert.equal(strict.eligible, 0)
  // As a weight, absence is missing evidence, not a measured zero.
  const prefer = analyze({ ...lease, premises: { shoppingCentre: 'prefer' } })
  for (const s of prefer.results) {
    const f = s.factors.find((x) => x.id === 'shoppingCentre')
    if (s.premises.mall) assert.equal(f.percentile, 100)
    else {
      assert.equal(f.value, null)
      assert.equal(f.percentile, null)
      assert.ok(s.coverage < 100)
    }
  }
})

test('unknown frontage is missing evidence and booleans earn fixed credit', () => {
  const lease = { ...coffee, mode: 'lease' }
  const kinds = { streetLikely: null, interiorPossible: null, unknown: null }
  for (const s of sites)
    if (s.mode === 'lease' && s.evidence?.frontage.value in kinds)
      kinds[s.evidence.frontage.value] ??= s.id
  const [likely, interior, unknown] = inspectAll(
    [kinds.streetLikely, kinds.interiorPossible, kinds.unknown],
    lease,
  )
  const f = (r) => r.factors.find((x) => x.id === 'streetFront')
  assert.deepEqual([f(likely).value, f(likely).percentile], [1, 100])
  assert.deepEqual([f(interior).value, f(interior).percentile], [0, 0])
  assert.deepEqual([f(unknown).value, f(unknown).percentile], [null, null])
  assert.ok(unknown.coverage < 100)
  assert.ok(f(unknown).points > f(interior).points)
  assert.ok(f(unknown).points < f(likely).points)
})

test('premises fit is business specific and preferences strengthen it', () => {
  const w = (name) => profileFor(name).weights
  for (const name of ['Clothing store', 'Shoe store', 'Jewellery store'])
    assert.ok(w(name).shoppingCentre > 0, name)
  assert.ok(w('Coffee shop').streetFront > 0)
  assert.ok(!w('Coffee shop').shoppingCentre)
  for (const name of ['Gym', 'Dental clinic', 'Bowling alley'])
    assert.ok(!w(name).streetFront && !w(name).shoppingCentre, name)
  const base = weightsFor(profileFor('Coffee shop'), coffee).weights
  const prefer = weightsFor(profileFor('Coffee shop'), {
    ...coffee,
    premises: { streetFront: 'prefer' },
  })
  assert.equal(prefer.weights.streetFront, 2 * base.streetFront)
  assert.equal(prefer.origin.streetFront, 'premises')
  const explicit = weightsFor(profileFor('Coffee shop'), {
    ...coffee,
    premises: { streetFront: 'prefer' },
    weights: [{ measure: 'streetFront', weight: 5 }],
  })
  assert.equal(explicit.weights.streetFront, 5)
  // A preference is a real change in the ranking, not a no-op.
  const a = analyze({ ...coffee, mode: 'lease', diversity: 'off', limit: 30 })
  const b = analyze({
    ...coffee,
    mode: 'lease',
    diversity: 'off',
    limit: 30,
    premises: { streetFront: 'prefer' },
  })
  assert.notDeepEqual(
    a.results.map((s) => s.id),
    b.results.map((s) => s.id),
  )
  // Mall-relevant retail reaches mapped centres that a café does not.
  const malls = (business) =>
    analyze({ ...defaults, business, mode: 'lease', limit: 30 }).results.filter(
      (s) => s.premises.mall,
    ).length
  assert.ok(malls('Jewellery store') > malls('Coffee shop'))
})

test('a 300 m² gym lists sites that pass the capacity check before unknown ones', () => {
  const gym = { ...defaults, business: 'Gym', mode: 'build', floor: 300 }
  const a = analyze(gym)
  assert.ok(a.ordering.confirmedFirst && a.ordering.unknown > 0)
  for (const s of a.results) {
    assert.equal(s.requirements, 'met')
    assert.ok(s.lot * s.rule.fsr >= 300)
    assert.ok(['outright', 'conditional'].includes(s.zoning.level))
  }
  assert.ok(a.sensitivity.consistent)
  // Unknown capacity stays discoverable, after every confirmed site.
  const { rows } = auditSearch(gym)
  const ranked = rows.filter((r) => r.rank).sort((x, y) => x.rank - y.rank)
  const firstUnknown = ranked.findIndex((r) => r.orderGroup === 2)
  assert.ok(firstUnknown > 0)
  assert.ok(ranked.slice(firstUnknown).every((r) => r.orderGroup === 2))
  assert.equal(firstUnknown, a.ordering.met + a.ordering.inferred)
  // The person can mix them back by score, and explicit sorts ignore it.
  const mixed = analyze({ ...gym, confirmedFirst: false, diversity: 'off' })
  assert.equal(mixed.ordering.confirmedFirst, false)
  assert.ok(mixed.results.some((s) => s.requirements === 'unknown'))
  const traffic = analyze({
    ...gym,
    trafficMode: 'Pedestrians',
    orderBy: 'Highest traffic',
  })
  assert.equal(traffic.ordering.confirmedFirst, false)
  for (let i = 1; i < traffic.results.length; i++)
    assert.ok(
      traffic.results[i - 1].flow.value >= traffic.results[i].flow.value,
    )
})

test('zoning confidence is an explicit, editable part of default suitability', () => {
  const a = analyze(coffee)
  assert.equal(a.ordering.zoningWeight, 25)
  assert.equal(a.profile.origin.zoningConfidence, 'regulatory')
  for (const s of a.results) {
    const f = s.factors.find((x) => x.id === 'zoningConfidence')
    assert.equal(f.percentile, s.zoning.credit)
    // A screening level is never an approval.
    if (s.rule.status === 'Needs review') assert.ok(s.zoning.credit < 60)
  }
  const off = analyze({
    ...coffee,
    weights: [{ measure: 'zoningConfidence', weight: 0 }],
  })
  assert.equal(off.ordering.zoningWeight, 0)
  assert.ok(
    off.results.every(
      (s) => !s.factors.some((f) => f.id === 'zoningConfidence'),
    ),
  )
  // Areas have no zoning: the factor does not apply to them.
  for (const x of a.areas.results)
    assert.ok(x.factors.find((f) => f.id === 'zoningConfidence').na)
})

test('small pools are smoothed and an empty weight list restores the profile', () => {
  const pair = sites.filter((s) => s.mode === 'lease').slice(0, 2)
  const a = analyze({
    ...coffee,
    criteria: [{ metric: 'id', values: pair.map((s) => s.id) }],
  })
  assert.equal(a.eligible, 2)
  const residents = a.results.map(
    (s) => s.factors.find((f) => f.id === 'residents').percentile,
  )
  assert.deepEqual(
    residents.sort((x, y) => x - y),
    pair[0].people === pair[1].people ? [50, 50] : [25, 75],
  )
  let c = updateSearch(initialSearch, { business: 'Coffee shop' })
  c = updateSearch(c, { weights: [{ measure: 'parks', weight: 20 }] })
  assert.equal(c.weights.length, 1)
  c = updateSearch(c, { weights: [] })
  assert.equal(c.weights, null)
  assert.deepEqual(
    analyze({ ...coffee, weights: [] }).results.map((s) => s.id),
    analyze(coffee).results.map((s) => s.id),
  )
})

test('opportunity areas honour area, threshold, traffic and preference rules', () => {
  // The exact failing call: Kitsilano premises came with Downtown cells.
  const kits = analyze({
    ...coffee,
    mode: 'lease',
    criteria: [{ metric: 'area', values: ['Kitsilano'] }],
  })
  assert.ok(kits.areas.results.length > 0)
  for (const x of kits.areas.results) {
    assert.equal(x.area, 'Kitsilano')
    const ring = x.polygon.coordinates[0]
    assert.equal(ring.length, 5)
    assert.deepEqual(ring[0], ring[4])
  }
  const busy = analyze({
    ...coffee,
    trafficMode: 'Pedestrians',
    minTraffic: 1000,
  })
  assert.ok(busy.areas.results.length > 0)
  for (const x of busy.areas.results) assert.ok(x.flow.value >= 1000)
  const crowded = analyze({ ...coffee, minResidents: 15000 })
  for (const x of crowded.areas.results) assert.ok(x.people >= 15000)
  // A soft preference reorders areas as it reorders premises.
  const quiet = analyze({
    ...coffee,
    distances: [{ target: 'residential building', relation: 'far' }],
  })
  assert.notDeepEqual(
    quiet.areas.results.map((x) => x.id),
    analyze(coffee).areas.results.map((x) => x.id),
  )
  assert.ok(quiet.areas.results.every((x) => x.matchScore != null))
  // Rules that need a site cannot be measured for a cell.
  for (const [change, key] of [
    [{ zoning: 'Reviewed only' }, 'zoning'],
    [{ criteria: [{ metric: 'lot', min: 500 }] }, 'criteria:lot'],
    [{ premises: { streetFront: 'require' } }, 'premises:streetFront'],
    [{ premises: { emptyParcel: 'require' } }, 'premises:emptyParcel'],
  ]) {
    const r = analyze({ ...coffee, ...change })
    assert.ok(r.areas.suppressed.includes(key), key)
    assert.equal(r.areas.results.length, 0)
  }
  const floor = analyze({ ...coffee, floor: 300 })
  assert.ok(floor.areas.unmeasured.includes('floor'))
  assert.ok(floor.areas.results.length > 0)
})

test('one result per premises never repeats a point or a shared address', () => {
  for (const business of ['Ice cream shop', 'Bookstore'])
    for (const mode of ['all', 'build']) {
      const a = analyze({ ...defaults, business, mode })
      const points = a.results.map((s) => s.lat + ',' + s.lon)
      const addresses = a.results.map((s) => s.address)
      assert.equal(new Set(points).size, points.length, business + mode)
      assert.equal(new Set(addresses).size, addresses.length, business + mode)
    }
})

test('one business recorded under several survey units counts as one competitor', () => {
  // H&M is in the survey at 609 and 633 Granville St on the same point.
  const clothing = competitorsFor(profileFor('Clothing store').competitors)
  const hm = clothing.points.filter((p) => p.name === 'H&M')
  assert.equal(hm.length, 1)
  assert.ok(clothing.counts.surveySameBusiness >= 1)
  // Both survey records stay competitor IDs, so neither is a candidate.
  assert.ok(
    clothing.survey.size > clothing.points.length - clothing.counts.osmOnly,
  )
  // Plural, ordinal and suffix variants of one name are the same business;
  // a shared generic word is not.
  assert.equal(similar('LT Fashion', 'LT Fashions'), 2)
  assert.equal(similar('Everest Barbers/Barbershop', 'Everest Barbers'), 2)
  assert.equal(similar('I Sushi', 'Dami Sushi and Korean'), 0)
  const barbers = competitorsFor(profileFor('Barber shop').competitors)
  assert.equal(
    barbers.points.filter((p) => /^Everest Barbers/.test(p.name)).length,
    1,
  )
})

test('frontage evidence precedes inference and unknowns even with neighbourhood spreading', () => {
  const { analysis, rows } = auditSearch({
    ...defaults,
    business: 'Coffee shop',
    premises: { streetFront: 'require' },
    area: 'Mount Pleasant',
  })
  const ranked = rows.filter((r) => r.rank).sort((a, b) => a.rank - b.rank)
  assert.deepEqual(
    [...new Set(ranked.map((r) => r.requirements))],
    ['met', 'inferred', 'unknown'],
  )
  assert.ok(
    ranked.every((r, i) => !i || r.orderGroup >= ranked[i - 1].orderGroup),
  )
  assert.equal(analysis.results.length, 6)
  assert.ok(analysis.results.every((s) => s.requirements === 'met'))
})
