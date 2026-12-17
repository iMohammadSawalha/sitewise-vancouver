import { mapReference, siteReference } from './mapChat'
import { installLayers, useCityLayers } from './cityLayers'
import { pinLayout } from './mapNavigation'
import { useSiteShape } from './siteShape'
import React, { useEffect, useRef, useState } from 'react'
import { Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  RotateCcw,
  RotateCw,
  X,
  Scan,
  MapPin,
  Search,
  Layers,
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  SlidersHorizontal,
} from 'lucide-react'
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
export default function City3D({
  origin,
  sites,
  street,
  embedKey,
  close,
  active,
  onSelect,
  data,
  layersOpen,
  openLayers,
  openSearch,
  openStreet,
  cameraRef,
  fallback,
}) {
  const lang = useLanguage()
  const pins = useRef([])
  const node = useRef(null),
    api = useRef(null)
  const [ready, setReady] = useState(false)
  const [detail, setDetail] = useState(null),
    [tilt, setTilt] = useState(54)
  const chosen = detail?.site ?? detail?.previous?.site
  const highlighted = useRef(null)
  highlighted.current = chosen?.id
  const shape = useSiteShape(chosen)
  const selection = useRef(0)
  const currentIndex = sites.findIndex((s) => s.id === chosen?.id)
  const currentAction = useRef(null)
  currentAction.current = data.analyst ? null : onSelect
  function choose(site, manual = true) {
    if (site && manual && currentAction.current) currentAction.current(site)
    if (site && manual) data.askPlace(siteReference(site))
    if (!site) return
    selection.current++
    setDetail({ site })
    api.current?.easeTo({
      center: [site.lon, site.lat],
      zoom: 17.2,
      pitch: Math.max(40, api.current.getPitch()),
      duration: 480,
    })
  }
  function overview() {
    if (!sites.length || !api.current) return
    data.askPlace(null)
    setDetail(null)
    const xs = sites.map((s) => s.lon),
      ys = sites.map((s) => s.lat)
    api.current.fitBounds(
      [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ],
      {
        padding: { top: 112, right: 56, left: 56, bottom: 170 },
        maxZoom: 17,
        pitch: 18,
        duration: 550,
      },
    )
  }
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
        minZoom: 10.5,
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
      fallback()
      return
    }
    api.current = map
    const track = () => {
      const center = map.getCenter()
      cameraRef.current = {
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
        bounds: map.getBounds(),
        highlighted: () => highlighted.current,
        labels: () => {
          if (!map.getLayer('selection-circle')) return []
          const names = new Set()
          for (const f of map.queryRenderedFeatures({
            layers: [
              'selection-circle',
              'catalogue-circle',
              'catalogue-line',
              'catalogue-fill',
            ],
          })) {
            if (f.properties.label) names.add(f.properties.label.slice(0, 120))
            if (names.size === 20) break
          }
          return [...names]
        },
      }
    }
    track()
    map.on('moveend', track)
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right')
    map.on('load', () => {
      map.addSource('selected-site', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })
      map.addLayer(
        {
          id: 'site-fill',
          type: 'fill',
          source: 'selected-site',
          paint: { 'fill-color': '#20a37e', 'fill-opacity': 0.52 },
        },
        'buildings',
      )
      map.addLayer(
        {
          id: 'site-roof',
          type: 'fill-extrusion',
          source: 'selected-site',
          filter: ['==', 'kind', 'building'],
          paint: {
            'fill-extrusion-color': '#07866b',
            'fill-extrusion-height': ['+', 1.5, ['get', 'height']],
            'fill-extrusion-opacity': 1,
          },
        },
        'labels',
      )
      map.addLayer(
        {
          id: 'site-edge',
          type: 'line',
          source: 'selected-site',
          filter: ['!=', 'kind', 'building'],
          paint: { 'line-width': 3, 'line-color': '#075c48' },
        },
        'labels',
      )
      installLayers(map)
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
    map.on('webglcontextlost', () => {
      if (live) fallback()
    })

    map.on('click', async (e) => {
      if (!map.getLayer('buildings') || inspect.current?.(e)) return
      const seq = ++selection.current
      const building = map.queryRenderedFeatures(e.point, {
        layers: ['buildings'],
      })[0]
      if (building) {
        const reference = mapReference(
          [
            building.properties.name || t('Building'),
            building.properties.method === 'outline'
              ? t('2015 City footprint · Height unknown. Shown at 6 m.')
              : building.properties.height +
                ' m (' +
                building.properties.method +
                ')',
          ].join(' · '),
          e.lngLat,
          'building',
        )
        data.askPlace(reference)
        setDetail({
          reference,
          building: building.properties,
          geometry: building.geometry,
        })
        return
      }
      try {
        const roads = await loadLayer('streets')
        if (!live || selection.current !== seq) return
        const point = nearestStreet(roads.features, e.lngLat)
        data.askPlace(
          point && point.metres < 45
            ? mapReference(point.block, e.lngLat, 'street')
            : null,
        )
        setDetail(point && point.metres < 45 ? { point } : null)
      } catch {
        if (live) setDetail({ message: 'Street data unavailable.' })
      }
    })
    const observer = new ResizeObserver(() => map.resize())
    observer.observe(node.current)
    return () => {
      live = false
      observer.disconnect()
      cameraRef.current = null
      api.current = null
      map.remove()
    }
  }, [])
  useEffect(() => {
    const map = api.current
    if (!map) return
    pins.current = []
    const markers = sites.map((site, i) => {
      const el = document.createElement('button')
      el.className = 'city-pin'
      el.textContent = String(i + 1)
      pins.current.push([el, site])
      el.onclick = (e) => {
        e.stopPropagation()
        choose(site)
      }
      return new Marker({ element: el, anchor: 'center', occludedOpacity: 1 })
        .setLngLat([site.lon, site.lat])
        .addTo(map)
    })
    const spread = () => {
      const layout = pinLayout(
        {
          getSize: () => ({
            x: node.current.clientWidth,
            y: node.current.clientHeight,
          }),
          latLngToContainerPoint: ([lat, lon]) => map.project([lon, lat]),
        },
        sites,
      )
      layout.forEach(({ dx, dy }, i) => {
        markers[i].setOffset([dx, dy])
        const style = markers[i].getElement().style
        style.setProperty('--lead', Math.hypot(dx, dy) - 14 + 'px')
        style.setProperty('--angle', Math.atan2(-dy, -dx) + 'rad')
      })
    }
    spread()
    map.on('moveend', spread)
    labelPins()
    return () => {
      map.off('moveend', spread)
      markers.forEach((m) => m.remove())
      pins.current = []
    }
  }, [sites])
  useEffect(() => {
    if (
      !data.analyst &&
      !active &&
      !street &&
      sites.length &&
      !data.referencedId &&
      !data.showAllBuffers &&
      !data.placeData &&
      !data.flowData
    ) {
      overview()
      return
    }
    if (!street && sites.length)
      choose(
        active ??
          sites.find((site) => site.id === data.referencedId) ??
          sites[0],
        false,
      )
    else setDetail(null)
  }, [sites, active, street, data.analyst])
  useEffect(() => {
    for (const [el, site] of pins.current)
      el.setAttribute('aria-pressed', String(site.id === chosen?.id))
    if (!ready) return
    const map = api.current
    const features = shape?.geometry
      ? [
          {
            type: 'Feature',
            geometry: shape.geometry,
            properties: { height: shape.height ?? 0, kind: shape.kind },
          },
        ]
      : []
    map
      .getSource('selected-site')
      .setData({ type: 'FeatureCollection', features })
    map.setPaintProperty(
      'buildings',
      'fill-extrusion-opacity',
      shape?.geometry && shape.kind !== 'building'
        ? 0.36
        : data.overlays.length ||
            data.context ||
            data.flowData ||
            data.placeData
          ? 0.58
          : 0.95,
    )
  }, [
    ready,
    shape,
    chosen,
    sites,
    data.overlays,
    data.context,
    data.flowData,
    data.placeData,
  ])
  const inspect = useCityLayers(
    ready ? api.current : null,
    data,
    sites,
    active,
    chosen,
    lang,
    choose,
  )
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
      <div
        ref={node}
        className="city-canvas"
        data-highlight={shape?.kind}
        data-site={shape?.id}
      />
      <div className="city-actions float">
        <button
          onClick={openSearch}
          aria-label={t('Search map')}
          title={t('Search map')}
        >
          <Search size={17} />
        </button>
        <button
          onClick={openLayers}
          aria-expanded={layersOpen}
          aria-label={t('Layers')}
          title={t('Layers')}
        >
          <Layers size={17} />
        </button>
        <button
          onClick={() => openStreet(chosen)}
          aria-label={t('Select a street for Street View')}
        >
          360°
        </button>
        {sites.length > 0 && (
          <button
            onClick={() => {
              if (!data.analyst) data.onOverview()
              overview()
            }}
            title={t('Fit all candidates')}
            aria-label={t('Fit all candidates')}
          >
            <LocateFixed size={17} />
          </button>
        )}
        {!data.analyst && (
          <button
            className="camera-settings"
            aria-label={t('Map tilt')}
            title={t('Map tilt')}
            aria-expanded={data.tools}
            onClick={data.toggleTools}
          >
            <SlidersHorizontal size={17} />
          </button>
        )}
      </div>
      <div className="city-bar float">
        <button onClick={close}>
          <X size={16} /> {t('Back to 2D')}
        </button>
        <>
          <button
            aria-label={t('Rotate left')}
            onClick={() => api.current.rotateTo(api.current.getBearing() - 35)}
          >
            <RotateCcw size={17} />
          </button>
          <button
            aria-label={t('Rotate right')}
            onClick={() => api.current.rotateTo(api.current.getBearing() + 35)}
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
              data.askPlace(null)
              setDetail(null)
              api.current.easeTo({ ...camera, duration: 420 })
            }}
          >
            <Scan size={17} />
          </button>
        </>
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
      ) : !data.analyst && (!detail || detail.site) ? null : (
        <div className="city-info float" aria-live="polite">
          {detail && (
            <button
              className="city-dismiss"
              aria-label={t('Close details')}
              onClick={() => {
                data.askPlace(null)
                setDetail(null)
              }}
            >
              <X size={16} />
            </button>
          )}
          {t(detail?.message) ||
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
                <div>
                  <bdi>{detail.site.area}</bdi> ·{' '}
                  {t('{score}/100', {
                    score: detail.site.matchScore ?? detail.site.score,
                  })}
                </div>
                <div className="shape-label">
                  {!shape
                    ? t('Finding site boundary…')
                    : shape.kind === 'lot'
                      ? t('Selected parcel')
                      : shape.kind === 'building'
                        ? t('Building at survey point · Unit boundary unknown')
                        : shape.kind === 'parcel'
                          ? t('Parcel at survey point · Building unconfirmed')
                          : t('Survey point only · Boundary unknown')}
                </div>
                <button
                  className="street-action"
                  onClick={() => onSelect(detail.site)}
                >
                  {t('Site details')}
                </button>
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
            ))}
          {(detail?.site || detail?.reference) && (
            <button
              className="ask-place"
              onClick={() =>
                data.askPlace(
                  detail.site ? siteReference(detail.site) : detail.reference,
                  true,
                )
              }
            >
              {t('Ask about this place')}
            </button>
          )}
          {(b || detail?.site) && (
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
      {data.analyst && sites.length > 1 && !detail?.point && (
        <div className="city-step float" dir="ltr">
          <button
            aria-label={t('Previous candidate')}
            onClick={() =>
              choose(
                sites[currentIndex <= 0 ? sites.length - 1 : currentIndex - 1],
              )
            }
          >
            <ChevronLeft size={18} />
          </button>
          <b>
            {currentIndex < 0 ? '–' : currentIndex + 1} / {sites.length}
          </b>
          <button
            aria-label={t('Next candidate')}
            onClick={() => choose(sites[(currentIndex + 1) % sites.length])}
          >
            <ChevronRight size={18} />
          </button>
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
