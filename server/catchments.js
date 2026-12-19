import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

// QGIS native:buffer with 32 segments per quadrant. Each edge is a half-plane
// with an outward unit normal and offset r*cos(pi/128) from the candidate.
const normals = Array.from({ length: 128 }, (_, i) => {
  const theta = ((2 * i + 1) * Math.PI) / 128
  return [Math.cos(theta), Math.sin(theta)]
})
function ringArea(points) {
  if (points.length < 3) return 0
  // Shift the origin before summing to preserve precision at UTM northings.
  const [x, y] = points[0]
  let twice = 0
  for (let i = 2; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    twice += (a[0] - x) * (b[1] - y) - (a[1] - y) * (b[0] - x)
  }
  return Math.abs(twice) / 2
}
function prepareRing(points, density) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const w = Math.min(...xs),
    e = Math.max(...xs),
    s = Math.min(...ys),
    n = Math.max(...ys)
  return {
    points,
    density,
    area: ringArea(points),
    cx: (e + w) / 2,
    cy: (s + n) / 2,
    hw: (e - w) / 2,
    hh: (n - s) / 2,
  }
}
let data
function source() {
  if (!data) {
    const { polygons, sites, shops, services } = JSON.parse(
      gunzipSync(
        readFileSync(new URL('../data/catchments.json.gz', import.meta.url)),
      ),
    )
    const rings = polygons.flatMap(([density, rings]) =>
      rings.map((pts, i) => prepareRing(pts, i ? -density : density)),
    )
    // Candidates added after the QGIS export (candidates.py) use their own
    // projected coordinates. QGIS candidates keep full-precision points.
    for (const [id, point] of extra) sites[id] ??= point
    data = {
      rings,
      sites,
      shops,
      services,
      shopPoints: new Map(shops.map(([id, x, y]) => [id, [x, y]])),
      shopGrid: grid(shops),
    }
  }
  return data
}
const extra = new Map()
export function registerSites(rows) {
  for (const s of rows) {
    extra.set(s.id, [s.x, s.y])
    if (data) data.sites[s.id] ??= [s.x, s.y]
  }
}
// A 250 m bucket index keeps buffer queries proportional to the points nearby.
const cell = 250
function grid(points) {
  const buckets = new Map()
  for (const p of points) {
    const key = Math.floor(p[1] / cell) + ',' + Math.floor(p[2] / cell)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(p)
  }
  return buckets
}
function* bucketsNear(buckets, x, y, radius) {
  const x0 = Math.floor((x - radius) / cell),
    x1 = Math.floor((x + radius) / cell)
  const y0 = Math.floor((y - radius) / cell),
    y1 = Math.floor((y + radius) / cell)
  for (let i = x0; i <= x1; i++)
    for (let j = y0; j <= y1; j++) {
      const b = buckets.get(i + ',' + j)
      if (b) yield b
    }
}

function clippedArea(ring, x, y, r, offset) {
  const dx = ring.cx - x,
    dy = ring.cy - y
  const nearX = Math.max(0, Math.abs(dx) - ring.hw),
    nearY = Math.max(0, Math.abs(dy) - ring.hh)
  if (nearX * nearX + nearY * nearY >= r * r) return 0
  if (
    (Math.abs(dx) + ring.hw) ** 2 + (Math.abs(dy) + ring.hh) ** 2 <=
    offset * offset
  )
    return ring.area
  let poly = ring.points
  // Sutherland-Hodgman clipping. Only cut edges that overlap the ring bounds.
  for (const [nx, ny] of normals) {
    const middle = nx * dx + ny * dy - offset
    const extent = Math.abs(nx) * ring.hw + Math.abs(ny) * ring.hh
    if (middle <= -extent) continue
    if (middle >= extent) return 0
    const output = []
    let a = poly.at(-1),
      da = (a[0] - x) * nx + (a[1] - y) * ny - offset
    for (const b of poly) {
      const db = (b[0] - x) * nx + (b[1] - y) * ny - offset
      if (da > 0 !== db > 0) {
        const t = da / (da - db)
        output.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
      }
      if (db <= 0) output.push(b)
      a = b
      da = db
    }
    if (output.length < 3) return 0
    poly = output
  }
  return ringArea(poly)
}

const populations = new Map()
export function populationAt(id, radius) {
  if (!populations.has(radius)) {
    if (populations.size >= 4)
      populations.delete(populations.keys().next().value)
    populations.set(radius, new Map())
  }
  const values = populations.get(radius)
  if (!values.has(id)) {
    const { rings, sites } = source(),
      [x, y] = sites[id]
    const offset = radius * Math.cos(Math.PI / 128)
    let total = 0
    for (const ring of rings)
      total += ring.density * clippedArea(ring, x, y, radius, offset)
    values.set(id, Math.round(total))
  }
  return values.get(id)
}

export function shopIds(site, radius, sorted = true) {
  if (radius === 500 && site.nearby) return site.nearby
  const { sites, shopGrid } = source(),
    [x, y] = sites[site.id] ?? [site.x, site.y]
  const matches = []
  for (const bucket of bucketsNear(shopGrid, x, y, radius))
    for (const point of bucket) {
      const dx = point[1] - x,
        dy = point[2] - y
      if (dx * dx + dy * dy <= radius * radius) matches.push(point[0])
    }
  return sorted ? matches.sort((a, b) => a - b) : matches
}

// Compare squared distances in the project's metre CRS before rounding for display.
export function nearestShop(siteId, ids) {
  const { sites, shopPoints } = source()
  const [x, y] = sites[siteId]
  let squared = Infinity,
    id = null
  for (const candidate of ids) {
    const [a, b] = shopPoints.get(candidate)
    const d = (x - a) ** 2 + (y - b) ** 2
    if (d < squared) {
      squared = d
      id = candidate
    }
  }
  return id === null ? null : { id, metres: Math.sqrt(squared) }
}

export function shopDistance(siteId, shopId) {
  const { sites, shopPoints } = source()
  const [x, y] = sites[siteId],
    [a, b] = shopPoints.get(shopId)
  return Math.round(Math.hypot(x - a, y - b))
}

export function serviceDistances(id) {
  const { sites, services } = source(),
    [x, y] = sites[id]
  return [...services.schools, ...services.stations].map(([a, b]) =>
    Math.hypot(x - a, y - b),
  )
}

export function servicePoint(i) {
  const { schools, stations } = source().services
  return i < schools.length ? schools[i] : stations[i - schools.length]
}
export function shopPoint(id) {
  return source().shopPoints.get(id)
}
export function sitePoint(id) {
  return source().sites[id]
}
