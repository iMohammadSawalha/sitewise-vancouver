import {
  categories,
  canonical,
  normalize as normalizeType,
} from './placeIndex.js'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { z } from 'zod'
import { nearestShop, sitePoint } from './catchments.js'

const joinedTargets = ['residential building', 'residential area', 'main road']
const joins = JSON.parse(
  gunzipSync(
    readFileSync(new URL('../data/site-distances.json.gz', import.meta.url)),
  ),
)
const feature = z.object({
  target: z.enum([
    ...joinedTargets,
    'school',
    'station',
    'park',
    'street',
    'place',
    'storefront',
    'competitor',
  ]),
  category: z
    .string()
    .trim()
    .min(1)
    .max(70)
    .optional()
    .describe(
      'Required when target is place. Use an OpenStreetMap category from list_layers, e.g. library, roundabout, pharmacy, bus_stop, skyscraper.',
    ),
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe(
      'Optional mapped name, e.g. Stanley Park or Main Street. Omit for any feature of this type.',
    ),
})
export const distanceRule = z
  .union([
    feature.extend({
      relation: z.enum(['within', 'at least']),
      metres: z.number().min(1).max(50000),
    }),
    feature
      .extend({
        relation: z.enum(['near', 'far']),
        secondary: z
          .boolean()
          .optional()
          .describe('Lower priority preference, e.g. maybe.'),
      })
      .strict(),
  ])
  .refine(
    (rule) =>
      !joinedTargets.includes(rule.target) || (!rule.name && !rule.category),
    'Use street for named roads. Housing and arterial joins are unnamed.',
  )

// Use the original PyQGIS measurements for whole-layer school and rail tests.
// For named features use a local tangent plane on the exported web geometries.
const sources = {
  school: ['schools', 'school_name'],
  station: ['stations', 'station'],
  street: ['streets', 'hblock'],
}
const loaded = new Map()
const normalize = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const streetName = (name) =>
  normalize(name)
    .replace(/^\d+(?: \d+)? /, '')
    .replace(/^west /, 'w ')
    .replace(/^east /, 'e ')
    .replace(/\bstreet$/, 'st')
    .replace(/\b(avenue|ave)$/, 'av')
    .replace(/\broad$/, 'rd')
    .replace(/\bdrive$/, 'dr')
    .replace(/\bboulevard$/, 'blvd')
function targets(rule, stores, profile) {
  const { target, name } = rule
  let features
  if (target === 'place' || target === 'park') {
    const key = target === 'park' ? 'park' : canonical(rule.category ?? '')
    return (categories.get(key) ?? [])
      .filter(
        (p) =>
          !name ||
          normalizeType([p.name, p.detail].join(' ')).includes(
            normalizeType(name),
          ),
      )
      .map((p) => ({
        title: p.name,
        geometry: p.geometry ?? { type: 'Point', coordinates: [p.x, p.y] },
      }))
  }
  if (target === 'storefront' || target === 'competitor') {
    const pattern = new RegExp(profile.pattern, 'i')
    features = []
    for (const [id, title, , lon, lat] of stores.values()) {
      if (target === 'competitor' && !pattern.test(title)) continue
      features.push({
        id,
        title,
        geometry: { type: 'Point', coordinates: [lon, lat] },
      })
    }
  } else {
    if (!loaded.has(target)) {
      const [layer, key] = sources[target]
      const data = JSON.parse(
        readFileSync(
          new URL('../public/data/' + layer + '.json', import.meta.url),
        ),
      )
      loaded.set(
        target,
        data.features.map((f) => ({
          title: f.properties[key],
          geometry: f.geometry,
        })),
      )
    }
    features = loaded.get(target)
  }
  if (!name) return features
  if (target === 'street')
    return features.filter((f) => streetName(f.title) === streetName(name))
  const needle = normalize(name)
  if (!needle) return []
  const exact = features.filter((f) => normalize(f.title) === needle)
  return exact.length
    ? exact
    : features.filter((f) =>
        (' ' + normalize(f.title) + ' ').includes(' ' + needle + ' '),
      )
}

// Group large layers by the first vertex for locality. Expand each group's
// bounds over every vertex so a line crossing several cells cannot be missed.
function spatialGroups(features, projected) {
  const cell = projected ? 1000 : 0.01
  const groups = new Map()
  for (const feature of features) {
    const { type, coordinates } = feature.geometry
    const points =
      type === 'Point'
        ? [coordinates]
        : type === 'LineString'
          ? coordinates
          : coordinates.flat(type === 'MultiPolygon' ? 2 : 1)
    const [x, y] = points[0]
    const key = Math.floor(x / cell) + ',' + Math.floor(y / cell)
    if (!groups.has(key))
      groups.set(key, {
        west: Infinity,
        east: -Infinity,
        south: Infinity,
        north: -Infinity,
        items: [],
      })
    const group = groups.get(key)
    group.items.push(feature)
    for (const [lon, lat] of points) {
      group.west = Math.min(group.west, lon)
      group.east = Math.max(group.east, lon)
      group.south = Math.min(group.south, lat)
      group.north = Math.max(group.north, lat)
    }
  }
  return [...groups.values()]
}

export function geometryDistance(site, geom, scale, northScale = 111230) {
  const { lat, lon } = site
  const { type, coordinates } = geom
  if (type === 'Point')
    return Math.hypot(
      (coordinates[0] - lon) * scale,
      (coordinates[1] - lat) * northScale,
    )
  let best = Infinity
  function line(coords) {
    let inside = false
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1],
        b = coords[i]
      const x = (a[0] - lon) * scale,
        y = (a[1] - lat) * northScale
      const dx = (b[0] - a[0]) * scale,
        dy = (b[1] - a[1]) * northScale
      const t = Math.max(
        0,
        Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)),
      )
      best = Math.min(best, (x + t * dx) ** 2 + (y + t * dy) ** 2)
      if (a[1] > lat !== b[1] > lat && x - (y * dx) / dy > 0) inside = !inside
    }
    return inside
  }
  if (type === 'LineString') line(coordinates)
  else if (type === 'MultiLineString') coordinates.forEach(line)
  else
    for (const poly of type === 'Polygon' ? [coordinates] : coordinates) {
      let inside = false
      for (const ring of poly) if (line(ring)) inside = !inside
      if (inside) return 0
    }
  return Math.sqrt(best)
}

export function measurement(rule, stores, profile) {
  const column = joinedTargets.indexOf(rule.target)
  if (column >= 0)
    return (site) => {
      const [metres, source] = joins[site.id][column]
      return {
        metres,
        name: column === 0 ? 'residential building' : source,
        ...(column === 0 && { osm: source }),
      }
    }
  if (!rule.name && rule.target === 'school')
    return (site) => ({ name: site.schoolName, metres: site.school })
  if (!rule.name && rule.target === 'station')
    return (site) => ({ name: site.station, metres: site.transit })
  const features = targets(rule, stores, profile)
  if (!features.length)
    throw Error(
      'No mapped ' +
        rule.target +
        ' matches ' +
        (rule.name || rule.category || profile.name) +
        '. Ask for a different target.',
    )
  // Use the same projected points as the map and distance ranking.
  if (rule.target === 'competitor') {
    const ids = features.map((f) => f.id)
    return (site) => {
      const { id, metres } = nearestShop(site.id, ids)
      return { name: stores.get(id)[1], metres }
    }
  }
  const projected = rule.target === 'place' || rule.target === 'park'
  const groups = spatialGroups(features, projected)
  return (site) => {
    if (projected) {
      const [lon, lat] = sitePoint(site.id)
      site = { lon, lat }
    }
    const northScale = projected ? 1 : 111230
    const scale = projected ? 1 : 111320 * Math.cos((site.lat * Math.PI) / 180)
    let metres = Infinity,
      name
    for (const group of groups) {
      const dx =
        Math.max(group.west - site.lon, 0, site.lon - group.east) * scale
      const dy =
        Math.max(group.south - site.lat, 0, site.lat - group.north) * northScale
      if (dx * dx + dy * dy >= metres * metres) continue
      for (const f of group.items) {
        const d = geometryDistance(site, f.geometry, scale, northScale)
        if (d < metres) {
          metres = d
          name = f.title
        }
      }
    }
    return { name, metres }
  }
}
