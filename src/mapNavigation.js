// The wheel and zoom buttons share one continuous gesture. Use Leaflet 1.9's
// pinch path so it transforms existing tiles and vectors between frames and
// dispatches one zoomend/moveend pair for the entire gesture.
export function mapNavigation(map, changed) {
  const el = map.getContainer()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let frame,
    timer,
    target,
    anchor,
    offset,
    last,
    active = false
  let restoring = false,
    index = -1
  const views = []
  const publish = () => {
    el.dataset.zoom = map.getZoom().toFixed(4)
    changed({ back: index > 0, forward: index < views.length - 1 })
  }
  function remember() {
    if (restoring || !el.clientWidth) return
    const center = map.getCenter(),
      zoom = map.getZoom()
    const prev = views[index]
    if (
      prev &&
      Math.abs(prev.zoom - zoom) < 0.0001 &&
      map.project(prev.center, zoom).distanceTo(map.project(center, zoom)) < 2
    )
      return
    views.splice(index + 1, Infinity, { center, zoom })
    if (views.length > 50) views.shift()
    index = views.length - 1
    publish()
  }
  function stop() {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    frame = null
    if (!active) return
    active = false
    map.fire('zoom')
    map._moveEnd(true)
  }
  function tick(now) {
    frame = null
    const amount = reduced.matches
      ? 1
      : 1 - Math.exp(-Math.max(1, now - last) / 44)
    const delta = target - map.getZoom()
    const zoom =
      Math.abs(delta) < 0.001 ? target : map.getZoom() + delta * amount
    last = now
    const center = map.unproject(
      map.project(anchor, zoom).subtract(offset),
      zoom,
    )
    map._move(map._limitCenter(center, zoom, map.options.maxBounds), zoom, {
      pinch: true,
      round: false,
    })
    if (zoom !== target) frame = requestAnimationFrame(tick)
    else timer = setTimeout(stop, 85)
  }
  function step(change, point = map.getSize().divideBy(2)) {
    if (map._animatingZoom || map.dragging.moving() || map.touchZoom._zooming)
      return
    const base = active ? target : map.getZoom()
    target = Math.max(
      map.getMinZoom(),
      Math.min(map.getMaxZoom(), base + change),
    )
    if (target === base) return
    clearTimeout(timer)
    const nextOffset = point.subtract(map.getSize().divideBy(2))
    if (!active || !offset.equals(nextOffset)) {
      offset = nextOffset
      anchor = map.containerPointToLatLng(point)
    }
    if (!active) {
      map._stop()
      map._moveStart(true)
      active = true
      last = performance.now() - 12
    }
    frame ??= requestAnimationFrame(tick)
  }
  function wheel(event) {
    if (
      event.target.closest('.leaflet-popup,.leaflet-control') ||
      !event.deltaY
    )
      return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 160 : 1
    // Trackpad pinch events arrive as ctrl+wheel with small pixel deltas.
    const delta = (-event.deltaY * unit) / (event.ctrlKey ? 64 : 160)
    step(
      Math.max(-1.5, Math.min(1.5, delta)),
      map.mouseEventToContainerPoint(event),
    )
  }
  function visit(direction) {
    stop()
    const next = views[index + direction]
    if (!next) return
    restoring = true
    map.closePopup()
    map.setView(next.center, next.zoom, { animate: false })
    restoring = false
    index += direction
    publish()
  }
  remember()
  map.on('moveend', remember)
  map.on('movestart resize', stop)
  el.addEventListener('wheel', wheel, { passive: false })
  el.addEventListener('pointerdown', stop, true)
  return {
    step,
    visit,
    stop,
    dispose() {
      map.off('moveend', remember)
      map.off('movestart resize', stop)
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', stop, true)
    },
  }
}

// Keep marker coordinates fixed. Only move their labels, with a leader to
// the original position whenever the pin would overlap a higher rank.
// Map controls drawn over the canvas, in canvas coordinates. Menus that open
// on demand are left out: they close before anyone reads the pins.
export function controlRects(canvas) {
  const host = canvas?.closest('section') ?? canvas?.parentElement
  if (!host) return []
  const box = canvas.getBoundingClientRect()
  return [
    ...host.querySelectorAll(
      '.float:not(.dropdown):not(.site-glance):not(.view-history), .map-controls button',
    ),
  ]
    .filter((el) => !el.closest('.leaflet-container, .dropdown'))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width && r.height)
    .map((r) => ({
      left: r.left - box.left,
      top: r.top - box.top,
      right: r.right - box.left,
      bottom: r.bottom - box.top,
    }))
}
// How far controls reach in from the top and bottom edges, so a fitted
// shortlist sits in the open part of the map. Each side keeps at least a
// third of the height free for the pins.
export function controlInsets(canvas) {
  const h = canvas?.clientHeight ?? 0
  let top = 0,
    bottom = 0
  for (const r of controlRects(canvas)) {
    if (r.top + r.bottom < h) top = Math.max(top, r.bottom)
    else bottom = Math.max(bottom, h - r.top)
  }
  const room = h * 0.66
  if (top + bottom > room) {
    const scale = room / (top + bottom)
    top *= scale
    bottom *= scale
  }
  return { top, bottom }
}
export function pinLayout(map, sites, blocked = []) {
  const occupied = []
  const size = map.getSize()
  // A numbered label is about 32 px across; keep its whole disc clear.
  const free = (x, y) =>
    blocked.every(
      (r) =>
        x < r.left - 18 ||
        x > r.right + 18 ||
        y < r.top - 18 ||
        y > r.bottom + 18,
    )
  const points = sites.map((s) => map.latLngToContainerPoint([s.lat, s.lon]))
  return points.map((point, i) => {
    // A pin outside the view keeps its label on its own point. Pulling it
    // inside would draw a place where it is not.
    if (point.x < 0 || point.y < 0 || point.x > size.x || point.y > size.y)
      return { dx: 0, dy: -24, shifted: false }
    const below = points.some(
      (other, j) =>
        j !== i &&
        other.y < point.y &&
        Math.hypot(other.x - point.x, other.y - point.y) < 42,
    )
    const offsets = [
      [0, below ? 24 : -24],
      [0, below ? -24 : 24],
    ]
    for (let ring = 1; ring <= 4; ring++) {
      const steps = ring * 6
      for (let j = 0; j < steps; j++) {
        const a = (j * 2 * Math.PI) / steps
        offsets.push([
          Math.round(Math.cos(a) * ring * 48),
          Math.round(Math.sin(a) * ring * 48),
        ])
      }
    }
    const available = ([x, y]) =>
      occupied.every(
        (other) =>
          Math.hypot(point.x + x - other.x, point.y + y - other.y) >= 43,
      )
    // Skip leader lines that would cross another numbered label.
    const clearLine = ([x, y]) =>
      occupied.every((other) => {
        const ox = other.x - point.x,
          oy = other.y - point.y
        const t = (x * ox + y * oy) / (x * x + y * y)
        return t <= 0 || t >= 1 || Math.hypot(ox - x * t, oy - y * t) > 19
      })
    const [dx, dy] =
      offsets.find(
        ([x, y]) =>
          point.x + x > 20 &&
          point.x + x < size.x - 20 &&
          point.y + y > 24 &&
          point.y + y < size.y - 24 &&
          free(point.x + x, point.y + y) &&
          available([x, y]) &&
          clearLine([x, y]),
      ) ??
      offsets.find(
        ([x, y]) =>
          point.x + x > 20 &&
          point.x + x < size.x - 20 &&
          point.y + y > 24 &&
          point.y + y < size.y - 24 &&
          available([x, y]) &&
          clearLine([x, y]),
      ) ??
      offsets.find(available) ??
      offsets[0]
    occupied.push({ x: point.x + dx, y: point.y + dy })
    return { dx, dy, shifted: dx !== 0 || Math.abs(dy) !== 24 }
  })
}
