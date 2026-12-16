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

const actions = {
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
const elapsed = (ms) => (ms / 1000).toFixed(1) + 's'
const count = (n) => n.toLocaleString('en-CA')
function label(entry) {
  const { name, running, error, args, output } = entry
  if (error) return 'Couldn’t complete ' + name
  if (name === 'set_map_view' && !running) {
    if (output.flow && args.flow)
      return output.flow.displayed + ' measured intersections'
    if (output.selections?.length) {
      const total = output.selections.reduce((n, s) => n + s.displayed, 0)
      return total + (total === 1 ? ' place result' : ' place results')
    }
    const n = output.view.layers.length - (output.note ? 1 : 0)
    return 'Map updated · ' + n + (n === 1 ? ' layer' : ' layers')
  }
  if (name === 'map_competitors' && !running)
    return output.visible
      ? output.places.length + ' possible competitors mapped'
      : 'Competitor layer hidden'
  if (name === 'rank_sites') {
    if (running)
      return 'Ranking sites · ' + formatRadius(args.radius) + ' buffer'
    return (
      count(output.eligible) +
      ' matched · ' +
      output.ids.length +
      ' shortlisted'
    )
  }
  return actions[name]?.[running ? 0 : 1] ?? name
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
  const inventory =
    mode === 'lease' ? 'storefronts' : mode === 'build' ? 'parcels' : 'sites'
  const scored =
    turn.analysis.orderBy === 'Highest traffic'
      ? ' Ordered by observed peak-hour counts.'
      : turn.config.trafficWeight
        ? ' Traffic contributes ' +
          turn.config.trafficWeight +
          '% of the score at the nearest measured intersection in range.'
        : turn.analysis.orderBy === 'Farthest from competitors'
          ? ' Ordered by distance to the nearest mapped rival.'
          : results.length
            ? ' Ranked matches using residents, storefront activity, rail access and possible rivals.'
            : ''
  return (
    business +
    ' · ' +
    area +
    ' · ' +
    formatRadius(radius) +
    ' buffer. ' +
    count(eligible) +
    ' of ' +
    count(total) +
    ' ' +
    inventory +
    ' matched.' +
    scored
  )
}

function Reply({ content }) {
  return (
    <p dir="auto">
      {content
        .split(/(\*\*[^*]+\*\*)/g)
        .map((chunk, i) =>
          chunk.startsWith('**') ? (
            <strong key={i}>{chunk.slice(2, -2)}</strong>
          ) : (
            chunk
          ),
        )}
    </p>
  )
}
function Activity({ turn, live, inspect }) {
  const [open, setOpen] = useState(false)
  const [clock, setClock] = useState(0)
  useEffect(() => {
    if (!live) return
    const interval = setInterval(() => setClock(Date.now() - turn.at), 200)
    return () => clearInterval(interval)
  }, [live, turn.at])
  const { trace, summary, reply, phase } = turn
  const last = trace.at(-1)
  const description = summary?.trim() || searchSummary(turn)
  const status = reply
    ? 'Writing answer'
    : last?.running
      ? label(last)
      : phase === 'filters'
        ? 'Updating locations'
        : phase === 'review'
          ? 'Reviewing results'
          : 'Thinking'
  const done =
    'Activity' +
    (trace.length
      ? ' · ' + trace.length + (trace.length === 1 ? ' tool' : ' tools')
      : '')
  return (
    <div className={'activity' + (live ? ' live' : '')}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span role={live ? 'status' : undefined}>{live ? status : done}</span>
        <small>{elapsed(live ? clock : turn.ms)}</small>
        <ChevronDown size={14} />
      </button>
      {live && !open && description && (
        <button className="summary-preview" onClick={() => setOpen(true)}>
          {description.split('\n').at(-1).replaceAll('**', '')}
        </button>
      )}
      {(open || (live && trace.length > 0)) && (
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
              <b>{summary?.trim() ? 'Thinking summary' : 'Search summary'}</b>
              <Reply content={description} />
            </div>
          )}
          {open && !summary?.trim() && !trace.length && (
            <small>
              {live
                ? 'Waiting for Luna’s response…'
                : 'Answered without a GIS tool call.'}
            </small>
          )}
          {open && !live && trace.length > 0 && (
            <button className="inspect-call" onClick={() => inspect(turn)}>
              <Terminal size={14} /> Inspect tool inputs and outputs
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function ResultsLink({ turn, restore, disabled }) {
  const sites = turn.analysis?.results
  const target = turn.trace.findLast(
    (t) =>
      !t.error &&
      ['inspect_site', 'nearby_features', 'compare_sites'].includes(t.name),
  )?.args
  const featured =
    sites?.[(turn.answerView ?? turn.view)?.target - 1] ??
    sites?.find((s) => s.id === (target?.id ?? target?.ids?.[0])) ??
    sites?.[0]
  const mapOnly =
    !sites && turn.trace.some((t) => t.name === 'set_map_view' && !t.error)
  const actions = answerActions(turn)
  const edited =
    mapOnly && JSON.stringify(turn.answerView) !== JSON.stringify(turn.view)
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
                {mapOnly && action.accent === 'map' ? 'View map' : action.title}
              </strong>
              {(action.detail || mapOnly) && (
                <small>
                  {mapOnly && action.accent === 'map'
                    ? [action.title, action.detail].filter(Boolean).join(' · ')
                    : action.detail || 'View map'}
                </small>
              )}
            </span>
            <ChevronRight size={16} />
          </button>
        )
      })}
      {(!mapOnly || edited) && (
        <div className="turn-actions">
          <button
            disabled={disabled}
            onClick={() => restore(turn)}
            className="view-sites"
          >
            {sites || mapOnly ? <MapIcon size={14} /> : <History size={14} />}
            {edited
              ? 'View edited map'
              : sites?.length
                ? 'View ' +
                  sites.length +
                  (sites.length === 1 ? ' site' : ' sites')
                : sites
                  ? 'View search'
                  : 'Resume here'}
            {sites && <span>· {formatRadius(turn.config.radius)}</span>}
          </button>
          {featured && (
            <button
              disabled={disabled}
              className="top-site"
              onClick={() => restore(turn, featured)}
              title={'Open ' + featured.address}
            >
              <MapPin size={13} />
              <span>{featured.address}</span>
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Turn({ turn, live, restore, inspect, disabled }) {
  return (
    <section className={'turn' + (live ? ' pending' : '')}>
      {turn.question ? (
        <div className="question" dir="auto">
          {turn.question}
        </div>
      ) : (
        <div className="manual-update">
          <Check size={15} /> {live ? 'Updating results' : 'Updated results'} ·{' '}
          {formatRadius(turn.config.radius)} buffer
        </div>
      )}
      <div className="answer">
        <span className="spark">
          <Sparkles size={17} fill="currentColor" />
        </span>
        <div className="answer-body">
          <Activity {...{ turn, live, inspect }} />
          {turn.reply && (
            <div className={live ? 'streaming' : ''}>
              <Reply content={turn.reply} />
            </div>
          )}
        </div>
      </div>
      {!live && <ResultsLink {...{ turn, restore, disabled }} />}
    </section>
  )
}

export function HistoryList({
  journal,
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
        t.reply,
        t.config.business,
        ...(t.analysis?.results ?? []).map((s) => s.address),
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
          aria-label="Search history"
          placeholder="Search messages or addresses"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="archive-notice">
        {confirm ? (
          <>
            <span>Delete all chat history on this device?</span>
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button className="danger" onClick={clear}>
              Delete
            </button>
          </>
        ) : (
          <>
            <span>
              {unavailable
                ? 'Storage unavailable · Session only'
                : 'Recent searches on this device'}
            </span>
            <button onClick={() => setConfirm(true)}>Clear history</button>
          </>
        )}
      </div>
      {!matches.length && <p>No matching answers.</p>}
      {matches.map((turn) => (
        <section
          key={turn.id}
          className={
            'history-turn' + (journal.active === turn.id ? ' current' : '')
          }
        >
          <div className="history-time">
            {turn.id === journal.active && <b>Current · </b>}
            {new Date(turn.at).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </div>
          <div className="msg user">
            {turn.question || 'Updated filters · ' + turn.config.business}
          </div>
          <div className="msg assistant">
            <Reply
              content={
                turn.reply ||
                'Updated results · ' +
                  formatRadius(turn.config.radius) +
                  ' buffer'
              }
            />
          </div>
          <ResultsLink {...{ turn, restore, disabled }} />
        </section>
      ))}
    </div>
  )
}
