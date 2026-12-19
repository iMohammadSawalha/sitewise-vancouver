import { showWorkflow } from './workflow.js'
import { researchTools } from './research.js'
import { trafficInfo } from './traffic.js'
import { placeCatalog } from './places.js'
import { pointTypes, setMapView, viewInputs } from './map.js'
import { layers } from '../shared/map.js'
import { competitorMap } from './competitors.js'
import { initialSearch, rankingSchema } from './search.js'
import { surroundings } from './nearby.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { z } from 'zod'
import {
  sites,
  catalog,
  profileFor,
  areas,
  counts,
  districts,
  schema,
  analyze,
  inspect,
  inspectAll,
  rule,
  factors,
  city,
  ledger,
  defaults,
  registryInfo,
  weightsFor,
  missingCredit,
  zoningShare,
  zoningLevels,
  premisesDefaults,
} from './analysis.js'

const siteId = z
  .string()
  .describe('Site ID from rank_sites, S for survey or P for parcel')
function site(id) {
  const s = sites.find((s) => s.id === id)
  if (!s) throw Error('Unknown site ID')
  return s
}
// The full search settings, filled in by the chat server from the active
// search so that inspection and comparison use the same calculation.
const settings = z
  .object(
    Object.fromEntries(
      Object.entries(schema).map(([key, field]) => [key, field.optional()]),
    ),
  )
  .optional()
  .describe('Active search settings. Omit to use the defaults.')
const merged = ({ settings: active = {}, ...args }) => {
  const out = { ...defaults, ...active }
  for (const [k, v] of Object.entries(args)) if (v !== undefined) out[k] = v
  return out
}
const radius = schema.radius.default(initialSearch.radius)
const scoreInputs = {
  trafficMode: schema.trafficMode.optional(),
  trafficPeriod: schema.trafficPeriod.optional(),
  trafficWeight: schema.trafficWeight.optional(),
  business: schema.business,
  priority: schema.priority.optional(),
  radius: schema.radius.optional(),
  customWeights: schema.customWeights.optional(),
  settings,
}
const tools = {
  ...researchTools,
  show_workflow: showWorkflow,
  list_layers: [
    'List QGIS source counts, derived layers, CRS, business types and Vancouver neighbourhoods.',
    {},
    () => ({
      counts,
      traffic: trafficInfo,
      placeTypes: placeCatalog.types,
      pointOverlays:
        'For every listed OSM category use poi:<kind> in show, within or hide. Use dedicated layers for parks, stations, schools, storefronts, competitors and buildings.',
      overlays: Object.fromEntries(
        Object.entries(layers).map(([id, [label]]) => [id, label]),
      ),
      areas,
      businesses: catalog.map((b) => b.name),
      crs: 'EPSG:26910',
      inventory: registryInfo.inventory,
      measures: Object.values(registryInfo.measures).map(
        ({ id, label, family, better, unit, source, operation }) => ({
          id,
          label,
          family,
          better,
          unit,
          source,
          operation,
        }),
      ),
      candidates: ledger,
      vintage:
        '2021 Census, spring 2026 storefronts. Estimate only. Intersection surveys are dated peak-hour snapshots. No live availability or traffic feed.',
    }),
  ],
  zoning_rules: [
    'Check four October 2026 district schedules for the assumed use. Outright still requires checks. Other zones need review.',
    { business: schema.business },
    ({ business }) => ({
      rules: Object.keys(districts).map((zone) => rule(business, zone)),
      city,
      otherDistricts:
        'Candidates in other commercial, historic-area, comprehensive development, industrial or residential districts are included with status Needs review. Their schedules were not reviewed and nothing is treated as permitted.',
      warning:
        'Confirm approved premises, zoning exceptions, yards and business licence with the City.',
    }),
  ],
  rank_sites: [
    'Rank distinct premises and recalculate spatial metrics using the requested buffer radius. A business alone searches survey vacancies, units under construction and parcels with commercial evidence, and also returns scored opportunity areas. Only supply filters the user requests.',
    rankingSchema,
    analyze,
  ],
  set_map_view: [
    'Use flow for observed pedestrian/vehicle heatmaps, street counts or busiest intersections. Compose layers or use places to find and rank categories by distance, area, height or Wikipedia coverage without reranking sites. Show, hide, replace or restrict point layers to buffers. Quick buildings overlay covers 200 m. Use places with kind building or housing for any radius or citywide footprints. Returns a view for the map and unique feature counts for scoped overlays.',
    viewInputs,
    setMapView,
  ],
  map_competitors: [
    'Show or hide the possible competitor layer for the shortlist. Merges survey storefronts with OpenStreetMap places, counting a place mapped in both once, and returns distances to each matching site. Includes the nearest outside the buffer when none are inside.',
    {
      ids: z.array(siteId).min(1).max(30),
      business: schema.business,
      radius,
      visible: z.boolean().default(true),
      settings,
    },
    ({ ids, business, radius, visible, settings: active }) =>
      competitorMap(ids.map(site), business, radius, visible, active ?? {}),
  ],
  nearby_features: [
    'Find the parcel, nearby street segments, historical 2015 building footprints, schools, stations, competitors and other shops. Leave map false for sampled results.',
    {
      id: siteId,
      business: schema.business,
      radius,
      map: z.boolean().optional(),
      settings,
    },
    ({ id, business, map, radius, settings: active }) =>
      surroundings(site(id), business, map, radius, active ?? {}),
  ],
  inspect_site: [
    'Inspect one site under the active search: its rank, measurements, percentiles, weights, premises evidence (verified, measured, inferred, unknown), zoning status and the first rule that excluded it, if any. No vacancy guarantee.',
    { id: siteId, ...scoreInputs },
    ({ id, ...args }) => inspect(site(id).id, merged(args)),
  ],
  compare_sites: [
    'Compare candidates under the active search, with the same pool, buffer and weights as the ranking.',
    {
      ids: z.array(siteId).min(2).max(30),
      ...scoreInputs,
    },
    ({ ids, ...args }) =>
      inspectAll(
        ids.map((id) => site(id).id),
        merged(args),
      ),
  ],
  discover_areas: [
    'Suggest 250 m opportunity areas citywide with the same measurements as the active search, beyond listed premises. Each area reports land use and recorded storefronts. Areas are places to investigate, not premises, listings or zoning approvals.',
    { limit: z.number().int().min(1).max(20).default(5), ...scoreInputs },
    ({ limit, ...args }) =>
      analyze({ ...merged(args), opportunityAreas: limit, limit: 1 }).areas,
  ],
  explain_score: [
    'Return the business assumptions, measurements, weights, families, competitor definition, normalization and limitations used by the active search.',
    scoreInputs,
    (args) => {
      const config = merged(args)
      const b = profileFor(config.business, config)
      const { weights, origin } = weightsFor(b, config)
      const total = Object.values(weights).reduce((a, n) => a + n, 0)
      return {
        profile: {
          name: b.name,
          builtIn: b.builtIn,
          archetype: b.archetype,
          customers: b.customers,
          use: b.use,
          competitors: b.competitors,
          complements: b.complements,
        },
        weights: Object.fromEntries(
          Object.entries(weights).map(([k, w]) => [
            k,
            { share: Math.round((1000 * w) / total) / 10, origin: origin[k] },
          ]),
        ),
        measures: Object.fromEntries(
          Object.keys(weights).map((k) => [k, registryInfo.measures[k]]),
        ),
        radius: config.radius,
        trafficWeight: config.trafficWeight,
        factors,
        method:
          'Each measurement is converted to a midrank percentile, (rank − ½) ÷ n, among the sites that pass every filter, reversed when less is better. Premises evidence (street front, shopping centre, potentially vacant parcel) earns fixed credit, 100 for yes and 0 for no, and zoning confidence earns its screening level. The score is the weighted mean of those credits, 0–100, kept at full precision for ordering. A missing observation, including unknown frontage and absence from a mapped shopping centre, earns ' +
          missingCredit +
          ', never full credit, and lowers coverage. Competitor pressure sums 1 − distance ÷ radius over matched competitors inside the buffer. A traffic share keeps its percentage and scales the others. Legacy priorities triple a family. A premises preference doubles the profile weight or adds 10. Zoning confidence is a regulatory consideration worth ' +
          zoningShare * 100 +
          '% of the weight by default, a screening level, never an approval. By default, sites with an unknown requirement are listed after sites whose requirements are met or inferred.',
        zoningLevels,
      }
    },
  ],
}
export function createServer() {
  const mcp = new McpServer({ name: 'sitewise-vancouver', version: '1.0.0' })
  for (const [name, [description, inputSchema, fn]] of Object.entries(tools)) {
    mcp.registerTool(
      name,
      { description, inputSchema, annotations: { readOnlyHint: true } },
      (args) => ({
        content: [{ type: 'text', text: JSON.stringify(fn(args)) }],
      }),
    )
  }
  return mcp
}
export async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair()
  const server = createServer()
  await server.connect(b)
  const client = new Client({ name: 'sitewise-web', version: '1.0.0' })
  await client.connect(a)
  const { tools } = await client.listTools()
  return {
    tools,
    client,
    async invoke(name, args) {
      const result = await client.callTool({ name, arguments: args })
      if (result.isError) {
        const reason = result.content[0]?.text
        if (
          reason?.startsWith('No mapped ') ||
          reason?.startsWith('Invalid workflow connections')
        )
          throw Error(reason)
        throw Error('Check the inputs for ' + name)
      }
      return JSON.parse(result.content[0].text)
    },
  }
}
export function metadata(tools) {
  return {
    catalog,
    placeCatalog: { ...placeCatalog, pointTypes },
    traffic: trafficInfo,
    areas,
    counts,
    districts,
    defaults: initialSearch,
    factors,
    measures: registryInfo.measures,
    families: registryInfo.families,
    archetypes: registryInfo.archetypes,
    inventory: registryInfo.inventory,
    premisesDefaults,
    missingCredit,
    ledger,
    city,
    tools: tools.map(({ name, description }) => ({ name, description })),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
  }
}
