import { t } from './i18n'
import { siteName, twin } from './siteName'
export function siteReference(site, sites) {
  const qualifier = twin(site, sites)
  return {
    kind: 'site',
    id: site.id,
    // Plain text for the agent. The chips rebuild the name from the address
    // and qualifier in the language shown.
    label: siteName(site, sites).replace(/[\u2066-\u2069]/g, ''),
    address: site.address,
    ...(qualifier && { twin: qualifier }),
    lat: site.lat,
    lon: site.lon,
  }
}
export function mapReference(label, pos, kind = 'feature') {
  return {
    kind,
    label: String(label || t('Selected point'))
      .trim()
      .slice(0, 400),
    lat: pos.lat,
    lon: pos.lng ?? pos.lon,
  }
}
export function askButton(ref, ask) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'ask-place'
  el.textContent = t('Ask about this place')
  el.onclick = () => ask(ref, true)
  return el
}
