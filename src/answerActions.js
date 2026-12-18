import { siteName } from './siteName'
import { layers, changeView, maxPlaceQueries } from '../shared/map.js'
import { formatRadius } from './units.js'
import {
  t,
  tp,
  iso,
  kindLabel,
  placeTitle,
  metres,
  num,
  isArabic,
} from './i18n.js'

function countLabel(n, kind) {
  if (isArabic()) return kindLabel(kind) + ' · ' + num(n)
  const label = kind.replaceAll('_', ' ')
  if (n === 1 || label.endsWith('s')) return n + ' ' + label
  return (
    n +
    ' ' +
    (/[^aeiou]y$/.test(label) ? label.slice(0, -1) + 'ies' : label + 's')
  )
}
const names = (keys) =>
  keys
    .map((k) =>
      layers[k]
        ? t(layers[k][0])
        : k.startsWith('poi:')
          ? kindLabel(k.slice(4))
          : k,
    )
    .join(' · ')
const measure = (p) =>
  [
    p.distances
      ?.map(
        (d) => (d.from ? iso(d.from) : '#' + d.rank) + ' · ' + metres(d.metres),
      )
      .join('   /   '),
    p.height_m && t('{n} m tall', { n: num(p.height_m) }),
    p.sqm && num(p.sqm) + ' ' + t('m²'),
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
    let title = t('Restore map'),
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
      title = t(
        settings.mode === 'Pedestrians'
          ? 'Show {period} foot traffic'
          : 'Show {period} vehicle traffic',
        { period: t(settings.period.toLowerCase()) },
      )
      detail = [
        iso(settings.street),
        tp(displayed, '{n} intersection', '{n} intersections'),
        settings.scope === 'buffer' &&
          t('{radius} buffer', { radius: formatRadius(turn.config.radius) }),
      ]
        .filter(Boolean)
        .join(' · ')
      accent = 'traffic'
    } else if (map.name === 'map_competitors') {
      const all = output.visible
      title = all
        ? output.places.length
          ? isArabic()
            ? tp(
                output.places.length,
                'Show {n} competitor',
                'Show {n} competitors',
              )
            : 'Show ' + countLabel(output.places.length, 'competitor')
          : t('View competitor search')
        : t('Restore map without competitors')
      detail = all
        ? t('{radius} buffer', { radius: formatRadius(output.radius) }) +
          ' · ' +
          tp(output.candidates.length, '{n} site', '{n} sites')
        : ''
      accent = all ? 'competitor' : 'map'
    } else if (selections.length && args.places?.length) {
      title = p
        ? t('Show {name}', { name: iso(placeTitle(p)) })
        : !n
          ? t('View empty search')
          : shown.length === 1
            ? t('Show {label}', { label: countLabel(n, group.kind) })
            : tp(n, 'Show {n} place', 'Show {n} places')
      single = !!p
      detail = p
        ? measure(p) || iso(p.address || p.area)
        : selections
            .map((g) =>
              isArabic() ? kindLabel(g.kind) : g.kind.replaceAll('_', ' '),
            )
            .join(' · ')
      if (group?.kind === 'competitor') accent = 'competitor'
      else accent = 'place'
    } else {
      const added = [...new Set([...(args.show ?? []), ...(args.within ?? [])])]
      if (added.length) {
        title =
          added.length === 1
            ? t('Show {label}', { label: names(added) })
            : tp(added.length, 'Show {n} layer', 'Show {n} layers')
        detail =
          added.length > 1
            ? names(added)
            : args.within?.length
              ? t('Within {radius}', {
                  radius: formatRadius(turn.config.radius),
                })
              : ''
      } else if (args.hide?.length)
        detail = t('Hidden') + ' · ' + names(args.hide)
      else if (typeof view?.target === 'number')
        title = t('Show site #{n}', { n: view.target })
      else if (view?.target && view.target !== 'results')
        title = t('Show {label}', {
          label: view.target === 'city' ? t('Vancouver') : iso(view.target),
        })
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
      title: t('Show traffic heatmap'),
      detail:
        t(view.flow.period) +
        ' · ' +
        t(view.flow.mode) +
        ' · ' +
        formatRadius(turn.config.radius),
    })
  }
  if (
    trace.some((step) =>
      [
        'measure_sites',
        'count_features',
        'compare_buffers',
        'summarize_areas',
      ].includes(step.name),
    )
  ) {
    actions.push({ type: 'evidence', title: t('View measurements') })
  }
  if (
    !map &&
    !actions.length &&
    sites.length &&
    trace.some((step) => step.name === 'rank_sites')
  ) {
    const show = new Set()
    const places = []
    for (const d of turn.config.distances ?? []) {
      const overlay =
        {
          'main road': 'arterials',
          'residential building': 'homes',
          'residential area': 'housingZones',
          street: 'streets',
        }[d.target] ?? (Object.hasOwn(layers, d.target) ? d.target : null)
      if (overlay) show.add(overlay)
      else if (!['coordinate', 'competitor'].includes(d.target))
        places.push({
          kind: d.category ?? d.target,
          name: d.name,
          sort: 'nearest',
          limit: 1,
          perSite: true,
          range: 'city',
        })
    }
    for (const rule of turn.config.criteria ?? [])
      if (rule.metric === 'count')
        places.push({
          kind: rule.kind,
          name: rule.name,
          sort: 'all',
          range: rule.radius ?? 'buffer',
        })
    const nextPlaces = [...(view?.places ?? []), ...places]
    if ((show.size || places.length) && nextPlaces.length <= maxPlaceQueries) {
      actions.push({
        type: 'map',
        title: t('Show matching layers'),
        detail: [names([...show]), ...places.map((q) => kindLabel(q.kind))]
          .filter(Boolean)
          .join(' · '),
        view: changeView(view, {
          target: 'results',
          show: [...show],
          places: nextPlaces,
        }),
      })
    }
  }
  const comparison = trace.findLast((t) => t.name === 'compare_sites')
  if (comparison) {
    const rows = comparison.args.ids
      .map((id) => sites.find((s) => s.id === id))
      .filter(Boolean)
    if (rows.length >= 2)
      actions.push({
        type: 'compare',
        title: tp(rows.length, 'Compare {n} site', 'Compare {n} sites'),
        rows,
        detail: rows
          .map((s) => siteName(s, sites))
          .join(isArabic() ? '، ' : ', '),
      })
  }
  const nearby = trace.findLast((t) => t.name === 'nearby_features')
  const site = sites.find((s) => s.id === nearby?.args.id)
  if (site)
    actions.push({
      type: 'nearby',
      site,
      title: t('Explore surroundings'),
      detail: siteName(site, sites),
    })
  const inspected = trace.findLast((t) => t.name === 'inspect_site')
  const candidate = sites.find((s) => s.id === inspected?.args.id)
  if (!actions.length && candidate)
    actions.push({
      type: 'site',
      site: candidate,
      title: t('Inspect site #{n}', { n: sites.indexOf(candidate) + 1 }),
      detail: siteName(candidate, sites),
    })
  if (!actions.length && !trace.some((t) => t.name === 'rank_sites')) {
    if (trace.some((t) => t.name === 'zoning_rules'))
      actions.push({ type: 'rules', title: t('View zoning rules') })
    else if (trace.some((step) => step.name === 'explain_score'))
      actions.push({ type: 'trace', title: t('See score calculation') })
    else if (
      trace.some((step) => ['list_layers', 'search_layers'].includes(step.name))
    )
      actions.push({ type: 'layers', title: t('Explore map layers') })
  }
  return actions
}
