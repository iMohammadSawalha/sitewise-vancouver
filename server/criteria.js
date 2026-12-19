import { z } from 'zod'
import { canonical, categories, normalize } from './placeIndex.js'
import { countFootprints } from './footprints.js'
import { measurement } from './proximity.js'

const value = z.string().trim().min(1).max(100)
const bounds = {
  min: z.number().nonnegative().optional(),
  max: z.number().nonnegative().optional(),
  prefer: z.enum(['more', 'less']).optional(),
  weight: z.number().positive().max(1000).optional(),
}
const numeric = z
  .object({
    metric: z.enum([
      'activity',
      'people',
      'shops',
      'competition',
      'lot',
      'score',
      'transit',
      'school',
      'traffic',
      'capacity',
      'height',
    ]),
    assumed: z.boolean().optional(),
    ...bounds,
  })
  .strict()
const counted = z
  .object({
    metric: z.literal('count'),
    kind: value.describe(
      'OSM place type, park, school, station, competitor, storefront, building or housing',
    ),
    name: value.optional(),
    radius: z.number().int().positive().max(50000).optional(),
    ...bounds,
  })
  .strict()
const text = z
  .object({
    metric: z.enum(['area', 'zone', 'address', 'id']),
    values: z.array(value).min(1).max(100),
    exclude: z.boolean().optional(),
  })
  .strict()
export const criteriaSchema = z
  .array(z.union([numeric, counted, text]))
  .max(24)
  .describe(
    'AND rules. activity is an activity proxy from 0 to 100. Text values are alternatives, exact except address substring. Count uses its own radius or active buffer. Lot m², capacity = lot × FSR, height = district limit. Use min/max for limits and prefer more/less with optional relative weight to rank. [] clears.',
  )
const countTargets = new Set([
  'park',
  'school',
  'station',
  'competitor',
  'storefront',
])
export function countMeasure(c, radius, stores, b, sites) {
  const kind = canonical(c.kind)
  if (['housing', 'building'].includes(kind))
    return countFootprints(kind, sites, c.radius ?? radius, c.name)
  const target = countTargets.has(kind) ? kind : 'place'
  if (target === 'place' && !categories.has(kind))
    throw Error(
      'No mapped category matches ' + kind + '. Ask for a different target.',
    )
  return measurement(
    { target, category: kind, name: c.name },
    stores,
    b,
    c.radius ?? radius,
  )
}
export function compileCriteria(config, stores, b, sites) {
  return (config.criteria ?? []).map((c, index) => {
    if (c.values) {
      const match = c.values.map(normalize)
      return (result) =>
        match.some((v) =>
          c.metric === 'address'
            ? normalize(result.address).includes(v)
            : normalize(result[c.metric]) === v,
        ) !== !!c.exclude
    }
    const count =
      c.metric === 'count'
        ? countMeasure(c, config.radius, stores, b, sites)
        : null
    return (result, record) => {
      const n = count
        ? count(result)
        : c.metric === 'activity'
          ? result.activity.value
          : c.metric === 'traffic'
            ? result.flow?.value
            : c.metric === 'height'
              ? result.rule.height
              : c.metric === 'capacity'
                ? result.lot == null
                  ? null
                  : result.lot * result.rule.fsr
                : result[c.metric]
      record?.(n)
      if (!Number.isFinite(n) || n < (c.min ?? 0) || n > (c.max ?? Infinity))
        return false
      ;(result.measures ??= []).push({
        ...c,
        index,
        ...(count && { radius: c.radius ?? config.radius }),
        value: n,
      })
      return true
    }
  })
}
