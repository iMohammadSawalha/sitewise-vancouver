import { siteName } from './siteName'
import React, { useEffect, useState, useRef } from 'react'
import { Search, X, MapPin, Route, Map as Area, ListFilter } from 'lucide-react'
import L from 'leaflet'
import { loadLayer } from './Overlays'
import { t, kindLabel, inputDir, placeTitle } from './i18n'
import { streetButton, streetCenter, streetQuery, blockName } from './streets'

function blocks(features, query) {
  const hits = [],
    seen = new Set()
  const [, address, road] = streetQuery(query).match(/^(?:(\d+) )?(.+)$/) ?? []
  if (!road) return hits
  for (const feature of features) {
    const label = feature.properties.hblock
    if (!label || seen.has(label)) continue
    const [, lo, hi, street] =
      label.toLowerCase().match(/^(\d+)(?:-(\d+))? (.+)$/) ?? []
    if (address && !(+lo <= +address && (hi ? +hi : +lo + 100) > +address))
      continue
    if (!(street ?? label.toLowerCase()).includes(road)) continue
    seen.add(label)
    hits.push({ label, feature, detail: t('Street block') })
    if (hits.length === 5) break
  }
  return hits
}
function locate(map, h) {
  map.closePopup()
  const feature = h.feature
  const position = feature ? streetCenter(feature) : [h.place.lat, h.place.lon]
  const mark = feature
    ? L.geoJSON(feature, { color: '#5744e8', weight: 6, interactive: false })
    : L.circleMarker(position, {
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: '#5744e8',
        fillOpacity: 1,
        interactive: false,
      })
  if (feature)
    map.fitBounds(mark.getBounds(), {
      padding: [55, 85],
      maxZoom: 17,
      animate: false,
    })
  else map.setView(position, 16, { animate: false })
  const content = document.createElement('div')
  const title = document.createElement('b')
  title.textContent = h.feature ? blockName(h.label) : h.label
  title.dir = 'auto'
  content.append(title, document.createElement('br'), h.detail)
  if (feature)
    content.append(
      streetButton(feature, (point) => map.fire('streetview', { point })),
    )
  mark.addTo(map)
  const popup = L.popup({
    autoPanPaddingTopLeft: [28, 88],
    autoPanPaddingBottomRight: [55, 48],
  })
    .setLatLng(position)
    .setContent(content)
  popup.once('remove', () => mark.remove())
  popup.openOn(map)
}

export default function MapSearch({
  api,
  open,
  setOpen,
  results,
  areas,
  filterArea,
  onSelect,
  onLocate,
}) {
  const [query, setQuery] = useState(''),
    [index, setIndex] = useState(0),
    [matches, setMatches] = useState(null)
  const list = useRef(null)
  const field = useRef(null)
  useEffect(() => {
    if (open) field.current?.focus()
  }, [open])
  const term = query
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  const fetchPlaces = open && term.length >= 2
  useEffect(() => {
    if (!fetchPlaces) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      const [roads, places] = await Promise.allSettled([
        loadLayer('streets'),
        fetch('/api/explore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            view: {
              layers: [],
              within: [],
              target: 'city',
              places: [{ kind: 'any', name: term, limit: 8 }],
            },
            ids: [],
            radius: 500,
          }),
        }).then((r) => r.json()),
      ])
      if (!signal.aborted)
        setMatches({
          term,
          roads: roads.value?.features,
          places: places.value?.[0]?.items,
        })
    }, 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [term, fetchPlaces])
  const local = matches?.term === term ? matches : null
  const hits = [
    ...results.map((site, i) => ({
      label: siteName(site, results),
      detail: '#' + (i + 1),
      site,
    })),
    ...areas.map((label) => ({
      label,
      detail: t('Neighbourhood'),
      area: true,
    })),
  ]
    .filter((h) => h.label.toLowerCase().includes(term))
    .slice(0, 8)
  if (fetchPlaces && local) {
    const named = (local.places ?? []).map((place) => ({
      place,
      label: placeTitle(place),
      detail: place.address || place.area || kindLabel(place.kind),
    }))
    const streets = blocks(local.roads ?? [], term)
    hits.push(
      ...named.filter((h) => h.place.name.toLowerCase() === term),
      ...streets,
      ...named.filter((h) => h.place.name.toLowerCase() !== term),
    )
  }
  const choose = async (h) => {
    if (!h) return
    const map = api.current
    setOpen(false)
    setQuery('')
    if (h.site) return onSelect(h.site)
    if (h.area) {
      try {
        const file = await loadLayer('areas')
        const feature = file.features.find((f) => f.properties.name === h.label)
        if (feature && api.current === map && onLocate)
          return onLocate({ ...h, feature })
        if (feature && api.current === map)
          map.fitBounds(L.geoJSON(feature).getBounds(), {
            padding: [36, 88],
            maxZoom: 16,
            animate: false,
          })
      } catch {
        setMatches({ term })
        setQuery(h.label)
        setOpen(true)
      }
    } else if (onLocate) onLocate(h)
    else locate(map, h)
  }
  useEffect(() => {
    if (open)
      list.current
        ?.querySelector('[aria-selected=true]')
        ?.scrollIntoView({ block: 'nearest' })
  }, [index, open])
  return (
    <div
      className="search-wrap"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <div className="float search">
        <Search size={18} />
        <input
          ref={field}
          value={query}
          dir={inputDir(query)}
          role="combobox"
          aria-label={t('Find a street, place, neighbourhood or site')}
          placeholder={t('Search map')}
          maxLength={90}
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls="map-hits"
          aria-activedescendant={
            open && hits[index] ? 'hit-' + index : undefined
          }
          onFocus={() => {
            setIndex(0)
            setOpen(true)
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              setOpen(true)
              if (hits.length)
                setIndex(
                  (index + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) %
                    hits.length,
                )
            } else if (
              open &&
              hits.length &&
              (e.key === 'Home' || e.key === 'End') &&
              !query
            ) {
              e.preventDefault()
              setIndex(e.key === 'Home' ? 0 : hits.length - 1)
            } else if (e.key === 'Enter' && open) {
              e.preventDefault()
              choose(hits[index])
            }
          }}
        />
        {(query || open) && (
          <button
            aria-label={t('Clear map search')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery('')
              setOpen(false)
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {open && (
        <div
          ref={list}
          className="float dropdown map-hits"
          // The list scrolls, but arrow keys in the field move through it.
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
        >
          <small>{t('Sites, neighbourhoods, streets and places')}</small>
          <div id="map-hits" role="listbox" aria-label={t('Search map')}>
            {hits.map((h, i) => {
              const Icon = h.feature ? Route : h.area ? Area : MapPin
              return (
                <div className="map-hit" key={i + h.label}>
                  <button
                    type="button"
                    role="option"
                    id={'hit-' + i}
                    // Arrow keys move through the options from the field, so
                    // Tab leaves the list in one step.
                    tabIndex={-1}
                    aria-selected={index === i}
                    onClick={() => choose(h)}
                  >
                    <Icon size={15} />
                    <span>
                      <bdi>{h.feature ? blockName(h.label) : h.label}</bdi>
                      <small>{h.detail}</small>
                    </span>
                  </button>
                  {h.area && filterArea && (
                    <button
                      tabIndex={index === i ? 0 : -1}
                      title={t('Filter sites in {area}', { area: h.label })}
                      aria-label={t('Filter sites in {area}', {
                        area: h.label,
                      })}
                      onClick={() => {
                        setOpen(false)
                        setQuery('')
                        filterArea(h.label)
                      }}
                    >
                      <ListFilter size={17} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          {fetchPlaces && !local ? (
            <p role="status">{t('Searching the map…')}</p>
          ) : fetchPlaces && (!local.roads || !local.places) ? (
            <p role="status">{t('Some map data is unavailable. Try again.')}</p>
          ) : (
            !hits.length && (
              <p role="status">{t('No matching places or streets')}</p>
            )
          )}
        </div>
      )}
    </div>
  )
}
