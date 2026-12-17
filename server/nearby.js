import { shopIds, shopDistance, serviceDistances } from './catchments.js'
import { gunzipSync } from 'node:zlib'
import { existsSync, readFileSync } from 'node:fs'
import { profileFor, stores, premises } from './analysis.js'

const load = (name) =>
  JSON.parse(
    readFileSync(new URL('../public/data/' + name + '.json', import.meta.url)),
  ).features
const services = [
  ...load('schools').map((f) => ({ ...f, kind: 'school' })),
  ...load('stations').map((f) => ({ ...f, kind: 'station' })),
]
let index
const context = new URL('../data/context/', import.meta.url)
const split =
  !existsSync(new URL('../data/nearby.json.gz', import.meta.url)) &&
  existsSync(context)
function loadIndex(siteId) {
  if (split) {
    if (!/^[A-Za-z0-9]+$/.test(siteId)) throw Error('Invalid site ID')
    return JSON.parse(
      gunzipSync(readFileSync(new URL(siteId + '.gz', context))),
    )
  }
  index ??= JSON.parse(
    gunzipSync(
      readFileSync(new URL('../data/nearby.json.gz', import.meta.url)),
    ),
  )
  return index
}

export function nearbyBuildings(siteId) {
  const data = loadIndex(siteId)
  return data.sites[siteId].buildings.map(([id, metres]) => {
    const b = data.buildings[id]
    return { ...b.properties, metres, geometry: b.geometry }
  })
}

export function nearbyServices(siteId, radius, key) {
  const distances = serviceDistances(siteId)
  const kind = key === 'stations' ? 'station' : 'school'
  return services.flatMap((feature, i) =>
    feature.kind === kind && distances[i] <= radius ? [[i, feature]] : [],
  )
}

export function surroundings(site, business, map = false, radius = 500) {
  const index = loadIndex(site.id)
  const ids = index.sites[site.id]
  if (!ids) throw Error('Missing spatial context')
  const read = (key) =>
    ids[key].map(([id, metres]) => {
      const { geometry, properties } = index[key][id]
      return { ...properties, metres, ...(map ? { geometry } : {}) }
    })
  const buildings = read('buildings'),
    streets = read('streets'),
    parcels = read('parcels')
  const pattern = new RegExp(profileFor(business).pattern, 'i')
  const places = shopIds(site, radius).map((id) => {
    const [, name, category, lon, lat, address] = stores.get(id)
    return {
      name,
      category,
      kind: pattern.test(name) ? 'rival' : 'shop',
      address,
      lat,
      lon,
      metres: shopDistance(site.id, id),
    }
  })
  const distances = serviceDistances(site.id)
  for (const [i, f] of services.entries()) {
    const [lon, lat] = f.geometry.coordinates
    const metres = Math.round(distances[i])
    if (distances[i] <= radius)
      places.push({
        name: f.properties.station || f.properties.school_name,
        category: f.kind === 'school' ? 'School' : 'Rapid transit',
        lat,
        lon,
        metres,
        kind: f.kind,
      })
  }
  places.sort((a, b) => a.metres - b.metres || a.name.localeCompare(b.name))
  return {
    site: site.id,
    premises: premises(site),
    radius,
    parcels,
    streets: map ? streets : streets.slice(0, 8),
    footprintCount: buildings.length,
    buildings: map ? buildings : buildings.slice(0, 4),
    places: map
      ? places
      : places
          .filter((p) => p.kind !== 'shop')
          .slice(0, 12)
          .concat(places.filter((p) => p.kind === 'shop').slice(0, 8)),
    limits:
      '2015 historical outlines within 200 m, streets within 250 m, places within ' +
      radius +
      ' m. Parcel area is not unit floor area. Approximate survey points may coincide.',
  }
}
