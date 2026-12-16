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
    ? { key: embedKey, location: position, radius: 50, source: 'outdoor' }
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
      fov: 85,
    })
  )
}

export function streetButton(feature, open) {
  const button = document.createElement('button')
  button.className = 'street-action'
  button.textContent = '360° Street View'
  button.onclick = () => open(streetCenter(feature))
  return button
}
