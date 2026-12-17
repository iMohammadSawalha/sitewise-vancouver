import React, { useEffect, useState } from 'react'
import L from 'leaflet'
import { Undo2, X, Trash2, Ruler, Pentagon } from 'lucide-react'
import { t, num } from './i18n'
import { formatRadius } from './units'

// Spherical ring area, using the same Earth radius as Leaflet distances.
// Triangulate relative to the first vertex to avoid large cancelling terms.
function area(points) {
  const rad = Math.PI / 180
  let sum = 0
  for (const [i, p] of points.entries()) {
    const prev = points.at(i - 1),
      next = points[(i + 1) % points.length]
    sum +=
      (next.lng - prev.lng) *
      rad *
      (Math.sin(p.lat * rad) - Math.sin(points[0].lat * rad))
  }
  return (Math.abs(sum) * 6371000 ** 2) / 2
}
export default function MapMeasure({ map, sites, close }) {
  const [points, setPoints] = useState([])
  const [polygon, setPolygon] = useState(false)
  const undo = () => setPoints((old) => old.slice(0, -1))
  useEffect(() => {
    map.closePopup()
    const dbl = map.doubleClickZoom.enabled()
    map.doubleClickZoom.disable()
    const add = ({ latlng, containerPoint }) => {
      const rect = map.getContainer().getBoundingClientRect()
      const pin = Array.from(
        map.getContainer().querySelectorAll('.map-pin'),
      ).find((el) => {
        const r = el.getBoundingClientRect()
        const x = containerPoint.x + rect.left,
          y = containerPoint.y + rect.top
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
      })
      const site = sites.find((s) => s.id === pin?.dataset.site)
      let nearest = site ? 0 : 13
      if (site) latlng = L.latLng(site.lat, site.lon)
      for (const s of sites) {
        const point = L.latLng(s.lat, s.lon)
        const d = map.latLngToContainerPoint(point).distanceTo(containerPoint)
        if (d < nearest) {
          nearest = d
          latlng = point
        }
      }
      setPoints((old) => (old.at(-1)?.equals(latlng) ? old : [...old, latlng]))
    }
    const key = (e) => {
      if (
        document.querySelector('dialog[open]') ||
        e.target.closest('input,textarea,select,[contenteditable]')
      )
        return
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.stopPropagation()
        e.preventDefault()
        if (e.key === 'Escape') close()
        else undo()
      }
    }
    map.on('click', add)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      map.off('click', add)
      if (dbl) map.doubleClickZoom.enable()
    }
  }, [map, sites, close])
  useEffect(() => {
    const layer = L.layerGroup().addTo(map)
    const opts = {
      interactive: false,
      color: '#4834d4',
      weight: 3,
      fillOpacity: 0.15,
    }
    const shape = polygon && points.length >= 3 ? L.polygon : L.polyline
    shape(points, opts).addTo(layer)
    points.forEach((p) =>
      L.circleMarker(p, {
        ...opts,
        weight: 2,
        radius: 5,
        fillColor: '#fff',
        fillOpacity: 1,
      }).addTo(layer),
    )
    const preview = L.polyline([], {
      ...opts,
      dashArray: '5 5',
      weight: 2,
    }).addTo(layer)
    const move = (e) => {
      if (points.length)
        preview.setLatLngs([
          points.at(-1),
          e.latlng,
          ...(polygon ? [points[0]] : []),
        ])
    }
    const leave = () => preview.setLatLngs([])
    map.on('mousemove', move).on('mouseout movestart', leave)
    return () => {
      map.off('mousemove', move).off('mouseout movestart', leave)
      layer.remove()
    }
  }, [points, polygon, map])
  const length = points.reduce(
    (n, p, i) => n + (i || polygon ? p.distanceTo(points.at(i - 1)) : 0),
    0,
  )
  const distance = formatRadius(Math.round(length))
  const ready = polygon ? points.length >= 3 : points.length >= 2
  return (
    <div className="float measure-panel">
      <div className="line">
        <div className="measure-mode">
          <button aria-pressed={!polygon} onClick={() => setPolygon(false)}>
            <Ruler size={15} />
            {t('Distance')}
          </button>
          <button aria-pressed={polygon} onClick={() => setPolygon(true)}>
            <Pentagon size={15} />
            {t('Area')}
          </button>
        </div>
        <button
          title={t('Undo point')}
          aria-label={t('Undo point')}
          disabled={!points.length}
          onClick={undo}
        >
          <Undo2 size={17} />
        </button>
        <button
          title={t('Clear measurement')}
          aria-label={t('Clear measurement')}
          disabled={!points.length}
          onClick={() => setPoints([])}
        >
          <Trash2 size={16} />
        </button>
        <button
          title={t('Close ruler')}
          aria-label={t('Close ruler')}
          onClick={close}
        >
          <X size={19} />
        </button>
      </div>
      <output aria-live="polite">
        {ready ? (
          <>
            <bdi>
              {polygon
                ? '≈ ' + num(Math.round(area(points))) + ' ' + t('m²')
                : distance}
            </bdi>
            <small>
              {polygon
                ? t('Perimeter · {distance}', { distance })
                : t('Straight-line segments')}
            </small>
          </>
        ) : polygon ? (
          t('Tap at least three corners on the map.')
        ) : points.length ? (
          t('Choose the next point.')
        ) : (
          t('Choose a starting point on the map.')
        )}
      </output>
    </div>
  )
}
