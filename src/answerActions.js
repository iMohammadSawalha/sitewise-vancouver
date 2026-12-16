import { layers } from '../shared/map.js'
import { formatRadius } from './units.js'

function countLabel(n, kind) {
  const label = kind.replaceAll('_', ' ')
  if (n === 1 || label.endsWith('s')) return n + ' ' + label
  return (
    n +
    ' ' +
    (/[^aeiou]y$/.test(label) ? label.slice(0, -1) + 'ies' : label + 's')
  )
}
const names = (keys) => keys.map((k) => layers[k]?.[0] ?? k).join(' · ')
const measure = (p) =>
  [
    p.distances
      ?.map(
        (d) =>
          (d.from || '#' + d.rank) +
          ' · ' +
          d.metres.toLocaleString('en-CA') +
          ' m',
      )
      .join('   /   '),
    p.height_m && p.height_m + ' m tall',
    p.sqm && p.sqm.toLocaleString('en-CA') + ' m²',
  ]
    .filter(Boolean)
    .join(' · ')

// Only use receipts from successful tools. A manually changed map can differ
// from the one described by the answer.
export function answerActions(turn) {
  const trace = turn.trace.filter((t) => !t.error && !t.running)
  const sites = turn.analysis?.results ?? []
  const view = turn.answerView ?? turn.view
  const map = trace.findLast((t) =>
    ['map_competitors', 'set_map_view'].includes(t.name),
  )
  const actions = []
  if (map) {
    const { output, args } = map
    let title = 'Restore map',
      detail = '',
      accent = 'map',
      single = false
    const selections = output.selections ?? []
    const shown = selections.filter((g) => g.displayed)
    const n = shown.reduce((sum, g) => sum + g.displayed, 0)
    const group = shown[0]
    const p = n === 1 ? group.examples?.[0] : null
    if (output.flow && (args.flow || args.show?.includes('flow'))) {
      const { settings, displayed } = output.flow
      title =
        'Show ' +
        settings.period.toLowerCase() +
        ' ' +
        (settings.mode === 'Pedestrians' ? 'foot' : 'vehicle') +
        ' traffic'
      detail = [
        settings.street,
        displayed + ' intersection' + (displayed === 1 ? '' : 's'),
        settings.scope === 'buffer' &&
          formatRadius(turn.config.radius) + ' buffer',
      ]
        .filter(Boolean)
        .join(' · ')
      accent = 'traffic'
    } else if (map.name === 'map_competitors') {
      const all = output.visible
      title = all
        ? output.places.length
          ? 'Show ' + countLabel(output.places.length, 'competitor')
          : 'View competitor search'
        : 'Restore map without competitors'
      detail = all
        ? formatRadius(output.radius) +
          ' buffer · ' +
          output.candidates.length +
          (output.candidates.length === 1 ? ' site' : ' sites')
        : ''
      accent = all ? 'competitor' : 'map'
    } else if (selections.length && args.places?.length) {
      title = p
        ? 'Show ' + p.name
        : !n
          ? 'View empty search'
          : shown.length === 1
            ? 'Show ' + countLabel(n, group.kind)
            : 'Show ' + n + ' places'
      single = !!p
      detail = p
        ? measure(p) || p.address || p.area
        : selections.map((g) => g.kind.replaceAll('_', ' ')).join(' · ')
      if (group?.kind === 'competitor') accent = 'competitor'
      else accent = 'place'
    } else {
      const added = [...new Set([...(args.show ?? []), ...(args.within ?? [])])]
      if (added.length) {
        title =
          added.length === 1
            ? 'Show ' + names(added)
            : 'Show ' + added.length + ' layers'
        detail =
          added.length > 1
            ? names(added)
            : args.within?.length
              ? 'Within ' + formatRadius(turn.config.radius)
              : ''
      } else if (args.hide?.length) detail = 'Hidden · ' + names(args.hide)
      else if (typeof view?.target === 'number')
        title = 'Show site #' + view.target
      else if (view?.target && view.target !== 'results')
        title = 'Show ' + (view.target === 'city' ? 'Vancouver' : view.target)
    }
    actions.push({ type: 'map', title, detail, accent, single })
  }
  if (
    !map &&
    view?.flow &&
    trace.some((t) => t.name === 'rank_sites') &&
    sites.length
  ) {
    actions.push({
      type: 'map',
      accent: 'traffic',
      title: 'Show traffic heatmap',
      detail:
        view.flow.period +
        ' · ' +
        view.flow.mode +
        ' · ' +
        formatRadius(turn.config.radius),
    })
  }
  const comparison = trace.findLast((t) => t.name === 'compare_sites')
  if (comparison) {
    const rows = comparison.args.ids
      .map((id) => sites.find((s) => s.id === id))
      .filter(Boolean)
    if (rows.length >= 2)
      actions.push({
        type: 'compare',
        title: 'Compare ' + rows.length + ' sites',
        rows,
        detail: rows.map((s) => s.address).join(' · '),
      })
  }
  const nearby = trace.findLast((t) => t.name === 'nearby_features')
  const site = sites.find((s) => s.id === nearby?.args.id)
  if (site)
    actions.push({
      type: 'nearby',
      site,
      title: 'Explore surroundings',
      detail: site.address,
    })
  const inspected = trace.findLast((t) => t.name === 'inspect_site')
  const candidate = sites.find((s) => s.id === inspected?.args.id)
  if (!actions.length && candidate)
    actions.push({
      type: 'site',
      site: candidate,
      title: 'Inspect site #' + (sites.indexOf(candidate) + 1),
      detail: candidate.address,
    })
  if (!actions.length && !trace.some((t) => t.name === 'rank_sites')) {
    if (trace.some((t) => t.name === 'zoning_rules'))
      actions.push({ type: 'rules', title: 'View zoning rules' })
    else if (trace.some((t) => t.name === 'explain_score'))
      actions.push({ type: 'trace', title: 'See score calculation' })
    else if (trace.some((t) => t.name === 'list_layers'))
      actions.push({ type: 'layers', title: 'Explore map layers' })
  }
  return actions
}
