import { maxPlaceQueries } from '../shared/map.js'
import { readFileSync } from 'node:fs'
import { categories, parks, stamp, normalize, canonical } from './placeIndex.js'
import { z } from 'zod'
import { profileFor, stores, sites as allSites } from './analysis.js'
import { competitorsFor } from './measures.js'
import { geometryDistance } from './proximity.js'
import { servicePoint, shopPoint, sitePoint } from './catchments.js'
import { footprints, footprintShape } from './footprints.js'

const groups = new Map(categories)
const load = (key) =>
  JSON.parse(
    readFileSync(new URL('../public/data/' + key + '.json', import.meta.url)),
  ).features
const neighbourhoods = load('areas')
function inArea(p, name) {
  if (p.area) return p.area === name
  const boundary = neighbourhoods.find((f) => f.properties.name === name)
  return boundary && geometryDistance(p, boundary.geometry, 1, 1) === 0
}
let service = 0
for (const [file, kind, key] of [
  ['schools', 'school', 'school_name'],
  ['stations', 'station', 'station'],
]) {
  groups.set(
    kind,
    load(file).map((f) => {
      const [lon, lat] = f.geometry.coordinates
      const [x, y] = servicePoint(service++)
      return { kind, name: f.properties[key], lon, lat, x, y }
    }),
  )
}
groups.set(
  'storefront',
  [...stores.values()].map(([id, name, detail, lon, lat, address]) => {
    const [x, y] = shopPoint(id)
    return { id, kind: 'storefront', name, detail, lon, lat, address, x, y }
  }),
)
// One search across named categories. Avoid returning the same OSM object
// several times just because it carries multiple category tags.
const allNamed = new Map()
for (const [kind, group] of groups) {
  for (const p of group) {
    if (!p.name || normalize(p.name) === kind) continue
    const id = p.osm ?? kind + ':' + p.name + ':' + p.lon + ':' + p.lat
    if (!allNamed.has(id) || allNamed.get(id).kind === 'landmark')
      allNamed.set(id, p)
  }
}
groups.set('any', [...allNamed.values()])
function originMatches(value) {
  const key = normalize(value)
  const matches = allSites.filter(
    (s) => normalize(s.id) === key || normalize(s.address) === key,
  )
  if (matches.length) return matches.map((s) => ({ ...s, name: s.address }))
  const named = groups.get('any')
  const exact = named.filter((p) => normalize(p.name) === key)
  const candidates = exact.length
    ? exact
    : named.filter((p) => normalize(p.name).includes(key))
  // The city parks layer provides the authoritative point on surface.
  const park = candidates.find(
    (p) => p.kind === 'park' && normalize(p.name) === key,
  )
  if (park) return [park]
  const first = candidates[0]
  if (!first) return []
  const other = candidates.find(
    (x) => Math.hypot(x.x - first.x, x.y - first.y) >= 30,
  )
  return other ? [first, other] : [first]
}
export const placeCatalog = {
  stamp,
  types: [...groups.keys(), 'competitor', 'building', 'housing'].sort(),
}
export const placeQueries = z
  .array(
    z.object({
      kind: z
        .string()
        .trim()
        .min(1)
        .max(70)
        .describe(
          'One category from list_layers. Examples: park, roundabout, skyscraper, tower, building, station, school, landmark, competitor, cafe, pharmacy, bus_stop, library.',
        ),
      near: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .optional()
        .describe(
          'Optional unique mapped place name as distance origin, e.g. Stanley Park. Uses its representative point instead of a candidate.',
        ),
      name: z
        .string()
        .trim()
        .min(1)
        .max(90)
        .optional()
        .describe('Optional substring of name, address or detail.'),
      sort: z
        .enum([
          'all',
          'nearest',
          'farthest',
          'largest',
          'smallest',
          'tallest',
          'famous',
        ])
        .default('all'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe('Top N. Defaults to one for ranked requests.'),
      range: z
        .union([z.enum(['buffer', 'city']), z.number().int().min(1).max(50000)])
        .optional()
        .describe(
          'Active buffer, citywide or explicit metres. Nearest defaults to citywide. With sites, other sorts default to buffer.',
        ),
      perSite: z
        .boolean()
        .optional()
        .describe(
          'Return top N for each candidate. Default is one combined selection.',
        ),
      offset: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe('Skip this many ordered matches for pagination.'),
      minHeight: z.number().min(50).max(1000).optional(),
      minArea: z
        .number()
        .min(0)
        .optional()
        .describe(
          'Minimum full park area or building footprint in square metres.',
        ),
      maxArea: z.number().min(0).optional(),
      minDistance: z
        .number()
        .min(0)
        .max(50000)
        .optional()
        .describe('Exclude places closer than this distance in metres.'),
    }),
  )
  .max(maxPlaceQueries)
const webParks = load('parks')
const parkWeb = new Map(
  parks.map((p, i) => {
    const feature = webParks[i]
    if (feature.properties.park_name !== p.name && p.name !== 'Unnamed park')
      throw Error('Mismatched park export')
    return [p, feature]
  }),
)
export function parkDistance(p, site) {
  const [lon, lat] = site.origin ?? sitePoint(site.id)
  return geometryDistance({ lon, lat }, p.geometry, 1, 1)
}
export function bufferParks(sites, radius) {
  return parks
    .filter((p) => sites.some((s) => parkDistance(p, s) <= radius))
    .map((p) => parkWeb.get(p))
}
function entries(kind, sites, business, max) {
  if (kind === 'competitor') {
    const b = profileFor(business)
    if (!b) return null
    const set = competitorsFor(b.competitors)
    const survey = groups.get('storefront').filter((p) => set.survey.has(p.id))
    // OSM places that the survey does not record, as point features.
    const osm = set.points
      .filter((p) => p.source === 'osm')
      .map((p) => ({
        id: p.id,
        osm: p.osm,
        kind: 'storefront',
        name: p.name,
        detail: p.category,
        lon: p.lon,
        lat: p.lat,
        x: p.x,
        y: p.y,
      }))
    return [...survey, ...osm]
  }
  if (kind === 'building' || kind === 'housing')
    return footprints(kind, sites, max)
  return groups.get(kind)
}
function distance(p, site) {
  if (p.kind === 'park') return parkDistance(p, site)

  const [x, y] = site.origin ?? sitePoint(site.id)
  if (p.polygon) return geometryDistance({ lon: x, lat: y }, p.polygon, 1, 1)
  return Math.hypot(x - p.x, y - p.y)
}
const metrics = {
  largest: 'sqm',
  smallest: 'sqm',
  tallest: 'height_m',
  famous: 'languages',
}
function select(q, sites, target, radius, business, geometry) {
  const kind = canonical(q.kind)
  const sort = q.sort
  const field = metrics[sort]
  const area =
    typeof target === 'string' && !['city', 'results'].includes(target)
      ? target
      : null
  let subset =
    typeof target === 'number' ? [sites[target - 1]].filter(Boolean) : sites
  const origins = q.near ? originMatches(q.near) : []
  const origin = origins.length === 1 ? origins[0] : null
  if (origin) subset = [{ origin: [origin.x, origin.y] }]
  const range =
    q.range ??
    (sort === 'nearest' || !subset.length || area || target === 'city'
      ? 'city'
      : 'buffer')
  const max = range === 'city' ? Infinity : range === 'buffer' ? radius : range
  const response = {
    kind,
    sort,
    range: range === 'buffer' ? radius : range,
    matched: 0,
    eligible: 0,
    items: [],
  }
  const fail = (note) => ({ ...response, note })
  if (q.near && !origin)
    return fail(
      origins.length
        ? 'Several mapped places match this origin. Specify a unique name or use a candidate number.'
        : 'No mapped origin matched that name.',
    )
  if (origin) {
    response.origin = { name: origin.name, lon: origin.lon, lat: origin.lat }
  }
  if (
    (q.minDistance ||
      Number.isFinite(max) ||
      ['nearest', 'farthest'].includes(sort) ||
      typeof target === 'number') &&
    !subset.length
  )
    return fail(
      'Select a ranked site first for that distance or footprint search.',
    )
  if (
    ['building', 'housing'].includes(kind) &&
    ['famous', 'tallest'].includes(sort)
  )
    return fail('No mapped matches have this measure.')
  const source = entries(kind, subset, business, max)
  if (!source)
    return fail(
      kind === 'competitor'
        ? 'Choose a business first.'
        : 'No such mapped category. Check list_layers for supported types.',
    )
  const name = q.name && normalize(q.name)
  const candidates = []
  const compare = (a, b) => {
    const sign = ['farthest', 'largest', 'tallest', 'famous'].includes(sort)
      ? -1
      : 1
    return (
      sign * ((field ? a.p[field] : a.d) - (field ? b.p[field] : b.d)) ||
      a.d - b.d ||
      a.p.name.localeCompare(b.p.name)
    )
  }
  let eligible = 0
  const keep = (q.offset ?? 0) + (q.limit ?? (sort === 'all' ? 500 : 1))
  for (const p of source) {
    if (origin && (p === origin || (p.osm && p.osm === origin.osm))) continue
    if (area && !inArea(p, area)) continue
    if (q.minArea != null && !(p.sqm >= q.minArea)) continue
    if (q.maxArea != null && !(p.sqm <= q.maxArea)) continue
    if (q.minHeight && !(p.height_m >= q.minHeight)) continue
    if (
      name &&
      !normalize([p.name, p.address, p.detail].join(' ')).includes(name)
    )
      continue
    const ds = subset.map((s) => {
      const d = distance(p, s)
      return d < (q.minDistance ?? 0) ? Infinity : d
    })
    const d = ds.length ? Math.min(...ds) : null
    if (ds.length && (!Number.isFinite(d) || d > max)) continue
    response.matched++
    if (field && p[field] == null) continue
    eligible++
    candidates.push({ p, ds, d })
    if (!q.perSite && candidates.length >= keep + 3000) {
      candidates.sort(compare)
      candidates.length = keep
    }
  }
  response.eligible = eligible
  const limit = q.limit ?? (sort === 'all' ? 500 : 1)
  const selected = new Map()
  const perSite = q.perSite && subset.length > 1
  for (let i = 0; i < (perSite ? subset.length : 1); i++) {
    const value = (row) => (field ? row.p[field] : perSite ? row.ds[i] : row.d)
    const sign = ['farthest', 'largest', 'tallest', 'famous'].includes(sort)
      ? -1
      : 1
    const rows = perSite
      ? candidates.filter((r) => Number.isFinite(r.ds[i]) && r.ds[i] <= max)
      : candidates
    rows.sort(
      !perSite
        ? compare
        : (a, b) =>
            sign * (value(a) - value(b)) ||
            a.d - b.d ||
            a.p.name.localeCompare(b.p.name),
    )
    for (const row of rows.slice(q.offset ?? 0, (q.offset ?? 0) + limit)) {
      if (!selected.has(row)) selected.set(row, [])
      if (perSite) selected.get(row).push(i + 1)
    }
  }
  response.totalSelected = selected.size
  for (const [row, ranks] of selected) {
    if (response.items.length >= 500) break
    const { p, ds } = row
    const { x, y, polygon, block, row: rowIndex, geometry: shape, ...item } = p
    if (geometry && block != null)
      item.geometry = footprintShape(kind, block, rowIndex)
    item.kind = kind === 'any' ? p.kind : kind
    if (geometry && shape)
      item.geometry = p.kind === 'park' ? parkWeb.get(p).geometry : shape
    if (ds.length) {
      item.distances = ds
        .flatMap((d, i) =>
          Number.isFinite(d) && d <= max && (!perSite || ranks.includes(i + 1))
            ? [
                {
                  ...(origin
                    ? { from: origin.name }
                    : { rank: typeof target === 'number' ? target : i + 1 }),
                  metres: Math.round(d),
                },
              ]
            : [],
        )
        .sort((a, b) => a.metres - b.metres)
    }
    response.items.push(item)
  }
  const notes = []
  if (origin)
    notes.push('Distances from the mapped point for ' + origin.name + '.')
  if (!response.matched) notes.push('No mapped matches in this search area.')
  if (field && response.eligible < response.matched)
    notes.push(
      response.eligible +
        ' of ' +
        response.matched +
        ' matches have this measure.',
    )
  if (sort === 'famous')
    notes.push(
      'Proxy for international coverage: Wikipedia language editions, not footfall or measured fame.',
    )
  if (kind === 'skyscraper' || kind === 'tower')
    notes.push(
      'OSM tagged heights only, including tower parts. Minimum ' +
        Math.max(q.minHeight ?? 0, kind === 'tower' ? 50 : 150) +
        ' m. Coverage is incomplete.',
    )
  if (kind === 'building') notes.push('Historical 2015 building footprints.')
  if (kind === 'housing')
    notes.push('Mapped housing only. Regional coverage is incomplete.')
  if (kind === 'roundabout')
    notes.push(
      'Includes mapped mini roundabouts. Distances use junction centres.',
    )
  if (kind === 'park')
    notes.push('Distance to park polygon. Area covers the entire park.')
  if (
    response.totalSelected > 500 ||
    (sort === 'all' && response.matched > 500 && !q.limit)
  )
    notes.push('Display capped at 500 matches.')
  if (notes.length) response.note = notes.join(' ')
  return response
}
export function explore(view, sites, radius, business, geometry = false) {
  return (view.places ?? []).map((q) =>
    select(q, sites, view.target, radius, business, geometry),
  )
}
