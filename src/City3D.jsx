import React, { useEffect, useRef, useState } from 'react'
import { Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { RotateCcw, RotateCw, X, Scan, MapPin } from 'lucide-react'
import { loadLayer } from './Overlays'
import { nearestStreet, facingStreet, viewTarget } from './streets'
import { StreetCard } from './StreetView'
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
    sites.forEach((site, i) => {
      const el = document.createElement('button')
      el.className = 'city-pin'
      el.textContent = String(i + 1)
      el.title = site.address
      el.setAttribute('aria-label', 'Show ' + site.address + ' in 3D')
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
    const observer = new ResizeObserver(() => map.resize())
    observer.observe(node.current)
    return () => {
      live = false
      observer.disconnect()
      map.remove()
    }
  }, [])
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
    <section className="city-scene" aria-label="3D Vancouver">
      <div ref={node} className="city-canvas" />
      <div className="city-bar float">
        <button onClick={close}>
          <X size={16} /> Back to 2D
        </button>
        {!error && (
          <>
            <button
              aria-label="Rotate left"
              onClick={() =>
                api.current.rotateTo(api.current.getBearing() - 35)
              }
            >
              <RotateCcw size={17} />
            </button>
            <button
              aria-label="Rotate right"
              onClick={() =>
                api.current.rotateTo(api.current.getBearing() + 35)
              }
            >
              <RotateCw size={17} />
            </button>
            <label>
              Tilt
              <input
                aria-label="Map tilt"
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
              aria-label="Reset 3D camera"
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
              aria-label="Close details"
              onClick={() => setDetail(null)}
            >
              <X size={16} />
            </button>
          )}
          {error ? (
            <span>{error}</span>
          ) : (
            detail?.message ||
            (b ? (
              <>
                <strong>{b.name || 'Building'}</strong>
                {b.method === 'height'
                  ? b.height + ' m · OpenStreetMap height tag'
                  : b.method === 'levels'
                    ? b.height +
                      ' m estimated · ' +
                      b.height / 3 +
                      ' floors × 3 m'
                    : '2015 City footprint · Height unknown. Shown at 6 m.'}
              </>
            ) : detail?.site ? (
              <>
                <strong>{detail.site.address}</strong>
                {detail.site.area} · {detail.site.score}/100
              </>
            ) : (
              <>
                <strong>
                  <MapPin size={14} />
                  {street?.block || 'Vancouver · 3D buildings'}
                </strong>
                {ready
                  ? 'Select a building for height details or a street for 360° imagery.'
                  : 'Loading 3D map…'}
                <div className="city-key">
                  <span>Mapped</span>
                  <span>By floors</span>
                  <span>Unknown</span>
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
                ? 'Finding viewpoint…'
                : b
                  ? 'View building in 360°'
                  : 'View candidate in 360°'}
            </button>
          )}
        </div>
      )}
      <div className="attribution">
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
