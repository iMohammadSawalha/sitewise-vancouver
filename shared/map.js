import { contextLayers, pointKey } from './context.js'
import { trafficActive, defaultFlow } from './traffic.js'
// The map controls and MCP use the same layer IDs.
export const layers = {
  radius: ['Analysis buffer', '#6551ef'],
  zoning: ['Zoning districts', '#8c5adc'],
  population: ['Population density', '#148aab'],
  stations: ['Rapid transit', '#d64a81'],
  businesses: ['Active storefronts', '#168567'],
  schools: ['Schools', '#2767bc'],
  flow: ['Traffic heatmap', '#e14d39'],
  traffic: ['Traffic studies', '#a15e36'],
  areas: ['Local boundaries', '#596376'],
  streets: ['Public streets', '#55719d'],
  parks: ['Parks', '#269654'],
  lots: ['Candidate parcels', '#2773ed'],
  shoppingCentres: ['Shopping centres', '#c2410c'],
  buildings: ['2015 footprints · 200 m', '#926334'],
  homes: ['Nearest mapped homes', '#c04664'],
  ...contextLayers,
  competitors: ['Possible competitors', '#df5619'],
}
export const maxPlaceQueries = 24
export const bufferLayers = ['schools', 'stations', 'businesses', 'parks']
export const defaultView = {
  layers: ['radius'],
  within: [],
  target: 'results',
}

export const fullLayers = {
  competitor: 'competitors',
  park: 'parks',
  station: 'stations',
  storefront: 'businesses',
  school: 'schools',
  building: 'buildings',
  housing: 'homes',
}
export function fullLayer(kind) {
  return Object.hasOwn(fullLayers, kind)
    ? fullLayers[kind]
    : kind === 'any'
      ? undefined
      : pointKey(kind)
}
export function changeView(
  current,
  { show = [], hide = [], within = [], replace = false, target, places, flow },
) {
  if (flow && !show.includes('flow')) show = [...show, 'flow']
  const queries =
    places ??
    (replace
      ? []
      : (current.places ?? []).filter(
          (q) => ![...show, ...hide, ...within].includes(fullLayer(q.kind)),
        ))
  const excluded = new Set(queries.map((q) => fullLayer(q.kind)))
  const selected = [
    ...new Set([...(replace ? [] : current.layers), ...show, ...within]),
  ].filter((k) => !hide.includes(k) && !excluded.has(k))
  const nearby = new Set([
    ...(replace ? [] : current.within.filter((k) => !show.includes(k))),
    ...within,
  ])
  return {
    layers: selected,
    ...(selected.includes('flow') && {
      flow: { ...defaultFlow, ...(!replace && current.flow), ...flow },
    }),
    ...(queries.length && { places: queries }),
    within: selected.filter((k) => nearby.has(k)),
    target: target ?? current.target,
    ...(selected.includes('radius') &&
      (show.includes('radius') || (!replace && current.allBuffers)) && {
        allBuffers: true,
      }),
    ...(selected.includes('competitors') &&
      current.autoCompetitors &&
      !replace &&
      !show.includes('competitors') &&
      !hide.includes('competitors') && { autoCompetitors: true }),
  }
}

export function rankedView(current, config, count) {
  const competition =
    config?.orderBy === 'Farthest from competitors' ||
    config?.priority === 'Low competition' ||
    config?.maxRivals != null ||
    config?.distances?.some((d) => d.target === 'competitor')
  const auto =
    count &&
    !competitorQueries(current).length &&
    competition &&
    (current.autoCompetitors || !current.layers.includes('competitors'))
  const next = changeView(current, {
    target: 'results',
    show: auto ? ['competitors'] : [],
    hide: !count
      ? ['competitors', 'buildings', 'homes', ...current.within]
      : current.autoCompetitors && !competition
        ? ['competitors']
        : [],
  })
  if (auto) next.autoCompetitors = true
  if (trafficActive(config) && count)
    return changeView(next, {
      flow: {
        ...defaultFlow,
        mode: config.trafficMode,
        period: config.trafficPeriod,
        scope: 'buffer',
      },
    })
  if (!count && next.flow?.scope === 'buffer')
    return changeView(next, { hide: ['flow'] })
  return next
}

export const competitorQueries = (view) =>
  view?.places?.filter((q) => q.kind === 'competitor') ?? []
export const nearestCompetitor = {
  kind: 'competitor',
  sort: 'nearest',
  limit: 1,
  range: 'city',
}
export function competitorMode(view) {
  if (competitorQueries(view).length) return 'selection'
  return view.layers.includes('competitors') ? 'all' : 'off'
}

// Keep unrelated searches and the current site/area when switching display modes.
export function withCompetitors(view, mode, selection = []) {
  const places = (view.places ?? []).filter((q) => q.kind !== 'competitor')
  if (mode === 'selection')
    places.push(...(selection.length ? selection : [nearestCompetitor]))
  return changeView(view, {
    places,
    show: mode === 'all' ? ['competitors'] : [],
    hide: mode === 'all' ? [] : ['competitors'],
  })
}
