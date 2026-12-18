import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { placeCatalog } from '../server/places.js'
import { points } from '../server/placeIndex.js'
import { streetURL } from '../src/streets.js'
import { ar, kinds } from '../src/ar.js'
import {
  t,
  tp,
  iso,
  metres,
  setLanguage,
  language,
  serverText,
  kindLabel,
  placeTitle,
  placeDetail,
  kindFromLabel,
  kindFromText,
  kindInput,
} from '../src/i18n.js'
import { agent, arabicGuidance } from '../server/chat.js'
import { initialSearch } from '../server/search.js'

const literal = String.raw`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"`

test('every literal interface string has an Arabic translation', () => {
  const keys = new Set()
  for (const file of readdirSync('src')) {
    if (!/\.(jsx?|mjs)$/.test(file) || file === 'ar.js') continue
    const source = readFileSync('src/' + file, 'utf8')
    for (const m of source.matchAll(
      new RegExp(String.raw`\bt\(\s*(?:${literal})`, 'g'),
    ))
      keys.add(m[1] ?? m[2])
    for (const m of source.matchAll(
      new RegExp(
        String.raw`\btp\(\s*[^,]+,\s*(?:${literal})\s*,\s*(?:${literal})`,
        'g',
      ),
    ))
      keys.add(m[3] ?? m[4])
  }
  assert.ok(keys.size > 300)
  assert.deepEqual(
    [...keys].filter((key) => !(key in ar)),
    [],
  )
})

test('Arabic entries keep their placeholders and category names are unique', () => {
  const names = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
  for (const [english, arabic] of Object.entries(ar)) {
    const forms = typeof arabic === 'string' ? [arabic] : Object.values(arabic)
    for (const form of forms)
      for (const name of names(form))
        assert.ok(
          names(english).includes(name),
          `${english} → ${form} uses an unknown {${name}}`,
        )
  }
  const labels = Object.values(kinds)
  assert.equal(new Set(labels).size, labels.length)
})

test('English stays the default and switching translates at render time', () => {
  assert.equal(language(), 'en')
  assert.equal(t('Settings'), 'Settings')
  assert.equal(tp(3, '{n} site', '{n} sites'), '3 sites')
  assert.equal(metres(1200), '1,200\u00a0m')
  assert.equal(iso('1130 Mainland St'), '1130 Mainland St')
  setLanguage('ar')
  try {
    assert.equal(language(), 'ar')
    assert.equal(t('Settings'), 'الإعدادات')
    // Unknown values such as addresses or user input are never translated.
    assert.equal(t('1130 Mainland St'), '1130 Mainland St')
    assert.equal(metres(1200), '1,200\u00a0م')
    assert.equal(iso('1130 Mainland St'), '⁨1130 Mainland St⁩')
    assert.equal(kindLabel('cafe'), kinds.cafe)
    assert.equal(kindFromLabel(kinds.cafe), 'cafe')
    // Server messages are stored in English and translated when shown.
    assert.match(serverText('Failed to fetch'), /[؀-ۿ]/)
    assert.equal(serverText('Something unexpected'), 'Something unexpected')
  } finally {
    setLanguage('en')
  }
  assert.equal(t('Settings'), 'Settings')
})

test('Arabic plurals use the CLDR forms', () => {
  const entry = ar['{n} sites']
  assert.equal(typeof entry, 'object')
  setLanguage('ar')
  try {
    assert.equal(tp(0, '{n} site', '{n} sites'), entry.zero.replace('{n}', 0))
    assert.equal(tp(1, '{n} site', '{n} sites'), entry.one.replace('{n}', 1))
    assert.equal(tp(2, '{n} site', '{n} sites'), entry.two.replace('{n}', 2))
    assert.equal(tp(5, '{n} site', '{n} sites'), entry.few.replace('{n}', 5))
    assert.equal(tp(11, '{n} site', '{n} sites'), entry.many.replace('{n}', 11))
    assert.equal(
      tp(1000, '{n} site', '{n} sites'),
      entry.other.replace('{n}', '1,000'),
    )
  } finally {
    setLanguage('en')
  }
})

test('Arabic chats tell the agent to reply naturally and keep canonical arguments', async () => {
  const instructions = []
  const provider = async (url, { body }) => {
    instructions.push(JSON.parse(body).instructions)
    return Response.json({
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: 'تمام' }],
        },
      ],
    })
  }
  const run = (options) =>
    agent(
      'بدي كوفي قريب من الحديقة',
      initialSearch,
      [],
      [],
      [],
      async () => ({}),
      provider,
      options,
    )
  await run({ language: 'ar' })
  await run({})
  assert.ok(instructions[0].endsWith(arabicGuidance))
  assert.ok(!instructions[1].includes(arabicGuidance))
  assert.match(arabicGuidance, /canonical English/)
  assert.match(arabicGuidance, /"Coffee shop"/)
  assert.match(
    arabicGuidance,
    /If the user writes in English, reply in English/,
  )
})

test('Arabic covers the complete place catalogue, map labels and Street View', () => {
  setLanguage('ar')
  try {
    for (const kind of placeCatalog.types) {
      assert.match(kindLabel(kind), /[ء-ي]/, kind)
      assert.equal(kindFromLabel(kindLabel(kind)), kind)
    }
    const tags = new Set(points.flatMap((p) => p.detail?.split(';') ?? []))
    for (const tag of tags) assert.match(placeDetail(tag), /[ء-ي]/, tag)
    assert.equal(
      placeTitle({ name: 'Parking Entrance', kind: 'parking_entrance' }),
      kinds.parking_entrance,
    )
    assert.equal(placeTitle({ name: 'Starbucks', kind: 'cafe' }), 'Starbucks')
    assert.equal(
      placeTitle({ name: 'Building 123', kind: 'building' }),
      'مبنى 123',
    )
    const url = new URL(
      streetURL({ lat: 49.26, lng: -123.03, heading: 180 }, 'example'),
    )
    assert.equal(url.searchParams.get('language'), 'ar')
  } finally {
    setLanguage('en')
  }
})

test('place-type field text round-trips every category in both languages', () => {
  try {
    for (const kind of placeCatalog.types) {
      setLanguage('en')
      const english = kindInput(kind)
      assert.equal(english, kind.replaceAll('_', ' '))
      assert.equal(kindFromText(english), kind, kind)
      setLanguage('ar')
      const arabic = kindInput(kind)
      assert.equal(arabic, kinds[kind], kind)
      // Either spelling is recognized whatever the interface language.
      assert.equal(kindFromText(arabic), kind, kind)
      assert.equal(kindFromText(' ' + english.toUpperCase() + ' '), kind)
    }
    // Free text is not mistaken for a category.
    assert.equal(placeCatalog.types.includes(kindFromText('round')), false)
    assert.equal(placeCatalog.types.includes(kindFromText('ناطحة')), false)
  } finally {
    setLanguage('en')
  }
})

test('map references go to the agent as data with audience-specific instructions', async () => {
  const requests = []
  const provider = async (url, { body }) => {
    requests.push(JSON.parse(body))
    return Response.json({
      output: [
        { type: 'message', content: [{ type: 'output_text', text: 'Yes' }] },
      ],
    })
  }
  const mapContext = {
    mode: 'city',
    selected: {
      kind: 'feature',
      label: 'Selected shop on Main',
      lat: 49.27,
      lon: -123.1,
    },
    layers: [],
    visibleNames: [],
  }
  for (const audience of ['owner', 'analyst'])
    await agent(
      'What about this one?',
      initialSearch,
      [],
      [],
      [],
      async () => ({}),
      provider,
      { audience, mapContext },
    )
  assert.match(requests[0].instructions, /business owner without GIS training/)
  assert.match(requests[1].instructions, /precise GIS terms/)
  for (const r of requests) {
    assert.ok(!r.instructions.includes(mapContext.selected.label))
    assert.match(r.input.at(-2).content, /Selected shop on Main/)
    assert.equal(r.input.at(-1).content, 'What about this one?')
  }
})
