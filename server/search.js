import { z } from 'zod'
import { defaults, schema } from './analysis.js'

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
  if (appendRules)
    for (const field of ['criteria', 'distances'])
      if (change[field]) {
        change[field] = [...(base[field] ?? []), ...change[field]]
      }
  if (change.offset === undefined && Object.keys(change).length)
    change.offset = 0
  if (change.criteria?.some((c) => c.metric === 'area') && !change.area)
    change.area = 'All Vancouver'
  const next = draftSchema.strict().parse({ ...base, ...change })
  if (change.priority && change.customWeights === undefined)
    next.customWeights = null
  if (next.customWeights) next.priority = 'Balanced'
  if (!change.mode && (change.floor != null || change.height != null))
    next.mode = 'build'
  if (next.mode !== 'build') next.floor = next.height = null
  return next
}
