import { siteName } from './siteName'
import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown, Store, X } from 'lucide-react'
import L from 'leaflet'
import { formatRadius } from './units'
import { t, tp, iso, metres, useLanguage } from './i18n.js'

export function useCompetitors(analysis, enabled, received) {
  const [loaded, setLoaded] = useState(null)
  const ids = analysis?.results.map((s) => s.id) ?? []
  const params = new URLSearchParams({
    business: analysis?.config.business,
    radius: analysis?.config.radius,
  })
  // Edited competitor or archetype assumptions change who counts as a rival.
  const { competitors, archetype } = analysis?.config ?? {}
  if (competitors || archetype)
    params.set('settings', JSON.stringify({ competitors, archetype }))
  ids.forEach((id) => params.append('id', id))
  const key = enabled && ids.length ? params.toString() : ''
  const valid =
    received?.visible &&
    received.business === analysis?.config.business &&
    received.radius === analysis?.config.radius &&
    received.candidates.map((c) => c.id).join() === ids.join()
  useEffect(() => {
    if (!key || valid) return
    const controller = new AbortController()
    fetch('/api/competitors?' + key, { signal: controller.signal })
      .then((r) => r.json())
      .then((layer) => {
        if (!controller.signal.aborted) setLoaded({ key, layer })
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoaded({ key, layer: { error: 'Competitor data unavailable.' } })
      })
    return () => controller.abort()
  }, [key, valid])
  return !key
    ? null
    : valid
      ? received
      : loaded?.key === key
        ? loaded.layer
        : null
}
const distance = (d) =>
  '#' +
  d.rank +
  ' · ' +
  metres(d.metres) +
  (d.outside ? ' ' + t('(outside buffer)') : '')
function popup(items, results) {
  const box = document.createElement('div')
  box.className = 'feature-popup competitor-popup'
  for (const item of items) {
    const title = document.createElement('b')
    title.textContent = item.name
    title.dir = 'auto'
    const address = document.createElement('p')
    // OpenStreetMap points have no civic address.
    address.textContent =
      (item.address ? iso(item.address) : t('Mapped in OpenStreetMap')) +
      ' · ' +
      t('Possible competitor')
    box.append(title, address)
    for (const d of item.distances) {
      const line = document.createElement('div')
      line.textContent =
        distance(d) + ' · ' + siteName(results[d.rank - 1], results)
      box.append(line)
    }
  }
  return box
}

export function Competitors({ api, layer, analysis, onHide, onLocate }) {
  const lang = useLanguage()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const map = api.current
    const close = () => setOpen(false)
    const escape = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    document.addEventListener('keydown', escape, true)
    map.on('click dismisspanels', close)
    return () => {
      map.off('click dismisspanels', close)
      document.removeEventListener('keydown', escape, true)
    }
  }, [api, open])
  const markers = useRef(new Map())
  const places = layer?.places
  useEffect(() => {
    setOpen(false)
    if (onLocate || !places) return
    const map = api.current
    const group = L.layerGroup().addTo(map)
    const grouped = new Map()
    for (const p of places) {
      const key = p.lat + ',' + p.lon
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key).push(p)
    }
    const labels = []
    for (const items of grouped.values()) {
      const first = items[0]
      const title = items.map((p) => p.name).join(' · ')
      const icon = document.createElement('span')
      icon.className =
        'rival-dot' +
        (items.every((p) => p.distances.every((d) => d.outside))
          ? ' outside'
          : '')
      if (items.length > 1) icon.textContent = items.length
      const marker = L.marker([first.lat, first.lon], {
        title,
        alt: title,
        zIndexOffset: -200,
        icon: L.divIcon({
          className: 'rival-marker',
          html: icon,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
          popupAnchor: [0, -9],
        }),
      })
        .bindPopup(popup(items, analysis.results), { maxWidth: 300 })
        .addTo(group)
      for (const p of items) markers.current.set(p.id, marker)
      const text = document.createElement('span')
      text.textContent =
        first.name + (items.length > 1 ? ' +' + (items.length - 1) : '')
      icon.append(text)
      labels.push({ marker, text })
    }
    // Labels may move or hide to avoid collisions. The actual points stay fixed.
    function layout() {
      const size = map.getSize()
      const occupied = []
      for (const s of analysis.results) {
        const pt = map.latLngToContainerPoint([s.lat, s.lon])
        occupied.push([pt.x - 26, pt.y - 46, pt.x + 26, pt.y + 8])
      }
      const dots = labels.map(({ marker }) =>
        map.latLngToContainerPoint(marker.getLatLng()),
      )
      for (const { x, y } of dots) occupied.push([x - 9, y - 9, x + 9, y + 9])
      let visible = 0
      labels.forEach(({ text }, i) => {
        const { x, y } = dots[i]
        text.hidden = true
        if (visible >= 14 || x < 0 || x > size.x || y < 0 || y > size.y) return
        const w = Math.min(156, Math.ceil(text.textContent.length * 7.1 + 16))
        for (const [l, t] of [
          [x + 13, y - 11],
          [x - w - 13, y - 11],
          [x - w / 2, y - 36],
          [x - w / 2, y + 14],
        ]) {
          if (l < 3 || l + w > size.x - 3 || t < 70 || t > size.y - 45) continue
          if (
            occupied.some(
              ([a, b, c, d]) => l < c && l + w > a && t < d && t + 22 > b,
            )
          )
            continue
          occupied.push([l, t, l + w, t + 22])
          text.style.left = l - x + 9 + 'px'
          text.style.top = t - y + 9 + 'px'
          text.style.width = w + 'px'
          text.hidden = false
          visible++
          break
        }
      })
    }
    layout()
    map.on('moveend resize', layout)
    return () => {
      map.off('moveend resize', layout)
      group.remove()
      markers.current.clear()
    }
  }, [places, analysis, api, lang, onLocate])
  function locate(place) {
    if (onLocate) {
      setOpen(false)
      return onLocate({
        place,
        label: [
          place.name,
          place.address ?? t('Mapped in OpenStreetMap'),
          ...place.distances.map(distance),
        ].join(' · '),
        existing: true,
      })
    }
    const marker = markers.current.get(place.id)
    if (!marker) return
    setOpen(false)
    api.current.setView(
      marker.getLatLng(),
      Math.max(15.5, api.current.getZoom()),
      { animate: false },
    )
    marker.openPopup()
  }
  return (
    <div className="float competitor-key">
      <div className="line">
        <button
          className="rival-count"
          aria-expanded={open}
          disabled={!places}
          onClick={() => {
            if (!open) api.current.fire('dismisspanels').fire('dismisssearch')
            setOpen(!open)
          }}
        >
          <Store size={16} />
          {layer?.error
            ? t('Competitors unavailable')
            : !places
              ? t('Locating competitors…')
              : tp(
                  places.length,
                  '{n} possible competitor',
                  '{n} possible competitors',
                )}
          <ChevronDown size={14} />
        </button>
        <button onClick={onHide} aria-label={t('Hide competitors')}>
          <X size={15} />
        </button>
      </div>
      {places && layer.inside !== places.length && (
        <small>
          {t('{inside} within buffers · {outside} outside', {
            inside: layer.inside,
            outside: places.length - layer.inside,
          })}
        </small>
      )}
      {open && (
        <div className="rival-list">
          <p>
            {t(
              'Name matches in the Vancouver survey. Distances are from each numbered site. The nearest match is marked outside if none fall within {radius}.',
              { radius: formatRadius(layer.radius) },
            )}
          </p>
          {!places.length && (
            <p>{t('No matching storefront names were found.')}</p>
          )}
          {places.map((p) => (
            <button key={p.id} onClick={() => locate(p)}>
              <b>
                <bdi>{p.name}</bdi>
              </b>
              <small>
                <bdi>{p.address ?? t('Mapped in OpenStreetMap')}</bdi>
              </small>
              <small>{p.distances.map(distance).join('  /  ')}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
