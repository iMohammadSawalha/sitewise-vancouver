import { flowSchema, flowSummary } from './traffic.js'
import { canonical } from './placeIndex.js'
import { placeQueries, explore, bufferParks } from './places.js'
import { z } from 'zod'
import { layers, bufferLayers, defaultView, changeView } from '../shared/map.js'
import { areas, schema, sites, stores } from './analysis.js'
import { shopIds } from './catchments.js'
import { nearbyBuildings, nearbyServices } from './nearby.js'

const layerIds = Object.keys(layers)
const names = z.array(z.enum(layerIds)).max(layerIds.length)
const within = z.array(z.enum(bufferLayers)).max(bufferLayers.length)
const target = z.union([
  z.enum(['results', 'city', ...areas]),
  z.number().int().min(1).max(30),
])
export const viewSchema = z.object({
  layers: names,
  within,
  target,
  places: placeQueries.optional(),
  flow: flowSchema.optional(),
  autoCompetitors: z.boolean().optional(),
  allBuffers: z.boolean().optional(),
})
const ids = z.array(z.string().max(40)).max(30)
export const viewInputs = {
  flow: flowSchema
    .optional()
    .describe(
      'Enable or adjust measured traffic heatmap. Filter by street or intersection. Empty street clears. limit 0 shows all. Scope buffer uses active sites. No ranking change.',
    ),
  places: placeQueries
    .optional()
    .describe(
      'Specific selections, each independently ranked. Replaces previous selections. Include previous ones to keep them. [] clears.',
    ),
  business: schema.business.nullable().optional(),
  show: names
    .optional()
    .describe('Enable overlays. For point layers this shows the whole city.'),
  hide: names.optional().describe('Remove these overlays.'),
  within: within
    .optional()
    .describe(
      'Show ONLY these layers inside the active buffer(s). Automatically enables the listed layers. Stations omit rail lines here.',
    ),
  replace: z
    .boolean()
    .optional()
    .describe(
      'Start with an empty overlay list before applying changes. Use for "only" or clearing layers.',
    ),
  target: target
    .optional()
    .describe(
      'Frame city, a neighbourhood, all results or one candidate by 1-based rank. A rank also scopes nearby overlays to that site.',
    ),
  current: viewSchema.default(defaultView),
  ids: ids.default([]),
  radius: schema.radius.default(500),
}

const byId = new Map(sites.map((s) => [s.id, s]))
function resolveSites(ids) {
  return ids.map((id) => {
    const site = byId.get(id)
    if (!site) throw Error('Unknown site ID')
    return site
  })
}

export const featureInputs = z.object({
  ids: ids.min(1),
  radius: schema.radius,
  requested: z
    .array(z.enum([...bufferLayers, 'buildings']))
    .min(1)
    .max(bufferLayers.length + 1),
})

// Join each candidate to matching features, deduplicating overlaps by source ID.
export function mapFeatures({ ids, radius, requested }) {
  const selected = resolveSites(ids)
  const result = {}
  for (const key of new Set(requested)) {
    if (key === 'parks') {
      result.parks = bufferParks(selected, radius)
      continue
    }
    const hits = new Map()
    for (const site of selected) {
      if (key === 'businesses') {
        for (const id of shopIds(site, radius)) hits.set(id, stores.get(id))
      } else if (key === 'buildings') {
        for (const b of nearbyBuildings(site.id))
          hits.set(b.id, {
            type: 'Feature',
            geometry: b.geometry,
            properties: {
              building: '2015 footprint ' + b.id,
              area: b.sqm + ' m²',
            },
          })
      } else {
        for (const [i, feature] of nearbyServices(site.id, radius, key))
          hits.set(i, feature)
      }
    }
    result[key] = [...hits.values()]
  }
  return result
}

export const exploreSchema = z.object({
  view: viewSchema,
  ids,
  radius: schema.radius,
  business: schema.business.nullable().optional(),
})
export function exploreMap({ view, ids, radius, business }) {
  return explore(view, resolveSites(ids), radius, business, true)
}

export function setMapView({ current, ids, radius, business, ...change }) {
  if (change.places)
    change.places = change.places.map((q) => ({
      ...q,
      kind: canonical(q.kind),
    }))
  const view = changeView(current, change)
  if (typeof view.target === 'number' && view.target > ids.length)
    return {
      error:
        'That rank is outside the displayed shortlist. Choose a displayed rank.',
    }
  const selected =
    typeof view.target === 'number' ? [ids[view.target - 1]] : ids
  const requested = [...view.within]
  if (view.layers.includes('buildings')) requested.push('buildings')
  if (
    !selected.length &&
    (requested.length || view.layers.includes('competitors'))
  )
    return {
      error:
        'These overlays need ranked sites first. City layers work without a business.',
    }
  const flow = view.flow ? flowSummary(view, resolveSites(ids), radius) : null
  if (flow?.error) return flow
  const data = mapFeatures({ ids: selected, radius, requested })
  const selections = explore(view, resolveSites(ids), radius, business).map(
    ({ items, ...summary }) => ({
      ...summary,
      displayed: items.length,
      examples: items.slice(0, 10),
    }),
  )
  return {
    view,
    ...(flow && { flow }),
    ...(selections.length && { selections }),
    ...(!selected.length &&
      view.layers.includes('radius') && {
        note: 'Analysis circles appear once sites are ranked.',
      }),
    scopedCounts: Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, v.length]),
    ),
    ...(view.within.length && { radius }),
    ...(requested.includes('buildings') && {
      footprints:
        'Historical 2015 outlines within 200 m of the selected sites.',
    }),
  }
}
