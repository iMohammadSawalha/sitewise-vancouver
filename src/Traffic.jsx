import { SiteName } from './siteName'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Footprints,
  Car,
  ChevronDown,
  X,
  Search,
  Map as MapIcon,
  ArrowUpRight,
  LocateFixed,
} from 'lucide-react'
import L from 'leaflet'
import { loadLayer } from './Overlays'
import {
  periods,
  modes,
  junctionName,
  trafficQuery,
  createTrafficIndex,
} from '../shared/traffic.js'
import { formatRadius } from './units'
import { t, tp, num, metres, iso, useLanguage, inputDir } from './i18n.js'
const at = (p) => [p.lat, p.lon]
export const color = (t) =>
  t > 0.8
    ? '#c82751'
    : t > 0.55
      ? '#ee5a2b'
      : t > 0.3
        ? '#ec9723'
        : t > 0.12
          ? '#078e85'
          : '#2678b8'
const icon = (mode) => (mode === 'Vehicles' ? Car : Footprints)
const hourLabel = { Morning: 'AM', Afternoon: 'Afternoon', Evening: 'PM' }
const indexes = new WeakMap()
function indexFor(records) {
  if (!indexes.has(records)) indexes.set(records, createTrafficIndex(records))
  return indexes.get(records)
}
export function useLegacyTraffic(needed) {
  const [upgrade, setUpgrade] = useState(null)
  useEffect(() => {
    if (!needed) return
    let live = true
    loadLayer('traffic-peaks')
      .then((records) => {
        if (!live) return
        const index = indexFor(records)
        const cached = new WeakMap()
        setUpgrade(() => (site) => {
          if (site.flow !== undefined) return site
          if (!cached.has(site))
            cached.set(site, {
              ...site,
              flow: index.lookup(site, { radius: site.radius }),
            })
          return cached.get(site)
        })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [needed])
  return needed ? upgrade : null
}
export function useFlow(enabled, view, results, radius, focus) {
  const [data, set] = useState(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    loadLayer('traffic-peaks')
      .then((d) => live && set(d))
      .catch(() => live && set({ error: true }))
    return () => {
      live = false
    }
  }, [enabled])
  return useMemo(() => {
    if (!enabled || !data || data.error) return enabled ? data : null
    const query = trafficQuery(
      data,
      focus ? { ...view, target: 'results' } : view,
      focus ? [focus] : results,
      radius,
    )
    const { period, mode } = query.settings
    return { ...query, high: indexFor(data).high(period, mode) }
  }, [enabled, data, view, results, radius, focus])
}

// Every dot is an observed intersection. The soft kernel is a display aid
// anchored to that observation, never a street-level count estimate.
function heat(map, rows, high) {
  if (!map.getPane('trafficHeat')) {
    const pane = map.createPane('trafficHeat')
    pane.style.zIndex = '390'
    pane.style.pointerEvents = 'none'
  }
  const layer = L.gridLayer({
    pane: 'trafficHeat',
    noWrap: true,
    opacity: 0.84,
  })
  layer.createTile = ({ x, y, z }) => {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 256
    const ctx = tile.getContext('2d')
    for (const row of rows) {
      const intensity = Math.min(1, row.value / high)
      const point = map.project(at(row), z)
      const px = point.x - x * 256,
        py = point.y - y * 256,
        r = 13 + intensity * 34
      if (px < -r || py < -r || px > 256 + r || py > 256 + r) continue
      const g = ctx.createRadialGradient(px, py, 0, px, py, r)
      const fill = color(intensity)
      g.addColorStop(0, fill + 'fa')
      g.addColorStop(0.4, fill + '85')
      g.addColorStop(1, fill + '00')
      ctx.fillStyle = g
      ctx.fillRect(px - r, py - r, r * 2, r * 2)
    }
    return tile
  }
  return layer
}
function CountTable({ point, highlight }) {
  return (
    <div className="peak-table">
      <div className="peak-heading">
        <span>{t('Survey hour')}</span>
        <span>{t('On foot')}</span>
        <span>{t('Vehicles')}</span>
      </div>
      {periods.map((period) => {
        const r = point.periods[period]
        return (
          <div
            key={period}
            className={period === highlight ? 'peak-selected' : ''}
          >
            {r ? (
              <a
                title={t('Download City workbook')}
                target="_blank"
                rel="noreferrer"
                href={r.url}
              >
                <b>
                  <bdi>{r.time}</bdi> <ArrowUpRight size={11} />
                </b>
                <small>
                  <bdi>{r.date}</bdi>
                </small>
              </a>
            ) : (
              <span>
                {t(hourLabel[period])}
                <small>{t('No count')}</small>
              </span>
            )}
            <strong>{r ? num(r.pedestrians) : '—'}</strong>
            <strong>{r ? num(r.vehicles) : '—'}</strong>
          </div>
        )
      })}
    </div>
  )
}
export function TrafficProfile({ site, show }) {
  const flow = site.flow
  return (
    <section className="traffic-profile">
      <div className="line">
        <h3>{t('Intersection traffic')}</h3>
        <button onClick={() => show(flow)}>
          <MapIcon size={14} />
          {t('Heatmap')}
        </button>
      </div>
      {flow ? (
        <>
          <b>
            <bdi>{junctionName(flow.name)}</bdi>
          </b>
          <small>
            {t('Nearest {period} survey · {n} m away', {
              period: t(flow.period.toLowerCase()),
              n: num(flow.metres),
            })}
          </small>
          <CountTable point={flow} highlight={flow.period} />
          <p>
            {t(
              'Crossings and vehicle movements in each observed peak hour. Select a time for the City workbook.',
            )}
          </p>
        </>
      ) : (
        <p>
          {flow === undefined
            ? t('Checking surveys…')
            : t(
                'No measurement for the selected period inside {radius}. Try a wider buffer or another period.',
                { radius: formatRadius(site.radius) },
              )}
        </p>
      )}
    </section>
  )
}
export function TrafficComparison({ sites }) {
  const [mode, setMode] = useState(
    sites.find((s) => s.flow)?.flow.mode ?? 'Pedestrians',
  )
  const key = mode.toLowerCase()
  const max = Math.max(
    1,
    ...sites.flatMap((s) =>
      periods.map((period) => s.flow?.periods[period]?.[key] ?? 0),
    ),
  )
  return (
    <section className="flow-compare">
      <div className="line">
        <h3>{t('Peak-hour traffic')}</h3>
        <div className="flow-tabs">
          {modes.map((m) => (
            <button
              key={m}
              aria-pressed={m === mode}
              onClick={() => setMode(m)}
            >
              {t(m)}
            </button>
          ))}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('Candidate / nearest survey')}</th>
              {periods.map((p) => (
                <th key={p}>{t(p)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.id}>
                <td>
                  <b>
                    <SiteName site={s} sites={sites} />
                  </b>
                  <small>
                    {s.flow ? (
                      <>
                        <bdi>{junctionName(s.flow.name)}</bdi> ·{' '}
                        {metres(s.flow.metres)}
                      </>
                    ) : (
                      t('No survey in this result')
                    )}
                  </small>
                </td>
                {periods.map((p) => {
                  const h = s.flow?.periods[p]
                  return (
                    <td key={p}>
                      {h ? (
                        <>
                          <strong>{num(h[key])}</strong>
                          <i>
                            <em style={{ width: (h[key] / max) * 100 + '%' }} />
                          </i>
                          <small>
                            <bdi>{h.time}</bdi> · <bdi>{h.date}</bdi>
                          </small>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {t(
          'Each count covers one surveyed hour. Dates and hours vary. Nearby sites may share a junction. A dash means unavailable.',
        )}
      </p>
    </section>
  )
}

export function TrafficMap({
  onLocate,
  api,
  data,
  settings,
  update,
  hide,
  sites,
  radius,
  navigation,
}) {
  const lang = useLanguage()
  const [open, setOpen] = useState(false)
  const [popup, setPopup] = useState(null)
  const [street, setStreet] = useState(settings.street)
  const refs = useRef(new Map())
  const { period, mode, scope } = settings
  const Icon = icon(mode)
  const rows = data?.rows
  const high = data?.high
  useEffect(() => {
    setStreet(settings.street)
    setOpen(false)
  }, [settings.street, navigation])
  useEffect(() => {
    if (onLocate || !rows) return
    const map = api.current,
      group = L.layerGroup().addTo(map)
    heat(map, rows, high).addTo(group)
    const close = () => {
      setOpen(false)
    }
    map.on('click dismisspanels', close)
    for (const p of rows) {
      const level = Math.min(p.value / high, 1)
      const point = L.circleMarker(at(p), {
        radius: 5 + 4 * level,
        color: 'white',
        weight: 1.7,
        fillColor: color(level),
        fillOpacity: 1,
      }).addTo(group)
      const text = document.createElement('b')
      text.textContent = iso(junctionName(p.name)) + ' · ' + num(p.value)
      point.bindTooltip(text, { direction: 'top', offset: [0, -8] })
      const node = document.createElement('div')
      node.className = 'traffic-popup'
      point.bindPopup(node, {
        minWidth: 228,
        maxWidth: 250,
        autoPanPaddingTopLeft: [15, 120],
        autoPanPaddingBottomRight: [20, 205],
      })
      point.on('popupopen', () => {
        close()
        setPopup({ node, p, point })
      })
      point.on('popupclose', () =>
        setPopup((prev) => (prev?.node === node ? null : prev)),
      )
      refs.current.set(p, point)
    }
    return () => {
      map.off('click dismisspanels', close)
      group.remove()
      refs.current.clear()
    }
  }, [api, rows, high, lang, onLocate])
  useEffect(() => {
    if (!open) return
    const map = api.current
    const dismiss = () => setOpen(false)
    map.on('dismisspanels', dismiss)
    const close = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('keydown', close, true)
    return () => {
      document.removeEventListener('keydown', close, true)
      map.off('dismisspanels', dismiss)
    }
  }, [open])
  const locate = (p) => {
    setOpen(false)
    if (onLocate)
      return onLocate({
        place: p,
        label: [junctionName(p.name), t(mode), t(period), num(p.value)].join(
          ' · ',
        ),
        existing: true,
      })
    const map = api.current
    map.setView(at(p), Math.max(15.5, map.getZoom()), { animate: false })
    refs.current.get(p)?.openPopup()
  }
  useEffect(() => {
    if (popup) popup.point.getPopup()?.update()
  }, [popup])
  return (
    <>
      {popup &&
        createPortal(
          <>
            <b>
              <bdi>{junctionName(popup.p.name)}</bdi>
            </b>
            <small>
              {t('City peak-hour counts')}
              {popup.p.metres != null
                ? ' · ' + t('{n} m to site', { n: num(popup.p.metres) })
                : ''}
            </small>
            <CountTable point={popup.p} highlight={period} />
          </>,
          popup.node,
        )}
      <section
        className={'float flow-panel' + (open ? ' expanded' : '')}
        aria-label={t('Traffic heatmap')}
      >
        <div className="flow-header">
          <button
            aria-label={t('Browse traffic counts')}
            aria-expanded={open}
            onClick={() => {
              if (!open) api.current.fire('dismisspanels').fire('dismisssearch')
              setOpen(!open)
            }}
          >
            <Icon size={16} />
            {t(mode)}
            <ChevronDown size={13} />
          </button>
          <span>
            {data?.error
              ? t('Unavailable')
              : !rows
                ? t('Loading…')
                : tp(rows.length, '{n} junction', '{n} junctions')}
          </span>
          <button aria-label={t('Hide traffic heatmap')} onClick={hide}>
            <X size={15} />
          </button>
        </div>
        <div className="flow-tabs">
          {periods.map((p) => (
            <button
              key={p}
              aria-pressed={p === period}
              onClick={() => update({ period: p })}
            >
              {t(p)}
            </button>
          ))}
        </div>
        <div className="flow-scale">
          <span>0</span>
          <i />
          <span>{t('{n} / peak hr', { n: high ? num(high) + '+' : '—' })}</span>
        </div>
        <button
          className="flow-search"
          onClick={() => {
            if (!open) api.current.fire('dismisspanels').fire('dismisssearch')
            setOpen(!open)
          }}
        >
          <Search size={13} />
          <span>
            {settings.street ? (
              <bdi>{settings.street}</bdi>
            ) : (
              t('Find a street')
            )}
          </span>
          <b>{scope === 'buffer' ? formatRadius(radius) : t('Map area')}</b>
        </button>
        {open && (
          <div className="flow-options">
            <div className="flow-tabs">
              {modes.map((m) => (
                <button
                  key={m}
                  aria-pressed={m === mode}
                  onClick={() => update({ mode: m })}
                >
                  {t(m)}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                update({ street: street.trim(), limit: 0 }, true)
              }}
            >
              <input
                aria-label={t('Traffic street')}
                placeholder={t('E Broadway or Rupert St')}
                dir={inputDir(street)}
                value={street}
                maxLength={100}
                onChange={(e) => setStreet(e.target.value)}
              />
              <button>{t('Find')}</button>
            </form>
            <div className="flow-pair">
              <select
                aria-label={t('Traffic extent')}
                value={scope}
                onChange={(e) => update({ scope: e.target.value }, true)}
              >
                <option value="city">{t('Map area')}</option>
                {sites > 0 && <option value="buffer">{t('In buffers')}</option>}
              </select>
              <select
                aria-label={t('Sort traffic counts')}
                value={settings.sort}
                onChange={(e) => update({ sort: e.target.value })}
              >
                <option value="highest">{t('Highest first')}</option>
                <option value="lowest">{t('Lowest first')}</option>
                {sites > 0 && (
                  <option value="nearest">{t('Nearest first')}</option>
                )}
              </select>
            </div>
            {(settings.street || settings.limit > 0) && (
              <button
                className="flow-clear"
                onClick={() => update({ street: '', limit: 0 }, true)}
              >
                {t('Clear street and limit')}
              </button>
            )}
            <div className="flow-list">
              {rows?.map((p) => (
                <button key={p.name} onClick={() => locate(p)}>
                  <LocateFixed size={14} />
                  <span>
                    <bdi>{junctionName(p.name)}</bdi>
                    <small>
                      <bdi>{p.periods[period].time}</bdi> ·{' '}
                      <bdi>{p.periods[period].date}</bdi>
                    </small>
                  </span>
                  <b>{num(p.value)}</b>
                </button>
              ))}
            </div>
          </div>
        )}
        {rows?.length === 0 && (
          <p>
            {t('No {period} counts here. Try another period or area.', {
              period: t(period.toLowerCase()),
            })}
          </p>
        )}
      </section>
    </>
  )
}
