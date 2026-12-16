import L from 'leaflet'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'

const cache = new Map()
async function tile(z, x, y) {
  const key = [z, x, y].join('-')
  if (!cache.has(key))
    cache.set(
      key,
      (async () => {
        const r = await fetch('/base/' + key + '.pbf')
        if (!r.ok || r.headers.get('content-type')?.includes('text/html'))
          return null
        return new VectorTile(
          new PbfReader(new Uint8Array(await r.arrayBuffer())),
        )
      })(),
    )
  return cache.get(key)
}
const land = {
  wood: '#b9ddbb',
  grass: '#cde8c2',
  wetland: '#b7ddcc',
  cemetery: '#cde7cc',
  pitch: '#bfdfb2',
  school: '#efe9de',
  hospital: '#f4e3e3',
  university: '#ebe7e0',
  industrial: '#e2e4e8',
  retail: '#efebe8',
  stadium: '#daebcd',
  sand: '#f8ebca',
}
const width = {
  motorway: 4.5,
  trunk: 3.6,
  primary: 3.2,
  secondary: 2.8,
  tertiary: 2.3,
  minor: 1.18,
  service: 0.55,
  path: 0.42,
}
function paint(ctx, t, z, size) {
  if (!t) return
  function each(key, callback) {
    const layer = t.layers[key]
    if (!layer) return
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i)
      callback(f, f.properties.class)
    }
  }
  function path(f, color, line = 0) {
    const scale = size / f.extent
    ctx.beginPath()
    for (const parts of f.loadGeometry()) {
      parts.forEach(({ x, y }, i) =>
        i === 0
          ? ctx.moveTo(x * scale, y * scale)
          : ctx.lineTo(x * scale, y * scale),
      )
    }
    if (line) {
      ctx.strokeStyle = color
      ctx.lineWidth = line
      ctx.stroke()
    } else {
      ctx.fillStyle = color
      ctx.fill('evenodd')
    }
  }
  each('landuse', (f, c) => {
    if (land[c]) path(f, land[c])
  })
  each('park', (f) => path(f, '#c4e5c3'))
  each('landcover', (f, c) => {
    if (land[c]) path(f, land[c])
  })
  each('water', (f) => path(f, '#a8d5ed'))
  each('waterway', (f) => path(f, '#a8d5ed', 1))
  if (z >= 14) each('building', (f) => path(f, '#dadbdb'))
  const roads = []
  each('transportation', (f, c) => {
    if (width[c] && (z > 13 || width[c] > 1)) roads.push([f, width[c]])
  })
  roads.sort((a, b) => a[1] - b[1])
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const s = 2 ** ((z - 12) * 0.42)
  for (const [f, w] of roads) if (w > 1.5) path(f, '#d2d3cf', w * s + 1.25)
  for (const [f, w] of roads) path(f, w > 3.3 ? '#fff3c6' : '#fff', w * s)
  if (z >= 13) {
    const labels = []
    each('transportation_name', (f, c) => {
      const name = f.properties.name
      if (!name || (width[c] < 2 && z < 15)) return
      for (const line of f.loadGeometry()) {
        const a = line[0],
          b = line.at(-1),
          d = size / f.extent
        const len = Math.hypot(a.x - b.x, a.y - b.y) * d
        if (len < name.length * 5 + 12) continue
        const x = ((a.x + b.x) * d) / 2,
          y = ((a.y + b.y) * d) / 2
        if (
          Math.min(x, y, size - x, size - y) < name.length * 2.6 ||
          labels.some((p) => Math.hypot(p.x - x, p.y - y) < 75)
        )
          continue
        labels.push({ x, y })
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(Math.atan((b.y - a.y) / (b.x - a.x)))
        ctx.font = '500 10px sans-serif'
        ctx.textAlign = 'center'
        ctx.strokeStyle = '#ffffffdf'
        ctx.lineWidth = 3
        ctx.strokeText(name, 0, 3)
        ctx.fillStyle = '#717985'
        ctx.fillText(name, 0, 3)
        ctx.restore()
      }
    })
  }
}
export const Atlas = L.GridLayer.extend({
  createTile({ z, x, y }, done) {
    const el = document.createElement('canvas')
    el.width = el.height = 512
    const ctx = el.getContext('2d')
    ctx.scale(2, 2)
    ctx.fillStyle = '#e9eae8'
    ctx.fillRect(0, 0, 256, 256)
    const base = Math.min(z, 13),
      scale = 2 ** (z - base),
      i = Math.floor(x / scale),
      j = Math.floor(y / scale)
    ctx.translate(i * scale * 256 - x * 256, j * scale * 256 - y * 256)
    tile(base, i, j)
      .then((t) => {
        paint(ctx, t, z, 256 * scale)
        done(null, el)
      })
      .catch((e) => done(e, el))
    return el
  },
})
const labels = [
  ['Vancouver', 49.27, -123.107, 'city'],
  ['English Bay', 49.285, -123.176, 'water'],
  ['Burrard Inlet', 49.303, -123.069, 'water'],
  ['Stanley Park', 49.3025, -123.144, 'park'],
  ['Queen Elizabeth Park', 49.2415, -123.112, 'park'],
  ['Trout Lake', 49.255, -123.062, 'park', 13],
  ['Downtown', 49.2826, -123.116, 'district'],
  ['Kitsilano', 49.264, -123.16],
  ['Mount Pleasant', 49.258, -123.099],
  ['West End', 49.289, -123.134],
  ['Gastown', 49.284, -123.104, 'small', 13],
  ['Strathcona', 49.275, -123.085],
  ['Grandview–Woodland', 49.275, -123.067],
  ['Hastings–Sunrise', 49.279, -123.038],
  ['Burnaby', 49.253, -122.991, 'district'],
  ['Fairview', 49.259, -123.135],
  ['Shaughnessy', 49.245, -123.14],
  ['Riley Park', 49.246, -123.1],
  ['Kensington', 49.245, -123.075],
  ['Renfrew', 49.254, -123.042],
  ['Collingwood', 49.239, -123.048],
  ['Kerrisdale', 49.231, -123.16],
  ['Oakridge', 49.229, -123.119],
  ['Sunset', 49.222, -123.09],
  ['Killarney', 49.224, -123.042],
  ['Marpole', 49.21, -123.128],
  ['West Point Grey', 49.267, -123.201],
  ['Dunbar', 49.249, -123.185],
  ['Arbutus Ridge', 49.248, -123.163],
  ['North Vancouver', 49.319, -123.07, 'district'],
  ['False Creek', 49.2709, -123.112, 'water', 13],
  ['Granville Island', 49.271, -123.134, 'small', 13],
  ['Yaletown', 49.274, -123.124, 'small', 13],
  ['Chinatown', 49.279, -123.099, 'small', 13],
  ['Pacific Spirit Park', 49.253, -123.211, 'park'],
  ['Deer Lake', 49.24, -122.972, 'water'],
  ['Fraser River', 49.202, -123.084, 'water'],
  ['Richmond', 49.18, -123.133, 'district'],
  ['UBC', 49.264, -123.248],
  ['Metrotown', 49.226, -123.002],
  ['Charleson Park', 49.267, -123.126, 'park', 14],
  ['VanDusen Botanical Garden', 49.238, -123.13, 'park', 13],
]
export function labelMap(map, group, results) {
  group.clearLayers()
  const z = map.getZoom()
  const slots = results.map(({ lat, lon }) => ({
    ...map.latLngToContainerPoint([lat, lon]).subtract([0, 17]),
    w: 31,
  }))
  for (const [name, lat, lon, style = 'district', min = 11] of labels) {
    if (z < min || (style === 'city' && z >= 14)) continue
    const { x, y } = map.latLngToContainerPoint([lat, lon]),
      w = name.length * (style === 'city' ? 6 : 3.85)
    if (
      slots.some(
        (p) => Math.abs(p.x - x) < p.w + w + 8 && Math.abs(p.y - y) < 23,
      )
    )
      continue
    slots.push({ x, y, w })
    L.marker([lat, lon], {
      pane: 'shadowPane',
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: 'place ' + style,
        iconSize: [200, 20],
        html: name,
      }),
    }).addTo(group)
  }
}
