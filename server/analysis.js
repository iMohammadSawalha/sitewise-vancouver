import { criteriaSchema, compileCriteria } from './criteria.js'
import { activityMeasure } from './activity.js'
import { trafficAt } from './traffic.js'
import { trafficActive, modes, periods } from '../shared/traffic.js'
import { registerSites, populationAt } from './catchments.js'
import { distanceRule, measurement } from './proximity.js'
import {
  measures as registry,
  families,
  inventory,
  archetypes,
  assumptionsFor,
  catalogNames,
} from './model.js'
import {
  measure,
  measureIds,
  competitorsFor,
  rivalsAt,
  premisesTraits,
} from './measures.js'
import { cellPolygon } from './grid.js'
import { shopIds } from './catchments.js'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { z } from 'zod'

const read = (path) =>
  JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
// The QGIS export (prepare.py) and the expanded universe (candidates.py).
const expansion = JSON.parse(
  gunzipSync(
    readFileSync(new URL('../data/candidates.json.gz', import.meta.url)),
  ),
)
export const ledger = expansion.ledger
const qgisSites = read('data/sites.json')
for (const s of qgisSites)
  if (s.mode === 'build') {
    s.tier = 'reviewed'
    s.classification = 'Commercial'
  } else s.status = 'Vacant'
export const sites = [...qgisSites, ...expansion.sites]
for (const s of sites) {
  s.evidence = expansion.premises[s.id] ?? null
  if (s.mode === 'lease') s.status ??= 'Vacant'
}
export const cells = expansion.cells
registerSites([...expansion.sites, ...cells])
// candidates.py estimates residents with shapely. The server's clipping of
// the same 128-sided buffer can round ±1 differently, so the server value is
// the one every search, inspection and audit uses.
for (const s of [...expansion.sites, ...cells])
  s.people = populationAt(s.id, 500)
const qgisCounts = read('public/data/counts.json')
export const counts = {
  ...qgisCounts,
  qgisLease: qgisCounts.lease,
  qgisBuild: qgisCounts.build,
  lease: sites.filter((s) => s.mode === 'lease').length,
  build: sites.filter((s) => s.mode === 'build').length,
  cells: cells.length,
  shoppingCentres: ledger.shoppingCentres,
  // Vacancies whose survey record already names an incoming business.
  incoming: sites.filter((s) => s.evidence?.survey?.incoming).length,
}
export const areas = read('public/data/areas.json')
  .features.map((f) => f.properties.name)
  .sort()
const { units, survey } = read('data/survey-units.json')
export const stores = new Map(
  read('public/data/businesses.json').map((r) => {
    const unit = units[r[0]]
    if (unit) r[5] = unit + ' – ' + r[5]
    return [r[0], r]
  }),
)
const pointCounts = new Map()
for (const s of sites) {
  const key = [s.mode, s.lat, s.lon].join()
  pointCounts.set(key, (pointCounts.get(key) ?? 0) + 1)
}
// Several parcels or storefronts can share one civic address. Each gets one
// qualifier from every record at that address, not from the page of results
// it appears in, so a name stays the same in rows, saved lists and chat.
export const twins = new Map()
{
  const groups = new Map()
  for (const s of sites) {
    const key = s.address?.trim().toLowerCase()
    if (key) groups.set(key, [...(groups.get(key) ?? []), s])
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    for (const mode of ['lease', 'build']) {
      const kin = group.filter((s) => s.mode === mode)
      const word = mode === 'build' ? 'parcel' : 'unit'
      // A lone storefront beside parcels is already told apart by its kind.
      if (kin.length < 2) continue
      const units = kin.map((s) => survey[s.id]?.[1])
      if (units.every(Boolean) && new Set(units).size === kin.length) {
        kin.forEach((s, i) =>
          twins.set(s.id, { key: 'Unit {id}', id: String(units[i]) }),
        )
        continue
      }
      const [a, b] = kin
      const dy = (a.lat - b.lat) * 111320
      const dx = (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180)
      // Compass names only for a pair whose points are clearly apart.
      if (kin.length === 2 && Math.hypot(dx, dy) >= 3) {
        const [first, second] =
          Math.abs(dy) >= Math.abs(dx)
            ? dy > 0
              ? ['North', 'South']
              : ['South', 'North']
            : dx > 0
              ? ['East', 'West']
              : ['West', 'East']
        twins.set(a.id, { key: `${first} ${word}` })
        twins.set(b.id, { key: `${second} ${word}` })
      } else
        for (const s of kin)
          twins.set(s.id, {
            key: mode === 'build' ? 'Parcel {id}' : 'Storefront ref. {id}',
            id: s.id.replace(/^[A-Z]/, ''),
          })
    }
  }
}
const siteIndex = new Map(sites.map((s) => [s.id, s]))
export const siteById = (id) => siteIndex.get(id)
// The name a person sees for a site: its civic address and, when another
// record shares that address, the qualifier that tells them apart. Built
// from the server's own records, never from text a browser sent.
export function siteName(id) {
  const s = siteIndex.get(id)
  if (!s) return null
  const q = twins.get(id)
  const address = pretty(s.address)
  return q ? address + ' · ' + q.key.replace('{id}', q.id) : address
}

// What the records say about the premises, what was measured and what is
// unknown. Each fact carries its status so owners and analysts can see the
// difference between a survey record, a geometry test and an inference.
function facts(s) {
  const e = s.evidence
  if (!e) return []
  const out = []
  const add = (id, status, values = {}, source) =>
    out.push({ id, status, ...values, ...(source && { source }) })
  if (s.mode === 'lease') {
    add(
      s.status === 'Vacant UC' ? 'surveyUnderConstruction' : 'surveyVacant',
      'verified',
      { year: e.survey.year, incoming: e.survey.incoming ?? undefined },
      'City storefront survey',
    )
    add('availability', 'unknown')
    if (e.survey.unit)
      add('unit', 'verified', { unit: e.survey.unit }, 'City storefront survey')
    else add('unitMissing', 'unknown')
    if (e.building) {
      add(
        'building',
        'measured',
        {
          sqm: e.building.sqm,
          buildingSource: e.building.source,
          use: e.building.use,
          levels: e.building.levels,
        },
        e.building.source,
      )
      if (e.building.others)
        add(
          'buildingTenants',
          'verified',
          {
            active: e.building.others.active,
            vacant:
              e.building.others.vacant + e.building.others.underConstruction,
          },
          'City storefront survey',
        )
    } else add('noBuilding', 'unknown')
    if (e.survey.incoming)
      add(
        'incomingTenant',
        'verified',
        { name: e.survey.incoming },
        'City storefront survey',
      )
    if (e.mall)
      add('shoppingCentre', 'measured', { name: e.mall.name }, 'OpenStreetMap')
    else add('shoppingCentreUnknown', 'unknown')
    const f = e.frontage
    add(
      f.value === 'streetLikely'
        ? 'frontageLikely'
        : f.value === 'interiorPossible'
          ? 'frontageInterior'
          : f.value === 'conflicting'
            ? 'frontageConflicting'
            : 'frontageUnknown',
      f.value === 'conflicting'
        ? 'conflicting'
        : f.value === 'unknown'
          ? 'unknown'
          : 'inferred',
      { confidence: f.confidence, reasons: f.reasons },
    )
    if (e.street.addressedMetres != null)
      add(
        'addressedStreet',
        'measured',
        {
          street: e.street.addressed,
          metres: Math.round(e.street.addressedMetres),
          roadClass: e.street.addressedClass,
        },
        'City public streets',
      )
    add('floorUnknown', 'unknown')
    add('unitAreaUnknown', 'unknown')
    if (e.survey.bia)
      add('bia', 'verified', { name: e.survey.bia }, 'City storefront survey')
  } else {
    add(
      'parcel',
      'verified',
      { sqm: Math.round(e.lot ?? s.lot ?? 0) },
      'City property parcels',
    )
    add(
      e.occupancy.active ? 'parcelOccupied' : 'parcelNoStorefront',
      'verified',
      {
        active: e.occupancy.active,
        vacant: e.occupancy.vacant + e.occupancy.underConstruction,
      },
      'City storefront survey',
    )
    add(
      'parcelBuildings',
      'measured',
      {
        coverage: e.buildings.coverage,
        anyCoverage: e.buildings.anyCoverage,
        count: e.buildings.count,
      },
      'City 2015 outlines and OpenStreetMap',
    )
    // Potentially vacant land is an inference from missing evidence, never
    // a confirmation that the parcel is bare.
    const land = premisesTraits(s)
    if (land.occupancy === 'potentiallyVacant')
      add('parcelPotentiallyVacant', 'inferred', { confidence: 'low' })
    else if (land.occupancy === 'constructionSite')
      add(
        'parcelConstruction',
        'measured',
        { share: e.buildings.construction },
        'OpenStreetMap',
      )
    else if (land.occupancy === 'builtNoStorefront')
      add('parcelBuiltNoStorefront', 'measured', {
        anyCoverage: e.buildings.anyCoverage,
      })
    else if (land.emptyParcel === 'unknown') add('parcelLandUnknown', 'unknown')
    add('ownershipUnknown', 'unknown')
    if (e.street.fronts)
      add(
        'parcelFronts',
        'measured',
        {
          street: e.street.addressed,
          metres: Math.round(e.street.addressedMetres),
          corner: e.street.corner,
        },
        'City public streets',
      )
    else
      add(
        'parcelSetBack',
        e.street.addressedMetres == null ? 'unknown' : 'measured',
        {
          street: e.street.addressed,
          metres:
            e.street.addressedMetres == null
              ? null
              : Math.round(e.street.addressedMetres),
        },
      )
    if (e.mall)
      add('shoppingCentre', 'measured', { name: e.mall.name }, 'OpenStreetMap')
    else add('shoppingCentreUnknown', 'unknown')
    add(
      'landUse',
      'verified',
      { classification: s.classification, tier: s.tier, zone: s.zone },
      'City zoning districts',
    )
  }
  if (Number.isFinite(e.street.arterialMetres))
    add(
      'mainRoad',
      'measured',
      {
        street: e.street.arterial,
        metres: Math.round(e.street.arterialMetres),
      },
      'City public streets',
    )
  else add('mainRoadUnknown', 'unknown')
  return out
}
export function premises(s) {
  const info = survey[s.id]
  const e = s.evidence
  if (s.mode === 'build')
    return e
      ? {
          kind: 'parcel',
          occupancy: e.occupancy,
          buildings: e.buildings,
          mall: e.mall,
          precinct: e.precinct,
          street: e.street,
          lot: e.lot,
          tier: s.tier,
          classification: s.classification,
          facts: facts(s),
        }
      : undefined
  if (!info) return undefined
  const [address, unit, occupants] = info
  return {
    kind: 'storefront',
    address,
    unit,
    year: 2026,
    status: s.status === 'Vacant UC' ? 'Vacant, under construction' : 'Vacant',
    availability: 'Unverified for rent or sale',
    sharedPoint: pointCounts.get([s.mode, s.lat, s.lon].join()),
    sameAddress: occupants.map(([fid, other]) => ({
      unit: other,
      name: stores.get(fid)[1],
      relation:
        !other || !unit
          ? 'unit unknown'
          : other === unit
            ? 'same unit conflict'
            : 'different unit',
    })),
    ...(e && {
      building: e.building,
      mall: e.mall,
      precinct: e.precinct,
      street: e.street,
      frontage: e.frontage,
      bia: e.survey.bia,
      incoming: e.survey.incoming,
      facts: facts(s),
    }),
  }
}
// The four legacy priorities and custom weights map to families.
export const factors = [
  'Residents',
  'Storefront activity',
  'Rapid transit',
  'Low competition',
]
const priorityFamily = {
  Residents: 'residents',
  'Storefront activity': 'activity',
  'Rapid transit': 'transit',
  'Low competition': 'competition',
}
const legacy = ['residents', 'storefronts', 'rapidTransit', 'competition']
// Columns correspond to the district schedules below. Use mappings are assumptions.
const uses = {
  food: ['Restaurant – Class 1', 'OOOC'],
  retail: ['Retail Store', 'OOOO'],
  grocery: [
    'Grocery or Drug Store (no liquor or small-scale pharmacy)',
    'OOOO',
  ],
  beauty: ['Barber Shop or Beauty Salon', 'OOOO'],
  wellness: ['Beauty and Wellness Centre', 'OOOO'],
  fitness: ['Fitness Centre', 'COCC'],
  arcade: ['Arcade', 'CCCC'],
  pool: ['Billiard Hall', 'CCCC'],
  bowling: ['Bowling Alley', 'COCC'],
  photo: ['Photofinishing or Photography Studio', 'OOOO'],
  laundry: ['Laundromat or Dry Cleaning Establishment', 'OOOO'],
  thrift: ['Secondhand Store', 'CCCC'],
  clinic: ['Health Care Office', 'COOC'],
}
const useType = {
  'Coffee shop': 'food',
  Supermarket: 'grocery',
  'Gaming café': 'arcade',
  'Clothing store': 'retail',
  'Bakery café': 'food',
  Restaurant: 'food',
  'Bubble tea shop': 'food',
  'Pizza shop': 'food',
  'Ice cream shop': 'food',
  'Convenience store': 'grocery',
  Bookstore: 'retail',
  Florist: 'retail',
  'Bike shop': 'retail',
  'Shoe store': 'retail',
  'Jewellery store': 'retail',
  'Pet supply store': 'retail',
  'Electronics store': 'retail',
  'Gift shop': 'retail',
  'Thrift store': 'thrift',
  'Hair salon': 'beauty',
  'Barber shop': 'beauty',
  'Nail salon': 'wellness',
  Gym: 'fitness',
  'Yoga studio': 'fitness',
  'Dental clinic': 'clinic',
  'Physiotherapy clinic': 'clinic',
  'Photo studio': 'photo',
  Laundromat: 'laundry',
  'Bowling alley': 'bowling',
  'Pool hall': 'pool',
}
export function profileFor(name, config = {}) {
  if (!name) return null
  const key =
    catalogNames.find((b) => b.toLowerCase() === name.toLowerCase()) ?? name
  const a = assumptionsFor(key, config)
  const type = useType[key] ?? 'custom'
  return {
    ...a,
    name: key,
    type,
    use: type === 'custom' ? 'Unreviewed business use' : uses[type][0],
    pattern: [...(a.competitors.terms ?? []), ...(a.competitors.brands ?? [])]
      .map((w) => RegExp.escape(w))
      .join('|'),
  }
}
export const catalog = catalogNames.map((name) => {
  const p = profileFor(name)
  return {
    name,
    type: p.type,
    use: p.use,
    weights: p.weights,
    customers: p.customers,
    pattern: p.pattern,
  }
})
export const districts = {
  'C-1': {
    section: '3.1',
    height: 9.2,
    fsr: 1.2,
    yard: 'Rear 10.7 m before lane adjustment. Front 3.7 m alongside an R front yard without a lane. Check side width and §2.2.6 local-serving conditions.',
  },
  'C-2': {
    section: '3.2',
    height: 13.8,
    fsr: 0.75,
    yard: 'Front 2.5 m, rear 1.5 m. Within 6.1 m of the ultimate rear line the height limit drops to 6.1 m. Check R adjacency, first-storey height and discretionary density.',
  },
  'C-2A': {
    section: '3.1',
    height: 23,
    fsr: 2.5,
    yard: 'Front 2.5 m, rear 1.5 m, side 1.8 m adjoining an R site without a lane. Confirm transit-area exceptions and frontage.',
  },
  'C-2C1': {
    section: '3.2',
    height: 10.7,
    fsr: 3,
    yard: 'Front 2.5 m, rear 1.5 m. Commercial unit frontage up to 15.3 m. Check side yards, angular plane and street-facing first-storey FSR ≥ 0.35.',
  },
}
export const city =
  'https://vancouver.ca/doing-business/types-of-businesses.aspx'
const zones = Object.keys(districts)
// A district outside the four reviewed schedules is never treated as a
// permission. The note says what kind of land-use evidence we have.
function districtNote(zone) {
  if (!zone || zone === 'Unmapped') return 'No zoning district at this point.'
  if (zone.startsWith('CD-1') || /^(DD|DEOD|FCCDD|FSD|CWD|BCPED)/.test(zone))
    return 'Comprehensive development: a site-specific by-law or plan sets the permitted uses.'
  if (/^HA-/.test(zone))
    return 'Historical area district: schedule not reviewed.'
  if (/^(I-|M-|IC-|MC-)/.test(zone))
    return 'Industrial district: retail and service uses are often limited. Schedule not reviewed.'
  if (/^(R|RT|RM|RS|RA|FM)/.test(zone))
    return 'Residential district: an existing storefront may be a non-conforming use. Schedule not reviewed.'
  if (/^(C-|FC-)/.test(zone))
    return 'Commercial district: schedule not reviewed.'
  return 'District schedule not reviewed.'
}
export function rule(business, zone) {
  const b = profileFor(business),
    i = zones.indexOf(zone)
  if (i < 0 || b.type === 'custom')
    return {
      ...(i >= 0 ? districts[zone] : {}),
      zone,
      status: 'Needs review',
      use: b.use,
      note:
        i >= 0
          ? 'Business use is not in the reviewed list.'
          : districtNote(zone),
      source:
        'https://vancouver.ca/home-property-development/zoning-and-land-use-policies-document-library.aspx',
    }
  const status = uses[b.type][1][i] === 'O' ? 'Outright use' : 'Conditional'
  return {
    zone,
    ...districts[zone],
    fsr: zone === 'C-2C1' && b.type === 'clinic' ? 1.2 : districts[zone].fsr,
    status,
    use: b.use,
    source:
      'https://bylaws.vancouver.ca/Zoning/zoning-by-law-district-schedule-' +
      zone.toLowerCase() +
      '.pdf',
  }
}
// How much the land-use evidence supports the business use. A screening
// level for ordering, never an approval: even an outright use needs a
// development and business licence review.
export const zoningLevels = {
  outright: 100,
  conditional: 60,
  reviewedDistrict: 45,
  existingStorefront: 45,
  unreviewedDistrict: 20,
  other: 10,
}
export function zoningConfidence(s, r) {
  const level =
    r.status === 'Outright use'
      ? 'outright'
      : r.status === 'Conditional'
        ? 'conditional'
        : zones.includes(s.zone)
          ? 'reviewedDistrict'
          : s.mode === 'lease' || s.tier === 'storefront'
            ? 'existingStorefront'
            : s.classification === 'Commercial' ||
                s.classification === 'Historical Area'
              ? 'unreviewedDistrict'
              : 'other'
  return { level, credit: zoningLevels[level] }
}
// The regulatory share of a suitability score: a quarter, with the
// commercial weights filling the other three quarters. Editable like any
// weight. Benchmarked in docs/BENCHMARK.md: at this share about half of the
// default shortlists sit in reviewed districts, against 2 of 198 without it.
export const zoningShare = 0.25
const text = z.string().trim().min(1).max(60)
const premisesChoice = z.enum(['any', 'prefer', 'require', 'avoid'])
export const premisesDefaults = {
  streetFront: 'any',
  shoppingCentre: 'any',
  mainStreet: 'any',
  emptyParcel: 'any',
  underConstruction: 'include',
  incoming: 'exclude',
  unknown: 'keep',
}
const premisesSchema = z
  .object({
    streetFront: premisesChoice
      .default('any')
      .describe(
        'Street-facing storefront, or a parcel fronting its addressed street.',
      ),
    shoppingCentre: premisesChoice
      .default('any')
      .describe(
        'Inside a mapped shopping centre or market. require keeps only mapped centres. Outside every mapped centre is unknown, so avoid keeps those sites with a warning, or drops them when unknown is exclude.',
      ),
    mainStreet: premisesChoice
      .default('any')
      .describe('Building or parcel within 25 m of an arterial centreline.'),
    emptyParcel: z
      .enum(['any', 'prefer', 'require'])
      .default('any')
      .describe(
        'Potentially vacant land: a parcel with no mapped building and no storefront survey record of any kind. Never confirmed bare. require keeps parcels only, so existing premises drop out.',
      ),
    underConstruction: z
      .enum(['include', 'exclude', 'only'])
      .default('include')
      .describe(
        'Survey vacancies recorded as under construction. only keeps those units, so parcels drop out.',
      ),
    incoming: z
      .enum(['exclude', 'include'])
      .default('exclude')
      .describe(
        'Vacancies whose survey record names an incoming business. Excluded by default because a tenant is already known.',
      ),
    unknown: z
      .enum(['keep', 'exclude'])
      .default('keep')
      .describe(
        'keep: a required trait with unknown evidence stays, marked unverified. exclude: drop it.',
      ),
  })
  .strict()
export const schema = {
  business: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe(
      'Use matching profile when available: ' +
        catalogNames.join(', ') +
        '. Any other business starts from the closest archetype with editable assumptions and unreviewed zoning.',
    ),
  tenure: z
    .enum(['rent', 'buy', 'either'])
    .nullable()
    .describe(
      'Existing premises intent only. No listing data. rent, buy or either.',
    ),
  mode: z
    .enum(['all', 'lease', 'build'])
    .describe('All site types unless the user specifies one.'),
  bounds: z
    .object({
      west: z.number().min(-180).max(180),
      east: z.number().min(-180).max(180),
      north: z.number().min(-90).max(90),
      south: z.number().min(-90).max(90),
    })
    .refine((b) => b.west < b.east && b.south < b.north)
    .nullable()
    .describe(
      'Restrict candidate points to WGS84 bounds supplied by the user or a requested viewport. Null clears.',
    ),
  area: z.enum(['All Vancouver', ...areas]),
  priority: z.enum(['Balanced', ...factors]),
  trafficMode: z
    .enum(modes)
    .describe(
      'Use Pedestrians for foot traffic and Vehicles for road traffic.',
    ),
  trafficPeriod: z
    .enum(periods)
    .describe(
      'Observed peak hour fully within 05–09, 12–16 or 16–24, local time.',
    ),
  trafficWeight: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe(
      'Percentage of total suitability for higher counts at the nearest measured junction in the radius. 0 disables.',
    ),
  minTraffic: z
    .number()
    .int()
    .min(0)
    .max(100000)
    .describe('Minimum movements during the selected peak hour, 0 disables.'),
  orderBy: z
    .enum(['Suitability', 'Farthest from competitors', 'Highest traffic'])
    .describe(
      'Farthest from competitors maximizes straight-line distance to the nearest mapped rival, including those outside the buffer. Suitability uses weighted scores.',
    ),
  radius: z
    .number()
    .int()
    .min(1)
    .max(50000)
    .describe(
      'Analysis buffer radius in metres. Recalculate residents, shops and competitors within this distance of EACH site. Default 500.',
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(30)
    .describe('Number of distinct ranked locations to display. Default 6.'),
  minResidents: z
    .number()
    .int()
    .min(0)
    .describe('Minimum estimated residents in the buffer, 0 disables.'),
  minShops: z
    .number()
    .int()
    .min(0)
    .describe('Minimum active storefronts in the buffer, 0 disables.'),
  maxRivals: z
    .number()
    .int()
    .min(0)
    .nullable()
    .describe('Maximum possible competitors in the buffer, null disables.'),
  customWeights: z
    .array(z.number().min(0).max(100))
    .length(4)
    .refine((v) => v.some((n) => n > 0))
    .nullable()
    .describe(
      'Legacy: four relative weights for residents, storefront activity, rapid transit and low competition. Replaces the profile weights. Prefer weights.',
    ),
  weights: z
    .array(
      z
        .object({
          measure: z.enum(Object.keys(registry)),
          weight: z.number().min(0).max(100),
        })
        .strict(),
    )
    .max(30)
    .nullable()
    .describe(
      'Edit the business profile: set a measurement weight, 0 removes it. Listed measures change, others keep the profile value. Null restores the profile.',
    ),
  competitors: z
    .object({
      terms: z.array(text).max(30).optional(),
      exclude: z.array(text).max(30).optional(),
      osm: z.array(text).max(20).optional(),
      categories: z
        .array(
          z.enum([
            'Food & Beverage',
            'Comparison Goods',
            'Convenience Goods',
            'Service Commercial',
            'Entertainment and Leisure',
            'Automotive Goods & Services',
          ]),
        )
        .max(6)
        .optional(),
    })
    .strict()
    .nullable()
    .describe(
      'Who counts as a competitor: whole words in storefront names, words to exclude, OpenStreetMap categories and survey categories. Null restores the profile.',
    ),
  complements: z
    .array(text)
    .max(20)
    .nullable()
    .describe(
      'OpenStreetMap categories that help this business. Null restores the profile.',
    ),
  archetype: z
    .enum(Object.keys(archetypes))
    .nullable()
    .describe(
      'Starting assumptions for a business without a built-in profile.',
    ),
  premises: premisesSchema.describe(
    'Premises requirements and preferences. Evidence is inferred from geometry and can be unknown.',
  ),
  zoning: z.enum(['All districts', 'Reviewed only', 'Outright only']),
  confirmedFirst: z
    .boolean()
    .describe(
      'Suitability order lists sites whose requirements are met or inferred before sites where a requirement is unknown, such as a floor area the data cannot check. false orders all by score. Explicit sorts ignore it.',
    ),
  maxTransit: z
    .number()
    .int()
    .min(0)
    .max(10000)
    .describe('Maximum metres from rapid transit. 0 disables.'),
  minSchool: z
    .number()
    .int()
    .min(0)
    .max(5000)
    .describe('User-selected school separation in metres. 0 disables.'),
  floor: z
    .number()
    .min(1)
    .max(100000)
    .nullable()
    .describe(
      'Total floor area m². Checked against parcel area × FSR for construction in reviewed districts. Unit sizes of existing premises are unknown, so they stay unverified.',
    ),
  height: z
    .number()
    .min(1)
    .max(200)
    .nullable()
    .describe('Proposed building height in metres for construction'),
  criteria: criteriaSchema,
  preferenceShare: z
    .number()
    .min(0)
    .max(100)
    .describe(
      'Share of ordering from distance and metric preferences. 100 for pure preference ordering. Default 75.',
    ),
  distinct: z
    .enum(['premises', 'point', 'address', 'neighbourhood', 'street'])
    .describe(
      'Show only the best site per group. premises groups units in one building and parcels sharing an address.',
    ),
  diversity: z
    .enum(['auto', 'off', 'neighbourhood'])
    .describe(
      'auto spreads a suitability shortlist, at most a third per neighbourhood. off keeps the raw order. Explicit sorting is never spread unless neighbourhood is set.',
    ),
  opportunityAreas: z
    .number()
    .int()
    .min(0)
    .max(20)
    .describe(
      'Number of 250 m opportunity areas to suggest beyond listed premises. 0 disables.',
    ),
  offset: z
    .number()
    .int()
    .min(0)
    .max(sites.length)
    .describe(
      'Skip this many ranked matches after grouping and spacing. Use for the next page.',
    ),
  distances: z
    .array(distanceRule)
    .max(24)
    .describe(
      'Use near/far without metres to rank by the nearest mapped feature. Use within/at least with explicit metres to filter. Preserve existing rules unless changed. Empty clears all.',
    ),
  separation: z
    .number()
    .min(0)
    .max(5000)
    .describe('Minimum spacing of shortlisted points in metres'),
}
export const defaults = {
  business: null,
  tenure: null,
  mode: 'all',
  area: 'All Vancouver',
  bounds: null,
  priority: 'Balanced',
  orderBy: 'Suitability',
  trafficMode: 'Pedestrians',
  trafficPeriod: 'Morning',
  trafficWeight: 0,
  minTraffic: 0,
  radius: 500,
  limit: 6,
  minResidents: 0,
  minShops: 0,
  maxRivals: null,
  customWeights: null,
  weights: null,
  competitors: null,
  complements: null,
  archetype: null,
  premises: premisesDefaults,
  zoning: 'All districts',
  confirmedFirst: true,
  maxTransit: 0,
  minSchool: 0,
  floor: null,
  height: null,
  separation: 0,
  distances: [],
  criteria: [],
  preferenceShare: 75,
  distinct: 'premises',
  diversity: 'auto',
  opportunityAreas: 3,
  offset: 0,
}
const pretty = (s) =>
  s
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bAv\b/g, 'Ave')
    .replace(/\bBc\b/g, 'BC')
    .replace(/\b(Se|Sw|Ne|Nw)\b/g, (d) => d.toUpperCase())
    // A joining word between two unit numbers stays lower case.
    .replace(/(\d\s+)And(\s+\d)/g, '$1and$2')

// Survey storefront IDs that count as competitors (OSM-only places are
// returned by competitorsFor and are not storefront records).
export function rivalsFor(b) {
  return competitorsFor(b.competitors).survey
}
function contextFor(config, b) {
  const set = competitorsFor(b.competitors)
  const rules = new Map()
  const ruleOf = (zone) => {
    if (!rules.has(zone)) rules.set(zone, rule(b.name, zone))
    return rules.get(zone)
  }
  return {
    radius: config.radius ?? defaults.radius,
    trafficPeriod: config.trafficPeriod ?? defaults.trafficPeriod,
    rivals: set,
    rivalKey: JSON.stringify(b.competitors),
    complements: b.complements ?? [],
    ruleOf,
    zoning: (s) =>
      s.mode === 'area' ? null : zoningConfidence(s, ruleOf(s.zone)).credit,
  }
}
// The weights used by one search, with where each came from.
export function weightsFor(b, config) {
  let w = { ...b.weights }
  const origin = {}
  for (const k of Object.keys(w))
    origin[k] = b.builtIn ? 'profile' : 'archetype'
  if (config.customWeights) {
    w = {}
    config.customWeights.forEach((n, i) => {
      if (n > 0) {
        w[legacy[i]] = n
        origin[legacy[i]] = 'custom'
      }
    })
  } else if (priorityFamily[config.priority]) {
    const family = priorityFamily[config.priority]
    const members = Object.keys(w).filter((k) => registry[k].family === family)
    if (!members.length) {
      const k = legacy[factors.indexOf(config.priority)]
      w[k] = 20
      members.push(k)
    }
    for (const k of members) {
      w[k] *= 3
      origin[k] = 'priority'
    }
  }
  // A premises preference strengthens the profile: it doubles a weight the
  // profile already gives, or adds 10 when the profile gives none.
  const p = { ...premisesDefaults, ...config.premises }
  for (const [trait, k] of [
    ['streetFront', 'streetFront'],
    ['shoppingCentre', 'shoppingCentre'],
    ['mainStreet', 'mainRoad'],
    ['emptyParcel', 'emptyParcel'],
  ])
    if (p[trait] === 'prefer') {
      w[k] = w[k] > 0 ? w[k] * 2 : 10
      origin[k] = 'premises'
    }
  // A measured traffic share replaces the profile's own footfall measure.
  if (config.trafficWeight > 0 && w.pedestrians) {
    delete w.pedestrians
    origin.pedestrians = 'replaced by traffic share'
  }
  // Zoning confidence is a regulatory consideration, kept apart from the
  // commercial weights and sized against their total.
  // Legacy custom weights replace the whole weighting, so they are left as
  // given.
  const commercial = Object.values(w).reduce((t, n) => t + n, 0)
  if (commercial > 0 && !config.customWeights) {
    w.zoningConfidence =
      Math.round(((zoningShare * commercial) / (1 - zoningShare)) * 100) / 100
    origin.zoningConfidence = 'regulatory'
  }
  if (config.weights)
    for (const { measure: k, weight } of config.weights) {
      if (weight > 0) w[k] = weight
      else delete w[k]
      origin[k] = weight > 0 ? 'edited' : 'removed'
    }
  return { weights: w, origin }
}

// Midrank percentiles with the Hazen plotting position, (rank − ½) ÷ n:
// equal values get equal credit, and a small pool cannot hand out 0 and
// 100 for a trivial difference. With two sites they earn 25 and 75; with
// thousands the range approaches 0 to 100.
function percentiles(values, better) {
  const idx = []
  values.forEach((v, i) => v != null && Number.isFinite(v) && idx.push(i))
  idx.sort((a, b) => values[a] - values[b])
  const out = new Array(values.length).fill(null)
  const n = idx.length
  for (let i = 0, j; i < n; i = j) {
    j = i + 1
    while (j < n && values[idx[j]] === values[idx[i]]) j++
    const p = (100 * (i + j)) / (2 * n)
    for (let k = i; k < j; k++) out[idx[k]] = better === 'less' ? 100 - p : p
  }
  return out
}
// Evidence and screening levels earn fixed credit: a likely street front 100,
// an interior unit 0, whatever the rest of the pool looks like.
function credits(id, values) {
  const m = registry[id]
  if (m?.scale !== 'absolute') return percentiles(values, m?.better ?? 'more')
  return values.map((v) =>
    v == null || !Number.isFinite(v)
      ? null
      : m.unit === 'evidence'
        ? 100 * v
        : v,
  )
}
// A missing observation earns the lower-quartile credit, never full credit.
export const missingCredit = 25
function scorePool(pool, weights, ctx, notApplicable = () => false) {
  const ids = Object.keys(weights).filter((k) => weights[k] > 0)
  const raw = ids.map((id) => pool.map((c) => measure(id, c.s, ctx)))
  const pct = ids.map((id, f) => credits(id, raw[f]))
  for (const [i, c] of pool.entries()) {
    let total = 0,
      sum = 0,
      observed = 0
    c.factors = ids.map((id, f) => {
      const na = notApplicable(id, c.s)
      const value = raw[f][i]
      const p = pct[f][i]
      const weight = na ? 0 : weights[id]
      total += weight
      const credit = p ?? missingCredit
      sum += weight * credit
      if (p != null) observed += weight
      return { id, value, percentile: p, weight, na }
    })
    for (const f of c.factors) {
      f.share = total ? (100 * f.weight) / total : 0
      f.points = total
        ? (f.weight * (f.percentile ?? missingCredit)) / total
        : 0
    }
    c.exact = total ? sum / total : 0
    c.coverage = total ? observed / total : 0
  }
  return { ids, pct }
}
// Pairs of weighted measurements that rank the pool almost identically.
function overlaps(ids, pct, weights) {
  const out = []
  const ranks = pct.map((p) => p.map((v) => v ?? 50))
  for (let a = 0; a < ids.length; a++)
    for (let b = a + 1; b < ids.length; b++) {
      const x = ranks[a],
        y = ranks[b]
      const n = x.length
      if (n < 5) continue
      let mx = 0,
        my = 0
      for (let i = 0; i < n; i++) {
        mx += x[i]
        my += y[i]
      }
      mx /= n
      my /= n
      let sxy = 0,
        sxx = 0,
        syy = 0
      for (let i = 0; i < n; i++) {
        sxy += (x[i] - mx) * (y[i] - my)
        sxx += (x[i] - mx) ** 2
        syy += (y[i] - my) ** 2
      }
      const rho = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0
      if (Math.abs(rho) >= 0.8)
        out.push({
          measures: [ids[a], ids[b]],
          rho: Math.round(rho * 100) / 100,
          weight: weights[ids[a]] + weights[ids[b]],
        })
    }
  return out
}
// Seeded so that a replay of the same settings reports the same result.
function random(seed) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}
function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
// Perturb every weight by a log-normal factor and re-rank the strongest
// part of the pool. Reports how often each shortlisted site stays on the
// shortlist and which measurement moves the shortlist most when removed.
function sensitivity(eligible, shown, weights, key, combine) {
  const ids = Object.keys(weights).filter((k) => weights[k] > 0)
  if (!ids.length || !shown.length) return null
  const draws = 200,
    spread = 0.35
  const rng = random(hash(key))
  const normal = () => {
    const u = Math.max(rng(), 1e-12),
      v = rng()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }
  // Percentile credit per factor in a flat array for speed.
  const F = ids.length,
    N = eligible.length
  const credit = new Float64Array(N * F)
  const na = new Uint8Array(N * F)
  eligible.forEach((c, i) => {
    for (let f = 0; f < F; f++) {
      const x = c.factors.find((q) => q.id === ids[f])
      credit[i * F + f] = x?.percentile ?? missingCredit
      na[i * F + f] = !x || x.na ? 1 : 0
    }
  })
  const score = (i, w) => {
    let total = 0,
      sum = 0
    for (let f = 0; f < F; f++) {
      if (na[i * F + f]) continue
      total += w[f]
      sum += w[f] * credit[i * F + f]
    }
    return combine(eligible[i], total ? sum / total : 0)
  }
  const where = shown.map((c) => eligible.indexOf(c))
  const keep = shown.map((c) => Math.max(shown.length, 2 * c.result.rank))
  const stay = shown.map(() => 0)
  const ranks = shown.map(() => [])
  const values = new Float64Array(N)
  for (let d = 0; d < draws; d++) {
    const w = ids.map((k) => weights[k] * Math.exp(spread * normal()))
    for (let i = 0; i < N; i++) values[i] = score(i, w)
    where.forEach((i, k) => {
      let rank = 1
      for (let j = 0; j < N; j++) if (values[j] > values[i]) rank++
      ranks[k].push(rank)
      if (rank <= keep[k]) stay[k]++
    })
  }
  // The unperturbed weights must reproduce the ranking's own order, ties
  // aside. A mismatch would mean the check tests a different ranking.
  {
    const w = ids.map((k) => weights[k])
    for (let i = 0; i < N; i++) values[i] = score(i, w)
  }
  const consistent = where.every((i, k) => {
    let above = 0,
      level = 0
    for (let j = 0; j < N; j++)
      if (values[j] > values[i] + 1e-9) above++
      else if (values[j] >= values[i] - 1e-9) level++
    const rank = shown[k].result.rank
    return above < rank && rank <= above + level
  })
  const base = new Set(where)
  const dropOne = ids
    .map((k, f) => {
      const w = ids.map((q, g) => (g === f ? 0 : weights[q]))
      for (let i = 0; i < N; i++) values[i] = score(i, w)
      const order = [...values.keys()]
        .sort((a, b) => values[b] - values[a])
        .slice(0, Math.max(where.length, 6))
      const top = new Set(
        [...values.keys()]
          .sort((a, b) => values[b] - values[a])
          .slice(0, shown.length * 10),
      )
      return {
        measure: k,
        kept: where.filter((i) => top.has(i)).length,
        topChanged: order.filter((i) => !base.has(i)).length,
      }
    })
    .sort((a, b) => a.kept - b.kept)
  return {
    draws,
    spread,
    method:
      'Each weight × exp(0.35 × N(0,1)) over ' +
      draws +
      ' seeded draws. A site is stable in a draw when it stays within twice its rank (at least the shortlist size) among all ' +
      N +
      ' eligible sites.',
    sites: Object.fromEntries(
      shown.map((c, k) => {
        const r = ranks[k].sort((a, b) => a - b)
        return [
          c.s.id,
          {
            stable: Math.round((100 * stay[k]) / draws),
            within: keep[k],
            low: r[Math.floor(0.05 * (r.length - 1))],
            high: r[Math.floor(0.95 * (r.length - 1))],
          },
        ]
      }),
    ),
    consistent,
    dropOne,
  }
}

// Single-site measurements for a buffer, without ranking against others.
export function score(site, b, config = {}) {
  const ctx = contextFor({ ...defaults, ...config }, b)
  const rivals = rivalsAt(site, ctx)
  const flow = trafficAt(site, { ...defaults, ...config })
  return {
    id: site.id,
    mode: site.mode,
    address: site.address ? pretty(site.address) : null,
    area: site.area,
    radius: ctx.radius,
    people: measure('residents', site, ctx),
    shops: measure('storefronts', site, ctx),
    competition: rivals.count,
    competitorPressure: Math.round(rivals.pressure * 100) / 100,
    transit: site.transit,
    flow,
  }
}

function describeResult(s, c, b, config, ctx, activity) {
  const rivals = rivalsAt(s, ctx)
  const nearest = rivals.nearest
  const point = ctx.rivals.byId
  const nearby = measure('storefronts', s, ctx)
  const flow = trafficAt(s, config)
  const regulation = ctx.ruleOf ? ctx.ruleOf(s.zone) : rule(b.name, s.zone)
  const examples = rivals.ids.slice(0, 6).map((id) => point.get(id)?.name)
  return {
    id: s.id,
    address: pretty(s.address),
    mode: s.mode,
    zone: s.zone,
    area: s.area,
    tier: s.tier,
    classification: s.classification,
    status: s.status,
    lot: s.lot,
    x: s.x,
    y: s.y,
    lon: s.lon,
    lat: s.lat,
    station: s.station,
    transit: s.transit,
    school: s.school,
    schoolName: s.schoolName,
    traffic: s.traffic,
    trafficUrl: s.trafficUrl,
    trafficDistance: s.trafficDistance,
    people: measure('residents', s, ctx),
    radius: ctx.radius,
    ...(twins.has(s.id) && { twin: twins.get(s.id) }),
    premises: premises(s),
    traits: premisesTraits(s),
    rule: regulation,
    zoning: zoningConfidence(s, regulation),
    flow,
    ...(activity && { activity: activity(s, nearbyIds(s, ctx)) }),
    shops: nearby,
    competition: rivals.count,
    competitorPressure: Math.round(rivals.pressure * 100) / 100,
    nearestRival: nearest ? (point.get(nearest.id)?.name ?? null) : null,
    nearestRivalMetres: nearest ? Math.round(nearest.metres) : null,
    nearestRivalSource: nearest ? point.get(nearest.id)?.source : null,
    examples,
  }
}
const nearbyIds = (s, ctx) => shopIds(s, ctx.radius)

function attachScore(result, c) {
  result.exactScore = c.exact
  result.score = Math.round(c.exact)
  result.coverage = Math.round(c.coverage * 100)
  result.factors = c.factors.map((f) => ({
    id: f.id,
    family: registry[f.id]?.family ?? 'footfall',
    value: f.value == null ? null : Math.round(f.value * 100) / 100,
    percentile:
      f.percentile == null ? null : Math.round(f.percentile * 10) / 10,
    weight: Math.round(f.share * 10) / 10,
    points: Math.round(f.points * 100) / 100,
    ...(f.na && { na: true }),
  }))
  // The legacy four-number view used by older clients and exports.
  result.components = legacy.map((id) =>
    Math.round(c.factors.find((f) => f.id === id)?.percentile ?? 0),
  )
  result.weights = legacy.map(
    (id) =>
      Math.round((c.factors.find((f) => f.id === id)?.share ?? 0) * 10) / 10,
  )
  // Measured traffic stays the fifth legacy entry, as before.
  const traffic = c.factors.find((f) => f.id === 'traffic')
  if (traffic) {
    result.components.push(Math.round(traffic.percentile ?? 0))
    result.weights.push(Math.round(traffic.share * 10) / 10)
  }
  const strong = [...c.factors]
    .filter((f) => !f.na && f.percentile != null && f.share >= 8)
    .sort((a, b) => b.percentile * b.share - a.percentile * a.share)
  const weak = [...c.factors]
    .filter((f) => !f.na && f.share >= 8)
    .sort((a, b) => (a.percentile ?? -1) - (b.percentile ?? -1))
  result.tradeoffs = {
    strengths: strong.slice(0, 2).map((f) => f.id),
    weaknesses: weak
      .filter((f) => f.percentile == null || f.percentile < 50)
      .slice(0, 2)
      .map((f) => f.id),
    missing: c.factors
      .filter((f) => !f.na && f.percentile == null)
      .map((f) => f.id),
  }
}
function evidenceLevel(result) {
  // Strong evidence needs full measurement coverage, a reviewed district and
  // no unverified requirement. Missing measures or inferences lower it.
  const unknowns = result.unverified?.length ?? 0
  if (
    result.coverage >= 90 &&
    result.rule.status !== 'Needs review' &&
    !unknowns
  )
    return 'strong'
  if (result.coverage >= 70 && unknowns <= 1) return 'moderate'
  return 'limited'
}

// Score the 250 m cells with the same measurements. Cells are areas to
// investigate, never premises, and carry no zoning or availability claim.
// Every rule that can be measured from a cell centre applies as it does to
// premises. A hard rule that cannot be measured for an area, such as a
// zoning district or a required street front, suppresses the suggestions
// instead of silently ignoring the rule.
const cellMetrics = new Set([
  'activity',
  'people',
  'shops',
  'competition',
  'transit',
  'school',
  'traffic',
  'count',
  'area',
])
export function areaLimits(config) {
  const suppressed = [],
    unmeasured = []
  if (config.zoning !== 'All districts') suppressed.push('zoning')
  for (const c of config.criteria ?? []) {
    if (cellMetrics.has(c.metric)) continue
    const hard = c.values || c.min != null || c.max != null
    ;(hard ? suppressed : unmeasured).push('criteria:' + c.metric)
  }
  const p = { ...premisesDefaults, ...config.premises }
  for (const trait of ['streetFront', 'shoppingCentre', 'mainStreet'])
    if (p[trait] === 'require' || p[trait] === 'avoid')
      suppressed.push('premises:' + trait)
    else if (p[trait] === 'prefer') unmeasured.push('premises:' + trait)
  if (p.emptyParcel === 'require') suppressed.push('premises:emptyParcel')
  else if (p.emptyParcel === 'prefer') unmeasured.push('premises:emptyParcel')
  if (p.underConstruction === 'only')
    suppressed.push('premises:underConstruction')
  if (config.floor != null) unmeasured.push('floor')
  if (config.height != null) unmeasured.push('height')
  return { suppressed, unmeasured: [...new Set(unmeasured)] }
}
function discoverAreas(config, b, weights, ctx, rows, rules) {
  const n = config.opportunityAreas ?? 0
  if (!n) return null
  const { checks, criteria, activity } = rules
  const limits = areaLimits(config)
  const base = {
    cellMetres: ledger.grid.cellMetres,
    cells: ledger.grid.cells,
    note: 'Areas to investigate, scored with the same measurements at the cell centre. Not premises, listings or zoning approvals.',
    ...limits,
  }
  if (limits.suppressed.length)
    return { ...base, evaluated: 0, excluded: {}, results: [] }
  const excluded = {
    area: 0,
    landUse: 0,
    transit: 0,
    school: 0,
    proximity: 0,
    criteria: 0,
    thresholds: 0,
    traffic: 0,
  }
  const pool = []
  for (const s of cells) {
    if (
      (config.area !== 'All Vancouver' && config.area !== s.area) ||
      (config.bounds &&
        (s.lon < config.bounds.west ||
          s.lon > config.bounds.east ||
          s.lat < config.bounds.south ||
          s.lat > config.bounds.north))
    ) {
      excluded.area++
      continue
    }
    const open =
      (s.landUse.Commercial ?? 0) + (s.landUse['Historical Area'] ?? 0)
    const records =
      s.survey.active + s.survey.vacant + s.survey.underConstruction
    if (open < 0.05 && !records && !s.parcels) {
      excluded.landUse++
      continue
    }
    if (config.maxTransit && s.transit > config.maxTransit) {
      excluded.transit++
      continue
    }
    if (s.school < config.minSchool) {
      excluded.school++
      continue
    }
    const proximity = []
    let far = false
    for (const { rule, measure } of checks) {
      const hit = measure(s)
      if (
        rule.metres != null &&
        (rule.relation === 'within'
          ? hit.metres > rule.metres
          : hit.metres < rule.metres)
      ) {
        far = true
        break
      }
      proximity.push({ metres: hit.metres })
    }
    if (far) {
      excluded.proximity++
      continue
    }
    const result = {
      id: s.id,
      mode: 'area',
      address: s.address,
      area: s.area,
      x: s.x,
      y: s.y,
      lon: s.lon,
      lat: s.lat,
      transit: s.transit,
      school: s.school,
      people: measure('residents', s, ctx),
      shops: measure('storefronts', s, ctx),
      competition: rivalsAt(s, ctx).count,
      flow: trafficAt(s, config),
      rule: {},
      ...(activity && { activity: activity(s, nearbyIds(s, ctx)) }),
    }
    // Score thresholds compare premises in their own pool and never reach
    // here: areaLimits suppresses them.
    if (criteria.some((test) => !test(result))) {
      excluded.criteria++
      continue
    }
    if (
      result.people < config.minResidents ||
      result.shops < config.minShops ||
      (config.maxRivals != null && result.competition > config.maxRivals)
    ) {
      excluded.thresholds++
      continue
    }
    if (
      (trafficActive(config) && !result.flow) ||
      (config.minTraffic > 0 && result.flow.value < config.minTraffic)
    ) {
      excluded.traffic++
      continue
    }
    pool.push({ s, result, proximity, preference: 0 })
  }
  // Premises evidence and zoning confidence describe a site, not an area.
  const notApplicable = (id) =>
    ['premises', 'regulatory'].includes(registry[id].family)
  scorePool(pool, weights, ctx, notApplicable)
  const t = config.trafficWeight > 0 ? config.trafficWeight / 100 : 0
  if (t) {
    const tp = percentiles(
      pool.map((c) => c.result.flow?.value ?? null),
      'more',
    )
    pool.forEach((c, i) => {
      for (const f of c.factors) {
        f.share *= 1 - t
        f.points *= 1 - t
      }
      c.factors.push({
        id: 'traffic',
        value: c.result.flow?.value ?? null,
        percentile: tp[i],
        weight: config.trafficWeight,
        share: config.trafficWeight,
        points: t * (tp[i] ?? missingCredit),
      })
      c.exact = c.exact * (1 - t) + t * (tp[i] ?? missingCredit)
    })
  }
  // Soft preferences reorder areas exactly as they reorder premises.
  const preferences = []
  config.distances.forEach((rule, index) => {
    if (rule.metres == null)
      preferences.push({
        distance: (c) => c.proximity[index].metres,
        weight: rule.weight ?? (rule.secondary ? 0.5 : 1),
        far: rule.relation === 'far',
      })
  })
  config.criteria.forEach((c, index) => {
    if (!c.values && c.prefer && cellMetrics.has(c.metric))
      preferences.push({
        distance: (row) =>
          row.result.measures.find((m) => m.index === index).value,
        weight: c.weight ?? 1,
        far: c.prefer === 'more',
      })
  })
  const share = config.preferenceShare ?? 75
  if (preferences.length) preferenceRanks(pool, preferences, false)
  const order = (c) =>
    preferences.length
      ? share * c.preference + (1 - share / 100) * c.exact
      : c.exact
  pool.sort(
    (a, b) =>
      order(b) - order(a) ||
      b.coverage - a.coverage ||
      a.s.id.localeCompare(b.s.id),
  )
  const chosen = []
  for (const c of pool) {
    if (chosen.length >= n) break
    if (chosen.some((o) => Math.hypot(o.s.x - c.s.x, o.s.y - c.s.y) < 750))
      continue
    chosen.push(c)
  }
  if (rows)
    rows.push(
      ...pool.slice(0, 200).map((c, i) => ({
        id: c.s.id,
        address: 'Grid cell ' + c.s.id.slice(1),
        area: c.s.area,
        x: c.s.x,
        y: c.s.y,
        reason: chosen.includes(c) ? 'suggested' : 'ranked',
        rank: i + 1,
        score: c.exact,
      })),
    )
  return {
    ...base,
    evaluated: pool.length,
    excluded,
    results: chosen.map((c, i) => {
      const s = c.s
      const result = {
        id: s.id,
        rank: pool.indexOf(c) + 1,
        position: i + 1,
        mode: 'area',
        address: s.address,
        area: s.area,
        x: s.x,
        y: s.y,
        lon: s.lon,
        lat: s.lat,
        landUse: s.landUse,
        landSqm: s.landSqm,
        survey: s.survey,
        parcels: s.parcels,
        premisesCount: s.premises,
        people: measure('residents', s, ctx),
        shops: measure('storefronts', s, ctx),
        competition: rivalsAt(s, ctx).count,
        transit: s.transit,
        radius: ctx.radius,
        // The exact 250 m square in WGS84, for both maps.
        polygon: cellPolygon(s.id, ledger.grid.cellMetres),
        ...(c.result.flow && { flow: c.result.flow }),
        ...(preferences.length && {
          matchScore: Math.round(order(c) * 100) / 100,
        }),
      }
      attachScore(result, c)
      return result
    }),
  }
}

// A replay collects one terminal decision per site without putting thousands
// of records into the chat context or localStorage.
export function auditSearch(config) {
  const rows = []
  const analysis = analyze(config, rows)
  const b = profileFor(config.business, config)
  return {
    analysis,
    rows,
    counts,
    ledger,
    areaRows: analysis.areaRows ?? [],
    pattern: b.pattern,
    baseWeights: b.weights,
    measures: registry,
    missingCredit,
  }
}
const recent = new Map()
// The same settings always give the same calculation. Chat, MCP, map,
// inspector, comparisons and audit all read it from here.
export function analyze(config, rows) {
  config = {
    ...defaults,
    ...config,
    premises: { ...premisesDefaults, ...config.premises },
  }
  // An empty edit list restores the profile, as null does.
  if (Array.isArray(config.weights) && !config.weights.length)
    config.weights = null
  const key = JSON.stringify(config)
  if (!rows && recent.has(key)) return recent.get(key)
  const result = run(config, rows)
  if (!rows) {
    recent.set(key, result)
    if (recent.size > 12) recent.delete(recent.keys().next().value)
  }
  return result
}
function run(config, rows) {
  const started = performance.now()
  const b = profileFor(config.business, config)
  const ctx = contextFor(config, b)
  const { weights, origin } = weightsFor(b, config)
  const p = config.premises
  const excluded = {
    area: 0,
    zoning: 0,
    premises: 0,
    height: 0,
    floor: 0,
    transit: 0,
    school: 0,
    proximity: 0,
    criteria: 0,
    residents: 0,
    storefronts: 0,
    rivals: 0,
    trafficMissing: 0,
    trafficMinimum: 0,
  }
  const checks = config.distances.map((rule) => ({
    rule,
    measure: measurement(rule, stores, b),
  }))
  const preferences = config.distances.flatMap((rule, index) =>
    rule.metres == null
      ? [
          {
            distance: (c) => c.result.proximity[index].metres,
            weight: rule.weight ?? (rule.secondary ? 0.5 : 1),
            far: rule.relation === 'far',
          },
        ]
      : [],
  )
  const activity = config.criteria?.some((r) => r.metric === 'activity')
    ? activityMeasure(config, stores, b)
    : null
  const criteria = compileCriteria(config, stores, b, sites)
  config.criteria?.forEach((c, index) => {
    if (!c.values && c.prefer)
      preferences.push({
        distance: (row) =>
          row.result.measures.find((m) => m.index === index).value,
        weight: c.weight ?? 1,
        far: c.prefer === 'more',
      })
  })
  // A score threshold depends on the ranked pool, so it is tested after
  // scoring. Every other criterion is a filter before scoring.
  const deferred = new Set(
    (config.criteria ?? []).flatMap((c, i) =>
      c.metric === 'score' ? [i] : [],
    ),
  )
  const share = config.preferenceShare ?? 75
  function record(s, reason, detail) {
    const row = {
      id: s.id,
      address: pretty(s.address),
      ...(twins.has(s.id) && { twin: twins.get(s.id) }),
      zone: s.zone,
      area: s.area,
      mode: s.mode,
      x: s.x,
      y: s.y,
      reason,
      ...detail,
    }
    rows.push(row)
    return row
  }
  function reject(s, reason, value, index, feature) {
    excluded[reason]++
    if (rows) record(s, reason, { value, index, feature })
  }
  const eligible = []
  let considered = 0
  for (const s of sites) {
    if (config.mode !== 'all' && s.mode !== config.mode) continue
    considered++
    const r = ctx.ruleOf(s.zone)
    const unverified = []
    if (
      (config.area !== 'All Vancouver' && config.area !== s.area) ||
      (config.bounds &&
        (s.lon < config.bounds.west ||
          s.lon > config.bounds.east ||
          s.lat < config.bounds.south ||
          s.lat > config.bounds.north))
    ) {
      reject(
        s,
        'area',
        config.bounds ? [s.area, s.lon, s.lat].join(' · ') : s.area,
      )
      continue
    }
    if (
      (config.zoning !== 'All districts' && r.status === 'Needs review') ||
      (config.zoning === 'Outright only' && r.status !== 'Outright use')
    ) {
      reject(s, 'zoning', r.status)
      continue
    }
    // Premises requirements: a "no" always excludes, an unknown stays and is
    // marked unverified unless the person asked to drop unknowns. A trait
    // that does not apply to a kind of site fails a requirement for it, so
    // a mixed search for vacant land returns parcels only.
    const traits = premisesTraits(s)
    let failed = null
    if (traits.incoming && p.incoming !== 'include')
      failed = ['incoming', traits.incoming]
    else if (
      p.underConstruction === 'exclude' &&
      traits.underConstruction === 'yes'
    )
      failed = ['underConstruction', 'Vacant UC']
    else if (
      p.underConstruction === 'only' &&
      traits.underConstruction !== 'yes'
    )
      failed = [
        'underConstruction',
        s.mode === 'lease' ? s.status : 'not applicable',
      ]
    for (const trait of [
      'streetFront',
      'shoppingCentre',
      'mainStreet',
      'emptyParcel',
    ]) {
      if (failed) break
      const want = p[trait]
      let have = traits[trait] ?? 'unknown'
      if (have === 'conflicting') have = 'unknown'
      if (want === 'require') {
        if (have === 'not applicable' || have === 'no') failed = [trait, have]
        else if (have === 'unknown') {
          // Only a mapped centre can satisfy a required shopping centre:
          // absence from the map is not evidence either way.
          if (
            trait === 'shoppingCentre' ||
            trait === 'mainStreet' ||
            p.unknown === 'exclude'
          )
            failed = [trait, have]
          else unverified.push({ requirement: trait, reason: 'unknown' })
        } else if (
          (s.mode === 'lease' && trait === 'streetFront') ||
          trait === 'emptyParcel'
        )
          unverified.push({ requirement: trait, reason: 'inferred' })
      } else if (want === 'avoid' && have === 'yes') failed = [trait, have]
      else if (want === 'avoid' && have === 'unknown') {
        if (p.unknown === 'exclude') failed = [trait, have]
        else
          unverified.push({
            requirement: trait,
            reason: trait === 'shoppingCentre' ? 'unmapped' : 'unknown',
          })
      }
    }
    if (failed) {
      reject(s, 'premises', failed[1], undefined, failed[0])
      continue
    }
    if (config.height != null && s.mode === 'build') {
      if (r.height == null) {
        if (p.unknown === 'exclude') {
          reject(s, 'height', null)
          continue
        }
        unverified.push({
          requirement: 'height',
          reason: 'districtNotReviewed',
        })
      } else if (config.height > r.height) {
        reject(s, 'height', r.height)
        continue
      }
    }
    if (config.floor != null) {
      if (s.mode === 'build' && r.fsr != null && s.lot != null) {
        if (config.floor > s.lot * r.fsr) {
          reject(s, 'floor', s.lot * r.fsr)
          continue
        }
      } else if (p.unknown === 'exclude') {
        reject(s, 'floor', null)
        continue
      } else
        unverified.push({
          requirement: 'floor',
          reason:
            s.mode === 'build' ? 'districtNotReviewed' : 'unitAreaUnknown',
        })
    }
    if (config.maxTransit && s.transit > config.maxTransit) {
      reject(s, 'transit', s.transit)
      continue
    }
    if (s.school < config.minSchool) {
      reject(s, 'school', s.school)
      continue
    }
    const proximity = []
    let stop = false
    for (const { rule, measure } of checks) {
      const hit = measure(s)
      if (
        rule.metres != null &&
        (rule.relation === 'within'
          ? hit.metres > rule.metres
          : hit.metres < rule.metres)
      ) {
        reject(
          s,
          'proximity',
          hit.metres,
          proximity.length,
          hit.osm ?? hit.name,
        )
        stop = true
        break
      }
      proximity.push({
        ...hit,
        ...(rows && { exactMetres: hit.metres }),
        target: rule.target === 'place' ? rule.category : rule.target,
        relation: rule.relation,
        metres: Math.round(hit.metres),
      })
    }
    if (stop) continue
    const result = describeResult(s, null, b, config, ctx, activity)
    let observed
    const failedCriterion = criteria.findIndex(
      (test, i) =>
        !deferred.has(i) &&
        !test(
          result,
          rows
            ? (value) => {
                observed = value
              }
            : undefined,
        ),
    )
    if (failedCriterion >= 0) {
      const c = config.criteria[failedCriterion]
      reject(
        s,
        'criteria',
        c.values ? result[c.metric] : observed,
        failedCriterion,
      )
      continue
    }
    if (result.people < config.minResidents)
      reject(s, 'residents', result.people)
    else if (result.shops < config.minShops)
      reject(s, 'storefronts', result.shops)
    else if (config.maxRivals != null && result.competition > config.maxRivals)
      reject(s, 'rivals', result.competition)
    else if (trafficActive(config) && !result.flow)
      reject(s, 'trafficMissing', null)
    else if (config.minTraffic > 0 && result.flow.value < config.minTraffic)
      reject(s, 'trafficMinimum', result.flow.value)
    else {
      if (proximity.length) result.proximity = proximity
      if (unverified.length) result.unverified = unverified
      eligible.push({ s, result, preference: 0 })
    }
  }
  // Suitability uses percentiles among the eligible sites.
  const traffic = config.trafficWeight > 0
  const t = traffic ? config.trafficWeight / 100 : 0
  // A parcel-only measurement does not apply to existing premises.
  const { ids, pct } = scorePool(
    eligible,
    weights,
    ctx,
    (id, s) => id === 'emptyParcel' && s.mode !== 'build',
  )
  if (traffic) {
    // The requested traffic share keeps its exact meaning: the other
    // measurements fill the remaining (100 − share)%.
    const values = eligible.map((c) => c.result.flow?.value ?? null)
    const tp = percentiles(values, 'more')
    eligible.forEach((c, i) => {
      for (const f of c.factors) {
        f.share *= 1 - t
        f.points *= 1 - t
      }
      c.trafficCredit = tp[i] ?? missingCredit
      c.factors.push({
        id: 'traffic',
        value: values[i],
        percentile: tp[i],
        weight: config.trafficWeight,
        share: config.trafficWeight,
        points: t * c.trafficCredit,
      })
      c.exact = c.exact * (1 - t) + t * c.trafficCredit
    })
  }
  for (const c of eligible) attachScore(c.result, c)
  if (deferred.size)
    for (let i = eligible.length - 1; i >= 0; i--) {
      const c = eligible[i]
      let observed
      const failed = [...deferred].find(
        (k) =>
          !criteria[k](c.result, (value) => {
            observed = value
          }),
      )
      if (failed !== undefined) {
        reject(c.s, 'criteria', observed, failed)
        eligible.splice(i, 1)
      }
    }
  const explicitOrder = config.orderBy !== 'Suitability'
  // Sites whose requirements are met, or met by inference, come before
  // sites where a requirement is unknown. Explicit sorts keep their order.
  const tiered = config.confirmedFirst !== false && !explicitOrder
  for (const c of eligible) {
    if (c.result.unverified)
      c.result.unverified = c.result.unverified.filter(
        (u, i, all) =>
          all.findIndex((v) => v.requirement === u.requirement) === i,
      )
    const unknown = c.result.unverified?.some((u) => u.reason !== 'inferred')
    c.result.requirements = unknown
      ? 'unknown'
      : c.result.unverified
        ? 'inferred'
        : 'met'
    c.tier = tiered ? (unknown ? 2 : c.result.unverified ? 1 : 0) : 0
    c.result.orderGroup = c.tier
    c.result.evidence = evidenceLevel(c.result)
  }
  if (preferences.length) preferenceRanks(eligible, preferences, !!rows)
  const byDistance =
    config.orderBy === 'Farthest from competitors' &&
    ctx.rivals.points.length > 0
  // The value suitability ordering sorts by. base is the weighted mean of
  // the profile measurements before any traffic share, so the sensitivity
  // check can recombine perturbed weights exactly as the ranking does.
  const combined = (c, base) => {
    const score =
      base === undefined
        ? c.exact
        : t
          ? base * (1 - t) + t * c.trafficCredit
          : base
    return preferences.length
      ? share * c.preference + (1 - share / 100) * score
      : score
  }
  eligible.sort((left, right) => {
    if (
      config.orderBy === 'Highest traffic' &&
      left.result.flow.value !== right.result.flow.value
    )
      return right.result.flow.value - left.result.flow.value
    if (byDistance) {
      const diff =
        (rivalsAt(right.s, ctx).nearest?.metres ?? 0) -
        (rivalsAt(left.s, ctx).nearest?.metres ?? 0)
      if (diff) return diff
    }
    if (left.tier !== right.tier) return left.tier - right.tier
    const diff = combined(right) - combined(left)
    if (Math.abs(diff) > 1e-12) return diff
    return right.coverage - left.coverage || left.s.id.localeCompare(right.s.id)
  })
  const explicitSort = config.orderBy !== 'Suitability'
  const spread =
    config.diversity === 'neighbourhood' ||
    (config.diversity === 'auto' &&
      !explicitSort &&
      config.distinct !== 'neighbourhood')
  const cap = spread ? Math.max(1, Math.ceil(config.limit / 3)) : Infinity
  const selected = []
  const positions = new Map()
  const perArea = new Map()
  const skipped = []
  const rowOf = new Map()
  const keep = (c, position, row, link) => {
    selected.push(c)
    positions.set(position, c)
    if (link) for (const k of link.add) positions.set(k, c)
    if (row) rowOf.set(c, row)
  }
  // With one result per premises, a vacant unit and the redevelopment
  // parcel that contains it are the same place, as are a unit and a parcel
  // with the same civic address, and two records at one map point (such as
  // stacked air-space parcels). Two units in one parcel but different
  // buildings stay separate.
  const linkOf = (s, address) => {
    if (config.distinct !== 'premises') return null
    const point = 'pt:' + s.mode + ':' + s.lat + ',' + s.lon
    const other = s.mode === 'lease' ? 'build' : 'lease'
    const check = [point, 'ad:' + other + ':' + address],
      add = [point, 'ad:' + s.mode + ':' + address]
    if (s.mode === 'lease' && s.evidence?.parcel) {
      check.push('pb:' + s.evidence.parcel.id)
      add.push('pl:' + s.evidence.parcel.id)
    } else if (s.mode === 'build') {
      check.push('pl:' + s.id.slice(1))
      add.push('pb:' + s.id.slice(1))
    }
    return { check, add }
  }
  const linked = (link) =>
    link?.check.map((k) => positions.get(k)).find(Boolean)
  const offset = config.offset ?? 0
  const end = offset + config.limit
  // Exhaust the stronger evidence group before widening the search.
  // A neighbourhood cap must never promote an unknown over a checked site.
  function fillTier() {
    if (selected.length <= end && skipped.length) {
      for (const k of skipped) {
        if (selected.length > end) break
        if (positions.has(k.position) || linked(k.link)) continue
        if (
          config.separation &&
          selected.some(
            ({ s: other }) =>
              Math.hypot(k.c.s.x - other.x, k.c.s.y - other.y) <
              config.separation,
          )
        )
          continue
        keep(k.c, k.position, k.row, k.link)
      }
      selected.sort((a, b) => a.result.rank - b.result.rank)
    }
    skipped.length = 0
  }
  for (const [index, c] of eligible.entries()) {
    if (index && eligible[index - 1].tier !== c.tier) fillTier()
    const { s, result } = c
    result.rank = index + 1
    const evidence = rows && {
      rank: index + 1,
      score: result.exactScore,
      coverage: result.coverage,
      orderGroup: c.tier,
      requirements: result.requirements,
      zoning: result.zoning.level,
      ...(preferences.length && {
        preference: c.preference * 100,
        combined: combined(c),
      }),
      people: result.people,
      shops: result.shops,
      competition: result.competition,
      transit: s.transit,
      traffic: result.flow?.value,
      activity: result.activity?.value,
      rival: result.nearestRivalMetres,
      distances: result.proximity?.map((p) => p.exactMetres),
      measures: result.measures?.map((m) => m.value),
      factors: result.factors.map((f) => [
        f.id,
        f.value,
        f.percentile,
        f.weight,
      ]),
    }
    // The production search stops after finding one extra result for "next".
    // Later matches have a rank, but grouping and spacing were never evaluated.
    if (selected.length > end) {
      if (!rows) break
      record(s, 'unexamined', evidence)
      continue
    }
    const position =
      config.distinct === 'premises'
        ? s.mode === 'lease' && s.evidence?.building
          ? 'b:' + s.evidence.building.id
          : s.mode === 'build'
            ? 'a:' + result.address
            : s.lat + ',' + s.lon
        : config.distinct === 'address'
          ? result.address
          : config.distinct === 'neighbourhood'
            ? s.area
            : config.distinct === 'street'
              ? result.address.replace(/^(?:.*? – )?\d+\s+/, '').toUpperCase()
              : s.lat + ',' + s.lon
    const link = linkOf(s, result.address)
    const kept = positions.get(position) ?? linked(link)
    if (kept) {
      kept.result.alsoHere = (kept.result.alsoHere ?? 0) + 1
      if (rows)
        record(s, 'group', {
          ...evidence,
          feature: kept.s.id,
          value: position,
        })
      continue
    }
    const conflict =
      config.separation &&
      selected.find(
        ({ s: other }) =>
          Math.hypot(s.x - other.x, s.y - other.y) < config.separation,
      )
    if (conflict) {
      if (rows)
        record(s, 'spacing', {
          ...evidence,
          feature: conflict.s.id,
          value: Math.hypot(s.x - conflict.s.x, s.y - conflict.s.y),
        })
      continue
    }
    // Spreading applies within each page, so later pages can return to an
    // area that filled an earlier one.
    const areaKey = Math.floor(selected.length / config.limit) + '|' + s.area
    if ((perArea.get(areaKey) ?? 0) >= cap) {
      skipped.push({
        c,
        position,
        link,
        row:
          rows &&
          record(s, 'diversity', { ...evidence, value: s.area, feature: cap }),
      })
      continue
    }
    keep(c, position, rows && record(s, 'shown', evidence), link)
    perArea.set(areaKey, (perArea.get(areaKey) ?? 0) + 1)
  }
  fillTier()
  selected.forEach((c, i) => {
    const row = rowOf.get(c)
    if (!row) return
    row.reason = i < offset ? 'previous' : i === end ? 'next' : 'shown'
    row.position = i + 1
  })
  for (const c of selected.slice(offset, end)) {
    if (preferences.length) {
      c.result.preferenceScore = Math.round(c.preference * 10000) / 100
      c.result.matchScore = Math.round(combined(c) * 100) / 100
    }
  }
  const shown = selected.slice(offset, offset + config.limit)
  const stable =
    explicitSort || !shown.length
      ? null
      : sensitivity(
          eligible,
          shown,
          weights,
          JSON.stringify(config),
          // Tiers stay apart in every draw, as in the ranking itself.
          (c, base) => combined(c, base) - 1000 * c.tier,
        )
  if (stable) for (const c of shown) c.result.stability = stable.sites[c.s.id]
  // Grid cells are audited apart from the premises they never compete with.
  const areaRows = rows ? [] : null
  const areasFound = discoverAreas(config, b, weights, ctx, areaRows, {
    checks,
    activity,
    criteria: criteria.filter(
      (_, i) => cellMetrics.has(config.criteria[i].metric) && !deferred.has(i),
    ),
  })
  const familyTotals = {}
  const totalWeight = Object.values(weights).reduce((a, n) => a + n, 0)
  for (const [k, w] of Object.entries(weights))
    familyTotals[registry[k].family] =
      (familyTotals[registry[k].family] ?? 0) + (100 * w) / (totalWeight || 1)
  const out = {
    config,
    excluded,
    total: considered,
    eligible: eligible.length,
    orderBy:
      config.orderBy === 'Highest traffic'
        ? 'Highest traffic'
        : byDistance
          ? 'Farthest from competitors'
          : preferences.length
            ? 'Distance preferences'
            : 'Suitability',
    ...(!b.builtIn && {
      customProfile: true,
      coverage:
        'Assumptions start from the ' +
        b.archetype +
        ' archetype. Competitors use whole words from the name and any listed OSM categories. Business use needs review.',
    }),
    profile: {
      name: b.name,
      builtIn: b.builtIn,
      archetype: b.archetype,
      customers: b.customers,
      edited: b.edited,
      // The profile's own weights before this search's edits.
      base: profileFor(b.name, { archetype: config.archetype }).weights,
      weights: Object.fromEntries(
        Object.entries(weights).map(([k, w]) => [
          k,
          Math.round((1000 * w) / (totalWeight || 1)) / 10,
        ]),
      ),
      origin,
      families: Object.fromEntries(
        Object.entries(familyTotals).map(([k, v]) => [
          k,
          Math.round(v * 10) / 10,
        ]),
      ),
      competitors: {
        terms: b.competitors.terms ?? [],
        brands: b.competitors.brands ?? [],
        stems: b.competitors.stems ?? [],
        exclude: b.competitors.exclude ?? [],
        osm: [
          ...(b.competitors.osm ?? []),
          ...(b.competitors.cuisine?.kinds.map(
            (k) => k + ' · ' + b.competitors.cuisine.values.join('/'),
          ) ?? []),
          ...(b.competitors.named?.kinds ?? []),
        ],
        categories: b.competitors.categories ?? [],
        ...ctx.rivals.counts,
      },
      complements: ctx.complements,
      use: b.use,
      // The kind of premises the profile favours before any edit.
      premisesFit: {
        streetFront: b.weights.streetFront ?? 0,
        shoppingCentre: b.weights.shoppingCentre ?? 0,
      },
    },
    overlaps: overlaps(ids, pct, weights),
    sensitivity: stable && {
      draws: stable.draws,
      spread: stable.spread,
      method: stable.method,
      consistent: stable.consistent,
      dropOne: stable.dropOne,
    },
    missingCredit,
    // Why the list is in this order, for owners, analysts, chat and audit.
    ordering: {
      confirmedFirst: tiered,
      met: eligible.filter((c) => c.result.requirements === 'met').length,
      inferred: eligible.filter((c) => c.result.requirements === 'inferred')
        .length,
      unknown: eligible.filter((c) => c.result.requirements === 'unknown')
        .length,
      zoningWeight:
        Math.round(
          (1000 * (weights.zoningConfidence ?? 0)) / (totalWeight || 1),
        ) / 10,
      zoningLevels,
      zoning: Object.fromEntries(
        Object.keys(zoningLevels).map((k) => [
          k,
          eligible.filter((c) => c.result.zoning.level === k).length,
        ]),
      ),
    },
    eligiblePoints: new Set(eligible.map(({ s }) => s.lat + ',' + s.lon)).size,
    mappedRivals: ctx.rivals.points.length,
    unverified: eligible.filter((c) => c.result.unverified).length,
    hasMore: selected.length > offset + config.limit,
    results: shown.map((c) => c.result),
    areas: areasFound,
    ms: Math.round(performance.now() - started),
  }
  // Inspection reads any eligible site's full result from the same run.
  // Not enumerable, so it never reaches JSON responses.
  if (rows)
    Object.defineProperties(out, {
      pool: { value: new Map(eligible.map((c) => [c.s.id, c.result])) },
      areaRows: { value: areaRows },
    })
  return out
}
// Midranks give equally distant sites identical credit, including sites inside a polygon.
function preferenceRanks(eligible, preferences, explain) {
  const total = preferences.reduce((sum, { weight }) => sum + weight, 0)
  for (const { distance, weight, far } of preferences) {
    const sorted = [...eligible].sort((a, b) => distance(a) - distance(b))
    for (let i = 0, j; i < sorted.length; i = j) {
      j = i + 1
      while (j < sorted.length && distance(sorted[i]) === distance(sorted[j]))
        j++
      const percentile =
        sorted.length === 1 ? 0.5 : (i + j - 1) / 2 / (sorted.length - 1)
      const credit = (weight * (far ? percentile : 1 - percentile)) / total
      for (let k = i; k < j; k++) {
        sorted[k].preference += credit
        if (explain) {
          const result = sorted[k].result
          ;(result.preferenceDetails ??= []).push({
            value: distance(sorted[k]),
            percentile: percentile * 100,
            points: 100 * credit,
            weight: (100 * weight) / total,
          })
        }
      }
    }
  }
}
// One site under the settings of a search: its result if eligible, or its
// measurements against the same eligible pool and the first exclusion.
export function inspect(id, config) {
  return inspectAll([id], config)[0]
}
// Several sites under one run of the same settings, as compare_sites needs.
export function inspectAll(ids, config) {
  for (const id of ids) if (!siteIndex.has(id)) throw Error('Unknown site ID')
  const rows = []
  // The same settings as the search, so scores, stability and decisions
  // match what the shortlist shows.
  const full = { ...defaults, ...config }
  const a = analyze(full, rows)
  const rowById = new Map(rows.map((r) => [r.id, r]))
  return ids.map((id) => {
    const s = siteIndex.get(id)
    const row = rowById.get(id)
    const shown = a.results.find((r) => r.id === id)
    if (shown) return { ...shown, decision: row?.reason ?? 'shown' }
    // Eligible beyond this page: the full result from the same run.
    const pooled = a.pool?.get(id)
    const detail = {
      decision: row?.reason ?? (pooled ? 'eligible' : 'excluded'),
      ...(row?.value !== undefined && { decisionValue: row.value }),
    }
    if (pooled) return { ...pooled, ...detail }
    // Excluded: its measurements under the same settings, unscored.
    const b = profileFor(full.business, full)
    const ctx = contextFor(full, b)
    return { ...describeResult(s, null, b, full, ctx, null), ...detail }
  })
}
export const registryInfo = {
  measures: registry,
  families,
  inventory,
  archetypes: Object.keys(archetypes),
  missingCredit,
}
export { measureIds }
