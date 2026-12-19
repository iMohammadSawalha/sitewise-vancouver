// Measurements for any candidate point: premises, parcels and opportunity
// cells. Values are computed in EPSG:26910 metres and cached per radius, so
// repeated searches only pay for new radii or business definitions.
import { readFileSync } from 'node:fs'
import { populationAt, shopIds, sitePoint } from './catchments.js'
import { serviceDistances } from './catchments.js'
import { categories } from './placeIndex.js'
import { geometryJoins, measurement } from './proximity.js'
import { gunzipSync } from 'node:zlib'
import { trafficAt } from './traffic.js'
import { measures, measureKinds, nameMatcher, normalizeName } from './model.js'

const read = (path) =>
  JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const joins = JSON.parse(
  gunzipSync(
    readFileSync(new URL('../data/site-distances.json.gz', import.meta.url)),
  ),
)
// [fid, name, category, lon, lat, address]
const rows = read('public/data/businesses.json')
const storeCategory = new Map(rows.map((r) => [r[0], r[2]]))
const schoolCount = read('public/data/schools.json').features.length

const cell = 250
function grid(points) {
  const buckets = new Map()
  for (const p of points) {
    const key = Math.floor(p.x / cell) + ',' + Math.floor(p.y / cell)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(p)
  }
  return buckets
}
function* near(buckets, x, y, radius) {
  const x0 = Math.floor((x - radius) / cell),
    x1 = Math.floor((x + radius) / cell)
  const y0 = Math.floor((y - radius) / cell),
    y1 = Math.floor((y + radius) / cell)
  for (let i = x0; i <= x1; i++)
    for (let j = y0; j <= y1; j++) {
      const b = buckets.get(i + ',' + j)
      if (!b) continue
      for (const p of b) {
        const d = Math.hypot(p.x - x, p.y - y)
        if (d <= radius) yield [p, d]
      }
    }
}
const kindGrids = new Map()
function kindGrid(kinds) {
  const key = [...kinds].sort().join()
  if (!kindGrids.has(key)) {
    // One OSM object can carry several category tags. Count it once.
    const seen = new Map()
    for (const k of kinds)
      for (const p of categories.get(k) ?? [])
        if (p.x != null) seen.set(p.osm ?? k + p.x + ',' + p.y, p)
    kindGrids.set(key, { grid: grid([...seen.values()]), size: seen.size })
    if (kindGrids.size > 64) kindGrids.delete(kindGrids.keys().next().value)
  }
  return kindGrids.get(key)
}
export function point(s) {
  return sitePoint(s.id) ?? [s.x, s.y]
}
export function countKinds(s, kinds, radius) {
  const [x, y] = point(s)
  let n = 0
  for (const _ of near(kindGrid(kinds).grid, x, y, radius)) n++
  return n
}
export function nearestKind(s, kinds) {
  const { grid: g, size } = kindGrid(kinds)
  if (!size) return null
  const [x, y] = point(s)
  for (let r = 1000; r < 64000; r *= 2) {
    let best = null
    for (const [p, d] of near(g, x, y, r))
      if (!best || d < best.metres) best = { name: p.name, metres: d }
    if (best) return best
  }
  return null
}
let parks
function parkDistance(s) {
  parks ??= measurement({ target: 'park' }, new Map(), {})
  return parks(s).metres
}
function storeCounts(s, radius) {
  const ids = shopIds(s, radius, false)
  const out = {
    storefronts: ids.length,
    foodLeisure: 0,
    retail: 0,
    convenience: 0,
    services: 0,
  }
  for (const id of ids) {
    const c = storeCategory.get(id)
    if (c === 'Food & Beverage' || c === 'Entertainment and Leisure')
      out.foodLeisure++
    else if (c === 'Comparison Goods') out.retail++
    else if (c === 'Convenience Goods') out.convenience++
    else if (c === 'Service Commercial') out.services++
  }
  return out
}

// ---------------------------------------------------------- competitors
const osmPoints = [...categories.entries()].flatMap(([kind, list]) =>
  kind === 'park' ? [] : list.map((p) => ({ ...p, kind })),
)
const shopXY = new Map(
  JSON.parse(
    gunzipSync(
      readFileSync(new URL('../data/catchments.json.gz', import.meta.url)),
    ),
  ).shops.map(([id, x, y]) => [id, [x, y]]),
)
const storePoints = rows.map(([id, name, category, lon, lat, address]) => {
  const [x, y] = shopXY.get(id)
  return { id, name, category, lon, lat, address, x, y, source: 'survey' }
})
const storeGrid = grid(storePoints)
const storeById = new Map(storePoints.map((p) => [p.id, p]))
// Words compared without a plural s or an ordinal suffix, so "LT Fashion"
// and "LT Fashions", or "Flowers on 22" and "Flowers On 22nd", agree.
const stem = (w) =>
  /^\d+(?:st|nd|rd|th)$/.test(w)
    ? w.replace(/\D+$/, '')
    : w.length > 3 && w.endsWith('s') && !w.endsWith('ss')
      ? w.slice(0, -1)
      : w
const tokens = (s) =>
  new Set(normalizeName(s).split(' ').filter(Boolean).map(stem))
// A word matches the same word or, from four letters, a longer word it
// starts ("Physio" and "Physiotherapy", "Barber" and "Barbershop").
const sameWord = (a, b) =>
  a === b ||
  (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)))
// 2: the same name, or every word of one inside the other. 1: the names
// share more than half their words. 0: different.
export function similar(a, b) {
  const x = normalizeName(a),
    y = normalizeName(b)
  if (!x || !y) return 0
  if (x === y) return 2
  const p = tokens(a),
    q = tokens(b)
  // Matches are counted from the shorter name, so one word cannot match
  // twice ("Barbers" and "Barbershop" both start with "Barber").
  const [small, large] = p.size <= q.size ? [p, q] : [q, p]
  const both = [...small].filter((t) =>
    [...large].some((u) => sameWord(t, u)),
  ).length
  // Every word of the shorter name appears in the longer one ("Breka" and
  // "Breka Bakery & Cafe"), or the two names share half their words.
  if (both === small.size && [...small].join('').length >= 4) return 2
  return both / (p.size + q.size - both) > 0.5 ? 1 : 0
}
const competitorCache = new Map()
// Survey names matched by words and category, OSM places matched by tag,
// then merged: an OSM place within 40 m of a similarly named survey record
// is the same business and confirms that record as a competitor.
export function competitorsFor(def) {
  const key = JSON.stringify(def)
  if (competitorCache.has(key)) return competitorCache.get(key)
  const matches = nameMatcher(def)
  const cats = new Set(def.categories ?? [])
  const hasWords =
    (def.terms?.length ?? 0) +
      (def.brands?.length ?? 0) +
      (def.stems?.length ?? 0) >
    0
  // Exclusions also veto a survey record that only OSM would confirm.
  const allowed = nameMatcher({
    exclude: def.exclude ?? [],
    excludeStems: def.excludeStems ?? [],
  })
  const picked = new Map()
  // The survey records one business in several units under neighbouring
  // civic numbers ("H&M" at 609 and 633 Granville St, same point). The same
  // name within 30 m counts once; the other records stay competitor IDs.
  const twins = new Map()
  const twinOf = (p) => {
    for (const [q, d] of near(storeGrid, p.x, p.y, 30))
      if (q.id !== p.id && picked.has(q.id) && similar(q.name, p.name) === 2)
        return picked.get(q.id)
    return null
  }
  for (const p of storePoints)
    if (
      (!cats.size || cats.has(p.category)) &&
      (hasWords || cats.size) &&
      matches(p.name)
    ) {
      const same = twinOf(p)
      if (same) twins.set(p.id, same.id)
      else picked.set(p.id, { ...p, match: 'name' })
    }
  const osmKinds = new Set(def.osm ?? [])
  const cuisine = def.cuisine
  const named = def.named
  const namedMatch = named
    ? nameMatcher({
        terms: named.terms ?? [],
        stems: named.stems ?? [],
        exclude: named.exclude ?? [],
        excludeStems: named.excludeStems ?? [],
      })
    : null
  const osm = []
  const seenOsm = new Set()
  for (const p of osmPoints) {
    if (seenOsm.has(p.osm)) continue
    let hit = osmKinds.has(p.kind)
    if (hit && def.notCuisine?.some((c) => (p.detail ?? '').includes(c)))
      hit = false
    if (!hit && cuisine?.kinds.includes(p.kind))
      hit = cuisine.values.some((c) => (p.detail ?? '').includes(c))
    if (!hit && named?.kinds.includes(p.kind)) hit = namedMatch(p.name)
    if (!hit && def.custom && hasWords && matches(p.name) && p.name) hit = true
    if (hit && p.name && !def.trustOsm && !allowed(p.name)) hit = false
    if (!hit) continue
    seenOsm.add(p.osm)
    osm.push(p)
  }
  let confirmed = 0,
    osmOnly = 0
  const extra = []
  for (const p of osm) {
    // Survey points sit near parcel centres, so a matching name may be up
    // to 100 m away. Partly similar names must be within 40 m.
    let same = null,
      best = Infinity
    for (const [s, d] of near(storeGrid, p.x, p.y, 100)) {
      const level = similar(s.name, p.name)
      if (d < best && (level === 2 || (level === 1 && d <= 40))) {
        // A unit counted under another survey record is that record.
        same = twins.has(s.id) ? storeById.get(twins.get(s.id)) : s
        best = d
      }
    }
    if (same && !allowed(same.name)) continue
    if (same) {
      const prior = picked.get(same.id) ?? twinOf(same)
      if (prior) {
        prior.osm = p.osm
        if (prior.id !== same.id) twins.set(same.id, prior.id)
      } else {
        picked.set(same.id, { ...same, match: 'osm', osm: p.osm })
        confirmed++
      }
      continue
    }
    // A node and a building outline for one place: any similar name within
    // 25 m, or the same name within 40 m.
    if (
      extra.some((q) => {
        const d = Math.hypot(q.x - p.x, q.y - p.y)
        const level = similar(q.name, p.name)
        return (level > 0 && d < 25) || (level === 2 && d < 40)
      })
    )
      continue
    osmOnly++
    extra.push({
      id: 'osm:' + p.osm,
      name: p.name,
      category: p.kind.replace(/_/g, ' '),
      lon: p.lon,
      lat: p.lat,
      address: null,
      x: p.x,
      y: p.y,
      source: 'osm',
      osm: p.osm,
    })
  }
  const points = [...picked.values(), ...extra]
  const result = {
    points,
    byId: new Map(points.map((p) => [p.id, p])),
    grid: grid(points),
    survey: new Set([...picked.keys(), ...twins.keys()]),
    counts: {
      surveyName: [...picked.values()].filter((p) => p.match === 'name').length,
      surveyConfirmedByOsm: confirmed,
      surveySameBusiness: twins.size,
      osmOnly,
      total: points.length,
    },
  }
  competitorCache.set(key, result)
  if (competitorCache.size > 24)
    competitorCache.delete(competitorCache.keys().next().value)
  return result
}
export function competitionAt(s, set, radius) {
  const [x, y] = point(s)
  let pressure = 0
  const inside = []
  for (const [p, d] of near(set.grid, x, y, radius)) {
    pressure += 1 - d / radius
    inside.push([p.id, d])
  }
  inside.sort((a, b) => a[1] - b[1])
  let nearest = inside[0] ? { id: inside[0][0], metres: inside[0][1] } : null
  if (!nearest && set.points.length) {
    for (const p of set.points) {
      const d = Math.hypot(p.x - x, p.y - y)
      if (!nearest || d < nearest.metres) nearest = { id: p.id, metres: d }
    }
  }
  // Only the closest few are named in results. Keeping every ID for every
  // site and radius would hold megabytes per cached business.
  return {
    pressure,
    count: inside.length,
    ids: inside.slice(0, 6).map((r) => r[0]),
    nearest,
  }
}

// ---------------------------------------------------------- measurements
const cache = new Map()
function cached(key, s, fn) {
  if (!cache.has(key)) {
    cache.set(key, new Map())
    if (cache.size > 80) cache.delete(cache.keys().next().value)
  }
  const values = cache.get(key)
  if (!values.has(s.id)) values.set(s.id, fn())
  return values.get(s.id)
}
// Returns the raw value of a measurement, or null when the layer has no
// observation for this place. Premises measures are null for areas.
export function measure(id, s, ctx) {
  const r = ctx.radius
  switch (id) {
    case 'residents':
      return cached('residents' + r, s, () =>
        r === 500 && s.people != null ? s.people : populationAt(s.id, r),
      )
    case 'storefronts':
    case 'foodLeisure':
    case 'retail':
    case 'convenience':
    case 'services':
      return cached('stores' + r, s, () => storeCounts(s, r))[id]
    case 'workers':
    case 'visitors':
      return cached(id + r, s, () => countKinds(s, measureKinds[id], r))
    case 'busStops':
      return cached('bus' + r, s, () => countKinds(s, ['bus_stop'], r))
    case 'parking':
      return cached('parking' + r, s, () => countKinds(s, ['parking'], r))
    case 'students':
      return cached(
        'students',
        s,
        () => nearestKind(s, ['university', 'college'])?.metres ?? null,
      )
    case 'schools':
      return cached(
        'schools' + r,
        s,
        () =>
          serviceDistances(s.id)
            .slice(0, schoolCount)
            .filter((d) => d <= r).length,
      )
    case 'rapidTransit':
      return s.transit
    case 'cycling':
      return geometryJoins.cycleways?.[s.id]?.[0] ?? null
    case 'mainRoad':
      return joins[s.id]?.[2]?.[0] ?? null
    case 'residentialZone':
      return joins[s.id]?.[1]?.[0] ?? null
    case 'homes':
      return joins[s.id]?.[0]?.[0] ?? null
    case 'parks':
      return cached('parks', s, () => parkDistance(s))
    case 'pedestrians':
      return (
        trafficAt(s, {
          trafficMode: 'Pedestrians',
          trafficPeriod: ctx.trafficPeriod,
          radius: r,
        })?.value ?? null
      )
    case 'competition':
      return cached('rivals' + r + ctx.rivalKey, s, () =>
        competitionAt(s, ctx.rivals, r),
      ).pressure
    case 'complements':
      return ctx.complements.length
        ? cached('complements' + r + ctx.complements.join(), s, () =>
            countKinds(s, ctx.complements, r),
          )
        : null
    case 'streetFront':
    case 'shoppingCentre':
    case 'emptyParcel': {
      if (s.mode === 'area') return null
      const have = premisesTraits(s)[id]
      return have === 'yes' ? 1 : have === 'no' ? 0 : null
    }
    case 'zoningConfidence':
      return ctx.zoning ? ctx.zoning(s) : null
  }
  return null
}
// Premises evidence as yes, no or unknown. Filters, scores and cards all
// read these, so a trait never counts as known in one place and unknown in
// another. Absence from a mapped shopping centre is unknown, because
// centres can be missing from OpenStreetMap.
export const arterialMetres = 25
const builtShare = 0.1,
  bareShare = 0.02
export function premisesTraits(s) {
  const e = s.evidence
  if (!e) return {}
  const lease = s.mode === 'lease'
  const f = e.frontage?.value
  const streetFront = lease
    ? f === 'streetLikely'
      ? 'yes'
      : f === 'interiorPossible'
        ? 'no'
        : f === 'conflicting'
          ? 'conflicting'
          : 'unknown'
    : e.street.fronts
      ? 'yes'
      : e.street.addressedMetres == null
        ? 'unknown'
        : 'no'
  const metres = e.street.arterialMetres
  const mainStreet =
    metres == null || !Number.isFinite(metres)
      ? 'unknown'
      : metres <= arterialMetres
        ? 'yes'
        : 'no'
  let emptyParcel = 'not applicable',
    land = null
  if (!lease) {
    const o = e.occupancy,
      b = e.buildings
    const records = o.active + o.vacant + o.underConstruction
    // Potentially vacant land needs the absence of every mapped building
    // and of every survey record, active, vacant or under construction.
    // It is never confirmed: a building after 2015 that OpenStreetMap
    // lacks would look the same.
    if (records) land = o.active ? 'activeStorefronts' : 'surveyRecords'
    else if ((b.construction ?? 0) >= builtShare) land = 'constructionSite'
    else if ((b.anyCoverage ?? b.coverage ?? 0) >= builtShare)
      land = 'buildingsMapped'
    else if (!b.count && (b.anyCoverage ?? b.coverage ?? 0) <= bareShare)
      land = 'noMappedBuilding'
    else land = 'smallStructure'
    emptyParcel =
      land === 'noMappedBuilding'
        ? 'yes'
        : land === 'smallStructure'
          ? 'unknown'
          : 'no'
  }
  const mall = e.mall ? 'yes' : 'unknown'
  return {
    streetFront,
    shoppingCentre: mall,
    mainStreet,
    emptyParcel,
    // What kind of space it is, apart from whether it is free.
    type:
      mall === 'yes'
        ? 'shoppingCentre'
        : streetFront === 'yes'
          ? 'street'
          : lease
            ? streetFront === 'no'
              ? 'interior'
              : e.building
                ? 'building'
                : 'unknown'
            : streetFront === 'no'
              ? 'setBack'
              : 'unknown',
    // Whether it is free, as far as the survey and the map can say.
    occupancy: lease
      ? e.survey.incoming
        ? 'incomingTenant'
        : s.status === 'Vacant UC'
          ? 'underConstruction'
          : 'vacant'
      : land === 'noMappedBuilding'
        ? 'potentiallyVacant'
        : land === 'activeStorefronts'
          ? 'activeStorefronts'
          : land === 'surveyRecords'
            ? 'vacantStorefronts'
            : land === 'constructionSite'
              ? 'constructionSite'
              : land === 'buildingsMapped'
                ? 'builtNoStorefront'
                : 'unknown',
    ...(lease && {
      underConstruction: s.status === 'Vacant UC' ? 'yes' : 'no',
    }),
    ...(lease && e.survey.incoming && { incoming: e.survey.incoming }),
  }
}
export function rivalsAt(s, ctx) {
  return cached('rivals' + ctx.radius + ctx.rivalKey, s, () =>
    competitionAt(s, ctx.rivals, ctx.radius),
  )
}
export const measureIds = Object.keys(measures)
