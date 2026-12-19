import { test as base, expect } from '@playwright/test'
const url = process.env.SITEWISE_TEST_URL || 'http://127.0.0.1:5173'
const test = base.extend({
  workspace: ['analyst', { option: true }],
  startMap: ['2d', { option: true }],
})
test.beforeEach(async ({ page, startMap, workspace }) => {
  if (startMap === 'fallback')
    await page.addInitScript(() => {
      const context = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : context.call(this, type, ...args)
      }
    })
  page.on('pageerror', (err) => {
    throw err
  })
  // Stub only the model's conversation. Send completed settings to the real GIS API.
  await page.route('**/api/meta', async (route) => {
    const meta = await (await route.fetch()).json()
    await route.fulfill({
      json: { ...meta, openai: true, mapsEmbedKey: undefined },
    })
  })
  await page.route('**/api/search', async (route) => {
    const payload = route.request().postDataJSON()
    if (!payload.message) return route.continue()
    const changes = {
      'A café near a university': { business: 'Coffee shop', mode: 'lease' },
      'Where can I build a 300 m² gym?': {
        business: 'Gym',
        mode: 'build',
        floor: 300,
      },
      // Two parcels share 5301 Joyce St. Grouping by map point keeps both.
      'Where can I build a 300 m² gym near Joyce?': {
        business: 'Gym',
        mode: 'build',
        floor: 300,
        area: 'Renfrew-Collingwood',
        distinct: 'point',
      },
      'it should be away from residential buildings and maybe on main roads': {
        distances: [
          { target: 'residential building', relation: 'far' },
          { target: 'main road', relation: 'near', secondary: true },
        ],
      },
      'Survey unit': {
        business: 'Coffee shop',
        mode: 'lease',
        tenure: 'either',
        criteria: [{ metric: 'id', values: ['S8628'] }],
      },
      'Active cafe': {
        business: 'Coffee shop',
        mode: 'lease',
        tenure: 'either',
        criteria: [
          { metric: 'activity', min: 50, assumed: true, prefer: 'more' },
        ],
        distances: [
          // OpenStreetMap cafés leave no lease 250 m from every competitor.
          {
            target: 'competitor',
            relation: 'at least',
            metres: 150,
            assumed: true,
          },
          {
            target: 'residential building',
            relation: 'at least',
            metres: 75,
            assumed: true,
          },
          { target: 'place', category: 'university', relation: 'near' },
        ],
      },
      'Find a coffee shop': { business: 'Coffee shop' },
      'No sites': { business: 'Coffee shop', minResidents: 10000000 },
      // 3284 and 3295 E Broadway face each other across the street. With
      // two eligible sites each percentile is 0 or 100, and 3295 ranks first.
      'Broadway coffee comparison': {
        business: 'Coffee shop',
        limit: 2,
        radius: 2000,
        priority: 'Low competition',
        criteria: [{ metric: 'id', values: ['P005097291', 'P008597022'] }],
      },
      'Only new construction': { mode: 'build' },
      'Within 200 m of a park': {
        distances: [{ target: 'park', relation: 'within', metres: 200 }],
      },
      'Find a coffee shop to lease': { business: 'Coffee shop', mode: 'lease' },
      'بدي كوفي للإيجار': { business: 'Coffee shop', mode: 'lease' },
      'Lease a coffee shop in reviewed districts with 2 km spacing': {
        business: 'Coffee shop',
        mode: 'lease',
        zoning: 'Reviewed only',
        separation: 2000,
      },
      'Lease a coffee shop in Kitsilano': {
        business: 'Coffee shop',
        mode: 'lease',
        criteria: [{ metric: 'area', values: ['Kitsilano'] }],
      },
      'Vacant land for a coffee shop': {
        business: 'Coffee shop',
        mode: 'build',
        premises: { emptyParcel: 'require' },
      },
      'Build a supermarket of 200 m² and 6 m height': {
        business: 'Supermarket',
        mode: 'build',
        height: 6,
        floor: 200,
      },
    }
    const config = { ...payload.config, ...changes[payload.message] }
    const response = await route.fetch({ data: { config } })
    await route.fulfill({
      json: {
        ...(await response.json()),
        reply:
          payload.language === 'ar'
            ? 'هذه أفضل المواقع، وأولها **1130 Mainland St** قرب Yaletown.'
            : 'Here are the ranked locations.',
      },
    })
  })
  const target = new URL(url)
  if (workspace === 'analyst') target.searchParams.set('workspace', 'analyst')
  if (startMap === '2d') target.searchParams.set('map', '2d')
  await page.goto(target.href)
  await expect(page.locator('.atlas-start')).toBeVisible()
})
const overlap = (a, b) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height
const ask = async (p, message) => {
  await p.getByLabel('Ask Sitewise').fill(message)
  await p.getByLabel('Ask Sitewise').press('Enter')
  await expect(p.locator('.question-text').last()).toHaveText(message)
  await expect(p.locator('.pending')).toHaveCount(0)
}
test('details, saved shortlist, nearby map and zoning', async ({ page: p }) => {
  await ask(p, 'Lease a coffee shop in reviewed districts with 2 km spacing')
  await p.getByRole('button', { name: /Save 5303/ }).click()
  await p.locator('.map-pin').first().click()
  await p
    .getByRole('button', { name: 'Explore surroundings', exact: false })
    .click()
  await p
    .locator('.chips')
    .getByText(/Buildings/)
    .click()
  await p.locator('.place-row').nth(1).click()
  await expect(p.locator('.feature-popup')).toContainText('2015')
  await p
    .locator('.chips')
    .getByText(/Streets/)
    .click()
  await p.locator('.place-row').nth(1).click()
  await expect(p.locator('.feature-popup').last()).toContainText('segment')
  await p.getByRole('button', { name: 'Zoning', exact: true }).click()
  await expect(p.locator('.rule-box')).toContainText('C-1')
  await p.getByText('All results').click()
  await p.reload()
  await menuItem(p, 'Saved')
  await expect(p.locator('dialog')).toContainText('Joyce')
})
test('profile, filters, layers, analyst log and export', async ({
  page: p,
}) => {
  await ask(p, 'Build a supermarket of 200 m² and 6 m height')
  await p.getByRole('button', { name: 'Filters' }).click()
  await expect(p.getByLabel('Business type')).toHaveCount(0)
  await expect(
    p
      .locator('dialog')
      .getByRole('button', { name: /lease|new construction/i }),
  ).toHaveCount(0)
  await p.getByLabel('Height (m)').fill('20')
  await p.getByText('Apply filters').click()
  await expect(p.locator('.trace')).toContainText('parcels')
  await expect(p.locator('.lab-bar')).toBeVisible()
  await p.getByText(/MCP log/).click()
  await p.getByText('rank_sites', { exact: true }).click()
  await expect(p.locator('details[open] pre')).toContainText('Supermarket')
  await p.keyboard.press('Escape')
  await p.getByRole('button', { name: 'Layers', exact: true }).click()
  await p.getByText('Zoning districts').click()
  await p.getByText('Rapid transit', { exact: true }).click()
  await p.getByRole('button', { name: 'Compare' }).click()
  const event = p.waitForEvent('download')
  await p.getByText('Export GeoJSON').click()
  expect((await event).suggestedFilename()).toBe('Sitewise-build.geojson')
})
test('no key leaves the map available without an automatic search', async ({
  page: p,
}) => {
  await p.route('**/api/meta', async (route) => {
    const meta = await (await route.fetch()).json()
    await route.fulfill({ json: { ...meta, openai: false } })
  })
  await p.reload()
  await expect(p.getByLabel('Ask Sitewise')).toBeDisabled()
  await expect(p.locator('.site')).toHaveCount(0)
  await expect(p.locator('.map')).toBeVisible()
  await p
    .getByRole('button', { name: 'A café near a university', exact: true })
    .click()
  await expect(p.locator('.site')).toHaveCount(6)
  await expect(p.locator('.map-pin')).toHaveCount(6)
  await expect(p.getByLabel('Ask Sitewise')).toBeDisabled()
})
test('business alone maps the shortlist and follow-ups keep the search context', async ({
  page: p,
}) => {
  await expect(p.locator('.map-pin')).toHaveCount(0)
  await expect(p.locator('.agent')).toHaveText('GPT-6 Luna')
  await expect(
    p.getByRole('button', { name: /^Lease$|^New construction$/ }),
  ).toHaveCount(0)
  await ask(p, 'Find a coffee shop')
  await expect(p.locator('.trace')).toContainText('6,484 sites')
  await expect(p.locator('.search-summary')).toContainText('All sites')
  await expect(p.locator('.site')).toHaveCount(6)
  await expect(p.locator('.map-pin')).toHaveCount(6)
  await expect(p.locator('.site').first()).toContainText('residents')
  const next = p.waitForRequest((r) => r.url().endsWith('/api/search'))
  await ask(p, 'Only new construction')
  const data = (await next).postDataJSON()
  expect(data.history.map((m) => m.content)).toEqual([
    'Find a coffee shop',
    'Here are the ranked locations.',
  ])
  await expect(p.locator('.site')).toHaveCount(6)
  await expect(p.locator('.answer')).toHaveCount(2)
  await expect(p.locator('.trace')).toContainText('5,475 parcels')
  await p.locator('.site .row').first().click()
  await p.getByRole('button', { name: 'Zoning', exact: true }).click()
  await expect(p.locator('.rule-box')).toContainText('No dimensions tested')
  await p.getByText('All results').click()
  await p.locator('.atlas-menu-toggle').click()
  await p.getByLabel('Chat history').click()
  await expect(p.locator('.msg')).toHaveCount(4)
  await p.keyboard.press('Escape')
  await p.getByLabel('Reset analysis').click()
  await expect(p.locator('.atlas-start')).toBeVisible()
  await expect(p.locator('.map-pin')).toHaveCount(0)
  await expect(p.locator('.question')).toHaveCount(0)
})
test('phone layout, feature selection and map return', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await ask(p, 'Find a coffee shop to lease')
  await p.locator('.site .row').first().click()
  await p.getByText('Nearby', { exact: true }).click()
  await p.locator('.place-row').nth(2).click()
  await expect(p.locator('.map')).toBeVisible()
  await expect(p.locator('.feature-popup')).toBeVisible()
  await p.locator('.mobile-switch').click()
  await expect(p.locator('.context')).toBeVisible()
})

test('proximity is visible and reset restores citywide results', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  await ask(p, 'Within 200 m of a park')
  await expect(p.locator('.site').first()).toContainText('✓ within 200 m')
  await p.getByRole('button', { name: 'Filters' }).click()
  await expect(p.getByRole('dialog')).toContainText('within 200 m')
  await p.getByText('Reset filters').click()
  await p.getByText('Apply filters').click()
  // Spaces with a named incoming tenant stay out unless asked for.
  await expect(p.locator('.trace')).toHaveText(
    'Analyzed 6,484 sites · 6,476 matched',
  )
  await expect(p.locator('.site').first()).not.toContainText('within 200 m')
})

test('buffer controls recalculate the shortlist, legend, details and nearby features', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  await p.locator('.radius-control').click()
  await p.getByRole('button', { name: '2 km', exact: true }).click()
  await expect(p.getByLabel('Buffer radius (m)')).toHaveValue('2000')
  await p.getByLabel('Results (1–30)').fill('8')
  await p.getByText('Buffer thresholds & scoring').click()
  await p.getByLabel('Min. residents').fill('40000')
  await p.getByLabel('Max. possible rivals').fill('10')
  await p.getByText('Apply filters').click()
  await expect(p.locator('.site')).toHaveCount(8, { timeout: 15000 })
  await expect(p.locator('.legend')).toContainText('2 km buffers')
  await expect(p.locator('.manual-update')).toContainText('2 km buffer')
  await expect(p.locator('.site').first()).toContainText('48,543 residents')
  await p.getByRole('button', { name: 'Compare' }).click()
  await expect(p.locator('tbody tr').first()).toContainText('2 km')
  await p.keyboard.press('Escape')
  const next = p.waitForRequest((r) => r.url().includes('/api/nearby?'))
  await p.locator('.site .row').first().click()
  expect(new URL((await next).url()).searchParams.get('radius')).toBe('2000')
  await expect(p.locator('.details')).toContainText('2 km radius')
  await p.getByText('Nearby', { exact: true }).click()
  await expect(p.locator('.context')).toContainText('within 2 km')
  await p.getByText('All results').click()
  await p.locator('.radius-control').click()
  await p.getByText('Reset filters').click()
  await p.getByText('Apply filters').click()
  await expect(p.locator('.legend')).toContainText('500 m radius')
  await expect(p.locator('.site')).toHaveCount(6)
})

test('custom radius and weights on a phone', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await ask(p, 'Find a coffee shop')
  await p.locator('.radius-control').click()
  await p.getByLabel('Buffer radius (m)').fill('1375')
  await p.getByText('Buffer thresholds & scoring').click()
  await p
    .locator('.weight-row')
    .filter({ hasText: 'Active storefronts' })
    .locator('input')
    .fill('0')
  await p.getByText('Apply filters').click()
  await expect(p.locator('.radius-control')).toHaveText('1.375 km', {
    timeout: 15000,
  })
  await p.locator('.site .row').first().click()
  await expect(p.locator('.details')).toContainText('1.375 km radius')
  await expect(p.locator('.factor').nth(1).locator('b')).toBeVisible()
})

test('past answers restore the map, trace and follow-up context without a new request', async ({
  page: p,
}) => {
  // A lease first, so the construction follow-up must change the top site.
  await ask(p, 'Find a coffee shop to lease')
  const address = await p.locator('.site strong').first().innerText()
  await ask(p, 'Only new construction')
  const later = await p.locator('.site strong').first().innerText()
  expect(address).not.toBe(later)
  await p.reload()
  await expect(p.locator('.turn')).toHaveCount(2)
  let requests = 0
  p.on('request', (req) => {
    if (req.url().endsWith('/api/search')) requests++
  })
  await p.locator('.turn .view-sites').first().click()
  await expect(p.locator('.site strong').first()).toHaveText(address)
  await expect(p.locator('.past-view')).toBeVisible()
  await p.locator('.activity > button').first().click()
  await expect(p.locator('.summary-copy')).toContainText('Search summary')
  await p.locator('.inspect-call').click()
  await expect(p.getByRole('dialog')).toContainText('1,009')
  await p.keyboard.press('Escape')
  await p.locator('.past-view button').click()
  await expect(p.locator('.site strong').first()).toHaveText(later)
  await p.locator('.atlas-menu-toggle').click()
  await p.getByLabel('Chat history').click()
  await p.getByLabel('Search history').fill(address)
  await expect(p.locator('.history-turn')).toHaveCount(1)
  await p.locator('dialog .top-site').click()
  await expect(p.locator('.details h1')).toHaveText(address)
  await p.getByText('All results').click()
  expect(requests).toBe(0)
  const next = p.waitForRequest((r) => r.url().endsWith('/api/search'))
  await ask(p, 'Within 200 m of a park')
  const data = (await next).postDataJSON()
  expect(data.history).toHaveLength(2)
  expect(data.previous[0].address).toBe(address)
  await p.getByLabel('Reset analysis').click()
  await p.locator('.atlas-menu-toggle').click()
  await p.getByLabel('Chat history').click()
  await expect(p.locator('.history-turn')).toHaveCount(3)
  await p.getByText('Clear history').click()
  await p.getByRole('button', { name: 'Delete', exact: true }).click()
  await p.reload()
  await p.locator('.atlas-menu-toggle').click()
  await expect(p.getByLabel('Chat history')).toBeDisabled()
})

test('cancel keeps the last completed shortlist, draft and history', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  let release
  const blocked = new Promise((resolve) => {
    release = resolve
  })
  await p.route('**/api/search', async (route) => {
    await blocked
    await route
      .fulfill({ json: { reply: 'Too late', trace: [] } })
      .catch(() => {})
  })
  await p.getByLabel('Ask Sitewise').fill('Another request')
  await p.getByLabel('Ask Sitewise').press('Enter')
  await expect(p.locator('.pending .question')).toHaveText('Another request')
  await p.getByLabel('Stop response').click()
  release()
  await expect(p.getByLabel('Ask Sitewise')).toHaveValue('Another request')
  await expect(p.locator('.site')).toHaveCount(6)
  await expect(p.locator('.turn')).toHaveCount(1)
})

test('interrupted stream does not replace the last map or save partial text', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  await p.route('**/api/search', (route) =>
    route.fulfill({
      contentType: 'application/x-ndjson',
      body: '{"type":"delta","text":"incomplete"}\n',
    }),
  )
  await p.getByLabel('Ask Sitewise').fill('Change my buffer')
  await p.getByLabel('Ask Sitewise').press('Enter')
  await expect(p.getByRole('alert')).toContainText(
    'before the answer was complete',
  )
  await expect(p.locator('.site')).toHaveCount(6)
  await expect(p.locator('.turn')).toHaveCount(1)
  await expect(p.getByLabel('Ask Sitewise')).toHaveValue('Change my buffer')
})

test('competitor markers, distances, visibility and history on the Broadway shortlist', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  await expect(p.locator('.rival-marker')).toHaveCount(15)
  // The surveyed Starbucks. An OpenStreetMap Starbucks 140 m away stays a
  // separate place.
  await expect(p.locator('.rival-marker[title="Starbucks"]')).toHaveCount(2)
  await p.locator('.rival-count').click()
  await expect(p.locator('.rival-list button')).toHaveCount(15)
  await p
    .locator('.rival-list button')
    .filter({ hasText: '2905 HEBB AV' })
    .click()
  await expect(p.locator('.competitor-popup').last()).toContainText(
    '586 m · 3284 E Broadway',
  )
  await expect(p.locator('.competitor-popup').last()).toContainText(
    '600 m · 3295 E Broadway',
  )
  await p.locator('.rival-count').click()
  await p
    .locator('.rival-list button')
    .filter({ hasText: 'Tim Hortons' })
    .first()
    .click()
  await expect(p.locator('.competitor-popup').last()).toContainText(
    'Tim Hortons',
  )
  await p.locator('.competitor-key').getByLabel('Hide competitors').click()
  await expect(p.locator('.rival-marker')).toHaveCount(0)
  const layers = p.getByRole('button', { name: 'Layers', exact: true })
  await layers.click()
  const controls = p.getByRole('group', { name: 'Competitors on map' })
  await expect(controls.getByText('Off')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await controls.getByText('Nearest only').click()
  await expect(p.locator('.rival-marker')).toHaveCount(1)
  await controls.getByText('All', { exact: true }).click()
  await layers.click()
  await expect(p.locator('.rival-marker')).toHaveCount(15)
  await p.reload()
  await expect(p.locator('.rival-marker')).toHaveCount(15)
  // Focusing the first site keeps the 14 competitors inside its own buffer.
  await p.locator('.top-site').click()
  await expect(p.locator('.rival-marker')).toHaveCount(14)
  await p.getByText('Explore all nearby features').click()
  await expect(p.locator('.context-key')).toBeVisible()
})

test('a streamed map action restores both sites and all markers without reranking', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  await p.locator('.competitor-key').getByLabel('Hide competitors').click()
  await expect(p.locator('.rival-marker')).toHaveCount(0)
  await p.route('**/api/search', async (route) => {
    const { config, previous } = route.request().postDataJSON()
    const { business, radius } = config
    const query = new URLSearchParams({ business, radius })
    for (const site of previous) query.append('id', site.id)
    const output = await (
      await p.request.get(url + '/api/competitors?' + query)
    ).json()
    const entry = {
      name: 'map_competitors',
      args: { business, radius, ids: previous.map((s) => s.id), visible: true },
      ms: 1,
      output,
    }
    const events = [
      { type: 'tool', step: 0, name: entry.name, args: entry.args },
      { type: 'toolDone', step: 0, entry },
      {
        type: 'done',
        draft: config,
        reply: 'Mapped 15 possible competitors.',
        trace: [entry],
      },
    ]
    await route.fulfill({
      contentType: 'application/x-ndjson',
      body: events.map((e) => JSON.stringify(e) + '\n').join(''),
    })
  })
  await p.route('**/api/competitors?*', (route) => route.abort())
  await ask(p, 'Show my competitors on the map')
  await expect(p.locator('.rival-marker')).toHaveCount(15)
  await p.reload()
  await expect(p.locator('.rival-marker')).toHaveCount(15)
  await expect(p.locator('.site')).toHaveCount(2)
  await p.locator('.turn').first().locator('.view-sites').click()
  await expect(p.locator('.rival-marker')).toHaveCount(0)
})

test('city layers, manual changes, scoped overlays and previous views round trip', async ({
  page: p,
}) => {
  const requests = []
  const views = {
    'Show parks in Kitsilano': {
      layers: ['radius', 'parks'],
      within: [],
      target: 'Kitsilano',
    },
    'Focus on #2 and show nearby schools and stations': {
      layers: ['radius', 'schools', 'stations', 'buildings', 'competitors'],
      within: ['schools', 'stations'],
      target: 2,
    },
  }
  await p.route('**/api/search', async (r) => {
    const payload = r.request().postDataJSON()
    requests.push(payload)
    const view = views[payload.message]
    if (!view) return r.fallback()
    await r.fulfill({
      json: {
        draft: payload.config,
        reply: 'Updated map.',
        trace: [{ name: 'set_map_view', args: {}, ms: 1, output: { view } }],
      },
    })
  })
  await ask(p, 'Show parks in Kitsilano')
  await expect(p.locator('.frame-chip')).toContainText('Kitsilano')
  await expect(p.getByText('View map', { exact: true })).toBeVisible()
  await p.getByRole('button', { name: 'Layers', exact: true }).click()
  await p.getByRole('button', { name: 'Zoning districts', exact: true }).click()
  await p.getByRole('button', { name: 'Layers', exact: true }).click()
  await ask(p, 'Broadway coffee comparison')
  expect(requests.at(-1).view.layers).toEqual(['radius', 'parks', 'zoning'])
  await expect(p.locator('.rival-marker')).toHaveCount(15)
  await ask(p, 'Focus on #2 and show nearby schools and stations')
  await expect(p.locator('.frame-chip')).toContainText('3284 E Broadway')
  await expect(p.locator('.map-overlays')).toContainText(
    /Schools · \d+ in 2\skm/,
  )
  await expect(p.locator('.map-overlays')).toContainText('Stations · 2 in 2 km')
  await expect(p.locator('.map-overlays')).toContainText(
    /2015 footprints · 200\sm · \d+/,
  )
  await expect(p.locator('.map-overlays')).not.toContainText('Parks')
  await p.reload()
  await expect(p.locator('.frame-chip')).toContainText('3284 E Broadway')
  await expect(p.locator('.map-overlays')).toContainText('Stations · 2 in 2 km')
  await p.getByRole('button', { name: 'Hide Schools' }).click()
  await expect(p.locator('.map-overlays')).not.toContainText('Schools')
  await p.locator('.view-sites').first().click()
  await expect(p.locator('.frame-chip')).toContainText('Kitsilano')
  await expect(p.locator('.map-overlays')).toContainText('Zoning districts')
  await expect(p.locator('.map-pin')).toHaveCount(0)
  expect(requests.length).toBe(3)
})

test('phone opens the requested map for a city layer without a business search', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.route('**/api/search', (r) =>
    r.fulfill({
      json: {
        reply: 'Parks in Kitsilano.',
        trace: [
          {
            name: 'set_map_view',
            args: {},
            ms: 1,
            output: {
              view: { target: 'Kitsilano', layers: ['parks'], within: [] },
            },
          },
        ],
      },
    }),
  )
  await ask(p, 'Show parks in Kitsilano')
  await expect(p.locator('.show-map .frame-chip')).toHaveText('Kitsilano')
  await expect(p.locator('.map-overlays')).toContainText('Parks')
  await expect(p.locator('.map-pin')).toHaveCount(0)
  await p.getByRole('button', { name: 'Hide Parks' }).click()
  await expect(p.locator('.map-overlays')).not.toContainText('Parks')
  await p.locator('.mobile-switch').click()
  await expect(p.getByText('View map', { exact: true })).toBeVisible()
})

test('explore multiple categories, revise one selection and restore matches', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  await p.getByLabel('Explore places').click()
  await p.getByLabel('Reference for all searches').selectOption('1')
  await p.getByLabel('Place order').selectOption('nearest')
  await p.getByText('Show on map', { exact: true }).click()
  await expect(p.locator('.place-hits button')).toHaveCount(1)
  await expect(p.locator('.place-hits')).toContainText('Gaston Park')
  await p.getByText('Add another search').click()
  await p.getByLabel('Place type').fill('roundabout')
  await p.getByText('Show on map', { exact: true }).click()
  await expect(p.locator('.place-hits button')).toHaveCount(2)
  await p.getByLabel('Edit park', { exact: true }).click()
  await p.getByLabel('Place order').selectOption('largest')
  await p.getByLabel('Place result limit').fill('3')
  await p.getByLabel('Place search range').selectOption('custom')
  await p
    .locator('.place-editor')
    .getByLabel('Metres', { exact: true })
    .fill('2000')
  await p.getByText('Show on map', { exact: true }).click()
  await expect(p.locator('.place-hits button')).toHaveCount(4)
  await p.reload()
  await expect(p.locator('.places-trigger')).toContainText('4 place results')
  await p.getByLabel('Explore places').click()
  await p.locator('.place-hits button').first().click()
  await expect(p.locator('.feature-popup')).toContainText('m²')
  await p.getByLabel('Clear place searches').click()
  await expect(p.locator('.place-label')).toHaveCount(0)
  await expect(p.locator('.site')).toHaveCount(6)
})
test('a phone can choose towers and see an honest empty metric', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.locator('.mobile-switch').click()
  await p.getByLabel('Explore places').click()
  await p.getByLabel('Place type').fill('skyscraper')
  await p.getByLabel('Place order').selectOption('tallest')
  await p.getByText('Show on map', { exact: true }).click()
  await expect(p.locator('.place-hits')).toContainText('201 m tall')
  await p.getByLabel('Edit skyscraper').click()
  await p.getByLabel('Place type').fill('roundabout')
  await p.getByLabel('Place order').selectOption('famous')
  await p.getByText('Show on map', { exact: true }).click()
  await expect(p.locator('.place-body')).toContainText('0 of 269')
  await expect(p.locator('.place-hits button')).toHaveCount(0)
})

test('a single Broadway rival survives layer switches, reload and replay from history', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  let requests = 0
  await p.route('**/api/search', async (route) => {
    requests++
    const { config, previous, view } = route.request().postDataJSON()
    const places = [
      { kind: 'competitor', sort: 'nearest', limit: 1, range: 'city' },
    ]
    const next = { ...view, layers: ['radius'], places }
    const payload = {
      view: next,
      ids: previous.map((p) => p.id),
      radius: config.radius,
      business: config.business,
    }
    const [{ items, ...summary }] = await (
      await p.request.get(
        url + '/api/explore?q=' + encodeURIComponent(JSON.stringify(payload)),
      )
    ).json()
    const entry = {
      name: 'set_map_view',
      args: { places },
      output: {
        view: next,
        selections: [{ ...summary, displayed: items.length, examples: items }],
      },
      ms: 1,
    }
    await route.fulfill({
      json: {
        draft: config,
        reply: 'The nearest mapped competitor is Tim Hortons.',
        trace: [entry],
      },
    })
  })
  await ask(p, 'show me only 1 competitor that seems to be the main one')
  const marker = p.locator('.rival-marker')
  const layers = p.getByRole('button', { name: 'Layers', exact: true })
  const nearest = p.getByRole('button', { name: 'Nearest only' })
  const switches = p.getByRole('group', { name: 'Competitors on map' })
  const answer = p.locator('.turn .answer-action').last()
  await expect(marker).toHaveCount(1)
  await expect(marker).toHaveAttribute('title', 'Tim Hortons')
  await expect(switches).toHaveCount(0)
  await expect(p.locator('.results')).not.toContainText('Nearest only')
  await expect(p.getByText('Show competitors', { exact: true })).toHaveCount(0)
  await expect(answer).toContainText('Show Tim Hortons')
  await expect(answer).toContainText('125 m')
  const pins = p.locator('.map-pin')
  await expect(pins).toHaveCount(2)
  // Pan off center so a re-fit cannot leave the pins at the same pixel.
  await p.getByLabel('Zoom in').click()
  await p.waitForTimeout(350)
  await p.mouse.move(750, 400)
  await p.mouse.down()
  await p.mouse.move(855, 420, { steps: 8 })
  await p.waitForTimeout(100)
  await p.mouse.up()
  await p.waitForTimeout(350)
  const before = await pins.first().boundingBox()
  await layers.click()
  await expect(nearest).toHaveAttribute('aria-pressed', 'true')
  await expect(p.locator('.layers')).not.toContainText('EXPAND SELECTION')
  await switches.getByText('All', { exact: true }).click()
  await expect(marker).toHaveCount(15)
  expect(await pins.first().boundingBox()).toEqual(before)
  await switches.getByText('Off', { exact: true }).click()
  await expect(marker).toHaveCount(0)
  await nearest.click()
  await expect(marker).toHaveCount(1)
  expect(await pins.first().boundingBox()).toEqual(before)
  await p.keyboard.press('Escape')
  await expect(switches).toHaveCount(0)
  await layers.click()
  await switches.getByText('All', { exact: true }).click()
  // Simulate a chat saved by the previous UI after Show competitors
  // had already replaced the selection with all of them.
  await p.evaluate(() => {
    const key = 'sitewise-conversation-v1'
    const history = JSON.parse(localStorage.getItem(key))
    delete history.items.at(-1).answerView
    delete history.items.at(-1).lastSelection
    localStorage.setItem(key, JSON.stringify(history))
  })
  await p.reload()
  await expect(marker).toHaveCount(15)
  await answer.click()
  await expect(marker).toHaveCount(1)
  await expect(p.locator('.feature-popup')).toContainText(
    /Tim Hortons.*125\sm.*189\sm/,
  )
  await layers.click()
  await switches.getByText('Off', { exact: true }).click()
  await layers.click()
  await expect(p.locator('.feature-popup')).toHaveCount(0)
  await p.setViewportSize({ width: 390, height: 815 })
  await p.locator('.atlas-menu-toggle').click()
  await p.getByLabel('Chat history').click()
  await p
    .locator('dialog .answer-action')
    .filter({ hasText: 'Show Tim Hortons' })
    .click()
  await expect(p.locator('.show-map .feature-popup')).toContainText(
    'Tim Hortons',
  )
  await expect(marker).toHaveCount(1)
  await expect(pins.first()).toBeInViewport({ ratio: 0.95 })
  await expect(pins.last()).toBeInViewport({ ratio: 0.95 })
  await layers.click()
  await expect(nearest).toHaveAttribute('aria-pressed', 'true')
  await switches.getByText('Off', { exact: true }).click()
  await expect(marker).toHaveCount(0)
  await nearest.click()
  await expect(marker).toHaveAttribute('title', 'Tim Hortons')
  await layers.click()
  await expect(switches).toHaveCount(0)
  expect(requests).toBe(1)
})

test('a comparison link opens only the sites referenced in the answer', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  const addresses = await p.locator('.site strong').allTextContents()
  await p.route('**/api/search', async (route) => {
    const { previous } = route.request().postDataJSON()
    const ids = [previous[1].id, previous[3].id]
    await route.fulfill({
      json: {
        reply: 'Here are sites two and four.',
        trace: [{ name: 'compare_sites', args: { ids }, output: [], ms: 1 }],
      },
    })
  })
  await ask(p, 'Compare site two and site four')
  await p
    .locator('.answer-action')
    .filter({ hasText: 'Compare 2 sites' })
    .click()
  const dialog = p.getByRole('dialog')
  await expect(dialog).toContainText(addresses[1])
  await expect(dialog).toContainText(addresses[3])
  await expect(dialog).not.toContainText(addresses[0])
})

test('a named non-business place can be reopened after clearing the map', async ({
  page: p,
}) => {
  await p.route('**/api/search', async (route) => {
    const { config, view } = route.request().postDataJSON()
    const places = [{ kind: 'park', sort: 'largest', limit: 1, range: 'city' }]
    const next = { ...view, places }
    const payload = { view: next, ids: [], radius: config.radius }
    const [{ items, ...summary }] = await (
      await p.request.get(
        url + '/api/explore?q=' + encodeURIComponent(JSON.stringify(payload)),
      )
    ).json()
    const entry = {
      name: 'set_map_view',
      args: { places },
      output: {
        view: next,
        selections: [{ ...summary, displayed: items.length, examples: items }],
      },
      ms: 1,
    }
    await route.fulfill({
      json: {
        draft: config,
        reply: 'The largest mapped park is ' + items[0].name + '.',
        trace: [entry],
      },
    })
  })
  await ask(p, 'Show me the largest park in Vancouver')
  const button = p.locator('.turn .answer-action')
  await expect(button).toContainText(/Show Stanley Park/i)
  await p.getByLabel('Clear place searches').click()
  await expect(p.locator('.place-label')).toHaveCount(0)
  await button.click()
  await expect(p.locator('.feature-popup')).toContainText(/Stanley Park/i)
  await expect(p.locator('.map-pin')).toHaveCount(0)
})

test('heatmap filters observations by street, mode and period on a phone', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 820 })
  await p.locator('.mobile-switch').click()
  const layers = p.getByRole('button', { name: 'Layers', exact: true })
  await layers.click()
  await p.getByRole('button', { name: 'Traffic heatmap', exact: true }).click()
  await layers.click()
  const panel = p.locator('.flow-panel')
  await expect(panel).toContainText(/\d+ junctions/)
  await p.getByLabel('Browse traffic counts').click()
  await panel.getByText('Vehicles', { exact: true }).click()
  await panel.getByText('Evening', { exact: true }).click()
  await panel.getByLabel('Traffic street').fill('Rupert St and E Broadway')
  await panel.getByLabel('Traffic street').press('Enter')
  await expect(panel).toContainText('1 junction')
  await p.getByLabel('Browse traffic counts').click()
  await expect(p.locator('.flow-list button')).toHaveCount(1)
  await expect(p.locator('.flow-list button')).toContainText('5,016')
  await p.locator('.flow-list button').click()
  await expect(p.locator('.traffic-popup')).toContainText('4,388')
  await expect(p.locator('.traffic-popup')).toContainText('2020-09-22')
  await expect(p.locator('.traffic-popup')).toBeInViewport({ ratio: 0.95 })
  await p.getByLabel('Hide traffic heatmap').click()
  await expect(panel).toHaveCount(0)
  await expect(p.locator('.traffic-popup')).toHaveCount(0)
})
test('candidate survey, comparison, export, scoring and map replay use the City reports', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  await p.getByRole('button', { name: 'Compare', exact: true }).click()
  const comparisons = p.locator('.flow-compare')
  await expect(comparisons).toContainText('Rupert St & E Broadway')
  await comparisons.getByText('Vehicles', { exact: true }).click()
  await expect(comparisons).toContainText('5,016')
  const download = p.waitForEvent('download')
  await p.getByText('Export GeoJSON').click()
  const file = await download
  const { readFile } = await import('node:fs/promises')
  const json = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(json.features[0].properties.morning_pedestrians).toBe(167)
  expect(json.features[0].properties.evening_vehicles).toBe(5016)
  await p.keyboard.press('Escape')
  await p.locator('.site .row').first().click()
  await expect(p.locator('.traffic-profile')).toContainText('57 m away')
  await p.locator('.traffic-profile button').click()
  await expect(p.locator('.flow-panel')).toContainText('2 km')
  await p.getByText('All results').click()
  await p.getByRole('button', { name: 'Filters' }).click()
  await p.getByText('Traffic & scoring').click()
  await p.getByLabel('Traffic weight (%)').fill('45')
  await p.getByLabel('Peak period').selectOption('Evening')
  await p.getByLabel('Min. per peak hour').fill('150')
  await p.getByText('Apply filters').click()
  await expect(p.locator('.traffic-note')).toContainText('45% of score', {
    timeout: 15000,
  })
  await expect(p.locator('.flow-panel')).toContainText('Evening')
  await p.getByLabel('Hide traffic heatmap').click()
  await p.reload()
  await p.locator('.answer-action').last().click()
  await expect(
    p.locator('.flow-panel button[aria-pressed=true]').first(),
  ).toContainText('Evening')
})

test('older Broadway chat gets survey data without another search or changing scores', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  const scores = await p.locator('.site .score').allTextContents()
  await p.evaluate(() => {
    const key = 'sitewise-conversation-v1'
    const journal = JSON.parse(localStorage.getItem(key))
    const turn = journal.items.at(-1)
    for (const s of turn.analysis.results) delete s.flow
    for (const k of [
      'trafficWeight',
      'trafficMode',
      'trafficPeriod',
      'minTraffic',
    ]) {
      delete turn.config[k]
      delete turn.analysis.config[k]
    }
    localStorage.setItem(key, JSON.stringify(journal))
  })
  let requests = 0
  p.on('request', (r) => {
    if (r.url().endsWith('/api/search')) requests++
  })
  await p.reload()
  await expect(p.locator('.site-flow').first()).toContainText('167 crossings')
  await expect(p.locator('.site .score')).toHaveText(scores)
  await p.getByRole('button', { name: 'Traffic', exact: true }).click()
  await expect(p.locator('.flow-panel')).toContainText('2 km')
  await p.getByRole('button', { name: 'Compare', exact: true }).click()
  await expect(p.locator('.flow-compare')).toContainText(
    'Rupert St & E Broadway',
  )
  expect(requests).toBe(0)
})

test('classroom access stays in this browser and can be turned off', async ({
  page: p,
}) => {
  test.skip(
    !process.env.SITEWISE_TEST_CODE,
    'Requires a disposable test code on the server',
  )
  const settings = p.getByRole('button', { name: 'Settings', exact: true })
  await p.locator('.atlas-menu-toggle').click()
  await settings.click()
  const field = p.getByLabel('Chat access code')
  await field.fill('incorrect')
  await p.getByRole('button', { name: 'Unlock' }).click()
  await expect(p.getByRole('alert')).toContainText('incorrect')
  await field.fill(process.env.SITEWISE_TEST_CODE)
  await p.getByRole('button', { name: 'Unlock' }).click()
  await expect(p.getByRole('status')).toContainText('Unlimited chat')
  await p.reload()
  await expect(p.locator('.agent')).toContainText('Unlimited')
  await p.locator('.atlas-menu-toggle').click()
  await settings.click()
  await p.getByRole('button', { name: 'Return to public limits' }).click()
  await expect(field).toBeVisible()
  await p.reload()
  await expect(p.locator('.agent')).toHaveText('GPT-6 Luna')
})

test('street search, reverse direction and returning to the same shortlist', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  const pin = p.locator('.map-pin').first()
  await expect(pin).toBeVisible()
  await p.waitForTimeout(400)
  const before = await pin.boundingBox()
  await p.getByLabel('Select a street for Street View').click()
  await p.getByLabel('Find a street or block').fill('3200 East Broadway')
  await p.getByRole('button', { name: '3200 E Broadway', exact: true }).click()
  const link = p.getByRole('link', { name: 'Google Street View' })
  const a = new URL(await link.getAttribute('href'))
  expect(a.origin).toBe('https://www.google.com')
  expect(a.searchParams.get('map_action')).toBe('pano')
  expect(a.searchParams.get('viewpoint')).toMatch(/^49\.26\d+,-123\.03/)
  await p.getByLabel('Reverse direction').click()
  const b = new URL(await link.getAttribute('href'))
  expect(
    Math.abs(
      Number(a.searchParams.get('heading')) -
        Number(b.searchParams.get('heading')),
    ),
  ).toBe(180)
  await p.getByLabel('Exit street selection').click()
  await expect(p.locator('.street-card')).toHaveCount(0)
  await expect.poll(() => pin.boundingBox()).toEqual(before)
  await p.locator('.top-site').click()
  await p.getByLabel('Select a street for Street View').click()
  await expect(link).toBeVisible()
  await p.keyboard.press('Escape')
  await p.getByRole('button', { name: /Explore surroundings/ }).click()
  await p
    .locator('.chips')
    .getByText(/Streets/)
    .click()
  await p.locator('.place-row').nth(1).click()
  await p.getByRole('button', { name: '360° Street View' }).click()
  await expect(link).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(link).toHaveCount(0)
})

test('mobile street view and 3D block inspection preserve the chosen street', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 815 })
  await p.locator('.mobile-switch').click()
  await p.getByLabel('Select a street for Street View').click()
  await p.getByLabel('Find a street or block').fill('3200 E Broadway')
  await p.getByRole('button', { name: '3200 E Broadway', exact: true }).click()
  await p.getByLabel('Show this block in 3D').click()
  await expect(p.locator('.city-info')).toContainText(
    /Select a building|needs WebGL/,
    { timeout: 15000 },
  )
  if (await p.locator('.city-canvas canvas').count()) {
    await expect(p.locator('.city-canvas canvas')).toBeVisible()
    await expect(p.locator('.city-info')).toContainText('3200 E Broadway')
    await p.locator('.camera-settings').click()
    await p.getByLabel('Rotate right').click()
  }
  await p.getByRole('button', { name: 'Back to 2D' }).click()
  await expect(p.locator('.street-card')).toContainText('3200 E Broadway')
})

test('2D map places and site details link to the Arabic composer', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  await p.locator('.rival-count').click()
  await p
    .locator('.rival-list button')
    .filter({ hasText: '2905 HEBB AV' })
    .click()
  await p.locator('.leaflet-popup .ask-place').click()
  await expect(p.locator('.ask-context')).toContainText('Starbucks')
  await p.locator('.site .row').nth(1).click()
  await toArabic(p)
  await p.locator('.site-actions .ask-place').click()
  await expect(p.locator('.ask-context')).toContainText('3284 E Broadway')
  await expect(p.locator('.composer textarea')).toBeFocused()
  await expect(p.locator('.ask-context button')).toHaveAccessibleName(
    'إلغاء اختيار المكان',
  )
})
test('site-facing panoramas, clickable field of view and nearby buildings', async ({
  page: p,
}) => {
  await p.route('**/api/meta', async (route) => {
    const meta = await (await route.fetch()).json()
    await route.fulfill({
      json: { ...meta, openai: true, mapsEmbedKey: 'test-only' },
    })
  })
  await p.route('https://www.google.com/maps/embed/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<body>Street panorama</body>',
    }),
  )
  await p.reload()
  await ask(p, 'Broadway coffee comparison')
  await p.locator('.top-site').click()
  await p.getByText('View site in 360°').click()
  const title = p.locator('.street-title')
  const image = p.locator('iframe[title="360° street panorama"]')
  const angle = p.locator('.view-angle')
  await expect(title).toContainText('3295 E Broadway')
  await expect(angle).toHaveText('0° · 85° FOV')
  await expect(image).toHaveAttribute('src', /heading=0&/)
  await expect(p.getByText('Starting viewpoint')).toBeVisible()
  await expect(p.locator('.view-key')).toContainText('Site #1')
  const card = p.getByRole('dialog', { name: 'Street View inspection' })
  const full = p.getByRole('button', { name: 'Full screen', exact: true })
  await image.evaluate((el) => (el.dataset.original = 'yes'))
  await full.click()
  await expect(card).toHaveJSProperty('open', true)
  await expect(image).toHaveAttribute('data-original', 'yes')
  await expect(p.locator('.street-card:modal')).toBeVisible()
  await p.getByRole('button', { name: 'Next candidate' }).click()
  await expect(title).toContainText('3284 E Broadway')
  await expect(p.locator('.view-key')).toContainText('Site #2')
  await expect(p.getByLabel('View a candidate in 360°')).toHaveValue('1')
  await p.setViewportSize({ width: 390, height: 815 })
  await expect(card).toBeVisible()
  await expect.poll(async () => (await card.boundingBox())?.width).toBe(390)
  await p.getByRole('button', { name: 'Previous candidate' }).click()
  await expect(title).toContainText('3295 E Broadway')
  await expect(p.locator('.site-stepper')).toContainText('1 / 2')
  await p.getByRole('button', { name: 'Exit full screen' }).click()
  await expect(full).toBeVisible()
  await full.click()
  await p.keyboard.press('Escape')
  await expect(full).toBeVisible()
  await expect(p.locator('.street-card:modal')).toHaveCount(0)
  await p.setViewportSize({ width: 1280, height: 800 })
  await p.getByLabel('View a candidate in 360°').selectOption('1')
  await expect(title).toContainText('3284 E Broadway')
  await expect(image).toHaveAttribute('src', /heading=180&/)
  await p.getByLabel('View a candidate in 360°').selectOption('0')
  await expect(title).toContainText('3295 E Broadway')
  await expect(image).toHaveAttribute('src', /heading=0&/)
  await p.getByText('Along street').click()
  await expect(angle).toHaveText('90° · 85° FOV')
  await p.getByText('Wide view').click()
  await expect(image).toHaveAttribute('src', /fov=100/)
  await p.getByLabel('Turn left 15 degrees').click()
  await expect(angle).toHaveText('75° · 100° FOV')
  const inset = p.locator('.aim-map')
  const rect = await inset.boundingBox()
  await inset.click({ position: { x: 12, y: rect.height / 2 } })
  await expect(image).toHaveAttribute('src', /heading=(269|270|271)&/)
  await p.getByText('Recenter on site').click()
  await expect(angle).toHaveText('0° · 85° FOV')
  await image.evaluate((el) => (el.dataset.moved = 'yes'))
  await p.getByText('Recenter on site').click()
  await expect(image).not.toHaveAttribute('data-moved', 'yes')
  await expect(image).toHaveAttribute('src', /heading=0&pitch=0&fov=85/)
  await p.getByLabel('Exit street selection').click()
  await p.getByRole('button', { name: /Explore surroundings/ }).click()
  await p
    .locator('.chips')
    .getByText(/Buildings/)
    .click()
  await p.locator('.place-row').last().click()
  await p.getByText('View in 360°', { exact: true }).click()
  await expect(p.getByText('Recenter on building')).toBeVisible()
  await expect(image).toBeVisible()
  await p.getByText('Aim at map').click()
  const map = p.locator('.map > .canvas')
  const size = await map.boundingBox()
  await map.click({ position: { x: size.width / 2, y: size.height / 2 - 40 } })
  await expect(title).toContainText('Selected point')
  await expect(p.getByText('Recenter on target')).toBeVisible()
})

const toArabic = async (p) => {
  await p.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(p.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(p.locator('html')).toHaveAttribute('lang', 'ar')
}
test('English is the default and the language switch persists without losing history', async ({
  page: p,
}) => {
  await expect(p.locator('html')).toHaveAttribute('lang', 'en')
  await expect(p.locator('html')).toHaveAttribute('dir', 'ltr')
  await ask(p, 'Find a coffee shop')
  const rows = await p.locator('.site .row').count()
  expect(rows).toBeGreaterThan(0)
  await toArabic(p)
  expect(
    await p.evaluate(() => localStorage.getItem('sitewise-language')),
  ).toBe('ar')
  // The English question, results and map stay in place.
  await expect(p.locator('.question').last()).toHaveText('Find a coffee shop')
  await expect(p.locator('.site .row')).toHaveCount(rows)
  await expect(p.locator('.map-pin').first()).toBeVisible()
  await p.locator('.atlas-menu-toggle').click()
  await expect(
    p.getByRole('button', { name: 'الإعدادات', exact: true }),
  ).toBeVisible()
  await expect(p.getByLabel('اسأل Sitewise')).toBeVisible()
  await p.reload()
  await expect(p.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(p.locator('.question').last()).toHaveText('Find a coffee shop')
  await expect(p.locator('.site .row')).toHaveCount(rows)
  await p.locator('.atlas-menu-toggle').click()
  await p.getByRole('button', { name: 'الإعدادات', exact: true }).click()
  await p
    .getByRole('group', { name: 'اللغة' })
    .getByRole('button', { name: 'English' })
    .click()
  await expect(p.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(p.getByRole('dialog')).toContainText('Language')
  await p.reload()
  await expect(p.locator('html')).toHaveAttribute('lang', 'en')
  await expect(p.getByLabel('Ask Sitewise')).toBeVisible()
})

test('Arabic chat keeps canonical settings and isolates Latin names in replies', async ({
  page: p,
}) => {
  await toArabic(p)
  await expect(p.locator('.atlas-start')).toContainText('مشروع')
  const sent = []
  await p.route('**/api/search', async (route) => {
    sent.push(route.request().postDataJSON())
    await route.fallback()
  })
  await p.getByLabel('اسأل Sitewise').fill('بدي كوفي للإيجار')
  await p.getByLabel('اسأل Sitewise').press('Enter')
  await expect(p.locator('.pending')).toHaveCount(0)
  expect(sent.at(-1).language).toBe('ar')
  expect(sent.at(-1).message).toBe('بدي كوفي للإيجار')
  // Arabic summary text, canonical English values in later requests.
  await expect(p.locator('.answer').last()).toContainText('المواقع')
  await expect(p.locator('.answer bdi').first()).toHaveText('1130 Mainland St')
  await expect(p.locator('.answer bdi', { hasText: 'Yaletown' })).toHaveCount(1)
  await p.getByLabel('اسأل Sitewise').fill('Only new construction')
  await p.getByLabel('اسأل Sitewise').press('Enter')
  await expect(p.locator('.pending')).toHaveCount(0)
  expect(sent.at(-1).config.business).toBe('Coffee shop')
  expect(sent.at(-1).config.mode).toBe('lease')
  await p.locator('.site .row').first().click()
  await expect(p.getByText('ما حوله', { exact: true })).toBeVisible()
})

test('Arabic phone layout stays right to left without horizontal overflow', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  const toggle = p.getByRole('button', { name: 'العربية', exact: true })
  await expect(toggle).toBeInViewport()
  await toArabic(p)
  await expect(
    p.getByRole('button', { name: 'English', exact: true }),
  ).toBeInViewport()
  await p.getByLabel('اسأل Sitewise').fill('بدي كوفي للإيجار')
  await p.getByLabel('اسأل Sitewise').press('Enter')
  await expect(p.locator('.pending')).toHaveCount(0)
  const overflow = await p.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  // Text starts on the right and the map control reads in Arabic.
  const composer = await p.getByLabel('اسأل Sitewise').boundingBox()
  expect(composer.x + composer.width).toBeGreaterThan(300)
  await expect(p.locator('.mobile-switch')).toHaveText('الخريطة')
  await p.locator('.mobile-switch').click()
  await expect(p.locator('.map')).toBeVisible()
  await expect(p.locator('.mobile-switch')).toHaveText('المساعد')
  // The map canvas keeps its left-to-right coordinate space.
  expect(
    await p
      .locator('.canvas')
      .first()
      .evaluate((el) => getComputedStyle(el).direction),
  ).toBe('ltr')
})

// Phone widths in both languages. Each control must be inside the viewport,
// on top at its centre, large enough to tap, readable and clear of the
// others. Then it must open what it names.
const phoneControls = (lang) => ({
  language: ['.lang-toggle', lang === 'ar' ? 'English' : 'العربية'],
  menu: ['.atlas-menu-toggle', lang === 'ar' ? 'القائمة' : 'Menu'],
  newChat: [
    '.new-chat',
    lang === 'ar' ? 'ابدأ تحليلًا جديدًا' : 'Reset analysis',
  ],
  map: ['.mobile-switch', lang === 'ar' ? 'الخريطة' : 'Map'],
})
const controlLocator = (p, [scope]) => p.locator(scope)
const menuItem = async (p, name) => {
  await p.locator('.atlas-menu-toggle').click()
  const item = p
    .locator('.atlas-menu')
    .getByRole('button', { name, exact: true })
  await expectUsable(p, item, name)
  await item.click()
}
async function expectUsable(p, locator, label) {
  await expect(locator, label).toBeVisible()
  await expect(locator, label).toBeInViewport({ ratio: 1 })
  const report = await locator.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const x = box.left + box.width / 2,
      y = box.top + box.height / 2
    const top = document.elementFromPoint(x, y)
    // Visible text, ignoring visually hidden labels.
    const texts = [...el.querySelectorAll('span, b'), el]
      .filter((node) => {
        const r = node.getBoundingClientRect()
        return r.width > 2 && r.height > 2 && node.textContent.trim()
      })
      .map((node) => parseFloat(getComputedStyle(node).fontSize))
    return {
      box: [box.left, box.top, box.right, box.bottom],
      width: box.width,
      height: box.height,
      onTop: !!top && (top === el || el.contains(top)),
      font: texts.length ? Math.min(...texts) : null,
      clipped: [...el.querySelectorAll('span')].some(
        (s) =>
          s.getBoundingClientRect().width > 2 &&
          !s.closest('.city-btn') &&
          s.scrollWidth > s.clientWidth + 1,
      ),
    }
  })
  expect(report.onTop, label + ' is covered').toBe(true)
  expect(report.width, label + ' width').toBeGreaterThanOrEqual(24)
  expect(report.height, label + ' height').toBeGreaterThanOrEqual(24)
  if (report.font !== null)
    expect(report.font, label + ' font').toBeGreaterThanOrEqual(11)
  expect(report.clipped, label + ' clips its label').toBe(false)
  return report.box
}
const overlaps = (a, b) =>
  a[0] < b[2] - 0.5 &&
  b[0] < a[2] - 0.5 &&
  a[1] < b[3] - 0.5 &&
  b[1] < a[3] - 0.5
async function expectNoOffscreen(p, where) {
  // Scrolling regions may hide overflow, so check element boxes, not only
  // the document width.
  const offscreen = await p.evaluate(() => {
    const vw = window.innerWidth
    return [
      ...document.querySelectorAll(
        'header *, aside *, .mobile-switch, .map-controls *, .map-tools *, dialog *',
      ),
    ]
      .filter((el) => {
        if (el.closest('.canvas, .city-canvas, .aim-map')) return false
        const b = el.getBoundingClientRect()
        return b.width > 2 && b.height > 2 && (b.left < -1 || b.right > vw + 1)
      })
      .slice(0, 5)
      .map(
        (el) =>
          el.tagName + '.' + el.className + ' ' + el.textContent.slice(0, 30),
      )
  })
  expect(offscreen, where).toEqual([])
  expect(
    await p.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
    where + ' document overflow',
  ).toBeLessThanOrEqual(0)
}
for (const lang of ['en', 'ar'])
  for (const width of [320, 360, 375, 390])
    test(`${lang} phone at ${width}px keeps every control usable`, async ({
      page: p,
    }) => {
      await p.setViewportSize({ width, height: 740 })
      if (lang === 'ar') await toArabic(p)
      await expectNoOffscreen(p, 'welcome')
      const field = p.getByLabel(
        lang === 'ar' ? 'اسأل Sitewise' : 'Ask Sitewise',
      )
      await field.fill(
        lang === 'ar' ? 'بدي كوفي للإيجار' : 'Find a coffee shop',
      )
      await field.press('Enter')
      await expect(p.locator('.pending')).toHaveCount(0)
      await expect(p.locator('.site').first()).toBeVisible()
      await expectNoOffscreen(p, 'results')
      const controls = phoneControls(lang)
      const boxes = {}
      for (const [key, control] of Object.entries(controls))
        boxes[key] = await expectUsable(p, controlLocator(p, control), key)
      const keys = Object.keys(boxes)
      for (const [i, a] of keys.entries())
        for (const b of keys.slice(i + 1))
          expect(overlaps(boxes[a], boxes[b]), `${a} overlaps ${b}`).toBe(false)
      // Accessible names match what each control does.
      for (const [key, [scope, name]] of Object.entries(controls))
        if (scope !== '.city-btn')
          await expect(
            controlLocator(p, [scope, name]),
            key,
          ).toHaveAccessibleName(name)
      // The site title in the sidebar is not clipped by the map switch.
      const heading = p.locator('.atlas-logo')
      expect(
        await heading.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true)
      // The chat box sits fully on screen and accepts text.
      const composer = p.locator('.composer')
      await expect(composer).toBeInViewport({ ratio: 1 })
      await expectUsable(p, p.locator('.composer .send'), 'send')

      // Each header control opens its own panel, and the panel fits.
      for (const [key, title] of [
        ['saved', lang === 'ar' ? 'المواقع المحفوظة' : 'Saved locations'],
        ['guide', lang === 'ar' ? 'دليل المشروع' : 'Project guide'],
        ['settings', lang === 'ar' ? 'الإعدادات' : 'Settings'],
        ['history', lang === 'ar' ? 'سجل المحادثات' : 'Chat history'],
      ]) {
        await menuItem(
          p,
          key === 'saved' ? (lang === 'ar' ? 'المحفوظة' : 'Saved') : title,
        )
        const dialog = p.getByRole('dialog')
        await expect(dialog).toBeVisible()
        await expect(dialog.locator('h2').first()).toHaveText(title)
        await expect(dialog).toBeInViewport()
        await expectNoOffscreen(p, key + ' dialog')
        await expectUsable(
          p,
          dialog.locator('.modal-head button').first(),
          key + ' close',
        )
        await p.keyboard.press('Escape')
        await expect(dialog).toHaveCount(0)
      }
      // Settings offers both languages on screen.
      await menuItem(p, lang === 'ar' ? 'الإعدادات' : 'Settings')
      for (const name of ['English', 'العربية'])
        await expectUsable(
          p,
          p
            .getByRole('dialog')
            .getByRole('group', { name: lang === 'ar' ? 'اللغة' : 'Language' })
            .getByRole('button', { name, exact: true }),
          'settings ' + name,
        )
      await p.keyboard.press('Escape')

      // The area menu stays on screen.
      await menuItem(p, lang === 'ar' ? 'فانكوفر، كندا' : 'Vancouver, BC')
      await expect(p.locator('.areas')).toBeInViewport({ ratio: 1 })
      await p.locator('.areas button').nth(1).click()
      await expect(p.locator('.pending')).toHaveCount(0)

      // Site details leave room for the map switch.
      await p.locator('.site .row').first().click()
      await expect(p.locator('.details')).toBeVisible()
      await expectNoOffscreen(p, 'details')
      const back = await expectUsable(
        p,
        p.locator('.details > .line button').first(),
        'back',
      )
      const map = await expectUsable(p, p.locator('.mobile-switch'), 'map')
      expect(overlaps(back, map), 'back overlaps map switch').toBe(false)
      for (const action of await p.locator('.site-actions > button').all())
        await expectUsable(p, action, 'site action')
      await p.locator('.details > .line button').first().click()

      // The map fills the screen with its controls inside it.
      await p.locator('.mobile-switch').click()
      await expect(p.locator('.map')).toBeInViewport({ ratio: 1 })
      await expect(p.locator('aside')).toBeHidden()
      await expectNoOffscreen(p, 'map')
      const back2 = await expectUsable(
        p,
        p.locator('.mobile-switch'),
        'assistant switch',
      )
      await expect(p.locator('.mobile-switch')).toHaveText(
        lang === 'ar' ? 'المساعد' : 'Assistant',
      )
      for (const control of [
        p.locator('.search'),
        p.locator('.layer-button'),
        p.getByLabel(lang === 'ar' ? 'استكشف الأماكن' : 'Explore places'),
      ]) {
        const box = await expectUsable(p, control, 'map control')
        expect(overlaps(box, back2)).toBe(false)
      }
      await expect(p.locator('.atlas-head')).toBeHidden()
      await p.locator('.mobile-switch').click()
      await expect(p.locator('aside')).toBeVisible()
    })

test('the place editor keeps its category and criteria across a language switch', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  // An existing place search with results.
  await p.getByLabel('Explore places').click()
  await p.getByLabel('Reference for all searches').selectOption('1')
  await p.getByLabel('Place order').selectOption('nearest')
  await p.getByText('Show on map', { exact: true }).click()
  await expect(p.locator('.place-hits button')).toHaveCount(1)
  await p.getByText('Add another search').click()
  const kind = p.locator('.place-editor input[list]')
  await expect(kind).toHaveValue('park')
  await p.getByLabel('Name or detail').fill('Sushi')
  await p.getByLabel('Near a named place').fill('Stanley Park')
  await p.getByLabel('Place order').selectOption('largest')
  await p.getByLabel('Place result limit').fill('3')
  await toArabic(p)
  // The recognized category is translated, everything else is kept.
  await expect(kind).toHaveValue('حديقة')
  await expect(p.getByLabel('الاسم أو التفاصيل')).toHaveValue('Sushi')
  await expect(p.getByLabel('قريب من مكان معيّن')).toHaveValue('Stanley Park')
  await expect(
    p.locator('.place-editor select[aria-label="ترتيب الأماكن"]'),
  ).toHaveValue('largest')
  await expect(p.getByLabel('عدد نتائج الأماكن')).toHaveValue('3')
  await expect(p.locator('#place-types option[value="دوّار"]')).toHaveCount(1)
  // Choosing an Arabic name and switching back gives the English identifier.
  await kind.fill('دوّار')
  await p.getByRole('button', { name: 'English', exact: true }).click()
  await expect(kind).toHaveValue('roundabout')
  await expect(p.getByLabel('Name or detail')).toHaveValue('Sushi')
  // Unrecognized text stays exactly as typed in both directions.
  await kind.fill('round')
  await toArabic(p)
  await expect(kind).toHaveValue('round')
  await kind.fill('ناطحة')
  await p.getByRole('button', { name: 'English', exact: true }).click()
  await expect(kind).toHaveValue('ناطحة')
  await p.getByRole('button', { name: 'Skyscraper', exact: true }).click()
  await expect(kind).toHaveValue('skyscraper')
  await toArabic(p)
  await expect(kind).toHaveValue('ناطحة سحاب')
  // Saving in Arabic stores the canonical identifier and keeps the first
  // search and its results.
  await p.getByLabel('قريب من مكان معيّن').fill('')
  await p.getByText('اعرض على الخريطة', { exact: true }).click()
  await expect(p.getByLabel('عدّل حديقة', { exact: true })).toBeVisible()
  await expect(p.getByLabel('عدّل ناطحة سحاب', { exact: true })).toBeVisible()
  const places = await p.evaluate(
    () =>
      JSON.parse(localStorage.getItem('sitewise-conversation-v1')).items.at(-1)
        .view.places,
  )
  expect(places).toEqual([
    { kind: 'park', sort: 'nearest' },
    { kind: 'skyscraper', sort: 'largest', name: 'Sushi', limit: 3 },
  ])
  await expect(p.locator('.place-hits button').first()).toBeVisible()
})

test('layer search filters controls in either language without changing the map', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  await p.locator('.layer-button').click()
  const input = p.getByRole('searchbox', { name: 'Search layers' })
  const panel = p.locator('.layers')
  await input.fill('حَدائق')
  const parks = panel.getByRole('button', { name: 'Parks', exact: true })
  await parks.click()
  await expect(parks).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('.competitor-layer')).toHaveCount(0)
  await input.fill('traffic heat')
  await expect(panel.locator('> button')).toHaveText(['Traffic heatmap'])
  await input.fill('competitor')
  await expect(panel.locator('.competitor-layer')).toBeVisible()
  await input.fill('xyzabc')
  await expect(panel.getByRole('status')).toHaveText('No matching layers')
  await panel.getByLabel('Clear layer search').click()
  await expect(input).toBeFocused()
  await expect(parks).toHaveAttribute('aria-pressed', 'true')
  await input.fill('roads')
  await expect(panel.locator('> button')).toHaveText([
    'Public streets',
    'Main roads',
  ])
  await input.press('Escape')
  await toArabic(p)
  await p.locator('.layer-button').click()
  const arabic = p.getByRole('searchbox', { name: 'ابحث عن طبقة' })
  await expect(arabic).toHaveValue('')
  await arabic.fill('parks')
  await expect(
    panel.getByRole('button', { name: 'الحدائق', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
})

test('questions sit on the right and replies read from the language start', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  async function checkTurn() {
    const turn = p.locator('.turn').last()
    const reply = turn.locator('.answer-body .reply > p').last()
    await expect(reply).toHaveCSS('text-align', 'start')
    // English replies start on the left, Arabic replies on the right.
    const edges = await reply.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const first = range.getClientRects()[0]
      const box = el.getBoundingClientRect()
      return {
        rtl: getComputedStyle(el).direction === 'rtl',
        left: first.left - box.left,
        right: box.right - first.right,
      }
    })
    expect(edges.rtl ? edges.right : edges.left).toBeLessThan(2)
    await expect(turn.locator('.question')).toHaveCSS('text-align', 'right')
    const right = async (locator) =>
      locator.evaluate((el) => el.getBoundingClientRect().right)
    for (const selector of ['.question', '.spark']) {
      expect(await right(turn.locator(selector))).toBeCloseTo(
        await right(turn),
        0,
      )
    }
  }
  await checkTurn()
  await p.setViewportSize({ width: 360, height: 800 })
  await toArabic(p)
  await checkTurn()
  const input = p.getByLabel('اسأل Sitewise')
  await input.fill('بدي كوفي للإيجار')
  await input.press('Enter')
  await expect(p.locator('.pending')).toHaveCount(0)
  await checkTurn()
  await p.locator('.mobile-switch').click()
  await p.locator('.layer-button').click()
  await expect(p.locator('.layer-search')).toBeInViewport({ ratio: 1 })
})

test('gym preferences change the shortlist and can be removed without losing the build settings', async ({
  page: p,
}) => {
  await ask(p, 'Where can I build a 300 m² gym?')
  const first = p.locator('.site').first()
  // Sites that pass the floor-area check come before unreviewed ones.
  await expect(first).toContainText('5301 Joyce St')
  await ask(
    p,
    'it should be away from residential buildings and maybe on main roads',
  )
  await expect(first).toContainText('5729 West Boulevard')
  await expect(first).toContainText('135 m to residential building')
  await expect(first).toContainText('15 m to main road')
  await p.getByRole('button', { name: 'Filters' }).click()
  const dialog = p.getByRole('dialog')
  await expect(dialog).toContainText('Prefer farther')
  await expect(dialog).toContainText('Lower priority')
  await expect(dialog).not.toContainText('NaN')
  for (const name of ['residential building', 'main road'])
    await dialog
      .getByRole('button', { name: 'Remove distance to ' + name })
      .click()
  await dialog.getByText('Apply filters').click()
  await expect(first).toContainText('5301 Joyce St')
})

test('category layers, scoped overlays and custom rules work together', async ({
  page: p,
}) => {
  await ask(p, 'Where can I build a 300 m² gym?')
  await p.locator('.layer-button').click()
  const input = p.getByRole('searchbox', { name: 'Search layers' })
  await input.fill('bus stops')
  await p
    .locator('.point-options')
    .getByText('Bus stop', { exact: true })
    .click()
  const layer = p.getByRole('button', { name: 'Hide Bus stop', exact: true })
  await expect(layer).toContainText('1,728')
  await p.locator('.scope-options button').click()
  await expect(layer).toContainText('in 500 m')
  await input.fill('cycle')
  await p.getByText('Cycle paths', { exact: true }).click()
  await expect(
    p.getByRole('button', { name: 'Hide Cycle paths' }),
  ).toContainText('2,026')
  await input.press('Escape')
  await p.getByRole('button', { name: 'Filters' }).click()
  await p.getByText('Custom rules', { exact: true }).click()
  await p.getByLabel('One result per').selectOption('street')
  await p.getByRole('button', { name: 'Add rule' }).click()
  await p.locator('.rule-editor').getByLabel('Minimum').fill('3')
  await p.locator('.rule-editor').getByLabel('Buffer radius (m)').fill('400')
  await p.getByText('Apply filters').click()
  await expect(p.locator('.site').first()).toContainText('Bus stop · 400 m')
  const address = await p.locator('.site').first().innerText()
  await p.getByText('Next sites').click()
  await expect(p.locator('.result-pages')).toContainText('7 – 12')
  expect(await p.locator('.site').first().innerText()).not.toBe(address)
  await p.getByText('Previous sites').click()
  await expect(p.locator('.result-pages')).toContainText('1 – 6')
  await expect(layer).toContainText('in 500 m')
})
test('map evidence button restores housing and arterial layers for the gym follow-up', async ({
  page: p,
}) => {
  await ask(p, 'Where can I build a 300 m² gym?')
  await ask(
    p,
    'it should be away from residential buildings and maybe on main roads',
  )
  const action = p.getByText('Show matching layers', { exact: true })
  await action.click()
  await expect(
    p.getByRole('button', { name: 'Hide Nearest mapped homes' }),
  ).toHaveText(/· [1-6]/)
  await expect(
    p.getByRole('button', { name: 'Hide Main roads' }),
  ).toContainText('3,351')
  await p.getByRole('button', { name: 'Hide Main roads' }).click()
  await action.click()
  await expect(
    p.getByRole('button', { name: 'Hide Main roads' }),
  ).toContainText('3,351')
})

test('search this map area adds a reversible geographic restriction', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  const sent = []
  await p.route('**/api/search', async (route) => {
    sent.push(route.request().postDataJSON())
    await route.fallback()
  })
  await p.locator('.layer-button').click()
  await p.getByRole('button', { name: 'Search this map area' }).click()
  await expect(
    p.getByRole('button', { name: 'Clear map boundary' }),
  ).toBeVisible()
  const b = sent.at(-1).config.bounds
  expect(b.west).toBeLessThan(b.east)
  expect(b.north).toBeGreaterThan(b.south)
  await p.getByRole('button', { name: 'Clear map boundary' }).click()
  await expect(p.locator('.pending')).toHaveCount(0)
  expect(sent.at(-1).config.bounds).toBeNull()
})

test('read-only measurement answers open a bilingual table without another search', async ({
  page: p,
}) => {
  await ask(p, 'Broadway coffee comparison')
  await p.route('**/api/search', async (route) => {
    const body = route.request().postDataJSON()
    await route.fulfill({
      json: {
        reply: 'Measured.',
        draft: body.config,
        trace: [
          {
            name: 'measure_sites',
            args: { ids: body.previous.map((s) => s.id) },
            output: [
              {
                from: body.previous[0].id,
                to: body.previous[1].id,
                metres: 25,
              },
            ],
          },
        ],
      },
    })
  })
  await ask(p, 'Measure the distance between them')
  await p.getByText('View measurements', { exact: true }).click()
  await expect(p.getByRole('dialog')).toContainText('25 m')
  await expect(p.getByRole('dialog')).toContainText('3284 E Broadway')
  await p.keyboard.press('Escape')
  await toArabic(p)
  await p.getByText('عرض القياسات', { exact: true }).click()
  await expect(p.getByRole('dialog')).toContainText('25 م')
})

test('wheel zoom respects small deltas, stays anchored and leaves scrolling panels alone', async ({
  page: p,
}) => {
  const canvas = p.locator('.map > .canvas')
  const box = await canvas.boundingBox()
  const x = box.x + box.width * 0.58,
    y = box.y + box.height * 0.55
  const zoom = async () => Number(await canvas.getAttribute('data-zoom'))
  const initial = await zoom()
  expect(initial).toBeGreaterThan(10)
  await p.mouse.move(x, y)
  const label = p.locator('.place.city').first()
  const before = await label.boundingBox()
  for (let i = 0; i < 8; i++) await p.mouse.wheel(0, -3)
  await expect.poll(zoom).toBeCloseTo(initial + 0.15, 2)
  const after = await label.boundingBox()
  expect(
    Math.abs(after.x + 100 - x - (before.x + 100 - x) * 2 ** 0.15),
  ).toBeLessThan(3)
  await p.locator('.layer-button').click()
  await p.locator('.layers').hover()
  await p.mouse.wheel(0, 290)
  await expect
    .poll(() => p.locator('.layers').evaluate((e) => e.scrollTop))
    .toBeGreaterThan(10)
  expect(await zoom()).toBeCloseTo(initial + 0.15, 2)
  await p.keyboard.press('Escape')
  await p.getByRole('button', { name: 'Previous map view' }).click()
  await expect.poll(zoom).toBeCloseTo(initial, 2)
  await p.getByRole('button', { name: 'Next map view' }).click()
  await expect.poll(zoom).toBeCloseTo(initial + 0.15, 2)
})

test('map search navigates without reranking and supports street blocks and named places', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  const locations = await p.locator('.site').allTextContents()
  const requests = []
  p.on('request', (r) => {
    if (r.url().endsWith('/api/search')) requests.push(r.url())
  })
  const input = p.locator('.map input[role=combobox]')
  await input.fill('Kitsilano')
  await expect(
    p.getByRole('button', { name: 'Filter sites in Kitsilano' }),
  ).toBeVisible()
  await input.press('Enter')
  await expect(p.locator('.map-pin')).toHaveCount(6)
  await input.fill('3200 East Broadway')
  await expect(p.getByRole('option').first()).toContainText(/BROADWAY/i)
  await input.press('Enter')
  await expect(p.locator('.leaflet-popup')).toContainText('360° Street View')
  await input.fill('Stanley Park')
  await expect(p.getByRole('option').first()).toContainText('Stanley Park')
  await input.press('Enter')
  await expect(p.locator('.leaflet-popup')).toHaveCount(1)
  await expect(p.locator('.leaflet-popup')).toContainText('Stanley Park')
  await p.getByRole('button', { name: 'Expand map' }).click()
  await expect(p.locator('aside')).toBeHidden()
  await p.getByRole('button', { name: 'Show assistant' }).click()
  await expect(p.locator('aside')).toBeVisible()
  expect(await p.locator('.site').allTextContents()).toEqual(locations)
  expect(requests).toEqual([])
})
test('ruler supports distance, area, undo and escape without changing the shortlist', async ({
  page: p,
}) => {
  await ask(p, 'Find a coffee shop')
  await p.getByRole('button', { name: 'Measure distance or area' }).click()
  const map = p.locator('.map > .canvas')
  const output = p.locator('.measure-panel output')
  for (const [x, y] of [
    [130, 210],
    [310, 210],
  ])
    await map.click({ position: { x, y } })
  await expect(output).toContainText('Straight-line segments')
  await p.getByRole('button', { name: 'Area', exact: true }).click()
  await map.click({ position: { x: 310, y: 350 } })
  await expect(output).toContainText('m²')
  await expect(output).toContainText('Perimeter')
  await p.getByLabel('Undo point').click()
  await expect(output).not.toContainText('m²')
  await p.keyboard.press('Escape')
  await expect(p.locator('.measure-panel')).toHaveCount(0)
  await expect(p.locator('.map-pin')).toHaveCount(6)
})
test('compact Arabic map keeps touch controls reachable and measurement usable', async ({
  browser,
}) => {
  const p = await browser.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
  })
  await p.goto(new URL('?workspace=analyst', url).href)
  await toArabic(p)
  await p.locator('.mobile-switch').tap()
  await p.locator('.camera-settings').tap()
  await p.getByRole('button', { name: 'ارجع إلى 2D' }).tap()
  const buttons = p.locator(
    '.view-history button:visible,.map-tools button:visible,.mobile-switch',
  )
  for (const b of await buttons.all()) {
    expect(
      await b.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        )
      }),
    ).toBe(true)
  }
  await p.locator('.geometry-tools button').first().tap()
  await p.touchscreen.tap(72, 240)
  await p.touchscreen.tap(176, 310)
  await expect(p.locator('.measure-panel output')).toContainText(
    'المسافة بخطوط مستقيمة',
  )
  await p.locator('.measure-mode button').last().tap()
  await p.touchscreen.tap(75, 390)
  await expect(p.locator('.measure-panel output')).toContainText('م²')
  await p.close()
})

test('nearby gym parcels have individually reachable numbered pins after fit', async ({
  page: p,
}) => {
  await ask(p, 'Where can I build a 300 m² gym?')
  const pins = p.locator('.map-pin')
  await expect(pins).toHaveCount(6)
  const reachable = () =>
    pins.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        )
      }),
    )
  expect(await reachable()).toEqual(Array(6).fill(true))
  await p.getByRole('button', { name: 'Show Vancouver' }).click()
  await p.getByRole('button', { name: 'Fit all results' }).click()
  await expect.poll(reachable).toEqual(Array(6).fill(true))
})

test('mobile pin preview steps through sites and opens details on demand', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await ask(p, 'Where can I build a 300 m² gym?')
  await p.locator('.mobile-switch').click()
  await p.locator('.map-pin').first().click()
  await expect(p.locator('.site-glance .glance-badge')).toHaveText('1')
  await p.getByLabel('Next candidate').click()
  await expect(p.locator('.site-glance .glance-badge')).toHaveText('2')
  await expect(p.locator('.map')).toBeVisible()
  await p.getByRole('button', { name: 'Site details' }).click()
  await expect(p.locator('.details')).toBeVisible()
})

test('workflow attachments can be removed, sent without text and recalled by name only', async ({
  page: p,
}) => {
  const input = p.locator('.composer input[type=file]')
  const pdf = {
    name: 'School.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7\nprivate-test-data'),
  }
  const picture = {
    name: 'diagram.png',
    mimeType: 'image/png',
    buffer: await p.screenshot(),
  }
  await input.setInputFiles([pdf, picture])
  await expect(p.locator('.attachment img')).toBeVisible()
  await p.getByLabel('Remove diagram.png').click()
  let sent
  await p.route('**/api/search', async (route) => {
    sent = route.request().postDataJSON()
    await route.fulfill({
      json: { reply: 'Workflow summary', draft: sent.config, trace: [] },
    })
  })
  await p.getByLabel('Send question').click()
  await expect(p.locator('.answer')).toContainText('Workflow summary')
  expect(sent.attachments).toEqual([
    { name: pdf.name, data: pdf.buffer.toString('base64') },
  ])
  await expect(p.locator('.attachment-tray')).toHaveCount(0)
  await p.reload()
  await expect(p.locator('.sent-file')).toContainText('School.pdf')
  expect(
    await p.evaluate(() => localStorage.getItem('sitewise-conversation-v1')),
  ).not.toContain(pdf.buffer.toString('base64'))
})
test('Arabic file errors and retries preserve the attachment and prompt', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 568 })
  await toArabic(p)
  const input = p.locator('.composer input[type=file]')
  await input.setInputFiles({
    name: 'bad.exe',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('x'),
  })
  await expect(p.getByText(/اختر حتى 4/)).toBeVisible()
  await input.setInputFiles({
    name: 'workflow.model3',
    mimeType: 'text/plain',
    buffer: Buffer.from('<model/>'),
  })
  await p.locator('textarea').fill('اشرح')
  await p.route('**/api/search', (route) =>
    route.fulfill({ status: 400, json: { error: 'Invalid file' } }),
  )
  await p.locator('.composer .send').click()
  await expect(p.locator('textarea')).toHaveValue('اشرح')
  await expect(p.locator('.attachment')).toContainText('workflow.model3')
  expect(await p.evaluate(() => document.body.scrollWidth)).toBe(320)
})

test('workflow diagram branches, step navigation, export and history', async ({
  page: p,
}) => {
  const graph = {
    title: 'School suitability',
    nodes: ['Parcels', 'Roads', 'Intersect buffers', 'Suitable sites'].map(
      (label, i) => ({
        kind: ['input', 'input', 'operation', 'output'][i],
        label,
        detail: [
          'Parcel boundaries',
          'Road surface',
          'Within 25 m of a road',
          'Check minimum area',
        ][i],
        from: [[], [], [1, 2], [3]][i],
      }),
    ),
  }
  await p.route('**/api/search', (route) =>
    route.fulfill({
      json: {
        reply: '',
        draft: route.request().postDataJSON().config,
        trace: [{ name: 'show_workflow', args: graph, output: graph, ms: 10 }],
      },
    }),
  )
  await ask(p, 'Draw my school workflow')
  await expect(p.locator('.wf-scroll polyline')).toHaveCount(3)
  await p.getByRole('button', { name: '3. Intersect buffers' }).click()
  await expect(p.locator('.wf-info')).toContainText('Within 25 m')
  await p.getByRole('button', { name: 'Next step' }).click()
  await expect(p.locator('.wf-info')).toContainText('Check minimum area')
  await p.getByRole('button', { name: 'Expand diagram' }).click()
  const modal = p.locator('.wf-dialog')
  await modal.getByLabel('Enlarge diagram').click()
  const download = p.waitForEvent('download')
  await modal.getByLabel('Download SVG').click()
  expect((await download).suggestedFilename()).toBe('School-suitability.svg')
  await p.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await p.setViewportSize({ width: 360, height: 800 })
  await p.reload()
  await expect(p.locator('.wf-toggle')).toContainText('School suitability')
  await p.getByRole('button', { name: 'العربية' }).first().click()
  await expect(p.locator('.wf-toggle')).toContainText('معاينة المخطط')
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('analyst can trace a gym exclusion and distinguish weighted preferences', async ({
  page: p,
}) => {
  await ask(p, 'Where can I build a 300 m² gym?')
  await ask(
    p,
    'it should be away from residential buildings and maybe on main roads',
  )
  await expect(p.locator('.lab-bar')).toBeVisible()
  await p.locator('.audit-card>button').last().click()
  const audit = p.locator('.audit')
  await expect(audit).toContainText('main road near × 0.5')
  await audit.getByRole('button', { name: /Floor capacity/ }).click()
  await expect(audit.getByLabel('Decision', { exact: true })).toHaveValue(
    'floor',
  )
  await audit.locator('summary').first().click()
  await expect(audit.locator('details[open]')).toContainText('Observed')
  await audit.getByRole('button', { name: 'Score breakdown' }).click()
  await expect(audit).toContainText('Passed rules')
  await expect(audit).toContainText('Preference calculation')
  await expect(audit).toContainText('Blended rank score')
  await p.setViewportSize({ width: 360, height: 800 })
  expect(await audit.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  )
  await p.keyboard.press('Escape')
  await p.locator('.audit-card>button').first().click()
  await expect(audit).toContainText('Filter sequence')
  await expect(audit).not.toContainText('main road near')
})
test('analyst can inspect a zero-result search on an Arabic phone', async ({
  page: p,
}) => {
  await ask(p, 'No sites')
  await expect(p.locator('.lab-bar')).toBeVisible()
  await toArabic(p)
  await p.setViewportSize({ width: 360, height: 800 })
  await p.locator('.audit-card>button').click()
  const audit = p.locator('.audit')
  await expect(audit).toContainText('تسلسل التصفية')
  await audit.getByRole('button', { name: 'تفاصيل الدرجات' }).click()
  await expect(audit).toContainText('لا توجد مواقع مختارة')
  await audit.getByRole('button', { name: 'قرارات المواقع' }).click()
  await expect(audit.locator('summary').first()).toBeVisible()
  expect(
    await audit
      .locator('.audit-body')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true)
})
test('survey unit evidence distinguishes a shared building from an occupied unit', async ({
  page: p,
}) => {
  await ask(p, 'Survey unit')
  await expect(p.locator('.search-summary')).toContainText('Rent or buy')
  await p.locator('.site .row').first().click()
  const evidence = p.locator('.survey-panel')
  await expect(evidence).toContainText('Unit 202')
  await expect(evidence).toContainText('Save-On-Foods · Unit 200')
  await toArabic(p)
  await expect(evidence).toContainText('وحدة 200')
  await expect(evidence).toContainText('وحدة 202')
})
test('cafe requirements expose assumed thresholds, units, activity and personalized score', async ({
  page: p,
}) => {
  await ask(p, 'Active cafe')
  await expect(p.locator('.site')).toHaveCount(1)
  // A pool of one sits at the middle of every percentile; fixed-scale
  // evidence (frontage, zoning confidence) keeps its own credit.
  await expect(p.locator('.site .score')).toHaveText('49.2')

  await expect(p.locator('.activity-evidence')).toBeVisible()
  await expect(p.locator('.site')).toContainText('Activity estimate')
  await p.getByRole('button', { name: 'Separate units' }).click()
  await expect(p.locator('.site')).toHaveCount(2)
  await p.locator('.fit-assumed').click()
  const dialog = p.getByRole('dialog')
  await dialog.getByLabel('Assumed limit (m)').first().fill('100')
  await dialog.getByLabel('Rule type').nth(1).selectOption('far')
  await dialog.getByText('Apply filters').click()
  await expect(p.locator('.fit-assumed')).not.toContainText('75 m')
  await expect(p.locator('.fit-assumed')).toContainText('50/100')
  await toArabic(p)
  await p.setViewportSize({ width: 360, height: 800 })
  await expect(p.locator('.fit-assumed')).toContainText('الحيوية')
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test.describe('default city scene', () => {
  test.use({ startMap: '3d' })
  test('highlights buildings and parcels and starts in 3D on reload despite an old 2D preference', async ({
    page: p,
  }) => {
    const scene = p.locator('.city-canvas')
    await expect(scene).toBeVisible()
    await ask(p, 'Find a coffee shop to lease')
    await expect(scene).toHaveAttribute('data-highlight', 'building')
    // The first site is highlighted without opening a card over the map.
    await expect(p.locator('.city-pin').first()).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(p.locator('.city-info')).toHaveCount(0)
    await expect(p.locator('.city-pin')).toHaveCount(6)
    await p.getByRole('button', { name: 'Next candidate' }).click()
    await expect(p.locator('.city-pin').nth(1)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(p.locator('.shape-label')).toContainText(
      'Unit boundary unknown',
    )
    await p.getByRole('button', { name: 'Fit all candidates' }).click()
    await expect(p.locator('.shape-label')).toHaveCount(0)
    await p.locator('.city-pin').first().click()
    await expect(scene).toHaveAttribute('data-highlight', 'building')
    await ask(p, 'Where can I build a 300 m² gym?')
    await expect(scene).toHaveAttribute('data-highlight', 'lot')
    await p.locator('.site .row').nth(2).click()
    await expect(p.locator('.city-pin').nth(2)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // The open details panel is not repeated in a map card or an empty chip.
    await expect(scene).toHaveAttribute('data-highlight', 'lot')
    await expect(p.locator('.city-info')).toHaveCount(0)
    await expect(p.locator('.frame-chip')).toHaveCount(0)
    // With details open, pins and the pager move the details, map and chat
    // reference together, on the same tab.
    const title = p.locator('.details h1')
    const third = await title.innerText()
    await p.locator('.details .detail-tabs').getByText('Nearby').click()
    await p.getByRole('button', { name: 'Previous candidate' }).click()
    await expect(title).not.toHaveText(third)
    await expect(p.locator('.city-step b')).toHaveText(/^2 \//)
    await expect(p.locator('.city-pin').nth(1)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(p.locator('.city-info')).toHaveCount(0)
    await expect(p.locator('.details .detail-tabs .on')).toHaveText('Nearby')
    await p.getByRole('button', { name: 'Fit all candidates' }).click()
    await p.locator('.city-pin').nth(2).click()
    await expect(title).toHaveText(third)
    await expect(p.locator('.city-step b')).toHaveText(/^3 \//)
    await expect(p.locator('.city-info')).toHaveCount(0)
    await p.getByText('All results').click()
    await p.locator('.city-pin').nth(2).click()
    await expect(p.locator('.shape-label')).toHaveText('Selected parcel')
    await p.locator('.camera-settings').click()
    await p.getByRole('button', { name: 'Back to 2D' }).click()
    await expect(scene).toHaveCount(0)
    await p.evaluate(() => localStorage.setItem('sitewise-map-mode', '2d'))
    await p.reload()
    await expect(scene).toBeVisible()
    await expect(scene).toHaveAttribute('data-highlight', 'lot')
  })
  test('analyst results keep the question, workflow and pager clear in both languages', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    const feed = await p.locator('.feed').boundingBox()
    const question = await p.locator('.question').last().boundingBox()
    expect(question.y).toBeGreaterThanOrEqual(feed.y)
    // The workflow is one row; its report still holds every count and method.
    await expect(p.locator('.audit-card .audit-stats')).toHaveCount(0)
    await expect(p.locator('.audit-card button')).toHaveCount(1)
    await p.getByRole('button', { name: /View workflow/ }).click()
    const audit = p.locator('.audit')
    await expect(audit.locator('.audit-stats')).toContainText('Screened')
    for (const name of ['Site decisions', 'Score breakdown', 'QGIS methods'])
      await expect(audit.getByRole('button', { name })).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(p.locator('.city-info')).toHaveCount(0)
    await toArabic(p)
    await expect(p.locator('.city-step')).toBeVisible()
    expect(
      overlap(
        await p.locator('.city-step').boundingBox(),
        await p.locator('.city-actions').boundingBox(),
      ),
    ).toBe(false)
    // The pager is drawn left to right, so its arrows are not mirrored again.
    const arrows = await p
      .locator('.city-step button')
      .evaluateAll((buttons) =>
        buttons.map((b) => [
          b.getBoundingClientRect().x,
          getComputedStyle(b.querySelector('svg')).transform,
        ]),
      )
    expect(arrows[0][0]).toBeLessThan(arrows[1][0])
    expect(arrows.map((a) => a[1])).toEqual(['none', 'none'])
  })
  test('Street View and Escape step back to the exact 3D card or details', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    // Rank one is framed, not selected: the chat is not told it was chosen.
    const sent = []
    await p.route('**/api/search', (r) => {
      const body = r.request().postDataJSON()
      sent.push(body)
      return r.fulfill({
        json: { draft: body.config, reply: 'One short answer.', trace: [] },
      })
    })
    await ask(p, 'What is on the map?')
    expect(sent[0].mapContext.highlightedSiteId).toBeUndefined()
    const scene = p.locator('.city-canvas')
    const pin = p.locator('.city-pin').nth(1)
    await pin.click()
    const address = await pin.getAttribute('title')
    await expect(p.locator('.city-info')).toContainText(address)
    // Pan away from the pin, wait for the camera to settle, then remember
    // where the pin is drawn.
    await p.waitForTimeout(600)
    const box = await scene.boundingBox()
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await p.mouse.down()
    await p.mouse.move(
      box.x + box.width / 2 - 140,
      box.y + box.height / 2 + 60,
      {
        steps: 8,
      },
    )
    await p.mouse.up()
    const spot = () =>
      pin.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [Math.round(r.x), Math.round(r.y)]
      })
    let before
    await expect
      .poll(async () => {
        const now = await spot()
        const same = before && now.every((v, i) => Math.abs(v - before[i]) < 1)
        before = now
        return same
      })
      .toBe(true)
    await p
      .locator('.city-actions [aria-label="Select a street for Street View"]')
      .click()
    await expect(p.locator('.map.in-street')).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(scene).toBeVisible()
    await expect(p.locator('.city-info')).toContainText(address)
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    // The same camera is restored, so the pin is drawn where it was.
    await expect
      .poll(async () =>
        (await spot()).every((v, i) => Math.abs(v - before[i]) <= 2),
      )
      .toBe(true)
    await p.keyboard.press('Escape')
    await expect(p.locator('.city-info')).toHaveCount(0)
    await expect(scene).toBeVisible()
    await pin.click()
    await p.locator('.city-info').getByText('Site details').click()
    await expect(p.locator('.details h1')).toHaveText(address)
    await p.locator('.details').getByText('View site in 360°').click()
    await expect(p.locator('.map.in-street')).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(scene).toBeVisible()
    await expect(p.locator('.details h1')).toHaveText(address)
    await expect(p.locator('.city-info')).toHaveCount(0)
    // Escape then closes the details, never the 3D view under them.
    await p.keyboard.press('Escape')
    await expect(p.locator('.details')).toHaveCount(0)
    await expect(scene).toBeVisible()
    // The rail switches views in both directions.
    await p.getByRole('button', { name: 'Show 2D map' }).click()
    await expect(scene).toHaveCount(0)
    await p.getByRole('button', { name: 'Explore 3D buildings' }).click()
    await expect(scene).toBeVisible()
  })
  test('missing 3D and base tiles answer 404 instead of the app page', async ({
    page: p,
  }) => {
    const base = new URL(p.url()).origin
    for (const path of ['/buildings/1-1.pbf', '/base/11-1-1.pbf'])
      expect((await p.request.get(base + path)).status()).toBe(404)
    expect((await p.request.get(base + '/buildings/2583-5607.pbf')).ok()).toBe(
      true,
    )
  })
  test('mobile candidates, Arabic controls and layers remain accessible', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 390, height: 844 })
    await ask(p, 'Survey unit')
    await p.locator('.mobile-switch').click()
    await expect(p.locator('.city-canvas')).toHaveAttribute(
      'data-highlight',
      'building',
    )
    await p.locator('.mobile-switch').click()
    await toArabic(p)
    await p.locator('.mobile-switch').click()
    await p.locator('.city-pin[aria-pressed="true"]').click()
    await expect(p.locator('.shape-label')).toContainText('المبنى')
    await p.locator('.city-actions button').nth(1).click()
    await p
      .locator('.layers')
      .getByText('الكثافة السكانية', { exact: true })
      .click()
    await expect(p.locator('.city-canvas')).toHaveAttribute(
      'data-catalogue',
      /^[1-9]/,
    )
    await p.keyboard.press('Escape')
    await expect(p.locator('.layers')).toHaveCount(0)
    await expect(p.locator('.city-canvas')).toHaveAttribute(
      'data-highlight',
      'building',
    )
  })
  test('3D layers stack without moving the camera and remain inspectable', async ({
    page: p,
  }) => {
    const errors = []
    p.on('console', (msg) => {
      if (msg.type() === 'error' && /layers\.|map.s style/.test(msg.text()))
        errors.push(msg.text())
    })
    await ask(p, 'Find a coffee shop to lease')
    const scene = p.locator('.city-canvas')
    await expect(scene).toHaveAttribute('data-selection', '1')
    // Opportunity areas are drawn on the default 3D map too.
    await expect(scene).toHaveAttribute('data-areas', /^[1-9]/)
    const pin = p.locator('.city-pin').nth(1)
    await pin.evaluate(
      (el) =>
        new Promise((resolve) => {
          let count = 0,
            prev
          const check = () => {
            const pos = el.style.transform
            count = pos && pos === prev ? count + 1 : 0
            prev = pos
            if (count >= 8) resolve()
            else requestAnimationFrame(check)
          }
          check()
        }),
    )
    const pos = await pin.evaluate((el) => el.style.transform)
    await p.locator('.city-actions button').nth(1).click()
    const panel = p.locator('.layers')
    for (const text of [
      'Population density',
      'Rapid transit',
      'Traffic heatmap',
    ])
      await panel.getByText(text, { exact: true }).click()
    await expect(scene).toHaveAttribute('data-selection', /^[1-9]\d+/)
    await expect(scene).toHaveAttribute('data-catalogue', /^[1-9]/)
    await p.keyboard.press('Escape')
    await expect(p.locator('.flow-panel')).toBeVisible()
    await expect.poll(() => pin.evaluate((el) => el.style.transform)).toBe(pos)
    await p.getByLabel('Hide Rapid transit').click()
    await expect(p.getByLabel('Hide Rapid transit')).toHaveCount(0)
    await p.getByLabel('Hide traffic heatmap').click()
    await expect(scene).toHaveAttribute('data-selection', '1')
    await expect(scene).toHaveAttribute('data-catalogue', /^[1-9]/)
    await scene.click({ position: { x: 235, y: 280 } })
    await expect(p.locator('.city-feature')).toContainText('residents/km²')
    await p.getByLabel('Hide Population density').click()
    await expect(scene).toHaveAttribute('data-catalogue', '0')
    expect(errors).toEqual([])
  })
  test('3D can isolate a single competitor and locate a rival from the list', async ({
    page: p,
  }) => {
    await ask(p, 'Broadway coffee comparison')
    const scene = p.locator('.city-canvas')
    // 15 possible competitors and the two candidates.
    await expect(scene).toHaveAttribute('data-selection', '17')
    await p.locator('.rival-count').click()
    await p
      .locator('.rival-list button')
      .filter({ hasText: '2905 HEBB AV' })
      .click()
    await expect(p.locator('.city-feature')).toContainText('586 m')
    await p.locator('.city-actions button').nth(1).click()
    await p.locator('.competitor-layer').getByText('Nearest only').click()
    await p.keyboard.press('Escape')
    await expect(p.locator('.place-panel')).toBeVisible()
    await expect(scene).toHaveAttribute('data-selection', '3')
    await expect(p.locator('.city-pin')).toHaveCount(2)
  })
  test('3D shows scoped places, chat evidence and map search without leaving the scene', async ({
    page: p,
  }) => {
    const scene = p.locator('.city-canvas')
    await ask(p, 'Where can I build a 300 m² gym?')
    await ask(
      p,
      'it should be away from residential buildings and maybe on main roads',
    )
    await p.getByText('Show matching layers', { exact: true }).click()
    await expect(scene).toHaveAttribute('data-catalogue', /^335[2-7]$/)
    await p.locator('.city-actions button').nth(1).click()
    await p.getByRole('searchbox', { name: 'Search layers' }).fill('bus stops')
    await p
      .locator('.point-options')
      .getByText('Bus stop', { exact: true })
      .click()
    await expect(p.getByLabel('Hide Bus stop')).toContainText('1,728')
    await p.locator('.scope-options button').click()
    await expect(p.getByLabel('Hide Bus stop')).toContainText('in 500 m')
    await p.keyboard.press('Escape')
    await p.locator('.city-actions button').first().click()
    const input = p.getByRole('combobox', {
      name: 'Find a street, place, neighbourhood or site',
    })
    await input.fill('3200 E Broadway')
    await p
      .locator('.map-hits')
      .getByText(/3200.*BROADWAY/i)
      .first()
      .click()
    await expect(p.locator('.city-feature')).toContainText(/3200.*BROADWAY/i)
    await expect(scene).toBeVisible()
  })
})
test.describe('no graphics acceleration', () => {
  test.use({ startMap: 'fallback' })
  test('default city scene falls back to the 2D map without WebGL', async ({
    page: p,
  }) => {
    await expect(p.getByLabel('Explore 3D buildings')).toBeVisible()
    await ask(p, 'Find a coffee shop')
    await expect(p.locator('.map-pin')).toHaveCount(6)
  })
})

test.describe('owner workspace', () => {
  test('switching modes keeps the same shell and selected address', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    const address = await p.locator('.atlas-result strong').nth(1).innerText()
    await p.locator('.atlas-result').nth(1).click()
    const before = await p.locator('.map').boundingBox()
    await menuItem(p, 'GIS analyst')
    await expect(p.locator('.details h1')).toContainText(address)
    expect(await p.locator('.map').boundingBox()).toEqual(before)
    await menuItem(p, 'Business owner')
    await expect(p.locator('.atlas-brief h1')).toContainText(address)
    await expect(p.getByLabel('Ask Sitewise')).toBeEditable()
  })
  test.use({ workspace: 'owner', startMap: '3d' })
  test('owners can ask about a selected pin, clear it and inspect an overlay in chat', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    const card = p.locator('.atlas-result').first()
    await expect(p.locator('.atlas-result')).toHaveCount(3)
    await expect(p.locator('.site-flow')).toHaveCount(0)
    await p.getByText('Show all 6 places').click()
    await expect(p.locator('.atlas-result')).toHaveCount(6)
    await p.getByText('Show less', { exact: true }).click()
    const address = await p.locator('.atlas-result strong').nth(1).innerText()
    await p.locator('.atlas-result').nth(1).click()
    await expect(p.locator('.atlas-brief h1')).toContainText(address)
    await expect(p.locator('.atlas-brief')).toContainText('What works')
    await expect(p.locator('.atlas-brief')).toContainText('What to check')
    await expect(p.getByLabel('Ask Sitewise')).toBeEditable()
    const sent = []
    await p.route('**/api/search', (r) => {
      const body = r.request().postDataJSON()
      sent.push(body)
      return r.fulfill({
        json: { draft: body.config, reply: 'One short answer.', trace: [] },
      })
    })
    await ask(p, 'Is this a good choice?')
    expect(sent[0].audience).toBe('owner')
    expect(sent[0].mapContext.selected.id).toBe(sent[0].previous[1].id)
    expect(sent[0].mapContext.highlightedSiteId).toBe(sent[0].previous[1].id)
    await expect(p.locator('.asked-place')).toContainText(address)
    await expect(card).toBeHidden()
    await p.getByText('Show shortlist', { exact: true }).click()
    await expect(card).toBeVisible()
    await p.getByLabel('Clear selected place').click()
    await ask(p, 'What is on the map?')
    expect(sent[1].mapContext.selected).toBeUndefined()
    await p.locator('.city-actions button').nth(1).click()
    await p
      .locator('.layers')
      .getByText('Population density', { exact: true })
      .click()
    await p.keyboard.press('Escape')
    await expect(p.locator('.city-canvas')).toHaveAttribute(
      'data-catalogue',
      /^[1-9]/,
    )
    await expect(async () => {
      await p.locator('.city-canvas').click({ position: { x: 235, y: 280 } })
      await expect(p.locator('.city-feature .ask-place').first()).toBeVisible({
        timeout: 500,
      })
    }).toPass({ timeout: 8000 })
    await p.locator('.city-feature .ask-place').first().click()
    await p.locator('.atlas-menu-toggle').click()
    await p.getByRole('button', { name: 'GIS analyst' }).click()
    await ask(p, 'Explain this')
    expect(sent[2].audience).toBe('analyst')
    expect(sent[2].mapContext.selected.label).toContain('residents/km²')
    expect(sent[2].mapContext.layers[0]).toMatchObject({
      key: 'population',
      status: 'ready',
    })
    expect(sent[2].view.layers).toContain('population')
    expect(sent[2].mapContext.visibleNames.length).toBeGreaterThan(0)
    await p.getByLabel('Reset analysis').click()
    await expect(p.locator('.ask-context')).toHaveCount(0)
  })
  test('workflow diagram for a completed search uses its measured results', async ({
    page: p,
  }) => {
    await ask(p, 'Broadway coffee comparison')
    await expect(p.locator('.audit-card')).toHaveCount(0)
    await p.locator('.atlas-menu-toggle').click()
    await p.getByRole('button', { name: 'GIS analyst' }).click()
    await p.getByRole('button', { name: /View workflow/ }).click()
    const audit = p.locator('.audit')
    await expect(audit.locator('.audit-stats')).toContainText('2Shown')
    await audit.getByRole('button', { name: 'QGIS methods' }).click()
    await expect(audit).toContainText('native:reprojectlayer')
    await expect(audit).toContainText('populationAt()')
    await audit.getByRole('button', { name: 'Workflow diagram' }).click()
    await expect(audit.locator('.wf-scroll')).toContainText('2 km')
    await expect(audit.locator('.wf-scroll')).toContainText('2 sites shown')
    await audit.getByRole('button', { name: 'Score breakdown' }).click()
    await expect(audit).toContainText('Σ')
    await audit.getByRole('button', { name: 'Site decisions' }).click()
    await audit.getByLabel('Decision', { exact: true }).selectOption('shown')
    await expect(audit.locator('details')).toHaveCount(2)
    const file = p.waitForEvent('download')
    await audit.getByRole('button', { name: 'CSV' }).click()
    expect((await file).suggestedFilename()).toBe('sitewise-decisions.csv')
    await p.keyboard.press('Escape')
    await expect(audit).toHaveCount(0)
  })
})
test.describe('owner workspace navigation', () => {
  test.use({ workspace: 'owner', startMap: '3d' })
  test('opening a map pin gives a brief and keeps full details one step away', async ({
    page: p,
  }) => {
    await expect(p.locator('.ideas button')).toHaveCount(2)
    await p.locator('.atlas-menu-toggle').click()
    await p.keyboard.press('Escape')
    await expect(p.locator('.atlas-menu')).toBeHidden()
    await p.locator('.ideas button').first().click()
    await expect(p.locator('.atlas-result')).toHaveCount(3)
    await p.locator('.city-pin').first().click()
    await expect(p.locator('.city-canvas')).toHaveAttribute(
      'data-highlight',
      /building|parcel/,
    )
    await p.getByText('Full details', { exact: true }).click()
    await expect(p.locator('.detail-tabs')).toBeVisible()
    await p.locator('.details .line button').first().click()
    await p.locator('.next-place').click()
    await expect(p.locator('.atlas-brief .atlas-kicker')).toContainText('#2')
    await p.getByLabel('Fit all candidates').click()
    await expect(p.locator('.atlas-result')).toHaveCount(3)
    await expect(p.locator('.ask-context')).toHaveCount(0)
  })
  test('place summary actions stay reachable and details share its gutter', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1280, height: 720 })
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.atlas-result').first().click()
    const panel = await p.locator('.atlas-scroll').boundingBox()
    const actions = []
    for (const name of ['View site in 360°', 'Full details']) {
      const action = await p
        .locator('.brief-links')
        .getByRole('button', { name })
        .boundingBox()
      expect(action.y + action.height).toBeLessThanOrEqual(
        panel.y + panel.height,
      )
      actions.push(action)
    }
    // Both place actions share one row; moving on sits with navigation.
    expect(actions[0].y).toBe(actions[1].y)
    await expect(
      p.locator('.brief-tools').getByRole('button', { name: 'Next place' }),
    ).toBeVisible()
    const gutter = await p
      .locator('.atlas-scroll')
      .evaluate((el) => getComputedStyle(el).paddingInlineStart)
    await p.getByText('Full details', { exact: true }).click()
    await expect(p.locator('.details')).toHaveCSS('padding-left', gutter)
    await expect(p.locator('.details .ask-place')).toBeVisible()
    await p.getByRole('button', { name: 'Place summary' }).click()
    await expect(p.locator('.atlas-brief')).toBeVisible()
  })
  test('Street View from a summary returns to 3D with the summary open', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.atlas-result').first().click()
    const address = await p.locator('.atlas-brief h1').innerText()
    // Open it while the camera is still moving to the place.
    await p.locator('.brief-links').getByText('View site in 360°').click()
    await expect(p.locator('.map.in-street')).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(p.locator('.city-canvas')).toBeVisible()
    await expect(p.locator('.atlas-brief h1')).toHaveText(address)
    // The shortlist spans several neighbourhoods, so pick another pin that
    // the camera framing the first place still shows.
    const shown = await p.locator('.city-pin').evaluateAll((pins) => {
      const box = document.querySelector('.city-canvas').getBoundingClientRect()
      return pins.findIndex((el, i) => {
        const r = el.getBoundingClientRect()
        return (
          i > 0 &&
          el.getAttribute('aria-pressed') !== 'true' &&
          r.left > box.left &&
          r.right < box.right &&
          r.top > box.top &&
          r.bottom < box.bottom
        )
      })
    })
    if (shown < 0) await p.getByRole('button', { name: 'Next place' }).click()
    else await p.locator('.city-pin').nth(shown).click()
    await expect(p.locator('.atlas-brief h1')).not.toHaveText(address)
    await p.locator('.brief-links').getByText('View site in 360°').click()
    await p.keyboard.press('Escape')
    await expect(p.locator('.city-canvas')).toBeVisible()
    await expect(p.locator('.atlas-brief')).toBeVisible()
  })
  test('phone owners preview a tapped pin on the map before leaving it', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 390, height: 844 })
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.mobile-switch').click()
    const pin = p.locator('.city-pin').nth(2)
    await pin.click()
    const card = p.locator('.city-info')
    await expect(card).toContainText(await pin.getAttribute('title'))
    await expect(p.locator('.city-canvas')).toBeInViewport()
    await expect(p.locator('.atlas-brief')).toHaveCount(0)
    await card.getByText('Place summary').click()
    await expect(p.locator('.atlas-brief h1')).toHaveText(
      await pin.getAttribute('title'),
    )
  })
  test('Arabic phone can pick a place, see the map and return to the chat', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 320, height: 740 })
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.lang-toggle').click()
    await p.locator('.atlas-result').first().click()
    await expect(p.locator('.atlas-brief')).toContainText('نقاط القوة')
    await p.locator('.mobile-switch').click()
    await expect(p.locator('.city-canvas')).toBeVisible()
    await p.locator('.mobile-switch').click()
    await p.locator('.brief-tools button').first().click()
    await p.locator('.atlas-list-head button').click()
    await expect(p.locator('.atlas-options')).toBeVisible()
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
      320,
    )
  })
})
test.describe('owner workspace flat map', () => {
  test.use({ workspace: 'owner', startMap: '2d' })
  test('place summary leads with the distances the owner requested', async ({
    page: p,
  }) => {
    await ask(p, 'Where can I build a 300 m² gym?')
    await ask(
      p,
      'it should be away from residential buildings and maybe on main roads',
    )
    await p.locator('.atlas-result').first().click()
    const brief = p.locator('.atlas-brief')
    await expect(brief).toContainText('Your priorities')
    await expect(brief).toContainText('135 m to residential building')
    await expect(brief).toContainText('15 m to main road')
    await expect(brief).not.toContainText('NaN')
  })
  test('2D pins match the round 3D markers and their selected ring', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    const mark = p.locator('.map-pin span').nth(1)
    await expect(mark).toHaveCSS('border-radius', '50%')
    await expect(mark).toHaveCSS('outline-style', 'none')
    await expect
      .poll(() =>
        mark.evaluate((el) => getComputedStyle(el, '::before').display),
      )
      .toBe('none')
    await p.locator('.map-pin').nth(1).click()
    await expect(p.locator('.map-pin.active span')).toHaveCSS(
      'outline-style',
      'solid',
    )
  })
  test('parcels sharing an address are named apart in rows, titles and chat', async ({
    page: p,
  }) => {
    await ask(p, 'Where can I build a 300 m² gym near Joyce?')
    await p.getByText(/Show all \d+ places/).click()
    const names = await p.locator('.atlas-result strong').allInnerTexts()
    expect(new Set(names).size).toBe(names.length)
    const twins = names.filter((n) => n.startsWith('5301 Joyce St'))
    expect(twins.sort()).toEqual([
      '5301 Joyce St · North parcel',
      '5301 Joyce St · South parcel',
    ])
    await p.locator('.atlas-result').filter({ hasText: 'North parcel' }).click()
    await expect(p.locator('.atlas-brief h1')).toHaveText(
      '5301 Joyce St · North parcel',
    )
    await toArabic(p)
    await expect(p.locator('.atlas-brief h1')).toContainText('القطعة الشمالية')
  })
  test('map tools keep the key beside the map button', async ({ page: p }) => {
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.flat-tools').click()
    await expect(p.locator('.legend')).toBeVisible()
    expect(
      overlap(
        await p.locator('.flat-tools').boundingBox(),
        await p.locator('.legend').boundingBox(),
      ),
    ).toBe(false)
  })
  test('select and return via a 2D marker', async ({ page: p }) => {
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.map-pin').first().click()
    await expect(p.locator('.atlas-brief')).toBeVisible()
    await p.getByText('Back to chat', { exact: true }).click()
    await expect(p.locator('.atlas-result')).toHaveCount(3)
  })
})
test.describe('round three regressions', () => {
  test.use({ workspace: 'owner', startMap: '2d' })
  test('a saved twin keeps its qualifier in saved rows, bookmarks, compare and history', async ({
    page: p,
  }) => {
    await ask(p, 'Where can I build a 300 m² gym near Joyce?')
    await p.getByText(/Show all \d+ places/).click()
    await p.locator('.atlas-result').filter({ hasText: 'North parcel' }).click()
    const save = p.locator('.atlas-brief button.bookmark')
    await expect(save).toHaveAttribute(
      'aria-label',
      'Save 5301 Joyce St · North parcel',
    )
    await save.click()
    await p.getByText('Back to chat', { exact: true }).click()
    await p.locator('.atlas-menu-toggle').click()
    await p
      .locator('.atlas-menu')
      .getByRole('button', { name: 'Saved' })
      .click()
    // Only one of the pair is saved, yet it is still told apart, and its
    // kind reads in plain words rather than the raw search mode.
    const row = p.locator('dialog .saved-site')
    await expect(row.locator('strong')).toHaveText(
      '5301 Joyce St · North parcel',
    )
    await expect(row).toContainText('Gym · Land')
    await expect(row).not.toContainText('build')
    await p.keyboard.press('Escape')
    await p.locator('.atlas-list-head button').click()
    await p
      .locator('.atlas-options')
      .getByRole('button', { name: 'Compare' })
      .click()
    const names = await p
      .locator('dialog .table-wrap')
      .first()
      .locator('tbody td:first-child')
      .allTextContents()
    const twins = names
      .map((n) => n.replace(/\s+/g, ' ').trim())
      .filter((n) => n.includes('5301 Joyce St'))
    expect(twins.sort()).toEqual([
      '5301 Joyce St · North parcel',
      '5301 Joyce St · South parcel',
    ])
    await p.keyboard.press('Escape')
    await p.locator('.atlas-menu-toggle').click()
    await p
      .locator('.atlas-menu')
      .getByRole('button', { name: 'Chat history' })
      .click()
    await p.getByLabel('Search history').fill('south parcel')
    await expect(p.locator('.history-turn')).toHaveCount(1)
  })
  test('closing a place returns to the same point in the conversation', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1280, height: 720 })
    await ask(p, 'Find a coffee shop to lease')
    await ask(p, 'Only new construction')
    await ask(p, 'Find a coffee shop to lease')
    const feed = p.locator('.atlas-scroll')
    await feed.evaluate((el) => (el.scrollTop = 120))
    await p.locator('.map-pin').nth(1).click()
    await expect(p.locator('.atlas-brief')).toBeVisible()
    await p.getByText('Back to chat', { exact: true }).click()
    await expect.poll(() => feed.evaluate((el) => el.scrollTop)).toBe(120)
    // The expanded list is still expanded when a row is reopened.
    await p.getByText(/Show all \d+ places/).click()
    const last = p.locator('.atlas-result').last()
    await last.scrollIntoViewIfNeeded()
    const top = await feed.evaluate((el) => el.scrollTop)
    await last.click()
    await p.getByText('Back to chat', { exact: true }).click()
    await expect(p.locator('.atlas-result').last()).toBeVisible()
    expect(await feed.evaluate((el) => el.scrollTop)).toBe(top)
    // A new question still starts at its own turn.
    await ask(p, 'Find a coffee shop to lease')
    const question = await p.locator('.question-text').last().boundingBox()
    const box = await feed.boundingBox()
    expect(question.y).toBeLessThan(box.y + box.height / 2)
  })
  test('applying unchanged filters closes the dialog without a new answer', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    let searches = 0
    p.on('request', (r) => {
      if (r.url().includes('/api/search')) searches++
    })
    await p.locator('.atlas-list-head button').click()
    await p
      .locator('.atlas-options')
      .getByRole('button', { name: 'Filters' })
      .click()
    await p
      .locator('dialog')
      .getByRole('button', { name: /Apply|Update/ })
      .click()
    await expect(p.locator('dialog')).toHaveCount(0)
    await expect(p.locator('.question-text')).toHaveCount(1)
    expect(searches).toBe(0)
  })
  test('the chosen role returns after a reload unless a link names one', async ({
    page: p,
  }) => {
    await p.locator('.atlas-menu-toggle').click()
    await p
      .locator('.atlas-menu')
      .getByRole('button', { name: 'GIS analyst' })
      .click()
    await expect(p.locator('.app.lab')).toBeVisible()
    await p.reload()
    await expect(p.locator('.app.lab')).toBeVisible()
    const link = new URL(p.url())
    link.searchParams.set('workspace', 'owner')
    await p.goto(link.href)
    await expect(p.locator('.app.owner')).toBeVisible()
  })
  test('replies show headings, lists and bold without running markup', async ({
    page: p,
  }) => {
    await p.route('**/api/search', async (route) => {
      const payload = route.request().postDataJSON()
      if (!payload.message) return route.continue()
      const response = await route.fetch({
        data: { config: { ...payload.config, business: 'Coffee shop' } },
      })
      await route.fulfill({
        json: {
          ...(await response.json()),
          reply:
            'Three good options.\n\n### What to check\n- Confirm the **unit** is vacant\n- Visit at peak\n\n1. First\n2. Second\n\n<img src=x onerror="window.injected=1">',
        },
      })
    })
    await ask(p, 'Formatted answer')
    const reply = p.locator('.atlas-reply .reply')
    await expect(reply.locator('h4')).toHaveText('What to check')
    await expect(reply.locator('ul li')).toHaveCount(2)
    await expect(reply.locator('ol li')).toHaveCount(2)
    await expect(reply.locator('li strong')).toHaveText('unit')
    await expect(reply).not.toContainText('###')
    await expect(reply.locator('img')).toHaveCount(0)
    await expect(reply).toContainText('<img src=x')
    expect(await p.evaluate(() => window.injected)).toBeUndefined()
    await p.locator('.atlas-menu-toggle').click()
    await p
      .locator('.atlas-menu')
      .getByRole('button', { name: 'Chat history' })
      .click()
    // History keeps one short paragraph per answer.
    const compact = p.locator('.history-turn .reply-compact')
    await expect(compact).toContainText('What to check • Confirm the unit')
    await expect(p.locator('.history-turn h4, .history-turn li')).toHaveCount(0)
  })
  test('the traffic panel clears the map tools button', async ({ page: p }) => {
    await p.setViewportSize({ width: 1280, height: 720 })
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.atlas-list-head button').click()
    await p
      .locator('.atlas-options')
      .getByRole('button', { name: 'Traffic' })
      .click()
    await p.getByRole('button', { name: 'Browse traffic counts' }).click()
    await expect(p.locator('.flow-list button').first()).toBeVisible()
    expect(
      overlap(
        await p.locator('.flat-tools').boundingBox(),
        await p.locator('.flow-panel').boundingBox(),
      ),
    ).toBe(false)
    await expect(p.locator('.flat-tools')).toHaveAccessibleName('Map tools')
  })
  test('pinned summary actions reach the panel edge in Arabic', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1280, height: 720 })
    await toArabic(p)
    const input = p.getByLabel('اسأل Sitewise')
    await input.fill('Where can I build a 300 m² gym near Joyce?')
    await input.press('Enter')
    await expect(p.locator('.pending')).toHaveCount(0)
    await p.locator('.atlas-result').nth(1).click()
    // At every scroll position no line of the summary shows between the
    // pinned actions and the panel edge.
    const leaks = await p.locator('.atlas-scroll').evaluate(async (el) => {
      const found = []
      for (let top = 0; top <= el.scrollHeight; top += 40) {
        el.scrollTop = top
        await new Promise(requestAnimationFrame)
        const edge = el.getBoundingClientRect().bottom
        const bar = el.querySelector('.brief-links').getBoundingClientRect()
        for (const node of el.querySelectorAll('.atlas-brief :is(p, li, h2)')) {
          // A closed disclosure still reports the size of its hidden lines.
          if (node.closest('details:not([open])')) continue
          const r = node.getBoundingClientRect()
          // The part of the line between the actions and the panel edge.
          const shown = Math.min(r.bottom, edge) - Math.max(r.top, bar.bottom)
          if (r.height && shown > 1)
            found.push(top + ': ' + node.textContent.slice(0, 30))
        }
      }
      return found
    })
    expect(leaks).toEqual([])
    await expect(p.locator('.atlas-brief h1')).toContainText(
      /القطعة (الشمالية|الجنوبية)/,
    )
  })
})
test.describe('round three 3D regressions', () => {
  test.use({ startMap: '3d' })
  test('analysts first see the whole shortlist and the pager resumes after a card closes', async ({
    page: p,
  }) => {
    await ask(p, 'Where can I build a 300 m² gym?')
    const pins = p.locator('.city-pin')
    await expect(pins.first()).toHaveAttribute('aria-pressed', 'true')
    await expect(p.locator('.city-info')).toHaveCount(0)
    const scene = await p.locator('.city-canvas').boundingBox()
    await expect
      .poll(async () => {
        const boxes = await pins.evaluateAll((all) =>
          all.map((el) => el.getBoundingClientRect().toJSON()),
        )
        return boxes.every(
          (b) =>
            b.x >= scene.x &&
            b.right <= scene.x + scene.width &&
            b.y >= scene.y &&
            b.bottom <= scene.y + scene.height,
        )
      })
      .toBe(true)
    await p.getByLabel('Next candidate').click()
    await expect(p.locator('.city-step b')).toHaveText('2 / 6')
    await p.keyboard.press('Escape')
    await expect(p.locator('.city-info')).toHaveCount(0)
    await expect(p.locator('.city-step b')).toHaveText('– / 6')
    await p.getByLabel('Next candidate').click()
    await expect(p.locator('.city-step b')).toHaveText('3 / 6')
  })
  test('Escape hides traffic before it leaves 3D', async ({ page: p }) => {
    await ask(p, 'Find a coffee shop to lease')
    await p.getByRole('button', { name: 'Traffic' }).first().click()
    await expect(p.locator('.flow-panel')).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(p.locator('.flow-panel')).toHaveCount(0)
    await expect(p.locator('.city-canvas')).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(p.locator('.city-canvas')).toHaveCount(0)
  })
})
// Ask in whichever language the page is showing.
const askIn = async (p, message) => {
  const input = p.locator('.composer textarea')
  await input.fill(message)
  await input.press('Enter')
  await expect(p.locator('.question-text').last()).toHaveText(message)
  await expect(p.locator('.pending')).toHaveCount(0)
}
test.describe('round four regressions', () => {
  test.use({ workspace: 'owner', startMap: '2d' })
  const gym = 'Where can I build a 300 m² gym?'
  for (const [width, lang] of [
    [390, 'en'],
    [390, 'ar'],
    [1280, 'en'],
  ])
    test(`saved rows stack the name over its details at ${width}px in ${lang}`, async ({
      page: p,
    }) => {
      await p.setViewportSize({ width, height: 760 })
      if (lang === 'ar') await toArabic(p)
      await askIn(p, gym)
      await p.locator('.atlas-result').first().click()
      await p.locator('.atlas-brief button.bookmark').click()
      await p.locator('.brief-tools button').first().click()
      await p.locator('.atlas-menu-toggle').click()
      await p.locator('.atlas-menu button').nth(2).click()
      const row = p.locator('dialog .saved-site .row').first()
      await expect(row).toHaveCSS('display', 'grid')
      const parts = await row.evaluate((el) =>
        [...el.querySelectorAll('.location > *, .score')].map((n) => {
          const r = n.getBoundingClientRect()
          return { tag: n.tagName, top: r.top, bottom: r.bottom, w: r.width }
        }),
      )
      const [name, kind, area, score] = parts
      // Details sit under the name, not in columns beside it, and the name
      // has room for whole words.
      expect(kind.top).toBeGreaterThanOrEqual(name.bottom - 1)
      expect(area.top).toBeGreaterThanOrEqual(kind.bottom - 1)
      expect(name.w).toBeGreaterThan(150)
      expect(score.tag).toBe('SPAN')
      const words = await row.locator('strong').evaluate((el) => {
        // No word is split across lines.
        const range = document.createRange()
        const text = el.querySelector('.site-address')?.firstChild
        if (!text) return []
        const out = []
        for (const m of text.textContent.matchAll(/\S+/g)) {
          range.setStart(text, m.index)
          range.setEnd(text, m.index + m[0].length)
          out.push(range.getClientRects().length)
        }
        return out
      })
      expect(words.every((n) => n === 1)).toBe(true)
    })
  for (const lang of ['en', 'ar'])
    test(`the pinned compare column keeps the qualifier inside its cell in ${lang}`, async ({
      page: p,
    }) => {
      await p.setViewportSize({ width: 390, height: 760 })
      if (lang === 'ar') await toArabic(p)
      await askIn(p, gym)
      await p.locator('.atlas-list-head button').click()
      await p.locator('.atlas-options button').nth(1).click()
      const cells = p.locator('dialog .table-wrap').first().locator('tbody tr')
      await expect(cells.first()).toBeVisible()
      const spills = await cells.evaluateAll((rows) =>
        rows.flatMap((tr) => {
          const cell = tr.cells[0].getBoundingClientRect()
          return [...tr.cells[0].querySelectorAll('.site-address, .site-twin')]
            .map((n) => n.getBoundingClientRect())
            .filter(
              (r) => r.left < cell.left - 0.5 || r.right > cell.right + 0.5,
            )
            .map(() => tr.cells[0].textContent)
        }),
      )
      expect(spills).toEqual([])
      const twin = p.locator('dialog tbody .site-twin').first()
      await expect(twin).toHaveCSS('display', 'block')
    })
  test('focus returns to the opener after dialogs and the menu close', async ({
    page: p,
  }) => {
    await ask(p, gym)
    const toggle = p.locator('.atlas-menu-toggle')
    await toggle.focus()
    await p.keyboard.press('Enter')
    await p.keyboard.press('Tab')
    await p.keyboard.press('Escape')
    await expect(p.locator('.atlas-menu')).toHaveCount(0)
    await expect(toggle).toBeFocused()
    // The menu item is gone once its dialog opens, so focus goes to the
    // control that opens the menu again.
    await p.keyboard.press('Enter')
    await p.locator('.atlas-menu button', { hasText: 'Saved' }).focus()
    await p.keyboard.press('Enter')
    await expect(p.locator('dialog[open]')).toHaveCount(1)
    await p.keyboard.press('Escape')
    await expect(p.locator('dialog')).toHaveCount(0)
    await expect(toggle).toBeFocused()
    // A dialog closed with its own button returns to the button that opened it.
    await p.locator('.atlas-list-head button').click()
    const filters = p.locator('.atlas-options button').first()
    await filters.click()
    await p.locator('dialog .modal-head button').click()
    await expect(filters).toBeFocused()
  })
  test('a place opened from the keyboard takes focus and returns it to its row', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1280, height: 640 })
    await ask(p, 'Find a coffee shop to lease')
    await ask(p, gym)
    const feed = p.locator('.atlas-scroll')
    await feed.evaluate((el) => (el.scrollTop = Math.max(0, el.scrollTop - 40)))
    const row = p.locator('.atlas-result').nth(1)
    const id = await row.getAttribute('data-site-id')
    await row.focus()
    const top = await feed.evaluate((el) => el.scrollTop)
    await p.keyboard.press('Enter')
    await expect(p.locator('.atlas-brief h1')).toBeFocused()
    await p.keyboard.press('Escape')
    await expect(p.locator(`.atlas-result[data-site-id="${id}"]`)).toBeFocused()
    expect(
      await p.locator('.atlas-scroll').evaluate((el) => el.scrollTop),
    ).toBe(top)
    // A pointer click leaves focus where it was.
    await p.locator('.atlas-result').first().click()
    await expect(p.locator('.atlas-brief h1')).not.toBeFocused()
  })
  test('the featured place keeps its number and qualifier on a narrow screen', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 320, height: 640 })
    await toArabic(p)
    const input = p.getByLabel('اسأل Sitewise')
    await input.fill('Where can I build a 300 m² gym near Joyce?')
    await input.press('Enter')
    await expect(p.locator('.pending')).toHaveCount(0)
    await p.locator('.atlas-menu-toggle').click()
    await p.locator('.atlas-menu button').nth(1).click()
    const featured = p.locator('dialog .top-site')
    await expect(featured).toContainText('5301 Joyce St')
    await expect(featured).toContainText(/القطعة (الشمالية|الجنوبية)/)
    const clipped = await featured
      .locator('span')
      .first()
      .evaluate(
        (el) =>
          el.scrollWidth > el.clientWidth + 1 ||
          getComputedStyle(el).textOverflow === 'ellipsis',
      )
    expect(clipped).toBe(false)
  })
  test('a place summary key lists only what the summary draws', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1280, height: 720 })
    await ask(p, gym)
    await p.locator('.atlas-result').first().click()
    await p.locator('.flat-tools').click()
    await expect(p.locator('.summary-key')).toContainText('Selected site')
    await expect(p.locator('.summary-key')).toContainText('Site land')
    await expect(p.locator('.context-key')).toHaveCount(0)
    await p.locator('.flat-tools').click()
    await p.locator('.brief-links button').last().click()
    await expect(p.locator('.context-key')).toBeVisible()
    await expect(p.locator('.summary-key')).toHaveCount(0)
  })
  test('a short screen keeps a one-line composer that opens while typing', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 844, height: 390 })
    await ask(p, gym)
    await p.locator('.atlas-result').first().focus()
    const composer = p.locator('.composer')
    const field = p.getByLabel('Ask Sitewise')
    // At rest the field closes to one whole line, at 15 px and at the 16 px
    // phone size. Measure once its height transition has finished.
    for (const size of [
      { width: 667, height: 375 },
      { width: 844, height: 390 },
    ]) {
      await p.setViewportSize(size)
      await expect
        .poll(() => field.evaluate((el) => el.getAnimations().length))
        .toBe(0)
      expect((await composer.boundingBox()).height).toBeLessThan(60)
      expect(
        await field.evaluate((el) => {
          const style = getComputedStyle(el)
          const room =
            el.clientHeight -
            parseFloat(style.paddingTop) -
            parseFloat(style.paddingBottom)
          return room >= parseFloat(style.lineHeight)
        }),
      ).toBe(true)
    }
    await field.focus()
    await expect
      .poll(async () => (await field.boundingBox()).height)
      .toBeGreaterThan(40)
    await p.locator('input[type=file]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Buffer 200 m'),
    })
    // The disclosure stays complete and in view.
    const note = p.locator('.attachment-tray > small')
    await expect(note).toHaveText(
      'Sent to OpenAI with this message. History saves filenames only.',
    )
    await expect(note).toBeInViewport({ ratio: 1 })
    const feed = await p.locator('.atlas-scroll').boundingBox()
    expect(feed.height).toBeGreaterThan(110)
  })
  test('pins of a fitted shortlist stay clear of the map controls', async ({
    page: p,
  }) => {
    for (const size of [
      { width: 844, height: 390 },
      { width: 1280, height: 720 },
    ]) {
      await p.setViewportSize(size)
      await ask(p, 'Find a coffee shop to lease')
      const hits = await p.evaluate(() => {
        const section = document.querySelector('.map')
        const controls = [
          ...section.querySelectorAll(
            '.float:not(.dropdown), .map-controls button',
          ),
        ]
          .filter((el) => el.getClientRects().length)
          .map((el) => el.getBoundingClientRect())
        return [...section.querySelectorAll('.map-pin span')]
          .map((el) => el.getBoundingClientRect())
          .filter((pin) =>
            controls.some(
              (c) =>
                pin.left < c.right &&
                c.left < pin.right &&
                pin.top < c.bottom &&
                c.top < pin.bottom,
            ),
          ).length
      })
      expect(hits).toBe(0)
    }
  })
  test('map search moves through results with arrow keys and leaves with one Tab', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    const field = p.getByRole('combobox')
    await field.fill('Main')
    await expect(p.locator('#map-hits [role=option]').nth(2)).toBeVisible()
    await field.press('ArrowDown')
    await expect(field).toHaveAttribute('aria-activedescendant', 'hit-1')
    await expect(p.locator('#hit-1')).toHaveAttribute('aria-selected', 'true')
    const options = await p.locator('#map-hits [role=option]').count()
    expect(options).toBeGreaterThan(2)
    expect(
      await p
        .locator('#map-hits [role=option]')
        .evaluateAll((all) => all.filter((b) => b.tabIndex >= 0).length),
    ).toBe(0)
    await expect(p.locator('.map-hits')).toHaveAttribute('tabindex', '-1')
    // Clear, then one more Tab leaves the search and closes the list.
    await field.press('Tab')
    await expect(p.getByLabel('Clear map search')).toBeFocused()
    await p.keyboard.press('Tab')
    expect(
      await p.evaluate(() =>
        document.querySelector('.search-wrap').contains(document.activeElement),
      ),
    ).toBe(false)
    await expect(p.locator('.map-hits')).toHaveCount(0)
  })
  test('keyboard focus shows a solid ring on pins and the map', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.atlas-menu-toggle').focus()
    await p.keyboard.press('Tab')
    const pin = p.locator('.map-pin').first()
    await pin.focus()
    await p.keyboard.press('Shift+Tab')
    await p.keyboard.press('Tab')
    await expect(pin.locator('span')).toHaveCSS('outline-style', 'solid')
    await expect(pin.locator('span')).toHaveCSS('outline-width', '3px')
  })
  test('units stay with their numbers', async ({ page: p }) => {
    await ask(p, gym)
    await p.locator('.atlas-result').first().click()
    const text = await p.locator('.atlas-brief').textContent()
    expect(text).toMatch(/\d\u00a0m\b/)
    expect(text).not.toMatch(/\d m\b/)
  })
})
test.describe('round four analyst regressions', () => {
  test.use({ workspace: 'analyst', startMap: '2d' })
  test('answer-only follow-ups do not repeat the shortlist link, history does', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    await p.route('**/api/search', async (route) => {
      const payload = route.request().postDataJSON()
      if (payload.message !== 'Is it good?') return route.fallback()
      await route.fulfill({
        json: {
          reply: 'It is a reasonable pick.',
          draft: payload.config,
          trace: [],
        },
      })
    })
    await ask(p, 'Is it good?')
    const turns = p.locator('.turn')
    await expect(turns).toHaveCount(2)
    await expect(turns.nth(0).locator('.view-sites')).toHaveCount(1)
    await expect(turns.nth(1).locator('.turn-actions')).toHaveCount(0)
    await p.locator('.atlas-menu-toggle').click()
    await p
      .locator('.atlas-menu')
      .getByRole('button', { name: 'Chat history' })
      .click()
    await expect(p.locator('dialog .view-sites')).toHaveCount(2)
  })
})
test.describe('round four 3D regressions', () => {
  test.use({ workspace: 'owner', startMap: '3d' })
  for (const lang of ['en', 'ar'])
    test(`phone 3D zoom stays clear of the card and Assistant in ${lang}`, async ({
      page: p,
    }) => {
      await p.setViewportSize({ width: 390, height: 664 })
      if (lang === 'ar') await toArabic(p)
      const input = p.getByLabel(
        lang === 'ar' ? 'اسأل Sitewise' : 'Ask Sitewise',
      )
      await input.fill('Find a coffee shop to lease')
      await input.press('Enter')
      await expect(p.locator('.pending')).toHaveCount(0)
      await p.locator('.mobile-switch').click()
      await p.locator('.city-pin').first().click()
      await expect(p.locator('.city-info')).toBeVisible()
      const zoom = await p
        .locator('.maplibregl-ctrl-group')
        .first()
        .boundingBox()
      for (const other of ['.city-info', '.mobile-switch'])
        expect(overlap(zoom, await p.locator(other).boundingBox()), other).toBe(
          false,
        )
      const heights = await p
        .locator('.city-info :is(.street-action, .ask-place)')
        .evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height))
      expect(heights.length).toBeGreaterThan(1)
      for (const h of heights) expect(h).toBeGreaterThanOrEqual(40)
    })
})
// Visual horizontal centre of the first occurrence of each text inside an
// element, measured on its text nodes.
const textX = (locator, needles) =>
  locator.evaluate((el, needles) => {
    const at = (needle) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let n; (n = walker.nextNode());) {
        const i = n.data.indexOf(needle)
        if (i < 0) continue
        const range = document.createRange()
        range.setStart(n, i)
        range.setEnd(n, i + needle.length)
        const box = range.getBoundingClientRect()
        return box.left + box.width / 2
      }
      return null
    }
    return needles.map(at)
  }, needles)
// In Arabic the address reads first, so it sits to the right of its qualifier.
const addressFirst = async (locator) => {
  const [address, qualifier] = await textX(locator, ['5301', 'القطعة'])
  expect(address, 'address').not.toBeNull()
  expect(qualifier, 'qualifier').not.toBeNull()
  expect(address).toBeGreaterThan(qualifier)
}
test.describe('round five regressions', () => {
  test.use({ workspace: 'owner', startMap: '2d' })
  const gym = 'Where can I build a 300 m² gym?'
  test('Arabic place chips keep the address order of result rows', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1280, height: 720 })
    await ask(p, 'Where can I build a 300 m² gym near Joyce?')
    await p.getByText(/Show all \d+ places/).click()
    await toArabic(p)
    const row = p
      .locator('.atlas-result')
      .filter({ hasText: 'القطعة الشمالية' })
    await addressFirst(row.locator('strong'))
    await row.click()
    await expect(p.locator('.atlas-brief h1')).toContainText('القطعة الشمالية')
    // An English question keeps a left-to-right bubble, but its place chip
    // still reads in Arabic order.
    await askIn(p, 'Is this a good choice?')
    await expect(p.locator('.question').last()).toHaveCSS('direction', 'ltr')
    const chip = p.locator('.asked-place bdi').last()
    await expect(chip).toHaveAttribute('dir', 'rtl')
    await expect(chip).toContainText('القطعة الشمالية')
    await addressFirst(chip)
    await p.locator('.atlas-menu-toggle').click()
    await p.locator('.atlas-menu button').filter({ hasText: 'سجل' }).click()
    const history = p.locator('dialog .asked-place bdi')
    await expect(history.first()).toBeVisible()
    for (const chip of await history.all()) await addressFirst(chip)
    await p.keyboard.press('Escape')
    // The same chip follows a switch back to English.
    await p.getByRole('button', { name: 'English', exact: true }).click()
    await expect(p.locator('.asked-place bdi').first()).toHaveText(
      '5301 Joyce St · North parcel',
    )
    await expect(p.locator('.asked-place bdi').first()).toHaveAttribute(
      'dir',
      'ltr',
    )
  })
  test('a plain restore is hidden while its map is already showing', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    await ask(p, gym)
    const turns = p.locator('.atlas-turn')
    // The coffee search shows a different map, so it can still be restored.
    await expect(turns.first().locator('.atlas-links button')).toBeVisible()
    await ask(p, 'Is it a good area?')
    // The gym search has the same shortlist and layers as the follow-up.
    await expect(turns.nth(1).locator('.atlas-links')).toHaveCount(0)
    await turns.first().locator('.atlas-links button').first().click()
    await expect(p.locator('.atlas-result').first()).toContainText(
      /Mainland|St|Ave|Dr/,
    )
  })
  test('short bold Latin names stay on one line in Arabic replies', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 320, height: 640 })
    await toArabic(p)
    await askIn(p, 'بدي كوفي للإيجار')
    const name = p.locator('.atlas-reply strong bdi').first()
    await expect(name).toHaveText('1130 Mainland St')
    await expect(name).toHaveCSS('white-space', 'nowrap')
  })
  test('a qualifier on its own line drops the leading separator', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 320, height: 640 })
    await toArabic(p)
    await askIn(p, 'Where can I build a 300 m² gym near Joyce?')
    await p
      .locator('.atlas-result')
      // “South parcel” fits on one line at desktop width. “North parcel”
      // is slightly wider and wraps there too.
      .filter({ hasText: 'القطعة الجنوبية' })
      .first()
      .click()
    const twin = p.locator('.atlas-brief h1 .site-twin')
    await expect(twin).toHaveClass(/wrapped/)
    await expect(twin.locator('.site-sep')).toBeHidden()
    await p.setViewportSize({ width: 1280, height: 720 })
    await p.getByRole('button', { name: 'English', exact: true }).click()
    await expect(twin).not.toHaveClass(/wrapped/)
    await expect(twin.locator('.site-sep')).toBeVisible()
  })
  test('a keyboard-opened heading shows a light focus mark', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1280, height: 720 })
    await ask(p, gym)
    await p.locator('.atlas-result').first().focus()
    await p.keyboard.press('Enter')
    const heading = p.locator('.atlas-brief h1')
    await expect(heading).toBeFocused()
    await expect(heading).toHaveCSS('outline-style', 'none')
    expect(
      await heading.evaluate((h) => getComputedStyle(h).boxShadow),
    ).not.toBe('none')
  })
  test('attachment names keep their space on a small phone', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 320, height: 640 })
    await p.locator('.composer input[type=file]').setInputFiles([
      {
        name: 'workflow-notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Buffer the sites by 500 m.'),
      },
      {
        name: 'model-steps.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Clip to zoning.'),
      },
    ])
    const chips = p.locator('.attachment')
    await expect(chips).toHaveCount(2)
    await expect(chips.first().locator('small')).toBeHidden()
    const [a, b] = await chips.evaluateAll((all) =>
      all.map((c) => c.getBoundingClientRect().toJSON()),
    )
    expect(b.top).toBeGreaterThanOrEqual(a.bottom - 1)
    await expect(chips.first().locator('bdi')).toHaveJSProperty(
      'scrollWidth',
      await chips
        .first()
        .locator('bdi')
        .evaluate((e) => e.clientWidth),
    )
  })
})
test.describe('round five Street View', () => {
  test.use({ workspace: 'analyst', startMap: '2d' })
  const open = async (p) => {
    await ask(p, 'Broadway coffee comparison')
    await p.getByLabel('Select a street for Street View').click()
    await p.locator('.aim-tools select').selectOption('0')
    await expect(p.locator('.street-card')).toBeVisible()
  }
  const fill = (l) => l.evaluate((e) => getComputedStyle(e).backgroundColor)
  test('the analyst composer chip keeps the Arabic address order', async ({
    page: p,
  }) => {
    await ask(p, 'Where can I build a 300 m² gym near Joyce?')
    await toArabic(p)
    const site = p.locator('.site').filter({ hasText: 'القطعة الشمالية' })
    await site.click()
    await p.getByText('اسأل عن هذا المكان').first().click()
    const chip = p.locator('.ask-context bdi')
    await expect(chip).toHaveAttribute('dir', 'rtl')
    await addressFirst(chip)
  })
  test('one filled action, quiet camera presets and a tidy street name', async ({
    page: p,
  }) => {
    await open(p)
    const card = p.locator('.street-card')
    await expect(card.locator('.primary')).toHaveCount(1)
    await expect(card.locator('.primary')).toContainText('Google Street View')
    const recenter = card.getByRole('button', { name: 'Recenter on site' })
    const along = card.getByRole('button', { name: 'Along street' })
    expect(await fill(recenter)).toBe(await fill(along))
    expect(await fill(recenter)).not.toBe(await fill(card.locator('.primary')))
    // The camera presets share one row and the reverse control is labelled.
    const camera = card.getByRole('group', { name: 'Camera direction' })
    const tops = await camera
      .locator('.camera-modes button')
      .evaluateAll((all) => all.map((b) => Math.round(b.offsetTop)))
    expect(new Set(tops).size).toBe(1)
    await expect(
      camera.getByRole('button', { name: 'Reverse direction' }),
    ).toHaveText('Reverse direction')
    const subtitle = card.locator('.street-title small')
    await expect(subtitle).toBeVisible()
    expect(await subtitle.textContent()).not.toMatch(/[A-Z]{4,}/)
  })
  test('with inline panoramas the turn arrows keep their sides in Arabic', async ({
    page: p,
  }) => {
    await p.route('**/api/meta', async (route) => {
      const meta = await (await route.fetch()).json()
      await route.fulfill({
        json: { ...meta, openai: true, mapsEmbedKey: 'test-key' },
      })
    })
    await p.route(/google\.com\/maps\/embed/, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<body></body>' }),
    )
    await p.reload()
    await toArabic(p)
    const input = p.getByLabel('اسأل Sitewise')
    await input.fill('Broadway coffee comparison')
    await input.press('Enter')
    await expect(p.locator('.pending')).toHaveCount(0)
    await p.getByLabel('اختر شارعًا لعرض Street View').click()
    await p.getByLabel('ابحث عن شارع أو جزء منه').fill('3200 E Broadway')
    await p
      .getByRole('button', { name: '3200 E Broadway', exact: true })
      .click()
    const card = p.locator('.street-card')
    await expect(card.locator('.primary')).toHaveCount(1)
    await expect(card.locator('.primary')).toHaveText(/360/)
    await card.locator('.primary').click()
    await expect(card.locator('iframe')).toBeVisible()
    await expect(card.locator('.primary')).toHaveCount(0)
    await expect(card.locator('.open-maps')).toBeVisible()
    const left = await card.getByLabel('استدر يسارًا 15 درجة').boundingBox()
    const reverse = await card.getByLabel('اعكس الاتجاه').boundingBox()
    const right = await card.getByLabel('استدر يمينًا 15 درجة').boundingBox()
    expect(left.x).toBeLessThan(reverse.x)
    expect(reverse.x).toBeLessThan(right.x)
  })
})
test.describe('round five touch targets', () => {
  test.use({
    workspace: 'owner',
    startMap: '2d',
    hasTouch: true,
    isMobile: true,
  })
  test('compact close and step buttons get a 44 px tap area', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 390, height: 844 })
    expect(
      await p.evaluate(() => matchMedia('(pointer: coarse)').matches),
    ).toBe(true)
    await ask(p, 'Find a coffee shop to lease')
    await p.locator('.mobile-switch').click()
    await p.locator('.map-pin').first().click()
    const close = p.getByLabel('Close site preview')
    await expect(close).toBeVisible()
    const area = await close.evaluate((b) => {
      const s = getComputedStyle(b, '::after')
      return [parseFloat(s.width), parseFloat(s.height)]
    })
    expect(area[0]).toBeGreaterThanOrEqual(44)
    expect(area[1]).toBeGreaterThanOrEqual(44)
    // A tap just beside the drawn button still closes the preview.
    const box = await close.boundingBox()
    await p.touchscreen.tap(box.x - 4, box.y + box.height / 2)
    await expect(close).toHaveCount(0)
  })
})

test.describe('premises evidence, ordering and areas', () => {
  test.use({ workspace: 'analyst', startMap: '2d' })
  test('requirements-first ordering and zoning confidence can be changed in both languages', async ({
    page: p,
  }) => {
    await ask(p, 'Where can I build a 300 m² gym?')
    const first = p.locator('.site').first()
    await expect(first).toContainText('5301 Joyce St')
    await expect(first).toContainText('Reviewed schedule: conditional use')
    const order = p.locator('.fit-order')
    await expect(order).toContainText(
      'Sites that meet your requirements come first',
    )
    const zoning = p.locator('.fit-zoning')
    await expect(zoning).toContainText('Zoning confidence is 25% of the score')
    await expect(zoning).toContainText('not an approval')
    await order.getByRole('button', { name: 'Order by score only' }).click()
    await expect(order).toContainText('Ordered by score only')
    await expect(first).toContainText('Unconfirmed needs')
    await zoning
      .getByRole('button', { name: 'Leave zoning out of the score' })
      .click()
    await expect(p.locator('.fit-zoning')).toHaveCount(0)
    await toArabic(p)
    await expect(order).toContainText('الشروط المؤكدة أولًا')
    await order.getByRole('button').click()
    await expect(first).toContainText('5301 Joyce St')
    expect(await p.evaluate(() => document.body.innerText)).not.toContain('{n}')
  })

  test('potentially vacant land keeps parcels only and never claims bare land', async ({
    page: p,
  }) => {
    await ask(p, 'Vacant land for a coffee shop')
    await expect(p.locator('.site').first()).toContainText('Parcel')
    await expect(p.locator('.site', { hasText: 'Storefront' })).toHaveCount(0)
    await p.getByRole('button', { name: 'Filters' }).click()
    const dialog = p.getByRole('dialog')
    await expect(
      dialog.getByRole('combobox', { name: 'Potentially vacant land' }),
    ).toHaveValue('require')
    await expect(dialog.getByLabel('Units under construction')).toHaveCount(0)
    await expect(
      dialog.getByRole('combobox', { name: 'Street-facing' }),
    ).toBeVisible()
    await expect(dialog).toContainText('never confirmed bare land')
    await p.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await toArabic(p)
    await p.getByRole('button', { name: /الفلاتر/ }).click()
    await expect(
      dialog.getByRole('combobox', { name: 'أرض قد تكون فارغة' }),
    ).toHaveValue('require')
    await p.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await p.locator('.site').first().click()
    await expect(
      p.getByText('أرض قد تكون فارغة، غير مؤكدة').first(),
    ).toBeVisible()
  })

  test('lease filters leave incoming businesses out by default', async ({
    page: p,
  }) => {
    await ask(p, 'Find a coffee shop to lease')
    await p.getByRole('button', { name: 'Filters' }).click()
    const dialog = p.getByRole('dialog')
    await expect(
      dialog.getByLabel('Units with an incoming business'),
    ).toHaveValue('exclude')
    await expect(dialog.getByLabel('Potentially vacant land')).toHaveCount(0)
  })

  test('opportunity areas stay inside the requested area and draw as grid squares', async ({
    page: p,
  }) => {
    await ask(p, 'Lease a coffee shop in Kitsilano')
    const areas = p.getByText(/opportunity areas outlined/)
    await expect(areas).toBeVisible()
    await areas.click()
    const list = areas.locator('xpath=ancestor::details[1]')
    await expect(list).toContainText('Kitsilano')
    await expect(list).not.toContainText('Downtown')
    // Each area is the server's 250 m grid square, dashed, not a pin.
    await expect(p.locator('.map .canvas')).toHaveAttribute(
      'data-areas',
      /^[1-9]/,
    )
    await toArabic(p)
    await expect(p.getByText(/منطقة|مناطق/).first()).toBeVisible()
  })

  test('candidate parcels on the map include the expanded parcels', async ({
    page: p,
  }) => {
    await ask(p, 'Where can I build a 300 m² gym?')
    await expect(p.locator('.site').first()).toContainText('5301 Joyce St')
    const extra = p.waitForResponse((r) =>
      r.url().endsWith('/data/lots-extra.json'),
    )
    const reviewed = p.waitForResponse((r) =>
      r.url().endsWith('/data/lots.json'),
    )
    await p.locator('.layer-button').click()
    const input = p.getByRole('searchbox', { name: 'Search layers' })
    await input.fill('candidate parcels')
    await p.getByText('Candidate parcels', { exact: true }).first().click()
    expect((await extra).ok()).toBe(true)
    expect((await reviewed).ok()).toBe(true)
    const layer = p.getByRole('button', {
      name: 'Hide Candidate parcels',
      exact: true,
    })
    await expect(layer).not.toContainText('…')
    await expect(layer).not.toContainText('Unavailable')
  })
})

test('the expanded QGIS package downloads from the project guide route', async ({
  request,
}) => {
  const res = await request.get(url + '/gis/Candidates.gpkg')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toContain('application/geopackage')
  expect((await res.body()).subarray(0, 15).toString()).toBe('SQLite format 3')
})
