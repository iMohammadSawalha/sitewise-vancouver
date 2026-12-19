import { askButton, mapReference } from './mapChat'
import { useEffect, useRef } from 'react'
import { Popup, LngLatBounds } from 'maplibre-gl'
import { layers } from '../shared/map'
import { isPointLayer, pointColor } from '../shared/context'
import { junctionName } from '../shared/traffic'
import { loadLayer, overlayStyle, overlayLabel } from './Overlays'
import { color as trafficColor } from './Traffic'
import { colors, info as placeInfo } from './Places'
import { kinds, detail } from './Context'
import { t, num, metres, placeTitle, placeDetail } from './i18n'

const collection = (features) => ({ type: 'FeatureCollection', features })
const point = (p) => ({ type: 'Point', coordinates: [p.lon, p.lat] })
const feature = (geometry, color, label, extras = {}) => ({
  type: 'Feature',
  geometry,
  properties: { color, label, ...extras },
})
const joined = (...parts) => parts.filter(Boolean).join(' · ')

// Keep large citywide layers separate from the shortlist so changing pins
// doesn't retile the streets or every storefront.
function catalogue(overlays) {
  const out = []
  for (const { key, features, rail } of overlays) {
    if (!features) continue
    const poi = isPointLayer(key)
    const color = poi ? pointColor(key) : layers[key][1]
    if (poi) {
      for (const [lon, lat, name, info, osm] of features)
        out.push(
          feature(
            point({ lon, lat }),
            color,
            joined(
              placeTitle({ name, kind: key.slice(4) }),
              placeDetail(info),
              osm,
            ),
          ),
        )
    } else if (key === 'businesses') {
      for (const [, name, category, lon, lat, address] of features)
        out.push(
          feature(
            point({ lon, lat }),
            color,
            joined(name, t(category), address),
          ),
        )
    } else {
      for (const f of [
        ...(rail?.features ?? []),
        ...(features.features ?? features),
      ]) {
        if (!f.geometry) continue
        const style = overlayStyle(key, color, f)
        out.push(
          feature(f.geometry, color, overlayLabel(key, f.properties), {
            fill: style.fillColor,
            opacity: style.fillOpacity,
            width: style.weight,
            dashed: !!style.dashArray,
            url: f.properties.url,
          }),
        )
      }
    }
  }
  return out
}

function buffer(site, radius) {
  const ring = []
  const angle = radius / 6371008.8
  const lat = (site.lat * Math.PI) / 180
  for (let i = 0; i < 96; i++) {
    const a = (i * Math.PI) / 48
    const y = Math.asin(
      Math.sin(lat) * Math.cos(angle) +
        Math.cos(lat) * Math.sin(angle) * Math.cos(a),
    )
    const x = Math.atan2(
      Math.sin(a) * Math.sin(angle) * Math.cos(lat),
      Math.cos(angle) - Math.sin(lat) * Math.sin(y),
    )
    ring.push([site.lon + (x * 180) / Math.PI, (y * 180) / Math.PI])
  }
  ring.push(ring[0])
  return feature(
    { type: 'Polygon', coordinates: [ring] },
    layers.radius[1],
    '',
    { dashed: true, opacity: 0.055 },
  )
}
function selections(data, sites, active, chosen) {
  const {
    areas,
    bounds,
    radius,
    showAllBuffers,
    placeData,
    rivals,
    flowData,
    context,
    visible,
    picked,
    hit,
  } = data
  const out = []
  if (bounds) {
    const { west: w, east: e, north: n, south: s } = bounds
    out.push(
      feature(
        {
          type: 'Polygon',
          coordinates: [
            [
              [w, n],
              [e, n],
              [e, s],
              [w, s],
              [w, n],
            ],
          ],
        },
        '#5246ce',
        '',
        { dashed: true, opacity: 0.04 },
      ),
    )
  }
  // Opportunity areas: dashed amber squares with a faint fill, so they
  // never read as the pins that mark premises.
  for (const a of areas ?? [])
    if (a.polygon)
      out.push(
        feature(
          a.polygon,
          '#b45309',
          joined(
            t('Opportunity area {n}', { n: a.position }),
            a.area,
            t('{score} / 100', { score: a.score }),
            t(
              'An area to investigate, scored like the premises. Not a listing or a zoning approval.',
            ),
          ),
          { dashed: true, fill: '#f59e0b', opacity: 0.14 },
        ),
      )
  if (radius)
    for (const site of active
      ? [active]
      : showAllBuffers
        ? sites
        : [chosen ?? sites[0]])
      if (site) out.push(buffer(site, radius))
  if (context && !context.error) {
    for (const p of [
      ...context.streets,
      ...context.buildings,
      ...context.parcels,
      ...context.places,
    ]) {
      if (p !== picked && !visible.includes(p.kind)) continue
      out.push(
        feature(
          p.geometry ?? point(p),
          p === picked ? '#ec6218' : kinds[p.kind][1],
          joined(...detail(p), metres(p.metres)),
          {
            width: p === picked ? 4 : 1.6,
            size: p === picked ? 9 : 5,
            opacity: 0.16,
          },
        ),
      )
    }
  }
  function place(p, color) {
    const label = joined(placeTitle(p), placeInfo(p))
    if (p.geometry) out.push(feature(p.geometry, color, label))
    if (Number.isFinite(p.lat))
      out.push(feature(point(p), color, label, { size: 8 }))
  }
  for (const p of rivals?.places ?? []) place(p, layers.competitors[1])
  if (Array.isArray(placeData))
    placeData.forEach((g, i) => {
      if (g.origin) place(g.origin, '#5834dd')
      for (const p of g.items)
        place(
          p,
          g.kind === 'competitor'
            ? layers.competitors[1]
            : colors[i % colors.length],
        )
    })
  for (const p of flowData?.rows ?? []) {
    const intensity = Math.min(1, p.value / (flowData.high || 1))
    out.push(
      feature(
        point(p),
        trafficColor(intensity),
        joined(
          junctionName(p.name),
          t(flowData.settings.mode),
          t(flowData.settings.period),
          num(p.value),
        ),
        { size: 5 + 4 * intensity, intensity },
      ),
    )
  }
  if (hit && !hit.site && !hit.existing)
    out.push(
      feature(hit.feature?.geometry ?? point(hit.place), '#5433df', hit.label, {
        width: 5,
        size: 9,
      }),
    )
  return out
}

const ids = ['catalogue', 'selection'].flatMap((source) =>
  ['fill', 'line', 'dash', 'circle'].map((type) => source + '-' + type),
)
export function installLayers(map) {
  for (const source of ['catalogue', 'selection']) {
    map.addSource(source, { type: 'geojson', data: collection([]) })
    function add(type, paint, filter, before = 'site-fill', suffix = type) {
      const id = source + '-' + suffix
      map.addLayer({ id, source, type, paint, filter }, before)
    }
    add(
      'fill',
      {
        'fill-color': ['coalesce', ['get', 'fill'], ['get', 'color']],
        'fill-opacity': ['coalesce', ['get', 'opacity'], 0.26],
      },
      ['==', '$type', 'Polygon'],
    )
    add(
      'line',
      {
        'line-color': ['get', 'color'],
        'line-width': ['coalesce', ['get', 'width'], 2],
        'line-opacity': 0.85,
      },
      ['all', ['!=', '$type', 'Point'], ['!=', 'dashed', true]],
    )
    add(
      'line',
      {
        'line-color': ['get', 'color'],
        'line-width': 2,
        'line-dasharray': [4, 3],
      },
      ['==', 'dashed', true],
      'site-fill',
      'dash',
    )
    if (source === 'selection')
      add(
        'heatmap',
        {
          'heatmap-weight': ['get', 'intensity'],
          'heatmap-radius': 34,
          'heatmap-opacity': 0.65,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(38,120,184,0)',
            0.15,
            '#2678b8',
            0.33,
            '#078e85',
            0.56,
            '#ec9723',
            0.8,
            '#ee5a2b',
            1,
            '#c82751',
          ],
        },
        ['has', 'intensity'],
        'labels',
      )
    add(
      'circle',
      {
        'circle-color': ['get', 'color'],
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          11,
          ['coalesce', ['get', 'size'], 2],
          17,
          ['coalesce', ['get', 'size'], 5],
        ],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#ffffff',
      },
      ['==', '$type', 'Point'],
      'labels',
    )
  }
}
function extent(geometry, box = new LngLatBounds()) {
  const extend = (coords) =>
    typeof coords[0] === 'number' ? box.extend(coords) : coords.forEach(extend)
  extend(geometry.coordinates)
  return box
}
function fit(map, box, maxZoom = 16) {
  if (box.isEmpty()) return
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  const side = Math.min(65, w * 0.17)
  map.fitBounds(box, {
    maxZoom,
    padding: {
      top: Math.min(130, h * 0.23),
      bottom: Math.min(200, h * 0.31),
      left: side,
      right: side,
    },
    bearing: map.getBearing(),
    pitch: map.getPitch(),
    duration: 500,
  })
}
function inspect(map, pos, items, ask) {
  const root = document.createElement('div')
  root.className = 'city-feature'
  const seen = new Set()
  for (const { label, url, location } of items) {
    if (!label || seen.has(label)) continue
    seen.add(label)
    const el = document.createElement('div')
    el.dir = 'auto'
    el.textContent = label
    if (url?.startsWith('https://app.vancouver.ca/')) {
      const a = document.createElement('a')
      a.href = url
      a.target = '_blank'
      a.rel = 'noopener'
      a.textContent = t('Traffic study ↗')
      el.append(a)
    }
    const selection = mapReference(label, location ?? pos)
    if (seen.size === 1) ask(selection)
    el.append(askButton(selection, ask))
    root.append(el)
  }
  if (seen.size)
    return new Popup({ offset: 10, maxWidth: '250px', focusAfterOpen: false })
      .setLngLat(pos)
      .setDOMContent(root)
      .addTo(map)
}

export function useCityLayers(map, data, sites, active, chosen, lang, choose) {
  const {
    overlays,
    placeData,
    flowData,
    rivals,
    areas,
    context,
    visible,
    picked,
    hit,
    showAllBuffers,
    radius,
    bounds,
    ready,
    target,
    navigation,
    revision,
    placeRevision,
  } = data
  const click = useRef(null)
  const popup = useRef(null)
  const state = useRef(data)
  state.current = data
  useEffect(() => {
    if (!map) return
    const features = catalogue(overlays)
    map.getSource('catalogue').setData(collection(features))
    map.getContainer().dataset.catalogue = features.length
    return () => popup.current?.remove()
  }, [map, overlays, lang])
  useEffect(() => {
    if (!map) return
    const features = selections(data, sites, active, chosen)
    map.getSource('selection').setData(collection(features))
    // Opportunity areas are counted apart from the premises selection.
    const drawn = (areas ?? []).filter((a) => a.polygon).length
    map.getContainer().dataset.selection = features.length - drawn
    map.getContainer().dataset.areas = drawn
    return () => popup.current?.remove()
  }, [
    map,
    sites,
    active,
    chosen,
    radius,
    showAllBuffers,
    placeData,
    rivals,
    flowData,
    context,
    visible,
    picked,
    hit,
    bounds,
    areas,
    lang,
  ])
  useEffect(() => {
    if (!map) return
    const inspectClick = (e) => {
      const { menu, search, hidePanels } = state.current
      hidePanels()
      popup.current?.remove()
      if (menu || search) return true
      const items = map
        .queryRenderedFeatures(e.point, { layers: ids })
        .map((f) => {
          if (f.geometry.type !== 'Point') return f.properties
          const [lon, lat] = f.geometry.coordinates
          return { ...f.properties, location: { lat, lon } }
        })
      popup.current = inspect(map, e.lngLat, items, state.current.askPlace)
      return !!popup.current
    }
    click.current = inspectClick
    return () => {
      click.current = null
      popup.current?.remove()
    }
  }, [map])
  useEffect(() => {
    if (data.menu || data.search) popup.current?.remove()
  }, [data.menu, data.search])
  const pending = useRef(true)
  useEffect(() => {
    pending.current = true
  }, [map, sites, active, target, navigation, revision, placeRevision])
  useEffect(() => {
    if (!map || !ready || !pending.current) return
    pending.current = false
    let live = true
    if (
      target === 'city' ||
      (typeof target === 'string' && target !== 'results')
    ) {
      loadLayer('areas')
        .then((file) => {
          if (!live) return
          const box = new LngLatBounds()
          for (const f of file.features)
            if (target === 'city' || f.properties.name === target)
              extent(f.geometry, box)
          fit(map, box)
        })
        .catch(() => {})
    } else if (placeData || rivals || flowData || showAllBuffers || bounds) {
      const box = new LngLatBounds()
      const include = (p) => box.extend([p.lon, p.lat])
      if (Array.isArray(placeData))
        for (const g of placeData) {
          for (const p of g.items) include(p)
          if (g.origin) include(g.origin)
        }
      for (const p of rivals?.places ?? []) include(p)
      if (
        flowData?.settings?.scope === 'city' &&
        (!sites.length || flowData.settings.street || flowData.settings.limit)
      ) {
        for (const p of flowData.rows) include(p)
      } else
        for (const site of active ? [active] : sites) {
          include(site)
          if (showAllBuffers && radius)
            extent(buffer(site, radius).geometry, box)
        }
      if (bounds)
        box
          .extend([bounds.west, bounds.south])
          .extend([bounds.east, bounds.north])
      fit(map, box)
    }
    return () => {
      live = false
    }
    // Only frame new navigation requests. Manual layer changes preserve the camera.
  }, [map, sites, active, target, navigation, revision, placeRevision, ready])
  useEffect(() => {
    if (!map || !hit) return
    if (hit.site) return choose(hit.site)
    const box = extent(hit.feature?.geometry ?? point(hit.place))
    fit(map, box, 17)
    popup.current?.remove()
    popup.current = inspect(
      map,
      box.getCenter(),
      [{ label: hit.label }],
      data.askPlace,
    )
  }, [map, hit])
  useEffect(() => {
    if (!map || !picked) return
    const box = extent(picked.geometry ?? point(picked))
    fit(map, box, 17)
    popup.current?.remove()
    popup.current = inspect(
      map,
      box.getCenter(),
      [{ label: joined(...detail(picked), metres(picked.metres)) }],
      data.askPlace,
    )
  }, [map, picked, lang])
  return click
}
