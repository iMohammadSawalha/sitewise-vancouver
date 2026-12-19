import { requiredDistance } from '../shared/requirements.js'
import { z } from 'zod'
import { defaults, schema, premisesDefaults } from './analysis.js'

export const initialSearch = defaults
export const rankingSchema = Object.fromEntries(
  Object.entries(schema).map(([key, field]) => [
    key,
    key === 'business' ? field : field.default(defaults[key]),
  ]),
)
export const draftSchema = z.object({
  ...rankingSchema,
  business: schema.business.nullable(),
})
export function missingFields(draft) {
  return draft.business ? [] : ['business']
}
export function rankingInputs(draft) {
  return z.object(schema).parse(draft)
}

// Chat turns patch the current search. A standalone MCP call uses the defaults.
export function chatRankingSchema(inputSchema) {
  const properties = Object.fromEntries(
    Object.entries(inputSchema.properties).map(
      ([key, { default: _, ...field }]) => [key, field],
    ),
  )
  for (const key of ['distances', 'criteria']) {
    properties[key] = structuredClone(properties[key])
    for (const { properties: fields } of properties[key].items.anyOf) {
      delete fields.assumed
      if (fields.secondary || fields.metric?.enum?.includes('activity'))
        fields.required = {
          type: 'boolean',
          description:
            'For firm near/far or activity demands without a supplied threshold, set true to use an editable screening default.',
        }
    }
  }
  properties.appendRules = {
    type: 'boolean',
    description:
      'Append supplied distances and criteria to existing rules on follow-up. Omit to replace those lists.',
  }
  properties.resetFilters = {
    type: 'boolean',
    description:
      'Clear previous restrictions before applying changes, keeping the business.',
  }
  return { ...inputSchema, properties, required: [] }
}
export function updateSearch(current, args) {
  const { resetFilters, appendRules, ...change } = args
  const newBusiness =
    current.business && change.business && change.business !== current.business
  const base =
    resetFilters || newBusiness
      ? { ...defaults, business: current.business }
      : current
  if (change.distances)
    change.distances = change.distances.map(({ required, ...d }) =>
      required && ['near', 'far'].includes(d.relation)
        ? requiredDistance(d)
        : d,
    )
  if (change.criteria)
    change.criteria = change.criteria.map(({ required, ...r }) =>
      required && r.metric === 'activity' && r.min == null && r.max == null
        ? { ...r, min: 50, assumed: true, prefer: r.prefer ?? 'more' }
        : r,
    )
  if (appendRules)
    for (const field of ['criteria', 'distances'])
      if (change[field]) {
        change[field] = [...(base[field] ?? []), ...change[field]]
      }
  // Premises settings and weight edits are patches: a follow-up that changes
  // one trait or one weight keeps the others.
  if (change.premises)
    change.premises = {
      ...premisesDefaults,
      ...base.premises,
      ...change.premises,
    }
  // An empty list restores the profile, as null does.
  if (Array.isArray(change.weights) && !change.weights.length)
    change.weights = null
  if (change.weights)
    change.weights = [
      ...(base.weights ?? []).filter(
        (w) => !change.weights.some((c) => c.measure === w.measure),
      ),
      ...change.weights,
    ]
  if (change.tenure && !change.mode) change.mode = 'lease'
  if (change.mode && change.mode !== 'lease') change.tenure = null
  if (change.offset === undefined && Object.keys(change).length)
    change.offset = 0
  if (change.criteria?.some((c) => c.metric === 'area') && !change.area)
    change.area = 'All Vancouver'
  const next = draftSchema.strict().parse({ ...base, ...change })
  if (change.priority && change.customWeights === undefined)
    next.customWeights = null
  if (next.customWeights) next.priority = 'Balanced'
  // A size alone means new construction. With existing premises the floor
  // area stays as an unverified requirement because unit sizes are unknown.
  if (
    !change.mode &&
    (change.floor != null || change.height != null) &&
    base.mode !== 'lease'
  )
    next.mode = 'build'
  if (next.mode !== 'lease') next.tenure = null
  if (next.mode === 'lease') next.height = null
  return next
}
