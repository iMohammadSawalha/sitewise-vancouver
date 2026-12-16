import React, { useLayoutEffect, useRef } from 'react'
import L from 'leaflet'
import { Atlas } from './base'
import { bearing, destination } from './streets'
import { t } from './i18n.js'

// Independent north-up reference. The embed exposes the requested starting
// camera only. Never present this as a live position supplied by Google.
export default function Viewfinder({ point, heading, fov, aim, rank }) {
  const node = useRef(null)
  const control = useRef(null)
  const turn = useRef(aim)
  turn.current = aim
  useLayoutEffect(() => {
    const map = L.map(node.current, {
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.1,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      touchZoom: false,
      boxZoom: false,
      keyboard: false,
      zoomAnimation: false,
    })
    const distance = Math.max(30, point.metres || 0)
    const fit = () => {
      map.invalidateSize({ animate: false })
      const bounds = L.latLng(point).toBounds(distance * 2.5)
      map.setView(
        point,
        Math.min(18.8, map.getBoundsZoom(bounds, false, L.point(20, 68))),
        {
          animate: false,
        },
      )
    }
    fit()
    new Atlas({ noWrap: true }).addTo(map)
    const style = { interactive: false }
    L.geoJSON(point.geometry, {
      interactive: false,
      style: { color: '#fff', weight: 5 },
    }).addTo(map)
    if (point.target?.geometry)
      L.geoJSON(point.target.geometry, {
        interactive: false,
        style: { color: '#573cee', weight: 2, fillOpacity: 0.2 },
      }).addTo(map)
    const cone = L.polygon([], {
      ...style,
      color: '#146cbb',
      weight: 1,
      fillOpacity: 0.26,
    }).addTo(map)
    const axis = L.polyline([], {
      ...style,
      color: '#146cbb',
      weight: 2,
    }).addTo(map)
    const dot = (location, fillColor) =>
      L.circleMarker(location, {
        ...style,
        fillColor,
        fillOpacity: 1,
        color: 'white',
        radius: 6,
        weight: 2,
      }).addTo(map)
    if (point.target) {
      L.circleMarker(point.target, {
        ...style,
        color: '#6039e8',
        weight: 1.5,
        radius: 11,
        fillOpacity: 0.22,
      }).addTo(map)
      dot(point.target, '#6039e8')
    }
    dot(point, '#136cc0')
    map.on('click', ({ latlng }) => {
      if (map.distance(point, latlng) > 1) turn.current(bearing(point, latlng))
    })
    control.current = { cone, axis, distance }
    const ro = new ResizeObserver(fit)
    ro.observe(node.current)
    return () => {
      ro.disconnect()
      map.remove()
    }
  }, [point])
  useLayoutEffect(() => {
    const { cone, axis, distance } = control.current
    const end = (a) => destination(point, a, distance * 1.17)
    cone.setLatLngs([
      point,
      ...Array.from({ length: 25 }, (_, i) =>
        end(heading + fov * (i / 24 - 0.5)),
      ),
    ])
    axis.setLatLngs([point, end(heading)])
  }, [point, heading, fov])
  return (
    <div className="viewfinder">
      <div
        ref={node}
        className="aim-map"
        aria-label={t('Starting camera position and field of view')}
        title={t('Click to set the viewing direction')}
      />
      <span className="view-origin">{t('Starting viewpoint')}</span>
      <span className="north">{t('↑ N')}</span>
      <span className="view-angle">
        {t('{heading}° · {fov}° FOV', { heading, fov })}
      </span>
      <div className="view-key">
        <span>{t('Camera')}</span>
        {point.target && (
          <span>{rank ? t('Site #{n}', { n: rank }) : t('Target')}</span>
        )}
      </div>
    </div>
  )
}
