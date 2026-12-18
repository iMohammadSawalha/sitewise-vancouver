import { t, language } from './i18n.js'

// Project to metres around the click for small distances in Vancouver.
function lines(geometry) {
  return geometry.type === 'LineString'
    ? [geometry.coordinates]
    : geometry.coordinates
}

export function nearestStreet(features, point) {
  const xScale = 111320 * Math.cos((point.lat * Math.PI) / 180)
  let best
  for (const { geometry, properties } of features) {
    for (const line of lines(geometry)) {
      for (let i = 1; i < line.length; i++) {
        const [x, y] = line[i - 1]
        const dx = (line[i][0] - x) * xScale
        const dy = (line[i][1] - y) * 111320
        const px = (point.lng - x) * xScale
        const py = (point.lat - y) * 111320
        const d = dx * dx + dy * dy
        if (!d) continue
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / d))
        const metres = Math.hypot(px - t * dx, py - t * dy)
        if (!best || metres < best.metres)
          best = {
            lat: y + (t * dy) / 111320,
            lng: x + (t * dx) / xScale,
            metres,
            geometry,
            block: properties.hblock || 'Public street',
            roadClass: properties.streetuse,
            heading: (360 + (Math.atan2(dx, dy) * 180) / Math.PI) % 360,
          }
      }
    }
  }
  return best
}

export function streetCenter(feature) {
  const line = lines(feature.geometry)[0]
  const i = Math.max(1, Math.floor(line.length / 2))
  const [a, b] = [line[i - 1], line[i]]
  return nearestStreet([feature], {
    lng: (a[0] + b[0]) / 2,
    lat: (a[1] + b[1]) / 2,
  })
}

export function streetURL(point, embedKey) {
  const position = point.lat.toFixed(6) + ',' + point.lng.toFixed(6)
  const params = embedKey
    ? {
        key: embedKey,
        language: language(),
        location: position,
        radius: 50,
        source: 'outdoor',
      }
    : { api: 1, map_action: 'pano', viewpoint: position }
  const url = embedKey
    ? 'https://www.google.com/maps/embed/v1/streetview?'
    : 'https://www.google.com/maps/@?'
  return (
    url +
    new URLSearchParams({
      ...params,
      heading: Math.round(point.heading) % 360,
      pitch: 0,
      fov: point.fov ?? 85,
    })
  )
}

export function streetButton(feature, open) {
  const button = document.createElement('button')
  button.className = 'street-action'
  button.textContent = t('360° Street View')
  button.onclick = () => open(streetCenter(feature))
  return button
}

// Local east/north displacement, consistent with the street projection above.
export function bearing(from, to) {
  const east = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180)
  return (360 + (Math.atan2(east, to.lat - from.lat) * 180) / Math.PI) % 360
}

export function destination(from, degrees, metres) {
  const angle = (degrees * Math.PI) / 180
  return {
    lat: from.lat + (metres * Math.cos(angle)) / 111320,
    lng:
      from.lng +
      (metres * Math.sin(angle)) /
        (111320 * Math.cos((from.lat * Math.PI) / 180)),
  }
}

export function viewTarget(item) {
  const shape = item.geometry
  const target = {
    label:
      item.name ||
      item.address ||
      (item.kind === 'building'
        ? t('Building {id}', { id: item.id ?? '' })
        : t('Selected point')),
    address: item.address,
    kind: item.kind || 'site',
    siteId: item.kind && item.kind !== 'site' ? undefined : item.id,
    lat: item.lat,
    lng: item.lon ?? item.lng,
  }
  if (shape && ['Polygon', 'MultiPolygon'].includes(shape.type)) {
    const vertices = shape.coordinates.flat(shape.type === 'Polygon' ? 1 : 2)
    const x = vertices.map((v) => v[0]),
      y = vertices.map((v) => v[1])
    target.lng = (Math.min(...x) + Math.max(...x)) / 2
    target.lat = (Math.min(...y) + Math.max(...y)) / 2
    target.geometry = shape
  }
  return target
}

// Prefer the address street at corners, where the nearest line may be a side road.
function roadName(name) {
  return name
    ?.toUpperCase()
    .replace(/^[0-9 -]+/, '')
    .replace(/\bAVE(NUE)?\b/g, 'AV')
    .replace(/\bSTREET\b/g, 'ST')
    .trim()
}
export function facingStreet(streets, target) {
  const road = roadName(target.address)
  const front =
    road &&
    nearestStreet(
      streets.filter((f) => roadName(f.properties.hblock) === road),
      target,
    )
  let point = front?.metres <= 100 ? front : nearestStreet(streets, target)
  if (!point || point.metres > 100) return null
  // A survey point on the centreline has no stable viewing angle. Back up along the line.
  if (point.metres < 4) {
    const feature = {
      geometry: point.geometry,
      properties: { hblock: point.block, streetuse: point.roadClass },
    }
    const options = [-12, 12].map((m) =>
      nearestStreet([feature], destination(point, point.heading, m)),
    )
    const best = options.sort((a, b) => a.metres - b.metres)[0]
    point = {
      ...best,
      metres: Math.hypot(
        (target.lat - best.lat) * 111320,
        (target.lng - best.lng) *
          111320 *
          Math.cos((target.lat * Math.PI) / 180),
      ),
    }
  }
  return {
    ...point,
    target,
    roadHeading: point.heading,
    heading: bearing(point, target),
  }
}

export function aimButton(map, getTarget) {
  const button = document.createElement('button')
  button.className = 'street-action'
  button.textContent = t('View in 360°')
  button.onclick = () =>
    map.fire('streetview', { near: getTarget(), panorama: true })
  return button
}

export function streetQuery(query) {
  return query
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(
      /\b(east|west|north|south|street|avenue|boulevard|road|drive|place)\b/g,
      (word) =>
        ({
          east: 'e',
          west: 'w',
          north: 'n',
          south: 's',
          street: 'st',
          avenue: 'av',
          boulevard: 'blvd',
          road: 'rd',
          drive: 'dr',
          place: 'pl',
        })[word],
    )
}

// City block names arrive in capitals, such as "3200 E BROADWAY". Show them
// in the usual mixed case. Compass letters stay capitals and ordinals keep a
// lowercase suffix. Names that already use lowercase are returned unchanged.
const compass = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'])
export function blockName(text) {
  if (typeof text !== 'string' || /[a-z]/.test(text)) return text
  return text.toLowerCase().replace(/[a-z][a-z.']*/g, (word, at, all) => {
    const upper = word.toUpperCase()
    if (compass.has(upper)) return upper
    // Ordinals such as 4th or 43rd follow their digits.
    if (/\d$/.test(all.slice(0, at))) return word
    if (word === 'av') return 'Ave'
    if (/^mc./.test(word)) return 'Mc' + word[2].toUpperCase() + word.slice(3)
    return word.replace(
      /(^|[.'])([a-z])/g,
      (m, mark, c) => mark + c.toUpperCase(),
    )
  })
}
