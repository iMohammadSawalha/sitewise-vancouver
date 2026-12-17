// Read-only questions must not replace the current map or change the search draft.
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import {
  sites,
  areas,
  schema,
  profileFor,
  stores,
  score,
  analyze,
} from './analysis.js'
import { countMeasure } from './criteria.js'
import { sitePoint } from './catchments.js'
import { categories, normalize } from './placeIndex.js'
import { explore, placeCatalog } from './places.js'
import { rankingSchema } from './search.js'
import { layers } from '../shared/map.js'

const footprintsByArea = JSON.parse(
  readFileSync(new URL('../data/footprint-counts.json', import.meta.url)),
)
const id = z.string().max(40)
const ids = z.array(id).min(1).max(30)
const text = z.string().trim().min(1).max(100)
const byId = new Map(sites.map((s) => [s.id, s]))
const lookup = (key) => {
  const site = byId.get(key)
  if (!site) throw Error('Unknown site ID')
  return site
}
const options = {
  limit: z.number().int().min(1).max(100).default(12),
  offset: z.number().int().nonnegative().default(0),
}
const page = (rows, { limit, offset }) => ({
  total: rows.length,
  items: rows.slice(offset, offset + limit),
  hasMore: offset + limit < rows.length,
})
export const researchTools = {
  search_layers: [
    'Search layer names, place types and distance targets by keyword. Returns usable map keys and counts.',
    { query: text, ...options },
    (args) => {
      const terms = normalize(args.query).split('_')
      const rows = [
        ...Object.entries(layers).map(([key, [label]]) => ({ key, label })),
        ...[...categories]
          .filter(([kind]) => kind !== 'park')
          .map(([kind, group]) => ({
            key: 'poi:' + kind,
            label: kind.replaceAll('_', ' '),
            count: group.length,
          })),
      ]
      return page(
        rows.filter(({ key, label }) =>
          terms.every((t) => normalize(key + ' ' + label).includes(t)),
        ),
        args,
      )
    },
  ],
  find_features: [
    'Look up named places, storefronts and candidate addresses. Optional category or neighbourhood. Returns coordinates and IDs, no map change.',
    {
      query: text,
      kind: text.optional(),
      area: z.enum(areas).optional(),
      ...options,
    },
    (args) => {
      const q = normalize(args.query)
      const rows =
        !args.kind || args.kind === 'site'
          ? sites
              .filter(
                (s) =>
                  (!args.area || args.area === s.area) &&
                  normalize(s.address + ' ' + s.id).includes(q),
              )
              .map(({ id, address, area, mode, zone, lat, lon }) => ({
                id,
                address,
                area,
                mode,
                zone,
                lat,
                lon,
              }))
          : []
      if (args.kind === 'site') return page(rows, args)
      const [g] = explore(
        {
          target: args.area ?? 'city',
          places: [
            {
              kind: args.kind ?? 'any',
              name: args.query,
              sort: 'all',
              range: 'city',
              offset: Math.max(0, args.offset - rows.length),
              limit: args.limit,
            },
          ],
        },
        [],
        500,
        null,
      )
      return {
        total: rows.length + g.matched,
        items: [...rows.slice(args.offset), ...g.items].slice(0, args.limit),
        ...(g.note && { note: g.note }),
      }
    },
  ],
  count_features: [
    'Count each mapped category within a separate radius for each site. Independent counts, overlap between buffers allowed.',
    {
      ids,
      business: schema.business,
      radius: schema.radius.default(500),
      features: z
        .array(
          z.object({
            kind: text,
            name: text.optional(),
            radius: schema.radius.optional(),
          }),
        )
        .min(1)
        .max(24),
    },
    ({ ids, business, radius, features }) => {
      const b = profileFor(business)
      const counters = features.map((f) =>
        countMeasure(f, radius, stores, b, ids.map(lookup)),
      )
      return ids.map((id) => ({
        id,
        counts: features.map((f, i) => ({
          ...f,
          radius: f.radius ?? radius,
          count: counters[i](lookup(id)),
        })),
      }))
    },
  ],
  compare_buffers: [
    'Compare population, active stores, possible rivals and available survey counts at several radii without changing the active buffer.',
    {
      ids,
      business: schema.business,
      radii: z.array(schema.radius).min(1).max(12),
      trafficMode: schema.trafficMode.default('Pedestrians'),
      trafficPeriod: schema.trafficPeriod.default('Morning'),
    },
    ({ ids, business, radii, ...settings }) => {
      const b = profileFor(business)
      return ids.map((id) => ({
        id,
        buffers: radii.map((radius) => {
          const { people, shops, competition, flow } = score(lookup(id), b, {
            ...settings,
            radius,
          })
          return {
            radius,
            people,
            shops,
            competition,
            traffic: flow?.value ?? null,
          }
        }),
      }))
    },
  ],
  measure_sites: [
    'Measure straight-line distances in metres between shortlisted candidate points using EPSG:26910.',
    { ids: ids.min(2) },
    ({ ids }) =>
      ids.flatMap((id, i) => {
        const [x, y] = sitePoint(lookup(id).id)
        return ids.slice(i + 1).map((to) => {
          const [a, b] = sitePoint(lookup(to).id)
          return { from: id, to, metres: Math.round(Math.hypot(x - a, y - b)) }
        })
      }),
  ],
  summarize_areas: [
    'Compare neighbourhoods by available study parcels, surveyed empty storefronts and counts of mapped place categories. Counts use representative points.',
    {
      areas: z.array(z.enum(areas)).optional(),
      kinds: z.array(text).max(10).default([]),
    },
    (args) =>
      (args.areas ?? areas).map((area) => {
        const candidates = sites.filter((s) => s.area === area)
        const parcels = candidates.filter((s) => s.mode === 'build').length
        const groups = explore(
          {
            target: area,
            places: args.kinds
              .filter((kind) => !['building', 'housing'].includes(kind))
              .map((kind) => ({ kind, sort: 'all', limit: 1 })),
          },
          [],
          500,
          null,
        )
        return {
          area,
          parcels,
          surveyVacancies: candidates.length - parcels,
          features: [
            ...args.kinds
              .filter((kind) => ['building', 'housing'].includes(kind))
              .map((kind) => ({
                kind,
                count: footprintsByArea[area]?.[kind] ?? 0,
              })),
            ...groups.map((g) => ({
              kind: g.kind,
              count: g.matched,
              ...(!placeCatalog.types.includes(g.kind) ||
              ['competitor', 'housing', 'building'].includes(g.kind)
                ? { error: g.note }
                : {}),
            })),
          ],
        }
      }),
  ],
  preview_scenario: [
    'Test changed filters without replacing the map or active search. Report exclusions, matches and top examples. Omitted fields inherit chat settings.',
    rankingSchema,
    (args) => {
      const { excluded, total, eligible, results, config, orderBy } =
        analyze(args)
      return {
        config,
        excluded,
        total,
        eligible,
        orderBy,
        examples: results
          .slice(0, 5)
          .map(({ id, address, score, matchScore, proximity, measures }) => ({
            id,
            address,
            score,
            matchScore,
            proximity,
            measures,
          })),
      }
    },
  ],
}
