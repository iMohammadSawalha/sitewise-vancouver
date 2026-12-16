import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
export const { points, parks, stamp } = JSON.parse(
  gunzipSync(readFileSync(new URL('../data/places.json.gz', import.meta.url))),
)
export const categories = new Map()
for (const point of points) {
  if (!categories.has(point.kind)) categories.set(point.kind, [])
  categories.get(point.kind).push(point)
}
categories.set('park', parks)
categories.set(
  'skyscraper',
  categories.get('tower').filter((p) => p.height_m >= 150),
)
const aliases = {
  parks: 'park',
  competitors: 'competitor',
  roundabouts: 'roundabout',
  traffic_circle: 'roundabout',

  skyscrapers: 'skyscraper',
  high_rise: 'tower',
  tall_building: 'tower',
  coffee_shop: 'cafe',
  bus_station_stop: 'bus_stop',
  gym: 'fitness_centre',

  subway_station: 'station',
  rapid_transit: 'station',
  transit_station: 'station',
  pharmacies: 'pharmacy',
  libraries: 'library',
  restroom: 'toilets',
  gas_station: 'fuel',
  playgrounds: 'playground',
}
export const normalize = (s) => s.toLowerCase().trim().replace(/[ -]+/g, '_')
export function canonical(s) {
  const key = normalize(s)
  if (categories.has(key)) return key
  return aliases[key] ?? (key.endsWith('s') ? key.slice(0, -1) : key)
}
