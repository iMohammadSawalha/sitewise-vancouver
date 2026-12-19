import { streetButton } from './streets'
import { useEffect, useState } from 'react'
import L from 'leaflet'
import {
  contextLayers,
  areaLayers,
  isPointLayer,
  pointColor,
} from '../shared/context.js'
import { layers } from '../shared/map.js'
import { t, useLanguage, placeTitle, placeDetail } from './i18n.js'

const data = {}
// Candidate parcels: the reviewed QGIS study set plus the expanded parcels
// from candidates.py, so both maps outline every parcel a search can return.
function loadLots() {
  return Promise.all([
    loadLayer('lots-reviewed'),
    loadLayer('lots-extra'),
  ]).then(([reviewed, extra]) => ({
    type: 'FeatureCollection',
    features: [
      ...reviewed.features.map((f) => ({
        ...f,
        properties: { ...f.properties, tier: 'reviewed' },
      })),
      ...extra.features,
    ],
  }))
}
export function loadLayer(name) {
  if (name === 'lots')
    return (data.lots ??= loadLots().catch((error) => {
      delete data.lots
      throw error
    }))
  return (data[name] ??= fetch(
    isPointLayer(name)
      ? '/api/points?layer=' + encodeURIComponent(name)
      : '/data/' + (name === 'lots-reviewed' ? 'lots' : name) + '.json',
  )
    .then((r) => {
      if (!r.ok) throw Error('Layer unavailable')
      return r.json()
    })
    .catch((error) => {
      delete data[name]
      throw error
    }))
}
const fmt = (s) => s.toLocaleString('en-CA')
export function overlayStyle(name, color, f) {
  let p = f.properties,
    fillColor = color
  if (name === 'population')
    fillColor =
      Number(p.PopPerSqKm2021) > 12000
        ? '#005599'
        : Number(p.PopPerSqKm2021) > 6000
          ? '#20a1bb'
          : '#b8e2e1'
  if (name === 'zoning')
    fillColor = ['C-1', 'C-2', 'C-2A', 'C-2C1'].includes(p.zoning_district)
      ? color
      : '#adb0b8'
  // Parcels outside the reviewed schedules keep the outline colour with a
  // grey fill, so zoning review status shows at a glance.
  if (name === 'lots' && p.tier && p.tier !== 'reviewed') fillColor = '#adb0b8'
  return {
    color,
    fillColor,
    weight:
      name === 'areas'
        ? 1.6
        : contextLayers[name] && !areaLayers.includes(name)
          ? 3
          : 1,
    dashArray: name === 'areas' ? '5 4' : null,
    fillOpacity: name === 'areas' ? 0 : 0.35,
    opacity: 0.7,
  }
}
const tierName = {
  reviewed: 'Reviewed district',
  storefront: 'Storefront on the parcel, district not reviewed',
  district: 'Commercial or historic district, not reviewed',
}
export function overlayLabel(name, p) {
  if (name === 'lots')
    return [p.address, p.zone, p.tier && t(tierName[p.tier] ?? p.tier)]
      .filter(Boolean)
      .join(' · ')
  if (name === 'shoppingCentres')
    return [
      p.name === 'Unnamed shopping centre' ? t(p.name) : p.name,
      t('OpenStreetMap {tag}', { tag: p.tag }),
      t('{n} m² outline', { n: fmt(p.sqm) }),
    ].join(' · ')
  return name === 'population'
    ? t('{n} residents/km²', { n: fmt(Math.round(p.PopPerSqKm2021)) })
    : Object.entries(p)
        .map(([key, value]) =>
          ['streetuse', 'zoning_classification'].includes(key)
            ? t(value)
            : value,
        )
        .join(' · ')
}
function geo(layer, file, name, color, map) {
  const options = {
    style: (f) => overlayStyle(name, color, f),
    pointToLayer: (_, latlng) =>
      L.circleMarker(latlng, {
        radius: 4,
        color: '#fff',
        weight: 1,
        fillColor: color,
        fillOpacity: 1,
      }),
    onEachFeature(f, l) {
      const p = f.properties
      const el = document.createElement('span')
      el.textContent = overlayLabel(name, p)
      el.dir = 'auto'
      if (p.url?.startsWith('https://app.vancouver.ca/')) {
        el.textContent = p.intersection + ' · '
        const a = document.createElement('a')
        a.href = p.url
        a.target = '_blank'
        a.rel = 'noopener'
        a.textContent = t('Traffic study ↗')
        el.appendChild(a)
      }
      if (
        ['streets', 'arterials', 'collectors', 'quietStreets'].includes(name)
      ) {
        el.append(streetButton(f, (point) => map.fire('streetview', { point })))
      }
      l.bindPopup(el)
    },
  }
  L.geoJSON(file, options).addTo(layer)
}

function draw(group, key, file, map) {
  if (isPointLayer(key)) {
    for (const [lon, lat, name, detail, osm] of file) {
      const node = document.createElement('span')
      node.textContent = [
        placeTitle({ name, kind: key.slice(4) }),
        placeDetail(detail),
        osm,
      ]
        .filter(Boolean)
        .join(' · ')
      L.circleMarker([lat, lon], {
        radius: 4,
        weight: 1,
        color: '#fff',
        fillColor: pointColor(key),
        fillOpacity: 0.9,
      })
        .bindPopup(node)
        .addTo(group)
    }
    return file.length
  }
  if (key !== 'businesses') {
    geo(group, file, key, layers[key][1], map)
    return file.features?.length ?? file.length
  }
  for (const [, title, category, lon, lat, address] of file) {
    const el = document.createElement('span')
    el.textContent = [title, t(category), address].filter(Boolean).join(' · ')
    L.circleMarker([lat, lon], {
      radius: 3,
      weight: 0.6,
      color: 'white',
      fillOpacity: 0.85,
      fillColor: layers[key][1],
    })
      .bindPopup(el)
      .addTo(group)
  }
  return file.length
}

// Load the current site subsets together. Keep polygon fills below points
// regardless of which file reaches the browser first.
const order = [
  'population',
  'zoning',
  ...areaLayers,
  'areas',
  'parks',
  'lots',
  'shoppingCentres',
  'buildings',
  'homes',
  'streets',
  ...Object.keys(contextLayers).filter((key) => !areaLayers.includes(key)),
  'businesses',
  'traffic',
  'schools',
  'stations',
]
export function useOverlays(api, view, analysis, radius, site, city) {
  const lang = useLanguage()
  const [info, setInfo] = useState([])
  const keys = [
    ...order.filter((k) => view.layers.includes(k)),
    ...view.layers.filter(isPointLayer),
  ]
  const scoped = keys.filter(
    (k) => k === 'buildings' || k === 'homes' || view.within.includes(k),
  )
  const query = new URLSearchParams({ radius })
  if (scoped.length) {
    for (const k of scoped) query.append('layer', k)
    for (const s of site ? [site] : (analysis?.results ?? []))
      query.append('id', s.id)
  }
  const url = scoped.length ? '/api/map-features?' + query : null
  const selection = keys.join(',')
  useEffect(() => {
    const map = api.current
    const group = L.layerGroup().addTo(map)
    const controller = new AbortController()
    const { signal } = controller
    const subset = url
      ? fetch(url, { signal }).then((r) => {
          if (!r.ok) throw Error('Unavailable')
          return r.json()
        })
      : null
    setInfo(keys.map((key) => ({ key, status: 'loading' })))
    Promise.allSettled(
      keys.map(async (key) => {
        if (scoped.includes(key)) return [(await subset)[key]]
        if (key === 'stations')
          return Promise.all([loadLayer(key), loadLayer('rail')])
        return [await loadLayer(key)]
      }),
    ).then((files) => {
      if (signal.aborted) return
      setInfo(
        files.map((file, i) => {
          const key = keys[i]
          if (file.status === 'rejected') return { key, status: 'error' }
          const [features, rail] = file.value
          if (city)
            return {
              key,
              features,
              rail,
              count: features.features?.length ?? features.length,
              status: 'ready',
            }
          if (rail) geo(group, rail, key, layers[key][1])
          return {
            key,
            count: draw(group, key, features, map),
            status: 'ready',
          }
        }),
      )
    })
    return () => {
      controller.abort()
      group.remove()
    }
  }, [api, selection, url, lang, city])
  return info
}
