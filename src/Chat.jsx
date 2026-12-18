import { siteName, SiteName, PlaceLabel, placeLabel } from './siteName'
import { Workflows } from './Workflow'
import { SentFiles } from './Attachments'
import { preferenceLabel } from './Criteria'
import { answerActions } from './answerActions'
import React, { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  Store,
  ChartNoAxesColumn,
  Layers,
  Compass,
  Check,
  ChevronDown,
  History,
  MapPin,
  Map as MapIcon,
  Search,
  Sparkles,
  Terminal,
  TriangleAlert,
} from 'lucide-react'
import { formatRadius } from './units'
import { t, tp, num, iso, isArabic, inputDir, keepUnits } from './i18n.js'

const actions = {
  show_workflow: ['Drawing workflow', 'Workflow drawn'],
  search_layers: ['Searching layers', 'Layers found'],
  find_features: ['Looking up places', 'Places found'],
  count_features: ['Counting nearby features', 'Nearby counts ready'],
  compare_buffers: ['Comparing radii', 'Radii compared'],
  measure_sites: ['Measuring distances', 'Distances measured'],
  summarize_areas: ['Comparing areas', 'Areas compared'],
  preview_scenario: ['Testing changes', 'Scenario checked'],
  set_map_view: ['Updating map layers', 'Map view updated'],
  map_competitors: ['Mapping competitors', 'Competitor layer updated'],
  rank_sites: ['Ranking locations', 'Locations ranked'],
  zoning_rules: ['Checking district rules', 'District rules checked'],
  list_layers: ['Reading map layers', 'Map layers checked'],
  inspect_site: ['Inspecting the site', 'Site inspected'],
  nearby_features: ['Finding nearby places', 'Surroundings checked'],
  compare_sites: ['Comparing candidates', 'Sites compared'],
  explain_score: ['Checking scoring factors', 'Score reviewed'],
}
const elapsed = (ms) => (ms / 1000).toFixed(1) + t('s')
const count = num
function label(entry) {
  const { name, running, error, args, output } = entry
  if (error) return t('Couldn’t complete {name}', { name })
  if (name === 'set_map_view' && !running) {
    if (output.flow && args.flow)
      return tp(
        output.flow.displayed,
        '{n} measured intersection',
        '{n} measured intersections',
      )
    if (output.selections?.length) {
      const total = output.selections.reduce((n, s) => n + s.displayed, 0)
      return tp(total, '{n} place result', '{n} place results')
    }
    const n = output.view.layers.length - (output.note ? 1 : 0)
    return t('Map updated') + ' · ' + tp(n, '{n} layer', '{n} layers')
  }
  if (name === 'map_competitors' && !running)
    return output.visible
      ? tp(
          output.places.length,
          '{n} possible competitor mapped',
          '{n} possible competitors mapped',
        )
      : t('Competitor layer hidden')
  if (name === 'rank_sites') {
    if (running)
      return t('Ranking sites · {radius} buffer', {
        radius: formatRadius(args.radius),
      })
    return t('{matched} matched · {shortlisted} shortlisted', {
      matched: count(output.eligible),
      shortlisted: output.ids.length,
    })
  }
  return actions[name] ? t(actions[name][running ? 0 : 1]) : name
}
// A model summary is optional. Describe measured GIS work from the receipt
// when there is no summary, without attributing this text to the model.
function searchSummary(turn) {
  const ranking = turn.trace.findLast(
    (step) => step.name === 'rank_sites' && !step.error && !step.running,
  )
  if (!ranking || !turn.analysis) return ''
  const { area, radius, mode, business } = ranking.args
  const { total, eligible, results } = turn.analysis
  const scored =
    turn.analysis.orderBy === 'Distance preferences'
      ? ' ' + preferenceLabel(turn.config)
      : turn.analysis.orderBy === 'Highest traffic'
        ? ' ' + t('Ordered by observed peak-hour counts.')
        : turn.config.trafficWeight
          ? ' ' +
            t(
              'Traffic contributes {n}% of the score at the nearest measured intersection in range.',
              { n: turn.config.trafficWeight },
            )
          : turn.analysis.orderBy === 'Farthest from competitors'
            ? ' ' + t('Ordered by distance to the nearest mapped rival.')
            : results.length
              ? ' ' +
                t(
                  'Ranked matches using residents, storefront activity, rail access and possible rivals.',
                )
              : ''
  const vars = {
    eligible: count(eligible),
    total: count(total),
  }
  return (
    t(business) +
    ' · ' +
    (area === 'All Vancouver' ? t(area) : iso(area)) +
    ' · ' +
    t('{radius} buffer.', { radius: formatRadius(radius) }) +
    ' ' +
    (mode === 'lease'
      ? t('{eligible} of {total} storefronts matched.', vars)
      : mode === 'build'
        ? t('{eligible} of {total} parcels matched.', vars)
        : t('{eligible} of {total} sites matched.', vars)) +
    scored
  )
}
const hasArabic = (text) => /[\u0600-\u06FF]/.test(text ?? '')

// Latin names and addresses inside Arabic text, such as "1130 Mainland St",
// keep their own reading order when isolated.
const latinRun =
  /((?:\d+[ ,.-]*)*[A-Za-z\u00C0-\u024F][\w\u00C0-\u024F.'’&#/+-]*(?:[ ,-]+[\w\u00C0-\u024F.'’&#/+-]+)*)/
function isolate(text, key) {
  if (!hasArabic(text)) return text
  return text
    .split(latinRun)
    .map((part, i) => (i % 2 ? <bdi key={key + '-' + i}>{part}</bdi> : part))
}
// A short bold Latin name, such as an address, stays on one line in Arabic.
const short = (text) => !hasArabic(text) && text.length <= 32
// Bold runs, with Latin names isolated inside Arabic text. An opening
// marker still streaming without its close is bold to the end of the line.
function inline(text, arabic, key) {
  const parts = keepUnits(text).split(/\*\*/)
  return parts.map((chunk, i) =>
    !chunk ? null : i % 2 ? (
      <strong key={key + '-' + i}>
        {arabic ? (
          <bdi className={short(chunk) ? 'keep-line' : undefined}>{chunk}</bdi>
        ) : (
          chunk
        )}
      </strong>
    ) : arabic ? (
      isolate(chunk, key + '-' + i)
    ) : (
      chunk
    ),
  )
}
// Replies use a small part of Markdown: headings, bulleted and numbered
// lists, bold and paragraphs. Everything else, HTML included, stays text.
function blocks(content) {
  const out = []
  for (const raw of content.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd()
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*)$/)
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    const number = line.match(/^\s*(\d{1,3})[.)]\s+(.*)$/)
    const last = out.at(-1)
    if (!line.trim() || /^\s{0,3}#{1,6}$/.test(line)) out.push({ type: 'gap' })
    else if (heading) out.push({ type: 'h', text: heading[1] })
    else if (bullet || number) {
      const type = bullet ? 'ul' : 'ol'
      const text = bullet ? bullet[1] : number[2]
      if (last?.type === type) last.items.push(text)
      else out.push({ type, items: [text], start: number ? +number[1] : 1 })
    } else if (last?.type === 'p') last.text += '\n' + line
    else out.push({ type: 'p', text: line })
  }
  return out.filter((b) => b.type !== 'gap')
}
export function Reply({ content, compact = false }) {
  const arabic = hasArabic(content)
  const parts = blocks(content ?? '')
  // History lists keep each answer to one short paragraph.
  if (compact)
    return (
      <p dir="auto" className="reply-compact">
        {parts.map((b, i) => (
          <React.Fragment key={i}>
            {i > 0 && ' '}
            {b.type === 'h' || b.type === 'p'
              ? inline(b.text.replace(/\n/g, ' '), arabic, i)
              : b.items.map((item, j) => (
                  <React.Fragment key={j}>
                    {j > 0 && ' '}
                    {b.type === 'ol' ? b.start + j + '. ' : '• '}
                    {inline(item, arabic, i + '-' + j)}
                  </React.Fragment>
                ))}
          </React.Fragment>
        ))}
      </p>
    )
  return (
    <div className="reply" dir="auto">
      {parts.map((b, i) =>
        b.type === 'h' ? (
          <h4 key={i} dir="auto">
            {inline(b.text, arabic, i)}
          </h4>
        ) : b.type === 'p' ? (
          <p key={i} dir="auto">
            {inline(b.text, arabic, i)}
          </p>
        ) : (
          React.createElement(
            b.type,
            {
              key: i,
              dir: 'auto',
              start: b.type === 'ol' && b.start !== 1 ? b.start : undefined,
            },
            b.items.map((item, j) => (
              <li key={j}>{inline(item, arabic, i + '-' + j)}</li>
            )),
          )
        ),
      )}
    </div>
  )
}
function Activity({ turn, live, inspect, analyst }) {
  const [open, setOpen] = useState(false)
  const [clock, setClock] = useState(0)
  useEffect(() => {
    if (!live) return
    const interval = setInterval(() => setClock(Date.now() - turn.at), 200)
    return () => clearInterval(interval)
  }, [live, turn.at])
  const { trace, summary, reply, phase } = turn
  const last = trace.at(-1)
  // Reasoning summaries come from the model and may be English. In Arabic,
  // prefer the measured search summary unless the model wrote Arabic.
  const modelSummary =
    isArabic() && !hasArabic(summary) && searchSummary(turn)
      ? ''
      : summary?.trim()
  const description = modelSummary || searchSummary(turn)
  const status = reply
    ? t('Writing answer')
    : last?.running
      ? label(last)
      : phase === 'filters'
        ? t('Updating locations')
        : phase === 'review'
          ? t('Reviewing results')
          : turn.files?.length
            ? t('Reading attachments')
            : t('Thinking')
  const done =
    t('Activity') +
    (trace.length ? ' · ' + tp(trace.length, '{n} tool', '{n} tools') : '')
  return (
    <div className={'activity' + (live ? ' live' : '')}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span role={live ? 'status' : undefined}>
          {live ? status : analyst ? done : t('How I checked')}
        </span>
        <small>{elapsed(live ? clock : turn.ms)}</small>
        <ChevronDown size={14} />
      </button>
      {live && !open && description && (
        <button className="summary-preview" onClick={() => setOpen(true)}>
          {description.split('\n').at(-1).replaceAll('**', '')}
        </button>
      )}
      {(open || (analyst && live && trace.length > 0)) && (
        <div className="activity-list">
          {trace.map((t, i) => (
            <div key={i} className="tool-step">
              {t.error ? (
                <TriangleAlert size={14} />
              ) : t.running ? (
                <span className="activity-dot" />
              ) : (
                <Check size={14} />
              )}
              <div>
                <span>{label(t)}</span>
                <small>
                  {t.name}
                  {t.ms != null ? ' · ' + t.ms + ' ms' : ''}
                </small>
              </div>
            </div>
          ))}
          {open && description && (
            <div className="summary-copy">
              <b>
                {modelSummary ? t('Thinking summary') : t('Search summary')}
              </b>
              <Reply content={description} />
            </div>
          )}
          {open && !summary?.trim() && !trace.length && (
            <small>
              {live
                ? t('Waiting for Luna’s response…')
                : t('Answered without a GIS tool call.')}
            </small>
          )}
          {open && !live && trace.length > 0 && (
            <button className="inspect-call" onClick={() => inspect(turn)}>
              <Terminal size={14} /> {t('Inspect tool inputs and outputs')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function ResultsLink({ turn, restore, disabled, feed = false }) {
  const sites = turn.analysis?.results
  const target = turn.trace.findLast(
    (t) =>
      !t.error &&
      ['inspect_site', 'nearby_features', 'compare_sites'].includes(t.name),
  )?.args
  const featured =
    sites?.find((s) => s.id === turn.reference?.id) ??
    sites?.[(turn.answerView ?? turn.view)?.target - 1] ??
    sites?.find((s) => s.id === (target?.id ?? target?.ids?.[0])) ??
    sites?.[0]
  const mapOnly =
    !sites && turn.trace.some((t) => t.name === 'set_map_view' && !t.error)
  const actions = answerActions(turn)
  const edited =
    mapOnly && JSON.stringify(turn.answerView) !== JSON.stringify(turn.view)
  // In the conversation, only a turn that searched repeats the way back to
  // its shortlist. Follow-ups that only answered keep their own map actions,
  // and a link to the place they were about. History lists every turn.
  const searched =
    !feed ||
    !turn.question ||
    turn.trace.some((t) => t.name === 'rank_sites' && !t.error)
  const aboutSite = turn.reference?.kind === 'site' || !!target
  const showFeatured =
    featured &&
    (!turn.reference || turn.reference.kind === 'site') &&
    (searched || aboutSite)
  const showView = searched || mapOnly
  return (
    <>
      {actions.map((action) => {
        const Icon =
          action.accent === 'competitor'
            ? Store
            : action.type === 'compare'
              ? ChartNoAxesColumn
              : action.type === 'nearby'
                ? Compass
                : action.type === 'map'
                  ? MapIcon
                  : Layers
        return (
          <button
            type="button"
            key={action.type}
            disabled={disabled}
            onClick={() => restore(turn, null, action)}
            className={
              'answer-action action-' +
              (action.accent ?? 'map') +
              (mapOnly && !edited ? ' view-sites' : '')
            }
          >
            <span className="action-symbol">
              <Icon size={17} />
            </span>
            <span className="action-text">
              <strong>
                {mapOnly && action.accent === 'map'
                  ? t('View map')
                  : action.title}
              </strong>
              {(action.detail || mapOnly) && (
                <small>
                  {mapOnly && action.accent === 'map'
                    ? [action.title, action.detail].filter(Boolean).join(' · ')
                    : action.detail || t('View map')}
                </small>
              )}
            </span>
            <ChevronRight size={16} />
          </button>
        )
      })}
      {(!mapOnly || edited) && (showView || showFeatured) && (
        <div className="turn-actions">
          {showView && (
            <button
              disabled={disabled}
              onClick={() => restore(turn)}
              className="view-sites"
            >
              {sites || mapOnly ? <MapIcon size={14} /> : <History size={14} />}
              {edited
                ? t('View edited map')
                : sites?.length
                  ? tp(sites.length, 'View {n} site', 'View {n} sites')
                  : sites
                    ? t('View search')
                    : t('Resume here')}
              {sites && <span>· {formatRadius(turn.config.radius)}</span>}
            </button>
          )}
          {showFeatured && (
            <button
              disabled={disabled}
              className="top-site"
              onClick={() => restore(turn, featured)}
              title={t('Open {address}', {
                address: siteName(featured, turn.analysis?.results),
              })}
            >
              <MapPin size={13} />
              <span>
                <SiteName site={featured} sites={turn.analysis?.results} />
              </span>
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Turn({ turn, live, restore, inspect, disabled, analyst }) {
  return (
    <section className={'turn' + (live ? ' pending' : '')}>
      {turn.question ? (
        <div className="question" dir="auto">
          {turn.reference && (
            <small className="asked-place">
              <MapPin size={13} />
              <PlaceLabel reference={turn.reference} />
            </small>
          )}
          <SentFiles files={turn.files} />
          <span className="question-text">{turn.question}</span>
        </div>
      ) : (
        <div className="manual-update">
          <Check size={15} />{' '}
          {live ? t('Updating results') : t('Updated results')} ·{' '}
          {t('{radius} buffer', { radius: formatRadius(turn.config.radius) })}
        </div>
      )}
      <div className="answer">
        <span className="spark">
          <Sparkles size={17} fill="currentColor" />
        </span>
        <div className="answer-body">
          <Activity {...{ turn, live, inspect, analyst }} />
          {turn.reply && (
            <div className={live ? 'streaming' : ''}>
              <Reply content={turn.reply} />
            </div>
          )}
        </div>
      </div>
      <Workflows analyst={analyst} turn={turn} />
      {!live && <ResultsLink feed {...{ turn, restore, disabled }} />}
    </section>
  )
}

export function HistoryList({
  journal,
  analyst,
  restore,
  clear,
  disabled,
  unavailable,
}) {
  const [confirm, setConfirm] = useState(false)
  const [query, setQuery] = useState('')
  const matches = journal.items
    .filter((t) =>
      [
        t.question,
        placeLabel(t.reference),
        ...(t.files ?? []).map((f) => f.name),
        t.reply,
        t.config.business,
        ...(t.analysis?.results ?? []).map((s) =>
          [s.address, siteName(s, t.analysis.results)].join(' '),
        ),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .reverse()
  return (
    <div className="archive">
      <div className="type-search">
        <Search size={16} />
        <input
          aria-label={t('Search history')}
          placeholder={t('Search messages or addresses')}
          dir={inputDir(query)}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="archive-notice">
        {confirm ? (
          <>
            <span>{t('Delete all chat history on this device?')}</span>
            <button onClick={() => setConfirm(false)}>{t('Cancel')}</button>
            <button className="danger" onClick={clear}>
              {t('Delete')}
            </button>
          </>
        ) : (
          <>
            <span>
              {unavailable
                ? t('Storage unavailable · Session only')
                : t('Recent searches on this device')}
            </span>
            <button onClick={() => setConfirm(true)}>
              {t('Clear history')}
            </button>
          </>
        )}
      </div>
      {!matches.length && <p>{t('No matching answers.')}</p>}
      {matches.map((turn) => (
        <section
          key={turn.id}
          className={
            'history-turn' + (journal.active === turn.id ? ' current' : '')
          }
        >
          <div className="history-time">
            {turn.id === journal.active && <b>{t('Current')} · </b>}
            {new Date(turn.at).toLocaleString(
              isArabic() ? 'ar-u-nu-latn' : undefined,
              {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              },
            )}
          </div>
          <div className="msg user" dir="auto">
            {turn.reference && (
              <small className="asked-place">
                <MapPin size={13} />
                <PlaceLabel reference={turn.reference} />
              </small>
            )}
            <SentFiles files={turn.files} />
            {turn.question ||
              t('Updated filters') + ' · ' + t(turn.config.business)}
          </div>
          {(turn.reply || !turn.question) && (
            <div className="msg assistant">
              <Reply
                compact
                content={
                  turn.reply ||
                  t('Updated results') +
                    ' · ' +
                    t('{radius} buffer', {
                      radius: formatRadius(turn.config.radius),
                    })
                }
              />
            </div>
          )}
          <Workflows analyst={analyst} turn={turn} history />
          <ResultsLink {...{ turn, restore, disabled }} />
        </section>
      ))}
    </div>
  )
}
