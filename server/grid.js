// Opportunity grid geometry. candidates.py lays 250 m squares on NAD83 /
// UTM zone 10N (EPSG:26910) and names each cell G{column}_{row}. The square
// is rebuilt here from its name and projected to WGS84 corners, so maps
// draw the exact cell rather than a square around its representative point.

// GRS80, which NAD83 uses. Inverse transverse Mercator by Krüger's series,
// accurate to well under a millimetre within a UTM zone.
const a = 6378137,
  f = 1 / 298.257222101,
  k0 = 0.9996,
  falseEasting = 500000,
  centralMeridian = (-123 * Math.PI) / 180
const n = f / (2 - f)
const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64)
const beta = [
  n / 2 - (2 / 3) * n ** 2 + (37 / 96) * n ** 3,
  n ** 2 / 48 + n ** 3 / 15,
  (17 / 480) * n ** 3,
]
const delta = [
  2 * n - (2 / 3) * n ** 2 - 2 * n ** 3,
  (7 / 3) * n ** 2 - (8 / 5) * n ** 3,
  (56 / 15) * n ** 3,
]

export function utmToLonLat(x, y) {
  const xi = y / (k0 * A),
    eta = (x - falseEasting) / (k0 * A)
  let xi1 = xi,
    eta1 = eta
  for (let j = 1; j <= 3; j++) {
    xi1 -= beta[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta)
    eta1 -= beta[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta)
  }
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1))
  let lat = chi
  for (let j = 1; j <= 3; j++) lat += delta[j - 1] * Math.sin(2 * j * chi)
  const lon = centralMeridian + Math.atan2(Math.sinh(eta1), Math.cos(xi1))
  return [(lon * 180) / Math.PI, (lat * 180) / Math.PI]
}

const round = (v) => Math.round(v * 1e6) / 1e6
// The cell's square as a GeoJSON polygon in WGS84, or null for a name that
// is not a grid cell.
export function cellPolygon(id, size = 250) {
  const m = /^G(-?\d+)_(-?\d+)$/.exec(id ?? '')
  if (!m) return null
  const x0 = Number(m[1]) * size,
    y0 = Number(m[2]) * size
  const ring = [
    [x0, y0],
    [x0 + size, y0],
    [x0 + size, y0 + size],
    [x0, y0 + size],
    [x0, y0],
  ].map(([x, y]) => utmToLonLat(x, y).map(round))
  return { type: 'Polygon', coordinates: [ring] }
}
