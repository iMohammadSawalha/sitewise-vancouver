import React, { useLayoutEffect, useRef } from 'react'
import { t, iso, isArabic } from './i18n'

// Several parcels or units can share one civic address. The server names
// each from every record at that address, so a saved or compared subset keeps
// the same name. Records stored before that are named from their own list.
const cache = new WeakMap()
function qualifiers(sites) {
  if (cache.has(sites)) return cache.get(sites)
  const groups = new Map()
  for (const s of sites) {
    const key = s.address?.trim().toLowerCase()
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(s)
  }
  const out = new Map()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const unit = group[0].mode === 'build' ? 'parcel' : 'unit'
    const [a, b] = group
    const dy = (a.lat - b.lat) * 111320
    const dx = (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180)
    // Compass names are only used for a pair whose points are clearly apart.
    if (group.length === 2 && Math.hypot(dx, dy) >= 3) {
      const [first, second] =
        Math.abs(dy) >= Math.abs(dx)
          ? dy > 0
            ? ['North', 'South']
            : ['South', 'North']
          : dx > 0
            ? ['East', 'West']
            : ['West', 'East']
      out.set(a.id, { key: `${first} ${unit}` })
      out.set(b.id, { key: `${second} ${unit}` })
    } else
      for (const s of group)
        out.set(s.id, {
          key: unit === 'parcel' ? 'Parcel {id}' : 'Storefront ref. {id}',
          id: s.id.replace(/^[A-Z]/, ''),
        })
  }
  cache.set(sites, out)
  return out
}
export function twin(site, sites) {
  if (!site) return null
  if (site.twin) return site.twin
  return sites?.length ? (qualifiers(sites).get(site.id) ?? null) : null
}
export function siteQualifier(site, sites) {
  const q = twin(site, sites)
  if (!q) return ''
  // Records saved before the plain wording keep their number.
  return t(q.key === 'Record {id}' ? 'Storefront ref. {id}' : q.key, {
    id: q.id,
  })
}
// Plain text for titles, labels and chat. The address keeps its own
// direction inside Arabic text.
export function siteName(site, sites) {
  if (!site) return ''
  const q = siteQualifier(site, sites)
  return q ? iso(site.address) + ' · ' + q : site.address
}
// Keeps the qualifier with the site when it is saved apart from its list.
export function withTwin(site, sites) {
  const q = twin(site, sites)
  return q && !site.twin ? { ...site, twin: q } : site
}
// The address and its qualifier wrap as two units, each in its own direction.
// When the qualifier moves to its own line, it drops the separator that
// would otherwise start that line.
export function SiteName({ site, sites }) {
  const q = siteQualifier(site, sites)
  const ref = useRef(null)
  useLayoutEffect(() => {
    const twin = ref.current
    const box = twin?.parentElement
    if (!twin || !box) return
    const address = twin.previousElementSibling
    const check = () => {
      if (!twin.isConnected) return
      // Measure with the separator shown, since it changes the width.
      twin.classList.remove('wrapped')
      const a = address.getBoundingClientRect()
      const b = twin.getBoundingClientRect()
      if (b.height && b.top >= a.bottom - 2) twin.classList.add('wrapped')
    }
    check()
    // Measure after the observer returns, so the change cannot loop.
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(check)
    })
    observer.observe(box)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [q, site.address])
  if (!q) return <bdi>{site.address}</bdi>
  return (
    <>
      <bdi className="site-address">{site.address}</bdi>{' '}
      <span className="site-twin" ref={ref}>
        <span className="site-sep">· </span>
        {q}
      </span>
    </>
  )
}

const arabicText = /[\u0600-\u06FF]/
const isolates = /[\u2066-\u2069]/g
// The label of a place chosen for a question, in the current language. A
// site keeps its address and qualifier, so a chip written in one language
// reads correctly in the other. Older history entries have only the text.
export function placeLabel(reference) {
  if (!reference) return ''
  if (reference.kind === 'site' && reference.address)
    return siteName({
      id: reference.id,
      address: reference.address,
      twin: reference.twin,
    })
  return reference.label ?? ''
}
// A label is isolated from the text around it and set right to left when it
// contains Arabic. A Latin address followed by an Arabic qualifier then keeps
// the order used in result rows and headings, address first.
export function PlaceLabel({ reference, className }) {
  const text = placeLabel(reference)
  const rtl = isArabic() ? arabicText.test(text) : false
  return (
    <bdi
      className={className}
      dir={rtl ? 'rtl' : 'ltr'}
      title={text.replace(isolates, '')}
    >
      {text}
    </bdi>
  )
}
