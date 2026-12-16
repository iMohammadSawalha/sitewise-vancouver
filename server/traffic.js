import { readFileSync } from 'node:fs'
import { z } from 'zod'
import {
  modes,
  periods,
  trafficQuery,
  createTrafficIndex,
} from '../shared/traffic.js'
const records = JSON.parse(
  readFileSync(new URL('../public/data/traffic-peaks.json', import.meta.url)),
)
export const flowSchema = z.object({
  mode: z.enum(modes).optional(),
  period: z.enum(periods).optional(),
  scope: z.enum(['city', 'buffer']).optional(),
  street: z.string().max(100).optional(),
  sort: z.enum(['highest', 'lowest', 'nearest']).optional(),
  limit: z.number().int().min(0).max(500).optional(),
})
export const trafficInfo = {
  junctions: records.length,
  periods: Object.fromEntries(
    periods.map((period) => [
      period,
      records.filter((p) => p.periods[period]).length,
    ]),
  ),
  unit: 'Movements in one observed peak hour. Latest available report per junction and period. Actual survey hours and dates vary.',
}
export const trafficAt = createTrafficIndex(records).lookup
export function flowSummary(view, sites, radius) {
  const { settings, matched, rows } = trafficQuery(records, view, sites, radius)
  if (
    (settings.scope === 'buffer' || settings.sort === 'nearest') &&
    !sites.length
  )
    return {
      error:
        'A buffer or nearest ranking needs candidates. Use city scope and highest without sites.',
    }
  return {
    settings,
    matched,
    displayed: rows.length,
    unit: trafficInfo.unit,
    examples: rows.slice(0, 10).map(({ name, metres, value, periods }) => ({
      name,
      metres,
      value,
      periods,
    })),
  }
}
