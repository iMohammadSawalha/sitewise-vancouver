import { activityMeasure } from './activity.js'
import { criteriaSchema, compileCriteria } from './criteria.js'
import { trafficAt } from './traffic.js'
import { trafficActive, modes, periods } from '../shared/traffic.js'
import { nearestShop, populationAt, shopIds } from './catchments.js'
import { distanceRule, measurement } from './proximity.js'
import { readFileSync } from 'node:fs'
import { z } from 'zod'

const read = (path) =>
  JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
export const sites = read('data/sites.json')
export const counts = read('public/data/counts.json')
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
export function premises(s) {
  const info = survey[s.id]
  if (!info) return undefined
  const [address, unit, occupants] = info
  return {
    address,
    unit,
    year: 2026,
    status: 'Vacant',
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
  }
}
const weights = {
  street: [25, 35, 25, 15],
  local: [45, 20, 15, 20],
  destination: [15, 20, 40, 25],
  retail: [20, 40, 20, 20],
  service: [35, 20, 25, 20],
}
export const factors = [
  'Residents',
  'Storefront activity',
  'Rapid transit',
  'Low competition',
]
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
export const catalog = [
  [
    'Coffee shop',
    'food',
    'street',
    'coffee|café|cafe|espresso|starbucks|tim hortons|roaster',
  ],
  [
    'Supermarket',
    'grocery',
    'local',
    'grocer|supermarket|market|safeway|foods|save.on',
  ],
  [
    'Gaming café',
    'arcade',
    'destination',
    'gaming|esports|arcade|internet caf',
  ],
  [
    'Clothing store',
    'retail',
    'retail',
    'apparel|cloth|fashion|boutique|wear|denim|linen',
  ],
  ['Bakery café', 'food', 'street', 'bake|bread|pastry|patisserie|donut'],
  [
    'Restaurant',
    'food',
    'street',
    'restaurant|kitchen|grill|bistro|diner|eatery',
  ],
  ['Bubble tea shop', 'food', 'street', 'bubble|boba|tea|chatime'],
  ['Pizza shop', 'food', 'local', 'pizza|pizzeria'],
  ['Ice cream shop', 'food', 'street', 'ice cream|gelato|frozen yogurt'],
  [
    'Convenience store',
    'grocery',
    'local',
    'convenience|mart|7.eleven|corner store',
  ],
  ['Bookstore', 'retail', 'destination', 'book|indigo|chapters'],
  ['Florist', 'retail', 'local', 'florist|flower|floral'],
  ['Bike shop', 'retail', 'destination', 'bike|bicycle|cycle'],
  ['Shoe store', 'retail', 'retail', 'shoes|footwear|sneaker'],
  ['Jewellery store', 'retail', 'retail', 'jewel|watch|goldsmith'],
  ['Pet supply store', 'retail', 'local', 'pet|kibble'],
  [
    'Electronics store',
    'retail',
    'destination',
    'electronic|computer|mobile|phone',
  ],
  ['Gift shop', 'retail', 'retail', 'gift|souvenir'],
  ['Thrift store', 'thrift', 'retail', 'thrift|secondhand|vintage|consignment'],
  ['Hair salon', 'beauty', 'service', 'hair|salon|stylist'],
  ['Barber shop', 'beauty', 'service', 'barber|fade'],
  ['Nail salon', 'wellness', 'service', 'nail|manicure'],
  ['Gym', 'fitness', 'destination', 'gym|fitness|crossfit|training'],
  ['Yoga studio', 'fitness', 'service', 'yoga|pilates'],
  ['Dental clinic', 'clinic', 'local', 'dental|dentist|orthodont'],
  ['Physiotherapy clinic', 'clinic', 'service', 'physio|rehab'],
  ['Photo studio', 'photo', 'destination', 'photo|portrait'],
  ['Laundromat', 'laundry', 'local', 'laund|dry clean'],
  ['Bowling alley', 'bowling', 'destination', 'bowling|bowladrome'],
  ['Pool hall', 'pool', 'destination', 'billiard|pool hall'],
].map(([name, type, profile, pattern]) => ({
  name,
  type,
  use: uses[type][0],
  weights: weights[profile],
  pattern,
}))
export function profileFor(name) {
  if (!name) return null
  return (
    catalog.find((b) => b.name.toLowerCase() === name.toLowerCase()) ?? {
      name,
      type: 'custom',
      use: 'Unreviewed business use',
      pattern: RegExp.escape(name),
      weights: [25, 25, 25, 25],
    }
  )
}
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
export function rule(business, zone) {
  const b = profileFor(business),
    i = zones.indexOf(zone)
  if (i < 0 || b.type === 'custom')
    return {
      ...(i >= 0 ? districts[zone] : {}),
      zone,
      status: 'Needs review',
      use: b.use,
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
export const schema = {
  business: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe(
      'Use matching profile when available: ' +
        catalog.map((b) => b.name).join(', ') +
        '. Other business names use equal weights, literal name matches and unreviewed zoning.',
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
      'Override priority with four relative weights in order: residents, storefront activity, rapid transit, low competition. At least one positive. Null restores profile weights.',
    ),
  zoning: z.enum(['All districts', 'Reviewed only', 'Outright only']),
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
    .describe('Total commercial floor area m² for construction'),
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
    .enum(['point', 'address', 'neighbourhood', 'street'])
    .describe('Show only the best site per selected grouping.'),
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
  zoning: 'All districts',
  maxTransit: 0,
  minSchool: 0,
  floor: null,
  height: null,
  separation: 0,
  distances: [],
  criteria: [],
  preferenceShare: 75,
  distinct: 'point',
  offset: 0,
}
const pct = (n) => Math.min(100, Math.max(0, n * 100))
const pretty = (s) =>
  s
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bAv\b/g, 'Ave')
    .replace(/\bBc\b/g, 'BC')
    .replace(/\b(Se|Sw|Ne|Nw)\b/g, (d) => d.toUpperCase())
    // A joining word between two unit numbers stays lower case.
    .replace(/(\d\s+)And(\s+\d)/g, '$1and$2')
const rivalIds = new WeakMap()
const nearestCache = new WeakMap()
export function rivalsFor(b) {
  if (!rivalIds.has(b)) {
    const re = new RegExp(b.pattern, 'i')
    rivalIds.set(
      b,
      new Set(
        [...stores.values()]
          .filter((row) => re.test(row[1]))
          .map((row) => row[0]),
      ),
    )
  }
  return rivalIds.get(b)
}
function nearestRival(site, b) {
  if (!nearestCache.has(b)) nearestCache.set(b, new Map())
  const cache = nearestCache.get(b)
  if (!cache.has(site.id))
    cache.set(site.id, nearestShop(site.id, rivalsFor(b)))
  return cache.get(site.id)
}
export function score(site, b, config, explain = false, activity) {
  const { nearby: baseline, ...info } = site
  const radius = config.radius ?? defaults.radius
  const people = radius === 500 ? site.people : populationAt(site.id, radius)
  const nearby = radius === 500 ? baseline : shopIds(site, radius)
  const matches = rivalsFor(b)
  const nearest = nearestRival(site, b)
  const rivals = nearby.filter((id) => matches.has(id))
  const components = [
    pct(people / 10000),
    pct(Math.sqrt(nearby.length / 200)),
    pct(1 - site.transit / 1800),
    100 / (1 + rivals.length / 5),
  ]
  const w =
    config.customWeights ??
    b.weights.map((n, i) => n * (factors[i] === config.priority ? 3 : 1))
  const total = w.reduce((a, c) => a + c, 0)
  const flow = trafficAt(site, config)
  const share = flow ? (config.trafficWeight ?? 0) : 0
  const weights = w.map((n) => (n / total) * (100 - share))
  if (share) {
    components.push(flow.component)
    weights.push(share)
  }
  const value = share
    ? components.reduce((a, c, i) => a + c * weights[i], 0) / 100
    : components.reduce((a, c, i) => a + c * w[i], 0) / total
  return {
    ...info,
    ...(site.mode === 'lease' && { premises: premises(site) }),
    ...(activity && { activity: activity(site, nearby) }),
    flow,
    people,
    radius,
    address: pretty(site.address),
    ...(twins.has(site.id) && { twin: twins.get(site.id) }),
    rule: rule(b.name, site.zone),
    score: Math.round(value),
    shops: nearby.length,
    competition: rivals.length,
    nearestRival: nearest ? stores.get(nearest.id)[1] : null,
    nearestRivalMetres: nearest ? Math.round(nearest.metres) : null,
    examples: rivals.slice(0, 6).map((id) => stores.get(id)[1]),
    ...(explain && {
      points: components.map((n, i) => (n * weights[i]) / 100),
    }),
    components: components.map(Math.round),
    weights: weights.map((n) => Math.round(n * 10) / 10),
  }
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
// A replay collects one terminal decision per site without putting thousands
// of records into the chat context or localStorage.
export function auditSearch(config) {
  const rows = []
  const analysis = analyze(config, rows)
  return {
    analysis,
    rows,
    counts,
    pattern: profileFor(config.business).pattern,
    baseWeights: profileFor(config.business).weights,
  }
}
export function analyze(config, rows) {
  const b = profileFor(config.business)
  const excluded = {
    area: 0,
    zoning: 0,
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
  config.criteria
    ?.filter((c) => !c.values)
    .forEach((c, index) => {
      if (c.prefer)
        preferences.push({
          distance: (row) => row.result.measures[index].value,
          weight: c.weight ?? 1,
          far: c.prefer === 'more',
        })
    })
  const share = config.preferenceShare ?? 75
  function record(s, reason, detail) {
    rows.push({
      id: s.id,
      address: pretty(s.address),
      ...(twins.has(s.id) && { twin: twins.get(s.id) }),
      zone: s.zone,
      area: s.area,
      x: s.x,
      y: s.y,
      reason,
      ...detail,
    })
  }
  function reject(s, reason, value, index, feature) {
    excluded[reason]++
    if (rows) record(s, reason, { value, index, feature })
  }
  const eligible = []
  for (const s of sites) {
    if (config.mode !== 'all' && s.mode !== config.mode) continue
    const r = rule(b.name, s.zone)
    if (
      (config.area !== 'All Vancouver' && config.area !== s.area) ||
      (config.bounds &&
        (s.lon < config.bounds.west ||
          s.lon > config.bounds.east ||
          s.lat < config.bounds.south ||
          s.lat > config.bounds.north))
    )
      reject(
        s,
        'area',
        config.bounds ? [s.area, s.lon, s.lat].join(' · ') : s.area,
      )
    else if (
      (config.zoning !== 'All districts' && r.status === 'Needs review') ||
      (config.zoning === 'Outright only' && r.status !== 'Outright use')
    )
      reject(s, 'zoning', r.status)
    else if (
      s.mode === 'build' &&
      config.height != null &&
      config.height > r.height
    )
      reject(s, 'height', r.height)
    else if (
      s.mode === 'build' &&
      config.floor != null &&
      config.floor > s.lot * r.fsr
    )
      reject(s, 'floor', s.lot * r.fsr)
    else if (config.maxTransit && s.transit > config.maxTransit)
      reject(s, 'transit', s.transit)
    else if (s.school < config.minSchool) reject(s, 'school', s.school)
    else {
      const proximity = []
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
      if (proximity.length === checks.length) {
        const result = score(s, b, config, !!rows, activity)
        let observed
        const failed = criteria.findIndex(
          (test) =>
            !test(
              result,
              rows
                ? (value) => {
                    observed = value
                  }
                : undefined,
            ),
        )
        if (failed >= 0) {
          const rule = config.criteria[failed]
          reject(
            s,
            'criteria',
            rule.values ? result[rule.metric] : observed,
            failed,
          )
        } else if (result.people < config.minResidents)
          reject(s, 'residents', result.people)
        else if (result.shops < config.minShops)
          reject(s, 'storefronts', result.shops)
        else if (
          config.maxRivals != null &&
          result.competition > config.maxRivals
        )
          reject(s, 'rivals', result.competition)
        else if (trafficActive(config) && !result.flow)
          reject(s, 'trafficMissing', null)
        else if (config.minTraffic > 0 && result.flow.value < config.minTraffic)
          reject(s, 'trafficMinimum', result.flow.value)
        else {
          if (proximity.length) result.proximity = proximity
          eligible.push({ s, result, preference: 0 })
        }
      }
    }
  }
  if (preferences.length) preferenceRanks(eligible, preferences, !!rows)
  const byDistance =
    config.orderBy === 'Farthest from competitors' && rivalsFor(b).size > 0
  eligible.sort((left, right) => {
    if (
      config.orderBy === 'Highest traffic' &&
      left.result.flow.value !== right.result.flow.value
    )
      return right.result.flow.value - left.result.flow.value
    if (byDistance) {
      const diff =
        nearestRival(right.s, b).metres - nearestRival(left.s, b).metres
      if (diff) return diff
    }
    if (preferences.length) {
      const diff =
        share * (right.preference - left.preference) +
        (1 - share / 100) * (right.result.score - left.result.score)
      if (Math.abs(diff) > 1e-9) return diff
    }
    return (
      right.result.score - left.result.score ||
      left.s.id.localeCompare(right.s.id)
    )
  })
  const selected = []
  const positions = new Map()
  const offset = config.offset ?? 0
  const end = offset + config.limit
  for (const [index, c] of eligible.entries()) {
    const { s, result } = c
    const evidence = rows && {
      rank: index + 1,
      score: result.score,
      ...(preferences.length && {
        preference: c.preference * 100,
        combined: share * c.preference + (1 - share / 100) * result.score,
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
    }
    // The production search stops after finding one extra result for "next".
    // Later matches have a rank, but grouping and spacing were never evaluated.
    if (selected.length > end) {
      if (!rows) break
      record(s, 'unexamined', evidence)
      continue
    }
    const position =
      config.distinct === 'address'
        ? result.address
        : config.distinct === 'neighbourhood'
          ? s.area
          : config.distinct === 'street'
            ? result.address.replace(/^(?:.*? – )?\d+\s+/, '').toUpperCase()
            : s.lat + ',' + s.lon
    if (positions.has(position)) {
      if (rows)
        record(s, 'group', {
          ...evidence,
          feature: positions.get(position),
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
    if (rows)
      record(
        s,
        selected.length < offset
          ? 'previous'
          : selected.length === end
            ? 'next'
            : 'shown',
        { ...evidence, position: selected.length + 1 },
      )
    if (preferences.length) {
      result.preferenceScore = Math.round(c.preference * 10000) / 100
      result.matchScore =
        Math.round(
          (share * c.preference + (1 - share / 100) * result.score) * 100,
        ) / 100
    }
    selected.push(c)
    positions.set(position, s.id)
  }
  return {
    config,
    excluded,
    total: config.mode === 'all' ? sites.length : counts[config.mode],
    eligible: eligible.length,
    orderBy:
      config.orderBy === 'Highest traffic'
        ? 'Highest traffic'
        : byDistance
          ? 'Farthest from competitors'
          : preferences.length
            ? 'Distance preferences'
            : 'Suitability',
    ...(b.type === 'custom' && {
      customProfile: true,
      coverage:
        'Equal weights. Competitors use a literal name substring only. Business use needs review.',
    }),
    eligiblePoints: new Set(eligible.map(({ s }) => s.lat + ',' + s.lon)).size,
    mappedRivals: rivalsFor(b).size,
    hasMore: selected.length > offset + config.limit,
    results: selected.slice(offset, offset + config.limit).map((c) => c.result),
  }
}
