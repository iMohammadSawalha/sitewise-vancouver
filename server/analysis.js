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
export const stores = new Map(
  read('public/data/businesses.json').map((r) => [r[0], r]),
)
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
  const b = catalog.find((b) => b.name === business),
    i = zones.indexOf(zone)
  if (i < 0)
    return {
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
  business: z.enum(catalog.map((b) => b.name)),
  mode: z
    .enum(['all', 'lease', 'build'])
    .describe('All site types unless the user specifies one.'),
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
  distances: z
    .array(distanceRule)
    .max(8)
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
  mode: 'all',
  area: 'All Vancouver',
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
}
const pct = (n) => Math.min(100, Math.max(0, n * 100))
const pretty = (s) =>
  s
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bAv\b/g, 'Ave')
    .replace(/\bBc\b/g, 'BC')
const rivalIds = new Map()
const nearestCache = new Map()
export function rivalsFor(b) {
  if (!rivalIds.has(b.name)) {
    const re = new RegExp(b.pattern, 'i')
    rivalIds.set(
      b.name,
      new Set(
        [...stores.values()]
          .filter((row) => re.test(row[1]))
          .map((row) => row[0]),
      ),
    )
  }
  return rivalIds.get(b.name)
}
function nearestRival(site, b) {
  const key = b.name + ':' + site.id
  if (!nearestCache.has(key))
    nearestCache.set(key, nearestShop(site.id, rivalsFor(b)))
  return nearestCache.get(key)
}
export function score(site, b, config) {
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
    flow,
    people,
    radius,
    address: pretty(site.address),
    rule: rule(b.name, site.zone),
    score: Math.round(value),
    shops: nearby.length,
    competition: rivals.length,
    nearestRival: nearest ? stores.get(nearest.id)[1] : null,
    nearestRivalMetres: nearest ? Math.round(nearest.metres) : null,
    examples: rivals.slice(0, 6).map((id) => stores.get(id)[1]),
    components: components.map(Math.round),
    weights: weights.map((n) => Math.round(n * 10) / 10),
  }
}
// Midranks give equally distant sites identical credit, including sites inside a polygon.
function preferenceRanks(eligible, preferences) {
  const total = preferences.reduce((sum, { weight }) => sum + weight, 0)
  for (const { index, weight, far } of preferences) {
    const distance = (c) => c.result.proximity[index].metres
    const sorted = [...eligible].sort((a, b) => distance(a) - distance(b))
    for (let i = 0, j; i < sorted.length; i = j) {
      j = i + 1
      while (j < sorted.length && distance(sorted[i]) === distance(sorted[j]))
        j++
      const percentile =
        sorted.length === 1 ? 0.5 : (i + j - 1) / 2 / (sorted.length - 1)
      for (let k = i; k < j; k++)
        sorted[k].preference +=
          (weight * (far ? percentile : 1 - percentile)) / total
    }
  }
}
export function analyze(config) {
  const b = catalog.find((b) => b.name === config.business)
  const excluded = {
    area: 0,
    zoning: 0,
    height: 0,
    floor: 0,
    transit: 0,
    school: 0,
    proximity: 0,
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
            index,
            weight: rule.secondary ? 1 : 2,
            far: rule.relation === 'far',
          },
        ]
      : [],
  )
  const eligible = []
  for (const s of sites) {
    if (config.mode !== 'all' && s.mode !== config.mode) continue
    const r = rule(b.name, s.zone)
    if (config.area !== 'All Vancouver' && config.area !== s.area)
      excluded.area++
    else if (
      (config.zoning !== 'All districts' && r.status === 'Needs review') ||
      (config.zoning === 'Outright only' && r.status !== 'Outright use')
    )
      excluded.zoning++
    else if (
      s.mode === 'build' &&
      config.height != null &&
      config.height > r.height
    )
      excluded.height++
    else if (
      s.mode === 'build' &&
      config.floor != null &&
      config.floor > s.lot * r.fsr
    )
      excluded.floor++
    else if (config.maxTransit && s.transit > config.maxTransit)
      excluded.transit++
    else if (s.school < config.minSchool) excluded.school++
    else {
      const proximity = []
      for (const { rule, measure } of checks) {
        const hit = measure(s)
        if (
          rule.metres != null &&
          (rule.relation === 'within'
            ? hit.metres > rule.metres
            : hit.metres < rule.metres)
        )
          break
        proximity.push({
          ...hit,
          target: rule.target === 'place' ? rule.category : rule.target,
          relation: rule.relation,
          metres: Math.round(hit.metres),
        })
      }
      if (proximity.length !== checks.length) excluded.proximity++
      else {
        const result = score(s, b, config)
        if (result.people < config.minResidents) excluded.residents++
        else if (result.shops < config.minShops) excluded.storefronts++
        else if (
          config.maxRivals != null &&
          result.competition > config.maxRivals
        )
          excluded.rivals++
        else if (trafficActive(config) && !result.flow)
          excluded.trafficMissing++
        else if (config.minTraffic > 0 && result.flow.value < config.minTraffic)
          excluded.trafficMinimum++
        else {
          if (proximity.length) result.proximity = proximity
          eligible.push({ s, result, preference: 0 })
        }
      }
    }
  }
  if (preferences.length) preferenceRanks(eligible, preferences)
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
        75 * (right.preference - left.preference) +
        0.25 * (right.result.score - left.result.score)
      if (Math.abs(diff) > 1e-9) return diff
    }
    return (
      right.result.score - left.result.score ||
      left.s.id.localeCompare(right.s.id)
    )
  })
  const selected = []
  const positions = new Set()
  for (const c of eligible) {
    const position = c.s.lat + ',' + c.s.lon
    if (positions.has(position)) continue
    if (
      selected.every(
        ({ s }) => Math.hypot(c.s.x - s.x, c.s.y - s.y) >= config.separation,
      )
    ) {
      selected.push(c)
      positions.add(position)
    }
    if (selected.length === config.limit) break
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
    mappedRivals: rivalsFor(b).size,
    results: selected.map((c) => c.result),
  }
}
