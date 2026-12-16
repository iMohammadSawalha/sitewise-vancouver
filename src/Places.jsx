import React, { useEffect, useState, useRef } from 'react'
import L from 'leaflet'
import {
  ChevronDown,
  LocateFixed,
  Plus,
  SlidersHorizontal,
  X,
  Compass,
} from 'lucide-react'
import { changeView, maxPlaceQueries } from '../shared/map'
import { formatRadius } from './units'

const colors = [
  '#067966',
  '#be4e20',
  '#335dc3',
  '#9d3977',
  '#745328',
  '#404459',
]
const text = (s) => s.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())
const number = (n) => n.toLocaleString('en-CA')
const sorts = {
  all: 'All matches',
  nearest: 'Closest',
  farthest: 'Farthest',
  largest: 'Largest area',
  smallest: 'Smallest area',
  tallest: 'Tallest',
  famous: 'Most Wikipedia languages',
}
const info = (item) =>
  [
    item.detail,
    item.address || item.area,
    item.sqm != null && number(item.sqm) + ' m²',
    item.height_m && number(item.height_m) + ' m tall',
    item.languages &&
      item.languages +
        ' Wikipedia language' +
        (item.languages === 1 ? '' : 's'),
    ...(item.distances?.map(
      (d) => (d.from ?? '#' + d.rank) + ' · ' + number(d.metres) + ' m',
    ) ?? []),
  ]
    .filter(Boolean)
    .join(' · ')

export function usePlaceData(view, analysis, focus) {
  const id = focus ? analysis?.results.indexOf(focus) : -1
  const key =
    view.places?.length && (!focus || id >= 0)
      ? JSON.stringify({
          view: {
            layers: [],
            within: [],
            places: view.places,
            target: id >= 0 ? id + 1 : view.target,
          },
          ids: analysis?.results.map((s) => s.id) ?? [],
          business: analysis?.config.business,
          radius: analysis?.config.radius ?? 500,
        })
      : null
  const [loaded, load] = useState(null)
  useEffect(() => {
    if (!key || (loaded?.key === key && Array.isArray(loaded.data))) return
    const controller = new AbortController()
    fetch('/api/explore?q=' + encodeURIComponent(key), {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (!controller.signal.aborted) load({ key, data })
      })
      .catch(() => {
        if (!controller.signal.aborted)
          load({ key, data: { error: 'Place search unavailable' } })
      })
    return () => controller.abort()
  }, [key])
  return key && loaded?.key === key ? loaded.data : null
}
function popup(item) {
  const node = document.createElement('div')
  node.className = 'feature-popup'
  const name = document.createElement('b'),
    details = document.createElement('p')
  name.textContent = item.name
  details.textContent = text(item.kind) + ' · ' + info(item)
  node.append(name, details)
  for (const [label, url] of [
    ['OpenStreetMap', item.osm && 'https://www.openstreetmap.org/' + item.osm],
    [
      'Wikipedia',
      item.article &&
        'https://en.wikipedia.org/wiki/' + encodeURIComponent(item.article),
    ],
  ])
    if (url) {
      const a = document.createElement('a')
      a.href = url
      a.target = '_blank'
      a.rel = 'noopener'
      a.textContent = label + ' ↗ '
      node.append(a)
    }
  return node
}
function Editor({ types, sites, initial, save, close, target }) {
  const [q, update] = useState(
    initial ?? { kind: 'park', sort: sites ? 'nearest' : 'all' },
  )
  const [anchor, setAnchor] = useState(target)
  const patch = (change) => update((v) => ({ ...v, ...change }))
  const [range, setRange] = useState(
    typeof q.range === 'number' ? 'custom' : (q.range ?? 'auto'),
  )
  const [term, setTerm] = useState(q.kind.replaceAll('_', ' '))
  const clean = term.trim().toLowerCase().replaceAll(' ', '_')
  return (
    <form
      className="place-editor"
      onSubmit={(e) => {
        e.preventDefault()
        if (types.includes(clean))
          save(
            {
              ...q,
              kind: clean,
              minArea: ['park', 'building'].includes(clean)
                ? q.minArea
                : undefined,
              maxArea: ['park', 'building'].includes(clean)
                ? q.maxArea
                : undefined,
              minHeight: ['tower', 'skyscraper'].includes(clean)
                ? q.minHeight
                : undefined,
            },
            anchor,
          )
      }}
    >
      {sites > 0 && (
        <label>
          Reference for all searches
          <select
            aria-label="Reference for all searches"
            value={anchor}
            onChange={(e) =>
              setAnchor(Number(e.target.value) || e.target.value)
            }
          >
            <option value="results">All candidates</option>
            {Array.from({ length: sites }, (_, i) => (
              <option key={i} value={i + 1}>
                Candidate #{i + 1}
              </option>
            ))}
            <option value="city">Vancouver</option>
            {typeof target === 'string' &&
              !['results', 'city'].includes(target) && (
                <option value={target}>{target}</option>
              )}
          </select>
        </label>
      )}
      <label>
        Place type
        <input
          aria-label="Place type"
          list="place-types"
          value={term}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setTerm(e.target.value)}
          required
        />
      </label>
      <datalist id="place-types">
        {types.map((t) => (
          <option key={t} value={t.replaceAll('_', ' ')} />
        ))}
      </datalist>
      {!types.includes(clean) && (
        <small>
          {types
            .filter((t) => t.includes(clean))
            .slice(0, 6)
            .map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTerm(t.replaceAll('_', ' '))}
              >
                {text(t)}
              </button>
            ))}{' '}
          Choose a mapped category.
        </small>
      )}
      <label>
        Name or detail
        <input
          aria-label="Name or detail"
          maxLength={90}
          value={q.name ?? ''}
          placeholder="Any · e.g. sushi"
          onChange={(e) => patch({ name: e.target.value || undefined })}
        />
      </label>
      <label>
        Near a named place
        <input
          aria-label="Near a named place"
          maxLength={100}
          value={q.near ?? ''}
          placeholder="Optional · e.g. Stanley Park"
          onChange={(e) => patch({ near: e.target.value || undefined })}
        />
      </label>
      <div className="place-fields">
        <label>
          Order by
          <select
            aria-label="Place order"
            value={q.sort}
            onChange={(e) => patch({ sort: e.target.value })}
          >
            {Object.entries(sorts).map(([id, label]) => (
              <option
                key={id}
                value={id}
                disabled={
                  !sites && !q.near && ['nearest', 'farthest'].includes(id)
                }
              >
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Results
          <input
            type="number"
            min={1}
            max={500}
            aria-label="Place result limit"
            value={q.limit ?? ''}
            placeholder={q.sort === 'all' ? 'All' : '1'}
            onChange={(e) =>
              patch({ limit: Number(e.target.value) || undefined })
            }
          />
        </label>
      </div>
      {(sites > 0 || q.near) && (
        <>
          <div className="place-fields">
            <label>
              Search range
              <select
                aria-label="Place search range"
                value={range}
                onChange={(e) => {
                  const r = e.target.value
                  setRange(r)
                  patch({
                    range: r === 'custom' ? 1000 : r === 'auto' ? undefined : r,
                  })
                }}
              >
                <option value="auto">Automatic</option>
                <option value="buffer">Analysis buffer</option>
                <option value="city">Citywide</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            {range === 'custom' && (
              <label>
                Metres
                <input
                  type="number"
                  value={q.range ?? ''}
                  min={1}
                  max={50000}
                  required
                  onChange={(e) =>
                    patch({ range: Number(e.target.value) || undefined })
                  }
                />
              </label>
            )}
          </div>
          {!q.near && sites > 1 && anchor === 'results' && (
            <label className="each-site">
              <input
                type="checkbox"
                checked={!!q.perSite}
                onChange={(e) => patch({ perSite: e.target.checked })}
              />
              Rank separately for each site
            </label>
          )}
        </>
      )}
      <details className="place-criteria">
        <summary>More filters</summary>
        {sites > 0 && (
          <label>
            Minimum distance (m)
            <input
              type="number"
              min={0}
              max={50000}
              value={q.minDistance ?? ''}
              onChange={(e) =>
                patch({ minDistance: Number(e.target.value) || undefined })
              }
            />
          </label>
        )}
        {['park', 'building'].includes(clean) && (
          <div className="place-fields dimensions">
            {['minArea', 'maxArea'].map((k, i) => (
              <label key={k}>
                {i ? 'Max' : 'Min'} area (m²)
                <input
                  type="number"
                  min={0}
                  value={q[k] ?? ''}
                  onChange={(e) =>
                    patch({ [k]: Number(e.target.value) || undefined })
                  }
                />
              </label>
            ))}
          </div>
        )}
        {['tower', 'skyscraper'].includes(clean) && (
          <label>
            Minimum height (m)
            <input
              type="number"
              min={clean === 'tower' ? 50 : 150}
              step="any"
              value={q.minHeight ?? ''}
              onChange={(e) =>
                patch({ minHeight: Number(e.target.value) || undefined })
              }
            />
          </label>
        )}
        <small>
          Area covers parks and 2015 building footprints. Height uses mapped
          towers. Wikipedia coverage is an estimate of public recognition.
        </small>
      </details>
      <div className="line">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button
          type="submit"
          className="place-go"
          disabled={!types.includes(clean)}
        >
          Show on map
        </button>
      </div>
    </form>
  )
}

export function PlaceExplorer({
  api,
  view,
  setView,
  types,
  sites,
  data,
  overlay,
  replay,
  navigation,
  candidates,
}) {
  const [open, setOpen] = useState(false),
    [edit, setEdit] = useState(null)
  const refs = useRef(new Map())
  const queries = view.places ?? []
  const groups = Array.isArray(data) ? data : []
  const count = groups.reduce((n, g) => n + g.items.length, 0)
  const update = (places, target) => {
    setView(changeView(view, { places, target }))
    setEdit(null)
    if (!places.length) setOpen(false)
  }
  useEffect(() => {
    if (!Array.isArray(data)) return
    const map = api.current,
      group = L.layerGroup().addTo(map)
    for (const [i, g] of data.entries()) {
      const color = g.kind === 'competitor' ? '#df5619' : colors[i]
      if (g.origin) {
        const label = document.createElement('span')
        label.textContent = g.origin.name
        L.circleMarker([g.origin.lat, g.origin.lon], {
          radius: 9,
          color: '#5c4ae8',
          weight: 4,
          fillColor: '#fff',
          fillOpacity: 1,
        })
          .bindTooltip(label, {
            permanent: true,
            direction: 'top',
            offset: [0, -9],
            className: 'place-label',
          })
          .addTo(group)
      }
      for (const p of g.items) {
        const point = [p.lat, p.lon]
        const node = popup(p)
        if (p.geometry)
          L.geoJSON(p.geometry, {
            style: { color, weight: 2, fillOpacity: 0.25 },
          })
            .bindPopup(node)
            .addTo(group)
        const marker = (
          g.kind === 'competitor'
            ? L.marker(point, {
                title: p.name,
                alt: p.name,
                icon: L.divIcon({
                  className: 'rival-marker place-marker',
                  html: '<span class="rival-dot"></span>',
                  iconSize: [18, 18],
                  iconAnchor: [9, 9],
                  popupAnchor: [0, -9],
                }),
              })
            : L.circleMarker(point, {
                radius: count > 80 ? 5 : 8,
                color: '#fff',
                fillColor: color,
                fillOpacity: 1,
                weight: 2,
              })
        ).addTo(group)
        const tag = document.createElement('span')
        tag.textContent = p.name + (p.height_m ? ' · ' + p.height_m + ' m' : '')
        // Put a short list's labels on the side facing away from the sites.
        const nearest = candidates[p.distances?.[0]?.rank - 1]
        const left = nearest && nearest.lon > p.lon
        marker.bindTooltip(tag, {
          permanent: count <= 4,
          direction: nearest ? (left ? 'left' : 'right') : 'auto',
          offset: [left ? -9 : 9, 0],
          className: 'place-label',
        })
        marker.bindPopup(node, { maxWidth: map.getSize().x < 600 ? 175 : 245 })
        if (count <= 4) {
          marker.on('popupopen', () => marker.closeTooltip())
          marker.on('popupclose', () => {
            if (map.hasLayer(marker)) marker.openTooltip()
          })
        }
        refs.current.set(p, marker)
      }
    }
    return () => {
      group.remove()
      refs.current.clear()
    }
  }, [data, api])
  const opened = useRef(null)
  useEffect(() => {
    if (!replay?.single || opened.current === replay || count !== 1) return
    const item = groups.find((g) => g.items.length)?.items[0]
    const id = requestAnimationFrame(() => {
      const marker = refs.current.get(item)
      if (!marker) return
      opened.current = replay
      marker.openPopup()
    })
    return () => cancelAnimationFrame(id)
  }, [data, replay, count])
  useEffect(() => {
    if (!open) return
    const close = () => {
      setOpen(false)
      setEdit(null)
    }
    const cancel = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    const map = api.current
    map.on('click', close)
    document.addEventListener('keydown', cancel, true)
    return () => {
      map.off('click', close)
      document.removeEventListener('keydown', cancel, true)
    }
  }, [open, api])
  function locate(item) {
    const marker = refs.current.get(item)
    if (!marker) return
    setOpen(false)
    api.current.setView(
      marker.getLatLng(),
      Math.max(15, api.current.getZoom()),
      { animate: false },
    )
    marker.openPopup()
  }
  useEffect(() => {
    setOpen(false)
    setEdit(null)
  }, [sites === 0, replay, navigation])
  useEffect(() => {
    if (!queries.length && edit === null) setOpen(false)
  }, [queries.length])
  const active = queries.length > 0
  const title = active
    ? data?.error
      ? 'Unavailable'
      : !data
        ? 'Finding places…'
        : count +
          ' ' +
          (queries.length === 1
            ? queries[0].kind.replaceAll('_', ' ') +
              (count === 1 ? '' : ' matches')
            : 'place results')
    : 'Explore places'
  return (
    <div
      className={
        'place-panel float' +
        (overlay ? ' with-rivals' : '') +
        (queries.length === 1 && queries[0].kind === 'competitor'
          ? ' only-competitors'
          : '') +
        (open ? ' expanded' : '')
      }
    >
      <div className="line">
        <button
          className="places-trigger"
          aria-label="Explore places"
          aria-expanded={open}
          onClick={() => {
            setEdit(!active ? 0 : null)
            setOpen(!open)
          }}
        >
          <Compass size={16} />
          <span>{title}</span>
          <ChevronDown size={14} />
        </button>
        {active && (
          <button aria-label="Clear place searches" onClick={() => update([])}>
            <X size={15} />
          </button>
        )}
      </div>
      {open && (
        <div className="place-body">
          {edit !== null ? (
            <Editor
              key={edit}
              target={view.target}
              types={types}
              sites={sites}
              initial={queries[edit]}
              close={() => {
                if (!active) setOpen(false)
                setEdit(null)
              }}
              save={(q, target) => {
                const next = [...queries]
                next[edit] = q
                update(next, target)
              }}
            />
          ) : (
            <>
              {data?.error && <p>{data.error}</p>}
              {queries.map((q, i) => {
                const g = groups[i]
                return (
                  <section key={i}>
                    <div className="line">
                      <b>
                        <i
                          style={{
                            background:
                              q.kind === 'competitor' ? '#df5619' : colors[i],
                          }}
                        />
                        {text(q.kind)}
                      </b>
                      <button
                        aria-label={'Edit ' + q.kind}
                        onClick={() => setEdit(i)}
                      >
                        <SlidersHorizontal size={14} />
                      </button>
                      <button
                        aria-label={'Remove ' + q.kind}
                        onClick={() =>
                          update(queries.filter((_, j) => j !== i))
                        }
                      >
                        <X size={14} />
                      </button>
                    </div>
                    {g && (
                      <>
                        <small>
                          {sorts[g.sort]} ·{' '}
                          {g.range === 'city'
                            ? typeof view.target === 'string' &&
                              !['city', 'results'].includes(view.target)
                              ? view.target
                              : 'Citywide'
                            : formatRadius(g.range)}{' '}
                          · {g.items.length} of {g.matched}
                        </small>
                        {g.note && <p>{g.note}</p>}
                        <div className="place-hits">
                          {g.items.map((p, j) => (
                            <button key={j} onClick={() => locate(p)}>
                              <span>
                                <strong>{p.name}</strong>
                                <small>{info(p)}</small>
                              </span>
                              <LocateFixed size={14} />
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </section>
                )
              })}
              {queries.length < maxPlaceQueries && (
                <button
                  className="place-add"
                  onClick={() => setEdit(queries.length)}
                >
                  <Plus size={14} /> Add another search
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
