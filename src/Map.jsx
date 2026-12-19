import { askButton, mapReference, siteReference } from './mapChat'
import { useSiteShape } from './siteShape'
import { bi } from './auditModel'
import { siteName, SiteName } from './siteName'
import {
  mapNavigation,
  pinLayout,
  controlRects,
  controlInsets,
} from './mapNavigation'
import MapMeasure from './MapMeasure'
import MapSearch from './MapSearch'
import { viewTarget, aimButton } from './streets'
import StreetView from './StreetView'
import { useFlow, TrafficMap } from './Traffic'
import { defaultFlow } from '../shared/traffic'
const emptySites = []
const downtownScene = {
  kind: 'city',
  origin: { lat: 49.2826, lng: -123.116, zoom: 15.7 },
}
import { PlaceExplorer, usePlaceData } from './Places'
import {
  changeView,
  defaultView,
  layers,
  bufferLayers,
  fullLayer,
} from '../shared/map.js'
import { useOverlays, loadLayer } from './Overlays'
import { Competitors, useCompetitors } from './Competitors'
import { formatRadius } from './units.js'
import { contextLayer, ContextLegend } from './Context'
import {
  pointKey,
  pointColor,
  isPointLayer,
  contextLayers,
} from '../shared/context.js'
import { kindLabel, kindLabels } from './i18n.js'
import { ar } from './ar.js'
import { t, iso, num, useLanguage, inputDir } from './i18n.js'
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Atlas, labelMap } from './base'
import {
  Plus,
  Minus,
  Scan,
  Layers,
  Search,
  X,
  ChevronDown,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Minimize2,
  Ruler,
  Map as CityIcon,
  Check,
  SlidersHorizontal,
  MapPin,
} from 'lucide-react'
const City3D = React.lazy(() => import('./City3D'))
const fmt = num
const here = (s) => [s.lat, s.lon]
const layerAliases = {
  radius: 'radius نطاق مسافة',
  streets: 'roads طرق شوارع',
  stations: 'metro train skytrain محطات قطار مترو',
  population: 'residents سكان',
  buildings: 'مباني مبان',
  businesses: 'shops stores محلات متاجر',
  competitors: 'rivals منافسين منافسة',
  parks: 'حديقة',
  schools: 'مدرسة',
  flow: 'heat map cars pedestrians bikes مرور سيارات مشاة دراجات',
  traffic: 'counts cars pedestrians bikes مرور سيارات مشاة دراجات',
}
function normalizeSearch(value) {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\p{M}ـ]/gu, '')
    .replace(/[٠-٩]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit))
}

function CompetitionControls({ mode, selection, set, atLimit }) {
  const query = selection[0]
  const limitHint = atLimit
    ? t('Remove a place search to make room for this selection.')
    : undefined
  const nearest =
    !query ||
    (selection.length === 1 &&
      query.sort === 'nearest' &&
      !query.name &&
      !query.perSite &&
      (query.limit ?? 1) === 1)
  return (
    <div
      className="competitor-layer"
      role="group"
      aria-label={t('Competitors on map')}
    >
      <span>
        <i style={{ background: layers.competitors[1] }} />
        {t(layers.competitors[0])}
      </span>
      <div>
        {[
          ['off', t('Off')],
          ['selection', nearest ? t('Nearest only') : t('Selection')],
          ['all', t('All')],
        ].map(([id, label]) => (
          <button
            key={id}
            disabled={id === 'selection' && atLimit}
            title={id === 'selection' ? limitHint : undefined}
            aria-pressed={mode === id}
            onClick={() => set(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {atLimit && <p>{limitHint}</p>}
    </div>
  )
}

export function MapView({
  analysis,
  mapRevision,
  mapCommand,
  mapAction,
  competition,
  view,
  setView,
  competitorLayer,
  context,
  picked,
  focus,
  onSelect,
  meta,
  analyst,
  mobileMap,
  setMobileMap,
  hot,
  setHot,
  filterArea,
  viewport,
  referencedId,
  tools,
  toggleTools,
  onOverview,
  askPlace,
  mapContext,
  searchBounds,
  editRadius,
}) {
  const lang = useLanguage()
  const node = useRef(),
    api = useRef(),
    show = useRef(),
    labels = useRef()
  const [browse, setBrowse] = useState(false)
  const [layerQuery, setLayerQuery] = useState('')
  const layerInput = useRef(null)
  const [menu, setMenu] = useState(false),
    [search, setSearch] = useState(false)
  useEffect(() => {
    if (!menu) {
      setLayerQuery('')
      setBrowse(false)
    }
  }, [menu])
  const [zoom, setZoom] = useState(12.4)
  // A manual switch applies only to the current page, including chat replays.
  const [scene, setScene] = useState(() =>
    new URLSearchParams(location.search).get('map') === '2d'
      ? null
      : downtownScene,
  )
  const prefer2D = useRef(scene === null)
  const city = scene?.kind === 'city'
  const [cityHit, setCityHit] = useState(null)
  const cityCamera = useRef(null)
  const cityEscape = useRef(null)
  const hideTraffic = useRef(null)
  const focused = useRef(false)
  focused.current = !!focus
  const nav = useRef(null)
  const [history, setHistory] = useState({})
  const [wide, setWide] = useState(false)
  const [glance, setGlance] = useState(null)
  const autoFrame = useRef(false)
  const canReframe = useRef(false)
  const [measure, setMeasure] = useState(false)
  const endMeasure = useCallback(() => setMeasure(false), [])
  const hidePanels = () => {
    setMenu(false)
    setSearch(false)
    api.current.fire('dismisspanels')
  }
  const selectSite = (s) => {
    setGlance(null)
    setWide(false)
    onSelect(s)
  }
  const previewSite = (site) => {
    askPlace(siteReference(site, results))
    const phone = matchMedia('(max-width:750px)').matches
    // Owners open the summary directly, except on a phone, where the panel
    // would cover the map: there they get the same preview card first.
    if (!analyst && !phone) return selectSite(site)
    if (!wide && !phone) return selectSite(site)
    hidePanels()
    const map = api.current
    map.closePopup()
    const height = map.getSize().y
    map.panInside(here(site), {
      paddingTopLeft: [85, Math.min(152, height * 0.4)],
      paddingBottomRight: [85, Math.min(287, height * 0.56)],
      animate: false,
    })
    setGlance(site)
  }
  useEffect(() => {
    if (!glance) return
    const close = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setGlance(null)
      }
    }
    document.addEventListener('keydown', close, true)
    return () => document.removeEventListener('keydown', close, true)
  }, [glance])
  useEffect(() => {
    if (!wide || scene || measure || menu || search || glance) return
    const escape = (e) => {
      if (
        e.key === 'Escape' &&
        !document.querySelector(
          'dialog[open],.leaflet-popup,.map .expanded,.rival-list',
        )
      ) {
        e.stopPropagation()
        setWide(false)
      }
    }
    document.addEventListener('keydown', escape, true)
    return () => document.removeEventListener('keydown', escape, true)
  }, [wide, scene, measure, menu, search, glance])
  useEffect(() => {
    const small = matchMedia('(max-width:750px)')
    const resize = () => {
      if (small.matches) setWide(false)
    }
    small.addEventListener('change', resize)
    return () => small.removeEventListener('change', resize)
  }, [])
  // Restore the original camera only on explicit exit. A new chat result
  // supplies its own bounds, even if the picker was open when it arrived.
  const closeScene = (stayFlat = false) => {
    setCityHit(null)
    setSearch(false)
    setMenu(false)
    // Street View returns to the 3D view it was opened from.
    if (scene?.kind === 'street' && scene.back) {
      setScene(scene.back)
      return
    }
    if (stayFlat === true) prefer2D.current = true
    const camera = cityCamera.current
    if (scene?.kind === 'city' && camera) {
      api.current.setView([camera.lat, camera.lng], camera.zoom + 1, {
        animate: false,
      })
    } else if (scene?.camera)
      api.current.setView(scene.camera.center, scene.camera.zoom, {
        animate: false,
      })
    setScene(null)
  }
  function openScene(kind, point, panorama = false, candidate, returnTo) {
    if (kind === 'city' && !point) {
      prefer2D.current = false
    }
    const map = api.current
    nav.current.stop()
    hidePanels()
    const from = cityCamera.current
    // Remember the 3D camera and open card so closing Street View restores them.
    const back =
      returnTo !== undefined
        ? returnTo
        : kind === 'street' && scene?.kind === 'city' && from
          ? {
              ...scene,
              origin: {
                lat: from.lat,
                lng: from.lng,
                zoom: from.zoom,
                pitch: from.pitch,
                bearing: from.bearing,
              },
              restore: { siteId: from.highlighted(), open: from.opened() },
            }
          : kind === 'street' && scene?.kind === 'street'
            ? scene.back
            : null
    if (kind === 'street' && from) {
      map.setView([from.lat, from.lng], from.zoom + 1, { animate: false })
    }
    const center = map.getCenter()
    const site = candidate || focus || selected
    const anchor = site || (map.getZoom() < 14 && results[0])
    const downtown = !anchor && map.getZoom() < 13.5
    const origin = point
      ? { lat: point.lat, lng: point.lng, zoom: 16.8 }
      : anchor
        ? { lat: anchor.lat, lng: anchor.lon, zoom: 16.8 }
        : downtown
          ? { lat: 49.2826, lng: -123.116, zoom: 15.7 }
          : {
              lat: center.lat,
              lng: center.lng,
              zoom: Math.max(15.6, map.getZoom() - 1),
            }
    map.closePopup()
    setMobileMap(true)
    setMenu(false)
    setSearch(false)
    setScene({
      kind,
      point,
      origin,
      near:
        !panorama && picked && picked.kind !== 'street'
          ? viewTarget(picked)
          : site && viewTarget(site),
      panorama,
      back,
      // A block opened in 3D from Street View goes back to that street.
      streetBack:
        kind === 'city' && scene?.kind === 'street' ? scene.back : null,
      camera: scene?.camera ?? { center, zoom: map.getZoom() },
    })
  }
  useEffect(() => {
    const map = api.current
    const choose = ({ point, near, panorama }) => {
      setMobileMap(true)
      map.closePopup()
      setMenu(false)
      setSearch(false)
      setScene({
        kind: 'street',
        point,
        near,
        panorama,
        camera: { center: map.getCenter(), zoom: map.getZoom() },
      })
    }
    // Build a single action for the currently open place or overlay popup.
    const addAction = ({ popup }) => {
      const content = popup.getContent()
      if (!(content instanceof HTMLElement)) return
      content.querySelector('.ask-place')?.remove()
      content.querySelector('.popup-aim')?.remove()
      const selection = mapReference(
        content.querySelector('strong,b')?.textContent || content.textContent,
        popup.getLatLng(),
      )
      askPlace(selection)
      content.append(askButton(selection, askPlace))
      if (content.querySelector('.street-action:not(.popup-aim)')) {
        popup.update()
        return
      }
      const action = aimButton(map, () => ({
        ...popup.getLatLng(),
        label:
          content.querySelector('b,strong')?.textContent || t('Selected point'),
        kind: 'point',
      }))
      action.classList.add('popup-aim')
      content.append(action)
      popup.update()
    }
    map.on('popupopen', addAction)
    map.on('streetview', choose)
    return () => {
      map.off('popupopen', addAction)
      map.off('streetview', choose)
    }
  }, [])
  // Escape closes the top map layer first: modal dialogs and app menus, then
  // Street View, then a 3D card. Open place pages are left to the app, so
  // Escape never closes the 3D view underneath a summary or details page.
  useEffect(() => {
    if (!scene || menu || search) return
    const escape = (e) => {
      if (
        e.key !== 'Escape' ||
        document.querySelector('dialog:modal,.atlas-menu,.owner-area')
      )
        return
      if (scene.kind === 'street') {
        e.stopPropagation()
        closeScene()
        return
      }
      if (document.querySelector('.maplibregl-popup')) {
        e.stopPropagation()
        document.querySelector('.maplibregl-popup-close-button')?.click()
        return
      }
      if (
        document.querySelector(
          '.city-results .expanded,.city-results .rival-list',
        )
      ) {
        e.stopPropagation()
        return
      }
      if (cityEscape.current?.()) {
        e.stopPropagation()
        return
      }
      if (focused.current || document.querySelector('.workspace.tools-open'))
        return
      e.stopPropagation()
      // The traffic layer is the top panel over the scene; it goes first.
      if (hideTraffic.current) hideTraffic.current()
      else closeScene(true)
    }
    document.addEventListener('keydown', escape, true)
    return () => document.removeEventListener('keydown', escape, true)
  }, [scene, menu, search])
  useEffect(() => {
    viewport.current = () => {
      const map = api.current
      if (!map?.getSize().x) return null
      const box = cityCamera.current?.bounds ?? map.getBounds()
      return {
        west: box.getWest(),
        south: box.getSouth(),
        east: box.getEast(),
        north: box.getNorth(),
      }
    }
    return () => {
      viewport.current = null
    }
  }, [viewport])
  const bounds = analysis?.config.bounds
  useEffect(() => {
    if (!bounds) return
    const rectangle = L.rectangle(
      [
        [bounds.south, bounds.west],
        [bounds.north, bounds.east],
      ],
      {
        interactive: false,
        color: '#5644da',
        weight: 2,
        dashArray: '7 5',
        fillOpacity: 0.025,
      },
    ).addTo(api.current)
    return () => rectangle.remove()
  }, [bounds])
  const shown = view.layers
  const filtered = new Set(
    view.places?.map((q) => fullLayer(q.kind)).filter(Boolean),
  )
  const [placeRevision, reframePlaces] = useState(0)
  const waiting = useRef(true)
  const canFit = useRef(false)
  const toggle = (key) =>
    setView(
      changeView(
        view,
        shown.includes(key) || filtered.has(key)
          ? { hide: [key] }
          : key === 'flow'
            ? {
                flow: {
                  ...defaultFlow,
                  period: analysis?.config.trafficPeriod ?? 'Morning',
                  mode: analysis?.config.trafficMode ?? 'Pedestrians',
                  scope: focus ? 'buffer' : 'city',
                },
              }
            : { show: [key] },
      ),
    )
  const frame = useRef(0)
  const [frameError, setFrameError] = useState('')
  const [visible, setVisible] = useState([
    'shop',
    'rival',
    'station',
    'school',
    'street',
    'parcel',
    'building',
  ])
  const results = analysis?.results || emptySites
  const previewIndex = results.indexOf(glance)
  canReframe.current =
    results.length > 0 && !scene && !measure && !focus && !glance
  const target = focus ? null : view.target
  const selected = typeof target === 'number' ? results[target - 1] : null
  // A focused site has no frame of its own, so it never gets a return chip.
  const framed = target != null && target !== 'results'
  const activeSite =
    glance ?? focus ?? selected ?? results.find((s) => s.id === hot)
  const shape = useSiteShape(scene ? null : activeSite)
  useEffect(() => {
    if (scene || picked || !shape?.geometry) return
    const polygon = L.geoJSON(shape.geometry, {
      interactive: false,
      style: {
        color: '#5324da',
        weight: 3,
        fillColor: '#8354fa',
        fillOpacity: 0.4,
      },
    }).addTo(api.current)
    return () => polygon.remove()
  }, [scene, picked, shape])
  const sceneSites = useMemo(
    () =>
      focus && !results.some((s) => s.id === focus.id) ? [focus] : results,
    [focus, results],
  )
  const focusedRank = results.indexOf(focus ?? selected) + 1
  const layerCount =
    filtered.size + shown.filter((k) => k !== 'radius' || results.length).length
  const overlay = !!(
    competition.mode === 'all' &&
    results.length &&
    (!focus || (focusedRank && !picked))
  )
  const allRivals = useCompetitors(analysis, overlay, competitorLayer)
  const rivals = useMemo(() => {
    if (!focusedRank || !allRivals?.places) return allRivals
    const places = allRivals.places.filter((p) =>
      p.distances.some((d) => d.rank === focusedRank),
    )
    return {
      ...allRivals,
      places,
      inside: allRivals.candidates[focusedRank - 1].inside,
    }
  }, [allRivals, focusedRank])
  const radius = focus
    ? (focus.radius ?? meta.defaults.radius)
    : (analysis?.config.radius ?? meta.defaults.radius)
  const layerLabel = (key) =>
    isPointLayer(key) ? kindLabel(key.slice(4)) : t(layers[key][0])
  const terms = normalizeSearch(layerQuery.replaceAll('_', ' '))
    .trim()
    .split(/\s+/)
  const matchesLayer = (key, extra = '') => {
    if (!terms[0]) return true
    const kind = isPointLayer(key) ? key.slice(4) : null
    const label = kind ? kind.replaceAll('_', ' ') : (layers[key]?.[0] ?? key)
    const text = normalizeSearch(
      [
        key,
        label,
        kind ? kindLabels[kind] : ar[label],
        layerAliases[key],
        key === 'radius' ? formatRadius(radius) : '',
        extra,
      ].join(' '),
    )
    return terms.every(
      (term) =>
        text.includes(term) ||
        (!!kind &&
          term.length > 3 &&
          term.endsWith('s') &&
          text.includes(term.replace(/ies$/, 'y').replace(/s$/, ''))),
    )
  }
  const showCompetition =
    results.length > 0 &&
    (!focus || (focusedRank > 0 && !picked)) &&
    matchesLayer('competitors')
  const visibleLayers = Object.entries(layers).filter(
    ([key]) =>
      key !== 'competitors' &&
      (!['buildings', 'homes'].includes(key) || results.length) &&
      matchesLayer(key),
  )
  const pointOptions = menu
    ? (meta.placeCatalog.pointTypes ?? [])
        .map(pointKey)
        .filter(
          (k) =>
            matchesLayer(k) &&
            (browse || terms[0] || shown.includes(k) || filtered.has(k)),
        )
    : []
  const expandable = [...filtered].filter(
    (key) =>
      !['competitors', 'homes', 'buildings'].includes(key) && matchesLayer(key),
  )
  const scopedLayers = results.length
    ? [...bufferLayers, ...shown.filter(isPointLayer)].filter(
        (key) => shown.includes(key) && matchesLayer(key, 'buffer نطاق'),
      )
    : []
  const placeData = usePlaceData(view, analysis, focus)
  const specific =
    !!view.places?.length && (!focus || (focusedRank > 0 && !picked))
  const heatmap = shown.includes('flow') && !picked
  hideTraffic.current = heatmap ? () => toggle('flow') : null
  const flowData = useFlow(heatmap, view, results, radius, focus)
  const ready =
    (!heatmap || !!flowData) &&
    (!overlay || !!rivals) &&
    (!specific || !!placeData)
  canFit.current = ready
  const placeResults = useMemo(
    () =>
      Array.isArray(placeData)
        ? placeData.flatMap((g) =>
            g.origin ? [...g.items, g.origin] : g.items,
          )
        : [],
    [placeData],
  )
  const showAllBuffers =
    overlay ||
    (heatmap && view.flow?.scope === 'buffer') ||
    filtered.has('competitors') ||
    view.within.length > 0 ||
    !!view.allBuffers ||
    !!view.places?.some((p) => p.perSite || p.range === 'buffer')
  const overlays = useOverlays(
    api,
    view,
    analysis,
    radius,
    focus ?? selected,
    city,
  )
  useLayoutEffect(() => {
    mapContext.current = (selectedPlace) => {
      const box = viewport.current?.()
      const visibleNames = cityCamera.current?.labels() ?? []
      if (!city)
        for (const p of [
          ...placeResults,
          ...(overlay ? (rivals?.places ?? []) : []),
          ...(flowData?.rows ?? []),
          ...(focus ? (context?.places ?? []) : []),
        ]) {
          if (
            !p.name ||
            !box ||
            p.lat < box.south ||
            p.lat > box.north ||
            p.lon < box.west ||
            p.lon > box.east
          )
            continue
          visibleNames.push(p.name.slice(0, 120))
          if (visibleNames.length === 20) break
        }
      return {
        mode: scene?.kind ?? '2d',
        highlightedSiteId: city
          ? cityCamera.current?.highlighted()
          : activeSite?.id,
        selected: selectedPlace || undefined,
        visibleNames,
        layers: [
          ...(overlay
            ? [
                {
                  key: 'competitors',
                  status: rivals?.error
                    ? 'error'
                    : rivals
                      ? 'ready'
                      : 'loading',
                  count: rivals?.places?.length,
                },
              ]
            : []),
          ...(heatmap
            ? [
                {
                  key: 'flow',
                  status: flowData?.error
                    ? 'error'
                    : flowData
                      ? 'ready'
                      : 'loading',
                  count: flowData?.rows?.length,
                },
              ]
            : []),
          ...(specific
            ? [
                {
                  key: 'places',
                  status: placeData?.error
                    ? 'error'
                    : placeData
                      ? 'ready'
                      : 'loading',
                  count: Array.isArray(placeData)
                    ? placeData.reduce((sum, g) => sum + g.items.length, 0)
                    : undefined,
                },
              ]
            : []),
          ...overlays.map(({ key, status, count }) => ({ key, status, count })),
        ].slice(0, 100),
      }
    }
    return () => {
      mapContext.current = null
    }
  })
  const placeBounds = useMemo(() => {
    const extent = L.latLngBounds([])
    for (const p of placeResults) {
      if (p.geometry) extent.extend(L.geoJSON(p.geometry).getBounds())
      else extent.extend(here(p))
    }
    return extent
  }, [placeResults])
  const radiusIndex = selected
    ? focusedRank - 1
    : Math.max(
        0,
        glance ? previewIndex : results.findIndex((s) => s.id === hot),
      )
  const fit = (replaySingle = false) => {
    const map = api.current
    if (!map) return
    const { x, y } = map.getSize()
    const single = replaySingle && placeResults.length === 1
    const token = ++frame.current
    setFrameError('')
    if (
      heatmap &&
      flowData?.rows?.length &&
      (view.flow?.street ||
        view.flow?.limit ||
        (!results.length && !placeResults.length) ||
        (view.flow?.scope === 'city' && target === 'city'))
    ) {
      const bounds = L.latLngBounds(flowData.rows.map(here))
      if (placeBounds.isValid()) bounds.extend(placeBounds)
      return map.fitBounds(bounds, {
        paddingTopLeft: [48, 114],
        paddingBottomRight: [50, Math.min(y * 0.36, 215)],
        maxZoom: 16,
        animate: false,
      })
    }
    if (!single && (target === 'city' || meta.areas.includes(target))) {
      loadLayer('areas')
        .then((file) => {
          if (token !== frame.current || !api.current) return
          const features =
            target === 'city'
              ? file.features
              : file.features.filter((f) => f.properties.name === target)
          if (features.length)
            map.fitBounds(L.geoJSON(features).getBounds(), {
              padding: [28, 65],
              animate: false,
            })
        })
        .catch(() => {
          if (frame.current === token) setFrameError('Area unavailable')
        })
      return
    }
    if (!results.length && placeResults.length) {
      return map.fitBounds(placeBounds, {
        padding: [65, 110],
        maxZoom: 15,
        animate: false,
      })
    }
    if (!analysis)
      return map.setView([49.265, -123.1], 12.4, { animate: false })
    map.stop()
    if (!results.length)
      return map.setView([49.258, -123.11], 12, { animate: false })
    if (showAllBuffers || selected || placeResults.length) {
      const targets = focus ? [focus] : selected ? [selected] : results
      const extent = L.latLngBounds(targets.map(here))
      if ((shown.includes('radius') || view.within.length) && !single)
        for (const site of targets)
          extent.extend(L.latLng(here(site)).toBounds(2 * radius))
      for (const p of rivals?.places ?? []) extent.extend(here(p))
      if (placeBounds.isValid()) extent.extend(placeBounds)
      // Reserve space for the popup on its side. Leaflet's automatic pan
      // would otherwise push the opposite site off a narrow screen.
      const popupMargin = x < 600 ? 126 : 166
      const point = single ? placeResults[0] : null
      const center = extent.getCenter()
      return map.fitBounds(extent, {
        paddingTopLeft: [
          point && point.lon <= center.lng ? popupMargin : 45,
          single ? Math.min(y * 0.42, 245) : 125,
        ],
        paddingBottomRight: [
          point && point.lon > center.lng ? popupMargin : 55,
          95,
        ],
        maxZoom: 16.8,
        animate: false,
      })
    }
    if (results.length === 1)
      return map.fitBounds(L.latLng(here(results[0])).toBounds(2 * radius), {
        padding: [65, 95],
        maxZoom: 16.8,
        animate: false,
      })
    const bounds = L.latLngBounds(results.map(here))
    if (radius > 500 && shown.includes('radius'))
      bounds.extend(L.latLng(here(results[0])).toBounds(2 * radius))
    const side = Math.min(97, x * 0.24)
    const other = Math.min(66, x * 0.16)
    // Keep pins clear of the controls drawn over the map. A pin's label
    // sits above its point, so the top needs the label's height as well.
    const inset = controlInsets(node.current)
    let top = Math.max(Math.min(y * 0.3, 166), inset.top + 48)
    // Leave room for the legend and bottom controls below the lowest pin.
    let bottom = Math.max(Math.min(y * 0.3, 150), inset.bottom + 24)
    if (top + bottom > y * 0.8) {
      const scale = (y * 0.8) / (top + bottom)
      top *= scale
      bottom *= scale
    }
    map.fitBounds(bounds, {
      paddingTopLeft: [lang === 'ar' ? side : other, top],
      paddingBottomRight: [lang === 'ar' ? other : side, bottom],
      maxZoom: 16.8,
      animate: false,
    })
  }
  show.current = () => {
    if (picked && focus) return
    if (focus && !overlay && !specific && !heatmap)
      api.current.setView(here(focus), 17, { animate: false })
    else {
      fit(mapAction?.single)
      autoFrame.current = true
    }
  }
  useLayoutEffect(() => {
    const map = L.map(node.current, {
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
      zoomSnap: 0,
      scrollWheelZoom: false,
      bounceAtZoomLimits: false,
      zoomDelta: 1,
      minZoom: 11,
      maxZoom: 19,
      maxBounds: [
        [49.16, -123.32],
        [49.37, -122.91],
      ],
      maxBoundsViscosity: 0.9,
    }).setView([49.265, -123.1], 12.4)
    api.current = map
    nav.current = mapNavigation(map, setHistory)
    map.on('zoomend', () => setZoom(map.getZoom()))
    new Atlas({
      noWrap: true,
      keepBuffer: 1,
      maxNativeZoom: 17,
      minNativeZoom: 11,
    }).addTo(map)
    labels.current = L.layerGroup().addTo(map)
    L.control
      .scale({ imperial: false, position: 'bottomleft', maxWidth: 90 })
      .addTo(map)
    // When a fitted shortlist changes size (e.g. phone rotation), keep all
    // candidates in view. A manual camera move takes precedence until Fit.
    map.on('movestart', () => {
      autoFrame.current = false
    })
    const ro = new ResizeObserver(() => {
      if (!node.current?.clientWidth || !node.current?.clientHeight) return
      const refit = autoFrame.current && canReframe.current
      map.invalidateSize({ animate: false })
      if ((waiting.current || refit) && canFit.current) {
        waiting.current = false
        show.current()
      }
    })
    ro.observe(node.current)
    map.on('click popupopen dismisspanels', () => setGlance(null))
    map.on('click dismisssearch', () => {
      setMenu(false)
      setSearch(false)
    })
    return () => {
      nav.current.dispose()
      ro.disconnect()
      frame.current++
      map.remove()
      api.current = null
    }
  }, [])
  useEffect(() => {
    const map = api.current
    const render = () => labelMap(map, labels.current, results)
    render()
    map.on('moveend', render)
    return () => map.off('moveend', render)
  }, [analysis])
  // Only navigations request new bounds. Layer visibility, marker loads and
  // resizing the workspace must respect the user's current pan and zoom.
  useEffect(() => {
    setScene((prev) => {
      if (prefer2D.current) return null
      if (prev?.kind === 'city' && !prev.point) return prev
      // A new place or result leaves Street View for the 3D view it came from.
      if (prev?.kind === 'street' && prev.back)
        return { ...prev.back, restore: null }
      return downtownScene
    })
    setCityHit(null)
    setMeasure(false)
    setGlance(null)
    nav.current.stop()
    waiting.current = true
    frame.current++
    api.current.closePopup()
    setMenu(false)
    setSearch(false)
  }, [analysis, focus, target, mapRevision, mapCommand, placeRevision])
  useEffect(() => {
    if (
      !waiting.current ||
      !ready ||
      !node.current.clientWidth ||
      !node.current.clientHeight
    )
      return
    waiting.current = false
    api.current.invalidateSize({ animate: false })
    show.current()
  }, [
    analysis,
    focus,
    target,
    mapRevision,
    mapCommand,
    placeRevision,
    ready,
    mobileMap,
  ])
  useEffect(() => {
    if (mapAction?.type === 'layers') {
      setMenu(true)
    }
    if (mapAction?.type === 'panorama' && focus) openScene('street', null, true)
  }, [mapAction])
  useEffect(() => {
    if (!menu && !search) return
    const cancel = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setMenu(false)
        setSearch(false)
      }
    }
    document.addEventListener('keydown', cancel, true)
    return () => document.removeEventListener('keydown', cancel, true)
  }, [menu, search])
  useEffect(() => {
    const map = api.current,
      group = L.layerGroup().addTo(map)
    const sites =
      focus && !results.some((s) => s.id === focus.id) ? [focus] : results
    const offsets = pinLayout(map, sites, controlRects(node.current))
    sites.forEach((s, i) => {
      const active = s.id === (glance?.id || focus?.id || selected?.id || hot)
      if (
        shown.includes('radius') &&
        (focus || selected ? active : showAllBuffers || i === radiusIndex)
      )
        L.circle(here(s), {
          radius,
          dashArray: '5 4',
          fillOpacity: focus ? 0.025 : overlay ? 0.04 : 0.08,
          color: '#6453ed',
          weight: 1.5,
          opacity: 0.72,
          interactive: false,
        }).addTo(group)
      const { dx, dy, shifted } = offsets[i]
      const connector = shifted
        ? `<i style="width:${Math.hypot(dx, dy)}px;transform:rotate(${Math.atan2(-dy, -dx)}rad)"></i>`
        : ''
      const marker = L.marker(here(s), {
        title: siteName(s, results),
        alt: siteName(s, results),
        zIndexOffset: active ? 1000 : 0,
        icon: L.divIcon({
          className:
            'map-pin' +
            (active ? ' active' : '') +
            (shifted ? ' spread' : dy > 0 ? ' below' : ''),
          html:
            connector +
            '<span>' +
            (sites === results ? i + 1 : '★') +
            '</span>',
          iconSize: [36, 36],
          iconAnchor: [18 - dx, 18 - dy],
          tooltipAnchor: [dx, dy],
        }),
      }).addTo(group)
      marker.getElement().dataset.site = s.id
      marker.on('click', () => previewSite(s))
      const tag = document.createElement('div')
      tag.className = 'tag'
      const title = document.createElement('b')
      title.textContent = siteName(s, results)
      const score = document.createElement('span')
      score.textContent = t('{score} / 100', {
        score: s.matchScore ?? s.score,
      })
      title.dir = 'auto'
      tag.append(title, score)
      marker.bindTooltip(tag, {
        direction: 'top',
        offset: [0, -22],
        className: 'pin-tip',
      })
      // An open summary or details page already names the place, and the
      // label would cover neighbouring pins, as in 3D.
      if (!focus && selected?.id === s.id && !picked) marker.openTooltip()
    })
    return () => group.remove()
  }, [
    analysis,
    focus,
    shown,
    hot,
    picked,
    overlay,
    selected,
    showAllBuffers,
    glance,
    wide,
    mobileMap,
    zoom,
    lang,
  ])
  // Opportunity areas: 250 m cells scored like the premises, drawn as
  // outlines so they never read as available sites.
  const areas = analysis?.areas?.results
  const cell = analysis?.areas?.cellMetres ?? 250
  useEffect(() => {
    if (!areas?.length || focus || city) return
    const group = L.layerGroup().addTo(api.current)
    for (const a of areas) {
      const box = L.latLng(a.lat, a.lon).toBounds(cell)
      const tip = document.createElement('div')
      tip.className = 'feature-popup'
      const title = document.createElement('b')
      title.textContent = t('Opportunity area {n}', { n: a.position })
      const body = document.createElement('p')
      body.textContent = [
        a.area,
        t('{score} / 100', { score: a.score }),
        t('{n} premises in the cell', { n: a.premisesCount ?? 0 }),
      ]
        .filter(Boolean)
        .join(' · ')
      const note = document.createElement('small')
      note.textContent = t(
        'An area to investigate, scored like the premises. Not a listing or a zoning approval.',
      )
      tip.append(title, body, note)
      // The exact grid square from the server. Older results without one
      // fall back to a square around the cell's point.
      const style = {
        color: '#b45309',
        weight: 2,
        dashArray: '6 4',
        fillColor: '#f59e0b',
        fillOpacity: 0.12,
      }
      ;(a.polygon ? L.geoJSON(a.polygon, { style }) : L.rectangle(box, style))
        .bindPopup(tip)
        .addTo(group)
    }
    const box = api.current.getContainer()
    box.dataset.areas = areas.length
    return () => {
      group.remove()
      delete box.dataset.areas
    }
  }, [areas, focus, city, lang])
  useEffect(() => {
    if (
      city ||
      overlay ||
      specific ||
      heatmap ||
      !focus ||
      context?.site !== focus.id ||
      // Previewing another pin must not leave this site's outlines behind.
      (glance && glance.id !== focus.id)
    )
      return
    const group = contextLayer(api.current, context, picked, visible)
    return () => {
      group.remove()
    }
  }, [
    focus,
    context,
    picked,
    visible,
    mobileMap,
    city,
    picked ? null : zoom,
    specific,
    heatmap,
    overlay,
    lang,
    glance,
  ])
  const fitLabel = focus
    ? t('Fit analysis buffer')
    : results.length || placeResults.length
      ? t('Fit all results')
      : t('Show Vancouver')
  const centerCity = () => {
    const map = api.current
    setGlance(null)
    map.closePopup()
    map.fitBounds(
      [
        [49.198, -123.225],
        [49.316, -123.022],
      ],
      { padding: [18, 48], animate: false },
    )
  }
  return (
    <section
      className={
        'map' +
        (wide ? ' map-wide' : '') +
        (measure ? ' measuring' : '') +
        (glance ? ' has-glance' : '') +
        (heatmap ? ' with-flow' : '') +
        (scene ? ' in-' + scene.kind : '')
      }
      aria-label={t('Vancouver map')}
    >
      <div
        ref={node}
        className="canvas"
        aria-label={t('Map. Use arrow keys to pan and plus or minus to zoom.')}
      />
      {!analyst && !scene && !measure && (
        <button
          className="flat-tools float"
          aria-expanded={tools}
          aria-label={t('Map tools')}
          title={t('Map tools')}
          onClick={toggleTools}
        >
          <SlidersHorizontal size={16} />
          <span className="flat-label">{t('Map tools')}</span>
        </button>
      )}
      {measure && (
        <MapMeasure map={api.current} sites={results} close={endMeasure} />
      )}
      {glance && (
        <div className="float site-glance">
          <div className="line">
            <span className="glance-badge">
              {previewIndex < 0 ? '★' : previewIndex + 1}
            </span>
            <div aria-live="polite">
              <SiteName site={glance} sites={results} />
              <small>
                <bdi>{glance.area}</bdi> ·{' '}
                <bdi>{glance.matchScore ?? glance.score}/100</bdi>
              </small>
            </div>
            <button
              aria-label={t('Close site preview')}
              onClick={() => setGlance(null)}
            >
              <X size={17} />
            </button>
          </div>
          <div className="line">
            {previewIndex >= 0 && results.length > 1 && (
              <>
                <button
                  aria-label={t('Previous candidate')}
                  onClick={() =>
                    previewSite(
                      results[
                        (previewIndex + results.length - 1) % results.length
                      ],
                    )
                  }
                >
                  <ArrowLeft size={17} />
                </button>
                <button
                  aria-label={t('Next candidate')}
                  onClick={() =>
                    previewSite(results[(previewIndex + 1) % results.length])
                  }
                >
                  <ArrowRight size={17} />
                </button>
              </>
            )}
            <button className="glance-open" onClick={() => selectSite(glance)}>
              {analyst ? t('Site details') : t('Place summary')}
            </button>
          </div>
        </div>
      )}
      <div
        className={
          'map-controls' +
          (menu ? ' menu-open' : '') +
          (search ? ' search-open' : '')
        }
      >
        <MapSearch
          api={api}
          open={search}
          setOpen={(value) => {
            if (value) {
              setMenu(false)
              api.current.fire('dismisspanels')
            }
            setSearch(value)
          }}
          results={results}
          areas={meta.areas}
          filterArea={analysis && !focus && searchBounds ? filterArea : null}
          onSelect={city ? (site) => setCityHit({ site }) : previewSite}
          onLocate={city ? setCityHit : null}
        />
        <div className="float view-history">
          <button
            disabled={!history.back}
            aria-label={t('Previous map view')}
            title={t('Previous map view')}
            onClick={() => nav.current.visit(-1)}
          >
            <ArrowLeft size={18} />
          </button>
          <button
            disabled={!history.forward}
            aria-label={t('Next map view')}
            title={t('Next map view')}
            onClick={() => nav.current.visit(1)}
          >
            <ArrowRight size={18} />
          </button>
          <button
            className="expand-map"
            title={wide ? t('Show assistant') : t('Expand map')}
            aria-label={wide ? t('Show assistant') : t('Expand map')}
            onClick={() => {
              setGlance(null)
              setWide(!wide)
            }}
          >
            {wide ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
        </div>
        <div className="layer-wrap">
          <button
            aria-label={t('Layers')}
            aria-expanded={menu}
            className={'float layer-button ' + (menu ? 'open' : '')}
            onClick={() => {
              api.current.fire('dismisspanels')
              setMenu(!menu)
              setSearch(false)
            }}
          >
            <Layers size={18} />
            {t('Layers')}
            {(layerCount > 1 ||
              (layerCount === 1 &&
                (!shown.includes('radius') || !results.length))) && (
              <b>{layerCount}</b>
            )}
            <ChevronDown size={15} />
          </button>
          {menu && (
            <div className="float dropdown layers">
              <div className="line">
                <b>{t('Map layers')}</b>
                <button
                  onClick={() => {
                    setView(defaultView)
                  }}
                >
                  {t('Reset')}
                </button>
              </div>
              {!terms[0] && analysis && searchBounds && !focus && (
                <div className="catalog-switch">
                  <button
                    onClick={() => {
                      setMenu(false)
                      searchBounds(bounds ? null : viewport.current())
                    }}
                  >
                    <Scan size={15} />
                    {bounds
                      ? t('Clear map boundary')
                      : t('Search this map area')}
                  </button>
                </div>
              )}
              <div className="layer-search">
                <Search size={16} />
                <input
                  ref={layerInput}
                  type="search"
                  aria-label={t('Search layers')}
                  placeholder={t('Search layers')}
                  dir={inputDir(layerQuery)}
                  value={layerQuery}
                  onChange={(event) => setLayerQuery(event.target.value)}
                />
                {layerQuery && (
                  <button
                    aria-label={t('Clear layer search')}
                    onClick={() => {
                      setLayerQuery('')
                      layerInput.current.focus()
                    }}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              {!showCompetition &&
                !visibleLayers.length &&
                !pointOptions.length &&
                !scopedLayers.length && (
                  <p role="status">{t('No matching layers')}</p>
                )}
              {city &&
                focus &&
                !terms[0] &&
                !specific &&
                !heatmap &&
                !overlay && (
                  <ContextLegend visible={visible} change={setVisible} />
                )}
              {showCompetition && <CompetitionControls {...competition} />}
              {scopedLayers.length > 0 && (
                <div className="scope-options">
                  {scopedLayers.map((key) => (
                    <button
                      key={key}
                      aria-pressed={view.within.includes(key)}
                      onClick={() =>
                        setView(
                          changeView(
                            view,
                            view.within.includes(key)
                              ? { show: [key] }
                              : { within: [key] },
                          ),
                        )
                      }
                    >
                      {t('{layer} in buffer', {
                        layer:
                          key === 'stations' ? t('Stations') : layerLabel(key),
                      })}
                      <span
                        className={
                          'tick ' + (view.within.includes(key) ? 'checked' : '')
                        }
                      >
                        {view.within.includes(key) && <Check size={12} />}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {visibleLayers.map(([key, [label, color]]) => (
                <button
                  key={key}
                  aria-pressed={shown.includes(key) || filtered.has(key)}
                  onClick={() => toggle(key)}
                >
                  <i style={{ background: color }} />
                  {key === 'radius'
                    ? t('{radius} radius', { radius: formatRadius(radius) })
                    : t(label)}
                  {filtered.has(key) ? ' · ' + t('Selection') : ''}
                  <span
                    className={
                      'tick ' +
                      (shown.includes(key) || filtered.has(key)
                        ? 'checked'
                        : '')
                    }
                  >
                    {(shown.includes(key) || filtered.has(key)) && (
                      <Check size={12} />
                    )}
                  </span>
                </button>
              ))}
              {!terms[0] && (
                <div className="catalog-switch">
                  <button
                    aria-expanded={browse}
                    onClick={() => setBrowse(!browse)}
                  >
                    {t('Place categories')} ·{' '}
                    {meta.placeCatalog.pointTypes?.length}
                    <ChevronDown size={15} />
                  </button>
                </div>
              )}
              {pointOptions.length > 0 && (
                <div className="point-options">
                  {pointOptions.map((key) => (
                    <button
                      key={key}
                      aria-pressed={shown.includes(key) || filtered.has(key)}
                      onClick={() => toggle(key)}
                    >
                      <i style={{ background: pointColor(key) }} />
                      <span>
                        {layerLabel(key)}
                        {filtered.has(key) ? ' · ' + t('Selection') : ''}
                      </span>
                      <span
                        className={
                          'tick ' +
                          (shown.includes(key) || filtered.has(key)
                            ? 'checked'
                            : '')
                        }
                      >
                        {(shown.includes(key) || filtered.has(key)) && (
                          <Check size={12} />
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {expandable.length > 0 && (
                <>
                  <small>{t('EXPAND SELECTION')}</small>
                  {expandable.map((k) => (
                    <button
                      key={k}
                      onClick={() => setView(changeView(view, { show: [k] }))}
                    >
                      {t('Show all {layer}', {
                        layer: isPointLayer(k)
                          ? layerLabel(k)
                          : t(layers[k][0].toLowerCase()),
                      })}
                    </button>
                  ))}
                </>
              )}
              {shown.includes('population') && matchesLayer('population') && (
                <p>
                  {t('Residents/km² · Light to dark')}
                  <br />
                  {t('Under 6k · 6–12k · Over 12k')}
                </p>
              )}
              {shown.includes('zoning') && matchesLayer('zoning') && (
                <p>
                  {t(
                    'Purple marks the four reviewed districts. Grey needs review.',
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="city-results">
        {heatmap && (
          <TrafficMap
            onLocate={city ? setCityHit : null}
            api={api}
            data={flowData}
            settings={view.flow ?? defaultFlow}
            sites={focus ? 1 : results.length}
            radius={radius}
            navigation={mapCommand}
            hide={() => toggle('flow')}
            update={(flow, frame) => {
              setView(changeView(view, { flow }))
              if (frame) reframePlaces((n) => n + 1)
            }}
          />
        )}
        {(!focus || specific) && (!city || specific) && (
          <PlaceExplorer
            onLocate={city ? setCityHit : null}
            api={api}
            view={view}
            replay={mapAction}
            navigation={mapCommand}
            setView={(next) => {
              setView(next)
              if (
                next.places?.length >= (view.places?.length ?? 0) &&
                next.places?.length
              )
                reframePlaces((n) => n + 1)
            }}
            sites={results.length}
            candidates={results}
            data={placeData}
            types={meta.placeCatalog.types}
            overlay={overlay}
          />
        )}
        {overlay && (
          <Competitors
            onLocate={city ? setCityHit : null}
            api={api}
            analysis={analysis}
            layer={rivals}
            onHide={() => competition.set('off')}
          />
        )}
      </div>
      {(!focus || city) && (overlays.length > 0 || framed) && (
        <div className="map-overlays" aria-label={t('Active map layers')}>
          {framed && (
            <button
              className="float frame-chip"
              onClick={() => setView(changeView(view, { target: 'results' }))}
              title={t('Return to results')}
            >
              <Scan size={13} />
              {frameError ? (
                t(frameError)
              ) : selected ? (
                <>
                  {'#' + target + ' · '}
                  <SiteName site={selected} sites={results} />
                </>
              ) : target === 'city' ? (
                t('Vancouver')
              ) : (
                <bdi>{target}</bdi>
              )}
              <X size={12} />
            </button>
          )}
          {overlays.map(({ key, count, status }) => (
            <button
              className="float"
              key={key}
              aria-label={t('Hide {layer}', { layer: layerLabel(key) })}
              title={t('Hide {layer}', { layer: layerLabel(key) })}
              onClick={() => toggle(key)}
            >
              <i
                style={{
                  background: isPointLayer(key)
                    ? pointColor(key)
                    : layers[key][1],
                }}
              />
              {view.within.includes(key) && key === 'stations'
                ? t('Stations')
                : layerLabel(key)}
              {status === 'loading'
                ? '…'
                : status === 'error'
                  ? ' · ' + t('Unavailable')
                  : view.within.includes(key)
                    ? ' · ' +
                      t('{n} in {radius}', {
                        n: fmt(count),
                        radius: formatRadius(radius),
                      })
                    : isPointLayer(key) ||
                        key === 'homes' ||
                        contextLayers[key] ||
                        key === 'buildings'
                      ? ' · ' + fmt(count)
                      : ''}
              <X size={12} />
            </button>
          ))}
        </div>
      )}
      {scene?.kind === 'street' && (
        <StreetView
          map={api.current}
          key={scene.near?.label + ':' + !!scene.panorama}
          initial={scene.point}
          near={scene.near}
          panorama={scene.panorama}
          sites={results}
          show3D={(point) => openScene('city', point)}
          embedKey={meta.mapsEmbedKey}
          close={closeScene}
        />
      )}
      {scene?.kind === 'city' && (
        <React.Suspense
          fallback={
            <div className="city-scene">
              <button className="float" onClick={() => closeScene(true)}>
                {t('Loading 3D… · Cancel')}
              </button>
            </div>
          }
        >
          <City3D
            origin={scene.origin}
            street={scene.point}
            sites={sceneSites}
            active={focus ?? selected}
            cameraRef={cityCamera}
            escapeRef={cityEscape}
            restore={scene.restore}
            onSelect={selectSite}
            fallback={() => {
              prefer2D.current = true
              setScene(null)
            }}
            layersOpen={menu}
            openLayers={() => {
              api.current.fire('dismisspanels')
              setSearch(false)
              setMenu(!menu)
            }}
            openSearch={() => {
              api.current.fire('dismisspanels')
              setMenu(false)
              setSearch(true)
            }}
            data={{
              analyst,
              focusId: focus?.id,
              tools,
              toggleTools,
              referencedId,
              onOverview,
              askPlace,
              overlays,
              placeData,
              flowData,
              rivals: overlay ? rivals : null,
              areas: focus ? null : areas,
              bounds,
              radius: shown.includes('radius') ? radius : 0,
              showAllBuffers,
              target,
              ready,
              hit: cityHit,
              picked,
              context:
                focus &&
                context?.site === focus.id &&
                !overlay &&
                !specific &&
                !heatmap
                  ? context
                  : null,
              visible,
              menu,
              search,
              hidePanels,
              navigation: mapCommand,
              revision: mapRevision,
              placeRevision,
            }}
            openStreet={(candidate) =>
              openScene('street', null, false, candidate)
            }
            embedKey={meta.mapsEmbedKey}
            close={() =>
              scene.point
                ? openScene(
                    'street',
                    scene.point,
                    false,
                    null,
                    scene.streetBack,
                  )
                : closeScene(true)
            }
          />
        </React.Suspense>
      )}
      <div className="map-tools">
        {!scene && !measure && (
          <div className="float zoom scene-tools">
            <button
              title={t('Explore 3D buildings')}
              aria-label={t('Explore 3D buildings')}
              onClick={() => openScene('city')}
            >
              3D
            </button>
            <button
              title={t('Select a street for Street View')}
              aria-label={t('Select a street for Street View')}
              onClick={() => openScene('street')}
            >
              360°
            </button>
          </div>
        )}
        {!scene && (
          <div className="float zoom geometry-tools">
            <button
              aria-pressed={measure}
              aria-label={t('Measure distance or area')}
              title={t('Measure distance or area')}
              onClick={() => {
                hidePanels()
                setMeasure(!measure)
              }}
            >
              <Ruler size={18} />
            </button>
            {(results.length > 0 || focus || placeResults.length > 0) && (
              <button
                aria-label={t('Show Vancouver')}
                title={t('Show Vancouver')}
                onClick={centerCity}
              >
                <CityIcon size={18} />
              </button>
            )}
            <button
              title={fitLabel}
              aria-label={fitLabel}
              onClick={() => {
                setGlance(null)
                nav.current.stop()
                api.current.closePopup()
                if (focus)
                  api.current.fitBounds(
                    L.latLng(here(focus)).toBounds(2 * radius),
                    { padding: [55, 95], maxZoom: 17, animate: false },
                  )
                else if (target !== 'results')
                  setView(changeView(view, { target: 'results' }))
                else if (results.length || placeResults.length) {
                  fit()
                  autoFrame.current = true
                } else centerCity()
              }}
            >
              <Scan size={19} />
            </button>
          </div>
        )}
        <div className="float zoom zoom-level">
          <button
            title={t('Zoom in')}
            aria-label={t('Zoom in')}
            disabled={zoom >= 19}
            onClick={() => nav.current.step(1)}
          >
            <Plus size={19} />
          </button>
          <span dir="ltr" title={t('Zoom level')}>
            {Number(zoom.toFixed(1))}
          </span>
          <button
            title={t('Zoom out')}
            aria-label={t('Zoom out')}
            disabled={zoom <= 11}
            onClick={() => nav.current.step(-1)}
          >
            <Minus size={19} />
          </button>
        </div>
      </div>
      {heatmap ? null : (overlay || specific) && focus ? (
        <button
          className="float other-places"
          onClick={() =>
            setView(changeView(view, { hide: ['competitors'], places: [] }))
          }
        >
          {t('Explore all nearby features')}
        </button>
      ) : focus && context ? (
        <ContextLegend visible={visible} change={setVisible} />
      ) : focus ? (
        // A place summary draws only the pins and the site's outline, so its
        // key describes only those. The full key returns with the details.
        <div className="float legend summary-key">
          <span>
            <i>
              {results.some((s) => s.id === focus.id) ? (
                results.findIndex((s) => s.id === focus.id) + 1
              ) : (
                <MapPin size={10} />
              )}
            </i>
            {t('Selected site')}
          </span>
          {shape?.geometry && (
            <span>
              <b className="shape-key" />
              {shape.kind === 'building'
                ? bi('Building, unit unconfirmed', 'المبنى، الوحدة غير مؤكدة')
                : bi('Site land', 'أرض الموقع')}
            </span>
          )}
        </div>
      ) : (
        results.length > 0 && (
          <div className="float legend">
            <span>
              <i>{selected ? target : 1}</i>
              {selected ? t('Selected site') : t('Ranked site')}
            </span>
            {shown.includes('radius') && (
              <button onClick={editRadius} title={t('Edit analysis buffer')}>
                <em />
                {formatRadius(radius)}{' '}
                {showAllBuffers && !selected
                  ? t('buffers')
                  : t('radius · #{n}', { n: radiusIndex + 1 })}
              </button>
            )}
            {areas?.length > 0 && !focus && (
              <span>
                <b className="area-key" />
                {t('Opportunity area, not premises')}
              </span>
            )}
            {analyst && <span>EPSG:3857</span>}
          </div>
        )
      )}
      <div className="attribution" dir="ltr">
        <a href="https://openfreemap.org/" target="_blank">
          OpenFreeMap
        </a>{' '}
        ·{' '}
        <a href="https://openmaptiles.org/" target="_blank">
          © OpenMapTiles
        </a>{' '}
        ·{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank">
          © OpenStreetMap
        </a>
      </div>
    </section>
  )
}
