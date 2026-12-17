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
  score,
  rule,
  factors,
  city,
} from './analysis.js'

const siteId = z
  .string()
  .describe('Site ID from rank_sites, S for survey or P for parcel')
function site(id) {
  const s = sites.find((s) => s.id === id)
  if (!s) throw Error('Unknown site ID')
  return s
}
const radius = schema.radius.default(initialSearch.radius)
const scoreInputs = {
  trafficMode: schema.trafficMode.default(initialSearch.trafficMode),
  trafficPeriod: schema.trafficPeriod.default(initialSearch.trafficPeriod),
  trafficWeight: schema.trafficWeight.default(0),
  business: schema.business,
  priority: schema.priority.default(initialSearch.priority),
  radius,
  customWeights: schema.customWeights.default(null),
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
      warning:
        'Confirm approved premises, zoning exceptions, yards and business licence with the City.',
    }),
  ],
  rank_sites: [
    'Rank distinct sites and recalculate spatial metrics using the requested buffer radius. A business alone searches all storefronts and parcels. Only supply filters the user requests.',
    rankingSchema,
    analyze,
  ],
  set_map_view: [
    'Use flow for observed pedestrian/vehicle heatmaps, street counts or busiest intersections. Compose layers or use places to find and rank categories by distance, area, height or Wikipedia coverage without reranking sites. Show, hide, replace or restrict point layers to buffers. Quick buildings overlay covers 200 m. Use places with kind building or housing for any radius or citywide footprints. Returns a view for the map and unique feature counts for scoped overlays.',
    viewInputs,
    setMapView,
  ],
  map_competitors: [
    'Show or hide the possible competitor layer for the shortlist. Deduplicates survey IDs and returns distances to each matching site. Includes the nearest outside the buffer when none are inside.',
    {
      ids: z.array(siteId).min(1).max(30),
      business: schema.business,
      radius,
      visible: z.boolean().default(true),
    },
    ({ ids, business, radius, visible }) =>
      competitorMap(ids.map(site), business, radius, visible),
  ],
  nearby_features: [
    'Find the parcel, nearby street segments, historical 2015 building footprints, schools, stations, competitors and other shops. Leave map false for sampled results.',
    {
      id: siteId,
      business: schema.business,
      radius,
      map: z.boolean().optional(),
    },
    ({ id, business, map, radius }) =>
      surroundings(site(id), business, map, radius),
  ],
  inspect_site: [
    'Read area-weighted population in the requested radius, nearby shop counts, name-based rivals, station, school and traffic study. No vacancy guarantee.',
    { id: siteId, ...scoreInputs },
    ({ id, business, ...settings }) =>
      score(site(id), profileFor(business), settings),
  ],
  compare_sites: [
    'Compare candidates using the same buffer and weights.',
    {
      ids: z.array(siteId).min(2).max(30),
      ...scoreInputs,
    },
    ({ ids, ...settings }) =>
      ids.map((id) => tools.inspect_site[2]({ id, ...settings })),
  ],
  explain_score: [
    'Return the four base scoring functions, optional traffic share, baseline weights and limitations for a profile.',
    scoreInputs,
    ({
      business,
      radius,
      priority,
      customWeights,
      trafficWeight,
      trafficPeriod,
      trafficMode,
    }) => ({
      trafficWeight,
      trafficPeriod,
      trafficMode,
      radius,
      priority,
      customWeights,
      profile: profileFor(business),
      factors,
      formula: [
        '100 × residents / 10,000',
        '100 × √(shops / 200)',
        '100 × (1 − station metres / 1,800)',
        '100 / (1 + name matches / 5)',
      ],
      method:
        'Clamp 0–100. Use custom weights if supplied, otherwise triple the chosen priority weight. Normalize. Residents, shops and name matches use the analysis radius. Rail distance is independent. Farthest from competitors orders by nearest mapped rival distance, using suitability to break ties. Round weighted sum. Rank distinct locations and apply spacing if requested. Traffic share scales the four base weights to 100 minus trafficWeight. Award min(100, 100 × observed count / citywide 95th percentile for that mode and period) at the nearest measured junction in the buffer. Weighted searches require coverage. No storefront footfall or rent data.',
    }),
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
    city,
    tools: tools.map(({ name, description }) => ({ name, description })),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
  }
}
