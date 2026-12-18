import { useSyncExternalStore } from 'react'
import { ar, kinds, tools, details } from './ar.js'

// English strings are the keys. A missing Arabic entry falls back to the
// English text, so canonical values and tool identifiers never change.
const storageKey = 'sitewise-language'
const listeners = new Set()
const rules = new Intl.PluralRules('ar')

function stored() {
  try {
    return globalThis.localStorage?.getItem(storageKey) === 'ar' ? 'ar' : 'en'
  } catch {
    return 'en'
  }
}
let current = stored()

function apply() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.lang = current === 'ar' ? 'ar' : 'en'
  root.dir = current === 'ar' ? 'rtl' : 'ltr'
  document.title =
    current === 'ar' ? 'Sitewise · مواقع الأعمال في فانكوفر' : 'Sitewise'
}
apply()

export const language = () => current
export const isArabic = () => current === 'ar'

export function setLanguage(next) {
  const value = next === 'ar' ? 'ar' : 'en'
  if (value === current) return
  current = value
  try {
    localStorage.setItem(storageKey, value)
  } catch {}
  apply()
  for (const listener of listeners) listener()
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function useLanguage() {
  return useSyncExternalStore(subscribe, language, () => 'en')
}

// A number and its unit stay on one line: "500 m", "300 m²", "1.2 km".
const unitGap = /(\d)[ \t](m²|m|km²|km|ha|م²|م|كم²|كم)(?=$|[\s·,.;:)\]–-])/gu
export const keepUnits = (text) =>
  typeof text === 'string' ? text.replace(unitGap, '$1\u00a0$2') : text

function fill(text, vars) {
  if (!vars) return keepUnits(text)
  return keepUnits(
    text.replace(/\{(\w+)\}/g, (match, key) =>
      vars[key] === undefined ? match : String(vars[key]),
    ),
  )
}

// Translate interface text. Data values that are not in the dictionary, such
// as addresses, names or user input, are returned unchanged.
export function t(text, vars) {
  if (text == null) return text
  const value = current === 'ar' ? (ar[text] ?? text) : text
  return fill(typeof value === 'string' ? value : text, vars)
}

// English uses one/other. Arabic dictionary entries may give the CLDR forms
// zero, one, two, few, many and other.
export function tp(n, one, other, vars = {}) {
  const values = { n: num(n), ...vars }
  if (current !== 'ar') return fill(n === 1 ? one : other, values)
  const entry = ar[other] ?? ar[one]
  if (!entry) return fill(n === 1 ? one : other, values)
  if (typeof entry === 'string') return fill(entry, values)
  const form = n === 0 ? 'zero' : rules.select(n)
  return fill(entry[form] ?? entry.other, values)
}

// Western digits stay consistent with addresses, scores and map labels.
export const num = (n) =>
  typeof n === 'number' ? n.toLocaleString('en-CA') : n

export const metres = (n) => num(n) + (current === 'ar' ? '\u00a0م' : '\u00a0m')

// Keep Latin names, addresses and numbers in their own direction inside
// Arabic sentences. Used for plain strings such as titles and options.
export const iso = (text) =>
  current === 'ar' && text != null && text !== '' ? '⁨' + text + '⁩' : text

// An empty field keeps the page direction so its placeholder reads
// naturally. Typed text then sets its own direction.
export const inputDir = (value) => (value ? 'auto' : undefined)

// Mapped OpenStreetMap categories are snake_case identifiers.
export function kindLabel(kind = '') {
  const english = kind
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase())
  return current === 'ar' ? (kinds[kind] ?? english) : english
}
export function kindFromLabel(label) {
  const text = label.trim()
  for (const [kind, name] of Object.entries(kinds))
    if (name === text) return kind
  return null
}
export const kindLabels = kinds
// Text for a category in the place-type field: the Arabic name, or the
// identifier with spaces in English.
export const kindInput = (kind = '') =>
  current === 'ar' && kinds[kind] ? kinds[kind] : kind.replaceAll('_', ' ')
// Read a typed category in either language. Returns a candidate identifier,
// which callers check against the mapped types.
export function kindFromText(text = '') {
  const value = text.trim()
  return kindFromLabel(value) ?? value.toLowerCase().replace(/\s+/g, '_')
}
// Raw identifiers in English, Arabic names when known.
export const kindName = (kind) =>
  current === 'ar' ? (kinds[kind] ?? kind) : kind
// MCP tool names stay as identifiers. Their descriptions are translated.
export const toolText = (name, english) =>
  current === 'ar' ? (tools[name] ?? english) : english

// Server and network messages arrive in English. Translate known messages at
// display time so stored errors follow later language changes.
const patterns = [
  [
    /^No mapped (\w+) matches (.+)\. Ask for a different target\.$/,
    (m) =>
      t('No mapped {kind} matches {name}.', {
        kind: kindLabel(m[1]),
        name: iso(m[2]),
      }),
  ],
  [
    /^OpenAI returned (\d+)\. Check your server key, model and quota\.$/,
    (m) =>
      t('OpenAI returned {status}. Check your server key, model and quota.', {
        status: m[1],
      }),
  ],
  [
    /^Check the inputs for (\w+)$/,
    (m) => t('Check the inputs for {name}', { name: m[1] }),
  ],
  [
    /^Distances from the mapped point for (.+)\.$/,
    (m) =>
      t('Distances from the mapped point for {name}.', { name: iso(m[1]) }),
  ],
  [
    /^(\d+) of (\d+) matches have this measure\.$/,
    (m) =>
      t('{eligible} of {matched} matches have this measure.', {
        eligible: m[1],
        matched: m[2],
      }),
  ],
  [
    /^OSM tagged heights only, including tower parts\. Minimum (\d+) m\. Coverage is incomplete\.$/,
    (m) =>
      t(
        'OSM tagged heights only, including tower parts. Minimum {height} m. Coverage is incomplete.',
        { height: m[1] },
      ),
  ],
]
export function serverText(message) {
  if (!message || current !== 'ar') return message
  if (typeof ar[message] === 'string') return ar[message]
  for (const [pattern, render] of patterns) {
    const match = message.match(pattern)
    if (match) return render(match)
  }
  // Place notes join several sentences. Translate each known sentence.
  const sentences = message.match(/[^.]+(?:\.(?=\s|$))?/g)
  if (sentences?.length > 1) {
    const parts = sentences.map((s) => s.trim()).filter(Boolean)
    const translated = parts.map((s) => serverText(s))
    if (translated.some((s, i) => s !== parts[i])) return translated.join(' ')
  }
  return message
}

// Only replace catalogue defaults. A real venue or street keeps its own name.
export function placeTitle({ name, kind }) {
  if (!isArabic() || !name) return name
  if (['building', 'housing'].includes(kind) && name.startsWith('Building '))
    return t('Building {id}', { id: name.slice(9) })
  const key = name.toLowerCase().replaceAll(' ', '_')
  return key === kind || (kind === 'skyscraper' && key === 'tower')
    ? kindLabel(kind)
    : name
}

export function placeDetail(value) {
  if (!isArabic() || !value) return value
  return value
    .split(';')
    .map((tag) => {
      const key = tag.trim()
      return details[key] ?? kinds[key] ?? t(key)
    })
    .join('، ')
}
