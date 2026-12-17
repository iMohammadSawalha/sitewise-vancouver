import React, { useEffect, useRef, useState } from 'react'
import { Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { RotateCcw, RotateCw, X, Scan, MapPin } from 'lucide-react'
import { loadLayer } from './Overlays'
import { nearestStreet, facingStreet, viewTarget } from './streets'
import { StreetCard } from './StreetView'
import { t, iso, useLanguage } from './i18n.js'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
setWorkerUrl(workerUrl)

const flat = (name, color) => ({
  id: name,
  type: 'fill',
  source: 'base',
  'source-layer': name,
  paint: { 'fill-color': color },
})
const style = () => ({
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    base: {
      type: 'vector',
      tiles: [location.origin + '/base/{z}-{x}-{y}.pbf'],
      minzoom: 11,
      maxzoom: 13,
    },
    city: {
      type: 'vector',
      tiles: [location.origin + '/buildings/{x}-{y}.pbf'],
      minzoom: 14,
      maxzoom: 14,
      bounds: [-123.23, 49.19, -123.014, 49.325],
    },
  },
  layers: [
    {
      id: 'land',
      type: 'background',
      paint: { 'background-color': '#ebeae5' },
    },
    flat('landuse', [
      'match',
      ['get', 'class'],
      'residential',
      '#e9e7e1',
      'commercial',
      '#f0e5db',
      'industrial',
      '#e2e2e4',
      'grass',
      '#d4e7cb',
      '#eae7e3',
    ]),
    flat('landcover', '#cbe3c0'),
    flat('park', '#c2e2b8'),
    flat('water', '#92cada'),
    ...['edge', 'road'].map((id, i) => ({
      id,
      type: 'line',
      source: 'base',
      'source-layer': 'transportation',
      filter: ['!in', 'class', 'rail', 'ferry'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': i ? '#fffefa' : '#d3d4d0',
        'line-width': [
          'interpolate',
          ['exponential', 2],
          ['zoom'],
          13,
          i ? 1.4 : 2,
          18,
          [
            'match',
            ['get', 'class'],
            ['primary', 'secondary', 'trunk', 'motorway'],
            i ? 61 : 65,
            ['path', 'service'],
            i ? 9 : 12,
            i ? 30 : 34,
          ],
        ],
      },
    })),
    {
      id: 'buildings',
      type: 'fill-extrusion',
      source: 'city',
      'source-layer': 'buildings',
      paint: {
        'fill-extrusion-color': [
          'match',
          ['get', 'method'],
          'height',
          '#89aac4',
          'levels',
          '#b2c7da',
          '#d5d3cb',
        ],
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-opacity': 0.95,
      },
    },
    {
      id: 'labels',
      type: 'symbol',
      source: 'base',
      'source-layer': 'transportation_name',
      layout: {
        'symbol-placement': 'line',
        'text-font': ['Noto Sans Regular'],
        'text-field': ['get', 'name'],
        'text-size': 13,
        'text-pitch-alignment': 'viewport',
      },
      paint: {
        'text-color': '#45576b',
        'text-halo-color': '#ffffff',
        'text-halo-width': 2,
      },
    },
  ],
})
export default function City3D({ origin, sites, street, embedKey, close }) {
  const lang = useLanguage()
  const pins = useRef([])
  const node = useRef(null),
    api = useRef(null)
  const [error, setError] = useState(''),
    [ready, setReady] = useState(false)
  const [detail, setDetail] = useState(null),
    [tilt, setTilt] = useState(54)
  const camera = {
    center: [origin.lng, origin.lat],
    zoom: origin.zoom,
    pitch: 54,
    bearing: -23,
  }
  useEffect(() => {
    let map,
      live = true
    try {
      map = new Map({
        container: node.current,
        style: style(),
        ...camera,
        minZoom: 14.1,
        maxZoom: 19,
        maxPitch: 70,
        maxBounds: [
          [-123.263, 49.175],
          [-122.985, 49.34],
        ],
        attributionControl: false,
        canvasContextAttributes: { antialias: true },
      })
    } catch {
      setError(
        '3D needs WebGL 2. Enable graphics acceleration or use the 2D map.',
      )
      return
    }
    api.current = map
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right')
    map.on('load', () => {
      setReady(true)
      map.addSource('block', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })
      map.addLayer(
        {
          id: 'picked-block',
          type: 'line',
          source: 'block',
          paint: { 'line-color': '#15758c', 'line-width': 7 },
        },
        'buildings',
      )
    })
    map.on('pitchend', () => setTilt(Math.round(map.getPitch())))
    map.on('webglcontextlost', () =>
      setError('3D rendering stopped. Return to 2D and reopen the view.'),
    )
    let selection = 0
    map.on('click', async (e) => {
      if (!map.getLayer('buildings')) return
      const seq = ++selection
      const building = map.queryRenderedFeatures(e.point, {
        layers: ['buildings'],
      })[0]
      if (building) {
        setDetail({
          building: building.properties,
          geometry: building.geometry,
        })
        return
      }
      try {
        const roads = await loadLayer('streets')
        if (!live || selection !== seq) return
        const point = nearestStreet(roads.features, e.lngLat)
        setDetail(point && point.metres < 45 ? { point } : null)
      } catch {
        if (live) setDetail({ message: 'Street data unavailable.' })
      }
    })
    pins.current = []
    sites.forEach((site, i) => {
      const el = document.createElement('button')
      el.className = 'city-pin'
      el.textContent = String(i + 1)
      pins.current.push([el, site])
      el.onclick = (e) => {
        e.stopPropagation()
        selection++
        map.easeTo({ center: [site.lon, site.lat], zoom: 17, duration: 450 })
        setDetail({ site })
      }
      new Marker({ element: el, anchor: 'bottom', occludedOpacity: 1 })
        .setLngLat([site.lon, site.lat])
        .addTo(map)
    })
    labelPins()
    const observer = new ResizeObserver(() => map.resize())
    observer.observe(node.current)
    return () => {
      live = false
      observer.disconnect()
      map.remove()
    }
  }, [])
  function labelPins() {
    for (const [el, site] of pins.current) {
      el.title = site.address
      el.setAttribute(
        'aria-label',
        t('Show {address} in 3D', { address: iso(site.address) }),
      )
    }
  }
  useEffect(labelPins, [lang])
  const block = detail?.point || street
  useEffect(() => {
    if (!ready) return
    api.current.getSource('block').setData({
      type: 'FeatureCollection',
      features: block
        ? [{ type: 'Feature', geometry: block.geometry, properties: {} }]
        : [],
    })
  }, [ready, block])
  const b = detail?.building
  const panorama = detail?.loading
  useEffect(() => {
    if (!detail?.loading) return
    let live = true
    const target = viewTarget(
      detail.site || {
        kind: 'building',
        name: b.name,
        geometry: detail.geometry,
      },
    )
    loadLayer('streets')
      .then((data) => {
        if (!live) return
        const point = facingStreet(data.features, target)
        setDetail(
          point
            ? { point, previous: { ...detail, loading: false } }
            : {
                message:
                  'No public street within 100 m. Select a closer point.',
              },
        )
      })
      .catch(() => {
        if (live) setDetail({ message: 'Street data unavailable.' })
      })
    return () => {
      live = false
    }
  }, [detail])

  return (
    <section className="city-scene" aria-label={t('3D Vancouver')}>
      <div ref={node} className="city-canvas" />
      <div className="city-bar float">
        <button onClick={close}>
          <X size={16} /> {t('Back to 2D')}
        </button>
        {!error && (
          <>
            <button
              aria-label={t('Rotate left')}
              onClick={() =>
                api.current.rotateTo(api.current.getBearing() - 35)
              }
            >
              <RotateCcw size={17} />
            </button>
            <button
              aria-label={t('Rotate right')}
              onClick={() =>
                api.current.rotateTo(api.current.getBearing() + 35)
              }
            >
              <RotateCw size={17} />
            </button>
            <label>
              {t('Tilt')}
              <input
                aria-label={t('Map tilt')}
                type="range"
                min="0"
                max="70"
                value={tilt}
                onChange={(e) => {
                  setTilt(+e.target.value)
                  api.current.setPitch(+e.target.value)
                }}
              />
            </label>
            <button
              aria-label={t('Reset 3D camera')}
              onClick={() => {
                setDetail(null)
                api.current.easeTo({ ...camera, duration: 420 })
              }}
            >
              <Scan size={17} />
            </button>
          </>
        )}
      </div>
      {detail?.point ? (
        <StreetCard
          sites={sites}
          onCandidate={(point, site) => {
            api.current.easeTo({
              center: [site.lon, site.lat],
              zoom: 17,
              duration: 450,
            })
            setDetail({ point, previous: { site } })
          }}
          point={detail.point}
          embedKey={embedKey}
          panorama={!!detail.previous}
          close={() => setDetail(detail.previous || null)}
        />
      ) : (
        <div className="city-info float" aria-live="polite">
          {detail && (
            <button
              className="city-dismiss"
              aria-label={t('Close details')}
              onClick={() => setDetail(null)}
            >
              <X size={16} />
            </button>
          )}
          {error ? (
            <span>{t(error)}</span>
          ) : (
            t(detail?.message) ||
            (b ? (
              <>
                <strong>
                  <bdi>{b.name || t('Building')}</bdi>
                </strong>
                {b.method === 'height'
                  ? t('{n} m · OpenStreetMap height tag', { n: b.height })
                  : b.method === 'levels'
                    ? t('{n} m estimated · {floors} floors × 3 m', {
                        n: b.height,
                        floors: b.height / 3,
                      })
                    : t('2015 City footprint · Height unknown. Shown at 6 m.')}
              </>
            ) : detail?.site ? (
              <>
                <strong>
                  <bdi>{detail.site.address}</bdi>
                </strong>
                <bdi>{detail.site.area}</bdi> ·{' '}
                {t('{score}/100', {
                  score: detail.site.matchScore ?? detail.site.score,
                })}
              </>
            ) : (
              <>
                <strong>
                  <MapPin size={14} />
                  {street?.block ? (
                    <bdi>{t(street.block)}</bdi>
                  ) : (
                    t('Vancouver · 3D buildings')
                  )}
                </strong>
                {ready
                  ? t(
                      'Select a building for height details or a street for 360° imagery.',
                    )
                  : t('Loading 3D map…')}
                <div className="city-key">
                  <span>{t('Mapped')}</span>
                  <span>{t('By floors')}</span>
                  <span>{t('Unknown')}</span>
                </div>
              </>
            ))
          )}
          {(b || detail?.site) && !error && (
            <button
              className="street-action"
              onClick={() => setDetail({ ...detail, loading: true })}
              disabled={panorama}
            >
              {panorama
                ? t('Finding viewpoint…')
                : b
                  ? t('View building in 360°')
                  : t('View candidate in 360°')}
            </button>
          )}
        </div>
      )}
      <div className="attribution" dir="ltr">
        City of Vancouver ·{' '}
        <a href="https://openfreemap.org/" target="_blank">
          OpenFreeMap
        </a>{' '}
        ·{' '}
        <a href="https://openmaptiles.org/" target="_blank">
          OpenMapTiles
        </a>{' '}
        ·{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank">
          © OpenStreetMap
        </a>
      </div>
    </section>
  )
}
