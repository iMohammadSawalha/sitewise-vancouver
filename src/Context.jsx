import { streetButton, aimButton, viewTarget } from './streets'
import { formatRadius } from './units.js'
import { t, iso, num, metres, serverText, inputDir } from './i18n.js'
import React, { useState } from 'react'
import {
  ArrowUpRight,
  Building2,
  Search,
  Route,
  LandPlot,
  TrainFront,
  School,
  Store,
} from 'lucide-react'
import L from 'leaflet'

export const kinds = {
  shop: ['Storefront', '#11846e', Store],
  rival: ['Possible rival', '#d96625', Store],
  school: ['School', '#2767bc', School],
  station: ['Rapid transit', '#c03681', TrainFront],
  street: ['Street segment', '#65738a', Route],
  building: ['2015 footprint', '#86674a', Building2],
  parcel: ['Site parcel', '#5b47e9', LandPlot],
}
const number = num
export function detail(item) {
  const { kind, block, roadClass, length, id, sqm, address, name, category } =
    item
  if (kind === 'street')
    return [block, t(roadClass) + ' · ' + t('{n} m segment', { n: length })]
  if (kind === 'building')
    return [
      t('Building {id}', { id }),
      t('{n} m² footprint · 2015', { n: number(sqm) }),
    ]
  if (kind === 'parcel')
    return [address, t('{n} m² parcel · ID {id}', { n: number(sqm), id })]
  return [
    name,
    (kind === 'rival' ? t('Possible rival') + ' · ' : t(category) + ' · ') +
      (address ? iso(address) : t('Vancouver')),
  ]
}
export function Nearby({ context, pick, analyst }) {
  const [filter, set] = useState('Places'),
    [term, search] = useState(''),
    [limit, more] = useState(8)
  if (!context) return <p>{t('Loading nearby features…')}</p>
  if (context.error) return <p>{serverText(t(context.error))}</p>
  const categories = {
    Places: context.places,
    Rivals: context.places.filter((p) => p.kind === 'rival'),
    'Transit & schools': context.places.filter((p) =>
      ['station', 'school'].includes(p.kind),
    ),
    Streets: context.streets,
    Buildings: context.buildings,
  }
  const matches = categories[filter].filter((p) =>
    detail(p).join(' ').toLowerCase().includes(term.toLowerCase()),
  )
  const row = (p, i) => {
    const [title, sub] = detail(p)
    const [, color, Icon] = kinds[p.kind]
    return (
      <button key={i} className="place-row" onClick={() => pick(p)}>
        <span style={{ color, background: color + '12' }}>
          <Icon size={16} />
        </span>
        <span>
          <b>
            <bdi>{title}</bdi>
          </b>
          <small>{sub}</small>
        </span>
        <small>{metres(p.metres)}</small>
        <ArrowUpRight size={14} />
      </button>
    )
  }
  return (
    <div className="context">
      {context.parcels.map(row)}
      <p>
        {t(
          'Parcel area includes the land under buildings. Individual unit sizes are unknown.',
        )}
      </p>
      <div className="chips">
        {Object.entries(categories).map(([label, list]) => (
          <button
            key={label}
            className={filter === label ? 'chosen' : ''}
            onClick={() => {
              set(label)
              more(8)
              search('')
            }}
          >
            {t(label)} {list.length}
          </button>
        ))}
      </div>
      <p>
        {filter === 'Buildings'
          ? t(
              'City outlines within 200 m, measured from 2015 imagery. Buildings may have changed.',
            )
          : filter === 'Streets'
            ? t(
                'Public street segments within 250 m. Distances are to the closest part of each segment.',
              )
            : t(
                'Mapped places within {radius}. Distances are approximate. Shops may share a parcel centre.',
                { radius: formatRadius(context.radius) },
              )}
      </p>
      <div className="type-search">
        <Search size={16} />
        <input
          aria-label={t('Filter nearby features')}
          value={term}
          dir={inputDir(term)}
          placeholder={t('Filter features')}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {matches.slice(0, limit).map(row)}
      {!matches.length && <p>{t('No matching features here.')}</p>}
      {matches.length > limit && (
        <button className="outline" onClick={() => more(limit + 16)}>
          {t('Show more')}
        </button>
      )}
      {analyst && (
        <details>
          <summary>nearby_features · MCP</summary>
          <pre dir="ltr">
            {JSON.stringify(
              {
                id: context.site,
                radius: context.radius,
                map: true,
                streets: context.streets.length,
                buildings: context.buildings.length,
                places: context.places.length,
                limits: context.limits,
              },
              null,
              2,
            )}
          </pre>
        </details>
      )}
    </div>
  )
}

function popup(items) {
  const root = document.createElement('div')
  root.className = 'feature-popup'
  for (const item of items) {
    const [title, sub] = detail(item)
    const h = document.createElement('b'),
      p = document.createElement('p')
    h.textContent = title
    h.dir = 'auto'
    p.textContent = sub + ' · ' + t('{n} m from site', { n: item.metres })
    if (item.kind === 'building')
      p.textContent += ' · ' + t('Historical outline only')
    if (item.kind === 'parcel')
      p.textContent += ' · ' + t('Whole parcel, unit size unknown')
    root.append(h, p)
  }
  return root
}
export function contextLayer(map, context, picked, show) {
  const group = L.layerGroup().addTo(map)
  if (!context || context.error) return group
  const addShape = (p) => {
    const selected = p === picked
    const style =
      p.kind === 'street'
        ? { color: '#6a809e', weight: 5, opacity: 0.54 }
        : p.kind === 'parcel'
          ? { color: '#5a37e2', weight: 3, fillOpacity: 0.06 }
          : {
              color: '#9c8e82',
              weight: 1,
              fillColor: '#f1d7b8',
              fillOpacity: 0.65,
            }
    const shape = L.geoJSON(
      { type: 'Feature', geometry: p.geometry, properties: {} },
      {
        style: selected
          ? {
              ...style,
              color: '#ed6c22',
              weight: 4,
              fillOpacity: 0.4,
              opacity: 1,
            }
          : style,
      },
    )
    const content = popup([p])
    if (p.kind === 'street')
      content.append(
        streetButton(
          {
            geometry: p.geometry,
            properties: { hblock: p.block, streetuse: p.roadClass },
          },
          (point) => map.fire('streetview', { point }),
        ),
      )
    else content.append(aimButton(map, () => viewTarget(p)))
    shape.bindPopup(content).addTo(group)
    const tip = document.createElement('span')
    tip.textContent = detail(p).map(iso).join(' · ')
    shape.bindTooltip(tip, { sticky: true })
    if (selected) {
      const latlng = shape.getBounds().getCenter()
      map.setView(latlng, Math.max(17, map.getZoom()), { animate: false })
      shape.openPopup(latlng)
    }
  }
  for (const p of [
    ...context.streets,
    ...context.buildings,
    ...context.parcels,
  ]) {
    if (p !== picked && show.includes(p.kind)) addShape(p)
  }
  const groups = new Map()
  const slots = []
  for (const plot of context.parcels) {
    const center = L.geoJSON(plot.geometry).getBounds().getCenter()
    const { x, y } = map.latLngToContainerPoint(center)
    slots.push({ x, y: y - 36, w: 115, h: 70 })
  }
  const priority = { station: 0, rival: 1, school: 2, shop: 3 }
  const labels = []
  for (const p of context.places) {
    const id = p.lat + ',' + p.lon
    if (!show.includes(p.kind) && p !== picked) continue
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(p)
  }
  for (const items of groups.values()) {
    const selected = items.includes(picked)
    const p = selected
      ? picked
      : items.find((x) => x.kind !== 'shop') || items[0]
    const special = p.kind !== 'shop'
    const marker = L.circleMarker([p.lat, p.lon], {
      radius: selected ? 10 : special ? 7 : 4.7,
      color: '#fff',
      weight: special ? 2 : 1.4,
      fillColor: kinds[p.kind][1],
      fillOpacity: 1,
    }).addTo(group)
    const tip = document.createElement('span')
    tip.textContent =
      iso(p.name) +
      (items.length > 1 ? ' ' + t('+ {n} more', { n: items.length - 1 }) : '')
    marker.bindTooltip(tip)
    const content = popup([p, ...items.filter((x) => x !== p)])
    content.append(aimButton(map, () => viewTarget(p)))
    marker.bindPopup(content)
    if (!picked && p.metres >= 50) labels.push(p)
    if (selected) {
      map.setView([p.lat, p.lon], Math.max(map.getZoom(), 16.5), {
        animate: false,
      })
      marker.openPopup()
    }
  }
  if (picked?.geometry) addShape(picked)
  labels.sort((a, b) => priority[a.kind] - priority[b.kind])
  for (const p of labels) {
    if (slots.length >= 9) break
    const pos = map.latLngToContainerPoint([p.lat, p.lon])
    const width = Math.min(144, Math.round(p.name.length * 6.2 + 12))
    const x = pos.x + width / 2 + 9,
      y = pos.y
    if (
      slots.some(
        (s) =>
          Math.abs(s.x - x) < s.w + width / 2 + 15 &&
          Math.abs(s.y - y) < s.h + 18,
      )
    )
      continue
    slots.push({ x, y, w: width / 2, h: 26 })
    const span = document.createElement('span')
    span.textContent = p.name
    span.dir = 'auto'
    span.style.color = kinds[p.kind][1]
    L.marker([p.lat, p.lon], {
      interactive: false,
      keyboard: false,
      pane: 'shadowPane',
      icon: L.divIcon({
        className: 'place-label',
        iconSize: [width, 18],
        iconAnchor: [-10, 9],
        html: span,
      }),
    }).addTo(group)
  }
  return group
}
export function ContextLegend({ visible, change }) {
  return (
    <div className="float context-key">
      {Object.entries(kinds).map(([k, [name, color]]) => (
        <button
          key={k}
          aria-pressed={visible.includes(k)}
          onClick={() =>
            change(
              visible.includes(k)
                ? visible.filter((v) => v !== k)
                : [...visible, k],
            )
          }
        >
          <i style={{ background: color }} />
          {t(name)}
        </button>
      ))}
    </div>
  )
}
