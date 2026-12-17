import { geometryDistance } from './proximity.js'
import { openSync, readFileSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { sitePoint } from './catchments.js'

const datasets = new Map()
const cache = new Map()
function readBlock(dataset, index) {
  const key = dataset.kind + index
  if (cache.has(key)) return cache.get(key)
  const [, , , , offset, length] = dataset.blocks[index]
  const bytes = Buffer.alloc(length)
  if (readSync(dataset.fd, bytes, 0, length, offset) !== length)
    throw Error('Incomplete footprint block')
  const rows = JSON.parse(gunzipSync(bytes))
  if (cache.size >= 6) cache.delete(cache.keys().next().value)
  cache.set(key, rows)
  return rows
}
export function footprintShape(kind, block, row) {
  return readBlock(datasets.get(kind), block)[row][5]
}
// Restrict I/O by block bounds, then measure the full projected geometry.
// Keep only a block and row number for retrieval of the final web polygons.
export function* footprints(kind, sites, radius) {
  const dataset = openDataset(kind)
  const origins = sites.map((s) => s.origin ?? sitePoint(s.id))
  for (const [block, [west, south, east, north]] of dataset.blocks.entries()) {
    if (
      Number.isFinite(radius) &&
      !origins.some(
        ([x, y]) =>
          Math.max(0, west - x, x - east) ** 2 +
            Math.max(0, south - y, y - north) ** 2 <=
          (radius + 0.01) ** 2,
      )
    )
      continue
    const rows = readBlock(dataset, block)
    for (let row = 0; row < rows.length; row++) {
      const [source, sqm, lon, lat, polygon] = rows[row]
      if (source.startsWith('outside:') && !Number.isFinite(radius)) continue
      const id = source.replace(/^outside:/, '')
      const item = {
        name: 'Building ' + id,
        kind,
        sqm,
        lon,
        lat,
        polygon,
        block,
        row,
      }
      if (kind === 'housing') item.osm = id
      yield item
      item.polygon = null
    }
  }
}

function openDataset(kind) {
  if (!datasets.has(kind)) {
    const base = new URL('../data/' + kind, import.meta.url)
    datasets.set(kind, {
      kind,
      blocks: JSON.parse(readFileSync(new URL(base + '-index.json'))),
      fd: openSync(new URL(base + '.blocks'), 'r'),
    })
  }
  return datasets.get(kind)
}

// Count whole blocks in constant time. Use polygon distances only at the buffer edge.
const totals = new Map()
export function countFootprints(kind, sites, radius, name) {
  const dataset = openDataset(kind)
  const key = kind + ':' + radius
  const reusable = !name && sites.length > 30
  if (reusable && totals.has(key)) {
    const counts = totals.get(key)
    return (s) => counts.get(s.id)
  }
  const origins = sites.map((site) => {
    const [lon, lat] = sitePoint(site.id)
    return { lon, lat, id: site.id, n: 0 }
  })
  const r2 = radius ** 2
  for (const [block, [w, s, e, n, , , size]] of dataset.blocks.entries()) {
    let shapes
    for (const point of origins) {
      const { lon: x, lat: y } = point
      if (
        Math.max(w - x, 0, x - e) ** 2 + Math.max(s - y, 0, y - n) ** 2 >
        (radius + 0.01) ** 2
      )
        continue
      if (
        !name &&
        Math.max(Math.abs(w - x), Math.abs(e - x)) ** 2 +
          Math.max(Math.abs(s - y), Math.abs(n - y)) ** 2 <=
          (radius - 0.01) ** 2
      ) {
        point.n += size
        continue
      }
      shapes ??= readBlock(dataset, block)
        .filter(
          ([id]) =>
            !name ||
            ('building ' + id).toLowerCase().includes(name.toLowerCase()),
        )
        .map((row) => {
          const polygon = row[4]
          const [a, b] =
            polygon.type === 'Polygon'
              ? polygon.coordinates[0][0]
              : polygon.coordinates[0][0][0]
          return { polygon, a, b }
        })
      for (const { polygon, a, b } of shapes) {
        if (
          (a - x) ** 2 + (b - y) ** 2 <= r2 ||
          geometryDistance(point, polygon, 1, 1) <= radius
        )
          point.n++
      }
    }
  }
  const counts = new Map(origins.map((p) => [p.id, p.n]))
  if (reusable) {
    if (totals.size >= 8) totals.delete(totals.keys().next().value)
    totals.set(key, counts)
  }
  return (s) => counts.get(s.id)
}
