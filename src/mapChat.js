import { t } from './i18n'
export function siteReference(site) {
  return {
    kind: 'site',
    id: site.id,
    label: site.address,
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
