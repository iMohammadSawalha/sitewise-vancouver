import { useLegacyTraffic } from './Traffic'
import { changeView } from '../shared/map'
import { trafficActive, defaultFlow } from '../shared/traffic'
import { formatRadius } from './units.js'
import { useConversation } from './conversation'
import { Turn, HistoryList } from './Chat'
import React, { useEffect, useLayoutEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import {
  MapPin,
  ChevronDown,
  ChevronRight,
  Layers,
  Bookmark,
  Settings,
  Coffee,
  Footprints,
  SlidersHorizontal,
  ArrowUp,
  History,
  BookOpen,
  SquarePen,
  Sparkles,
  BriefcaseBusiness,
  Download,
  Check,
  X,
  Map as MapIcon,
  MessageCircle,
  Terminal,
  ChartNoAxesColumn,
  HardHat,
  CircleHelp,
  Square,
  ShoppingCart,
} from 'lucide-react'
import { MapView } from './Map'
import {
  Guide,
  Details,
  Compare,
  Filters,
  Modal,
  Trace,
  download,
  Config,
  Score,
} from './panels'
import './styles.css'

const read = (key, alt) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? alt
  } catch {
    return alt
  }
}
const examples = [
  [Coffee, 'Coffee shop'],
  [ShoppingCart, 'Find a supermarket within 500 m of rapid transit.'],
  [HardHat, 'Where can I build a 300 m² gym?'],
  [Layers, 'Show zoning, parks and transit in Kitsilano.'],
]

const sampleSearches = [
  [Coffee, 'Coffee shop', { business: 'Coffee shop' }],
  [
    ShoppingCart,
    'Supermarket within 500 m of rapid transit',
    { business: 'Supermarket', maxTransit: 500 },
  ],
  [
    HardHat,
    'New construction for a 300 m² gym',
    { business: 'Gym', mode: 'build', floor: 300 },
  ],
  [
    Footprints,
    'Clothing store with high morning foot traffic',
    { business: 'Clothing store', orderBy: 'Highest traffic' },
  ],
]

function Welcome({ start, chat }) {
  return (
    <section className="welcome">
      <span className="spark">
        <Sparkles size={23} />
      </span>
      <h2>What would you like to open?</h2>
      <p>
        {chat
          ? 'A business name is enough. I’ll map the top locations across Vancouver. You can narrow the results anytime.'
          : 'Start with a Vancouver site search, then use Filters to adjust how locations are ranked. Chat is unavailable.'}
      </p>
      <h3>{chat ? 'Try a question' : 'Explore a sample search'}</h3>
      {(chat ? examples : sampleSearches).map(([Icon, prompt, sample]) => (
        <button key={prompt} onClick={() => start(prompt, sample)}>
          <Icon size={18} />
          <span>{prompt}</span>
          <ChevronRight size={15} />
        </button>
      ))}
    </section>
  )
}
const isMapCommand = (t) =>
  !t.running && !t.error && ['set_map_view', 'map_competitors'].includes(t.name)
function App({ meta }) {
  const {
    config,
    analysis,
    trace,
    pending,
    view,
    setView,
    competition,
    competitorLayer,
    path,
    journal,
    select,
    stop,
    send,
    error,
    setError,
    unavailable,
  } = useConversation(meta.defaults)
  const [access, setAccess] = useState(meta.access)
  useEffect(() => {
    if (!access?.until) return
    const timer = setTimeout(
      () => setAccess({ ...access, until: 0 }),
      Math.max(0, access.until - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [access])
  const busy = !!pending
  const preview = pending?.analysis ?? analysis
  const displayConfig = pending?.analysis?.config ?? config
  const [inspected, setInspected] = useState(null)
  const [mapRevision, refit] = useState(0)
  const [mapAction, setMapAction] = useState(null)
  const [detailTab, setDetailTab] = useState('Overview')
  const [comparison, setComparison] = useState(null)
  const turns = pending ? [...path, pending] : path
  const visibleTurn = turns.findLast((turn) => turn.trace.some(isMapCommand))
  const mapIndex = visibleTurn?.trace.findLastIndex(isMapCommand)
  const mapCommand = mapIndex >= 0 ? visibleTurn.id + '-' + mapIndex : null
  const [analyst, setAnalyst] = useState(false),
    [savedRows, setSaved] = useState(() => read('sitewise-saved', []))
  const upgrade = useLegacyTraffic(
    savedRows.some((r) => r.site.flow === undefined),
  )
  const saved = upgrade
    ? savedRows.map((r) => ({ ...r, site: upgrade(r.site) }))
    : savedRows
  const [modal, setModal] = useState(''),
    [focus, setFocus] = useState(null),
    [hot, setHot] = useState(''),
    [mobileMap, setMobileMap] = useState(false)
  const [context, setContext] = useState(null),
    [picked, setPicked] = useState(null)
  const [savedConfig, setSavedConfig] = useState(null)
  const [text, setText] = useState(''),
    [menu, setMenu] = useState('')
  const field = useRef(),
    feed = useRef(),
    following = useRef(true)
  const toggle = (key) => {
    setMenu(menu === key ? '' : key)
  }
  const store = (s, c = config) => {
    const list = saved.find((r) => r.site.id === s.id)
      ? saved.filter((r) => r.site.id !== s.id)
      : [...saved, { site: s, config: c }]
    setSaved(list)
    localStorage.setItem('sitewise-saved', JSON.stringify(list))
  }
  const isSaved = (s) => saved.some((r) => r.site.id === s.id)
  const focusSite = (s, stored = null, tab = 'Overview') => {
    setDetailTab(tab)
    setSavedConfig(stored)
    setFocus(s)
    setHot('')
    setModal('')
    setMobileMap(false)
  }
  const close = () => {
    setInspected(null)
    setComparison(null)
    setModal('')
    setMenu('')
  }
  const resetSearch = (clear = false) => {
    select(null, clear)
    close()
    setFocus(null)
    setText('')
    setHot('')
    setMobileMap(false)
    field.current?.focus()
  }
  const restore = (turn, site, action) => {
    if (busy) return
    close()
    setFocus(null)
    setHot('')
    select(turn.id, false, !!action)
    refit((n) => n + 1)
    setMapAction(
      action?.type === 'map' || action?.type === 'layers'
        ? { ...action, turn: turn.id }
        : null,
    )
    if (action?.type === 'compare') {
      setComparison(action.rows)
      setModal('compare')
      return
    }
    if (action?.type === 'site') {
      focusSite(action.site, turn.config)
      return
    }
    if (action?.type === 'nearby') {
      focusSite(action.site, turn.config, 'Nearby')
      return
    }
    if (action?.type === 'rules') {
      setModal('rules')
      return
    }
    if (action?.type === 'trace') {
      inspect(turn)
      return
    }
    if (site) focusSite(site, turn.config)
    else {
      setMobileMap(
        !!(turn.analysis?.results.length || turn.view) &&
          window.innerWidth <= 750,
      )
      if (!action)
        requestAnimationFrame(() =>
          feed.current?.querySelector('.results')?.scrollIntoView({
            block: 'start',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'instant'
              : 'smooth',
          }),
        )
    }
  }
  const go = async (c, message = '') => {
    if (busy) return
    close()
    setFocus(null)
    setHot('')
    if (message) setText('')
    setMapAction(null)
    const retry = await send(c, message)
    if (retry) setText((prev) => prev || retry)
  }
  const stopReply = (event) => {
    event.preventDefault()
    setText((prev) => prev || pending?.question || '')
    stop()
    field.current?.focus()
  }
  useEffect(() => {
    if (
      !focus &&
      journal.active &&
      path
        .at(-1)
        ?.trace.some(
          (t) =>
            !t.error &&
            (t.name === 'set_map_view' ||
              (t.name === 'map_competitors' && t.output?.visible)),
        ) &&
      window.innerWidth <= 750
    )
      setMobileMap(true)
  }, [journal.active])
  const inspect = (turn) => {
    setInspected(turn)
    setModal('trace')
  }
  // Anchor each question once, then follow the reply only while reading at the end.
  const activeId = pending?.id ?? journal.active
  useLayoutEffect(() => {
    const box = feed.current
    if (!box) return
    const target = box.querySelector('.turn:last-of-type')
    box.scrollTop = target
      ? Math.max(
          0,
          target.offsetTop -
            (path.length > 1 || (pending && path.length) ? 0 : 18),
        )
      : 0
    following.current = true
  }, [activeId, focus])
  useLayoutEffect(() => {
    const box = feed.current
    if (!box || !pending || !following.current) return
    if (box.scrollHeight - box.clientHeight > box.scrollTop + 1)
      box.scrollTop = box.scrollHeight
  }, [pending])
  useEffect(() => {
    if (!busy && path.length && !focus && !modal && window.innerWidth > 750)
      field.current?.focus({ preventScroll: true })
  }, [busy, activeId, focus])
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        if (modal || menu) close()
        else if (focus) setFocus(null)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [modal, menu, focus])
  const patch = (change) => go({ ...config, ...change })
  const result = analysis?.results || []
  const rows = saved.map((r) => r.site)
  const focusConfig = savedConfig || config
  useEffect(() => {
    let live = true
    setContext(null)
    setPicked(null)
    if (focus) {
      const params = new URLSearchParams({
        id: focus.id,
        business: focusConfig.business,
        radius: focus.radius ?? meta.defaults.radius,
      })
      fetch('/api/nearby?' + params)
        .then((r) => r.json())
        .then((d) => {
          if (!live) return
          if (!d.error)
            for (const key of ['parcels', 'streets', 'buildings'])
              d[key].forEach((item) => (item.kind = key.slice(0, -1)))
          setContext(d)
        })
        .catch(() => {
          if (live) setContext({ error: 'Could not load map features.' })
        })
    }
    return () => {
      live = false
    }
  }, [focus, focusConfig?.business])

  const filterCount =
    [
      'mode',
      'orderBy',
      'minResidents',
      'trafficWeight',
      'minTraffic',
      'trafficPeriod',
      'trafficMode',
      'minShops',
      'maxRivals',
      'customWeights',
      'limit',
      'area',
      'priority',
      'minSchool',
      'maxTransit',
      'zoning',
      'height',
      'floor',
      'separation',
    ].filter((key) => displayConfig[key] !== meta.defaults[key]).length +
    displayConfig.distances.length
  const bookmark = (s, c = config) => (
    <button
      className={'bookmark ' + (isSaved(s) ? 'saved' : '')}
      title={isSaved(s) ? 'Remove from saved' : 'Save site'}
      aria-label={(isSaved(s) ? 'Unsave ' : 'Save ') + s.address}
      onClick={() => store(s, c)}
    >
      <Bookmark size={17} fill={isSaved(s) ? 'currentColor' : 'none'} />
    </button>
  )
  const setArea = (area) => patch({ area })
  const mode = (
    <div className="role">
      <button
        className={!analyst ? 'on' : ''}
        onClick={() => setAnalyst(false)}
      >
        <BriefcaseBusiness size={16} />
        Business owner
      </button>
      <button className={analyst ? 'on' : ''} onClick={() => setAnalyst(true)}>
        <Layers size={16} />
        GIS analyst
      </button>
    </div>
  )
  return (
    <div
      className={'app ' + (mobileMap ? 'show-map' : '')}
      onClick={(e) => {
        if (!e.target.closest('.selector')) setMenu('')
      }}
    >
      <header>
        <div className="brand-side">
          <div className="brand">
            <img width="38" height="38" src="/logo.svg" />
            Sitewise
          </div>
          <div className="divider" />
          <div className="selector">
            <button className="city-btn" onClick={() => toggle('area')}>
              <MapPin size={17} />
              <span>
                {config.area === 'All Vancouver'
                  ? 'Vancouver, BC'
                  : config.area}
              </span>
              <ChevronDown size={14} />
            </button>
            {menu === 'area' && (
              <div className="float dropdown areas">
                <small>VANCOUVER, CANADA</small>
                {['All Vancouver', ...meta.areas].map((a) => (
                  <button key={a} onClick={() => setArea(a)}>
                    {a}
                    {config.area === a && <Check size={14} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {mode}
        <nav>
          <button className="saved-nav" onClick={() => setModal('saved')}>
            <Bookmark size={18} />
            <span>Saved</span>
            {saved.length > 0 && <b>{saved.length}</b>}
          </button>
          <div className="divider" />
          <button
            title="Project guide"
            aria-label="Project guide"
            onClick={() => setModal('guide')}
          >
            <CircleHelp size={20} />
          </button>
          <button
            title="Settings"
            aria-label="Settings"
            onClick={() => setModal('settings')}
          >
            <Settings size={19} />
          </button>
        </nav>
      </header>
      <main>
        <aside>
          {focus ? (
            <Details
              key={focus.id}
              initialTab={detailTab}
              context={context}
              pick={(item) => {
                setPicked(item)
                if (window.innerWidth <= 750) setMobileMap(true)
              }}
              s={focus}
              c={focusConfig}
              meta={meta}
              analyst={analyst}
              bookmark={bookmark(focus, focusConfig)}
              back={() => setFocus(null)}
              showMap={() => setMobileMap(true)}
              showPanorama={() => {
                setPicked(null)
                setMapAction({ type: 'panorama', turn: journal.active })
                if (window.innerWidth <= 750) setMobileMap(true)
              }}
              showTraffic={(flow) => {
                setPicked(null)
                setView(
                  changeView(view, {
                    flow: {
                      ...defaultFlow,
                      scope: 'buffer',
                      mode:
                        flow?.mode ?? focusConfig.trafficMode ?? 'Pedestrians',
                      period:
                        flow?.period ?? focusConfig.trafficPeriod ?? 'Morning',
                    },
                  }),
                )
                refit((n) => n + 1)
                if (window.innerWidth <= 750) setMobileMap(true)
              }}
            />
          ) : (
            <>
              <div className="side-head">
                <div className="line">
                  <h1>Site assistant</h1>
                  <div className="inline">
                    <button
                      className="history-trigger"
                      disabled={!journal.items.length || busy}
                      title="Chat history"
                      aria-label="Chat history"
                      onClick={() => setModal('history')}
                    >
                      <History size={16} /> History
                    </button>
                    <button
                      title="Start a new chat"
                      aria-label="Reset analysis"
                      onClick={() => resetSearch()}
                    >
                      <SquarePen size={18} />
                    </button>
                  </div>
                </div>
                {preview && (
                  <div className="search-summary">
                    <span>
                      {displayConfig.business} ·{' '}
                      {displayConfig.mode === 'lease'
                        ? 'Lease'
                        : displayConfig.mode === 'build'
                          ? 'New construction'
                          : 'All sites'}
                    </span>
                    <button
                      className="radius-control"
                      aria-label={
                        'Change buffer radius, currently ' +
                        formatRadius(displayConfig.radius)
                      }
                      onClick={() => setModal('filters')}
                      disabled={busy}
                    >
                      <i />
                      {formatRadius(displayConfig.radius)}
                    </button>
                    <button onClick={() => setModal('filters')} disabled={busy}>
                      <SlidersHorizontal size={15} /> Filters
                      {filterCount > 0 ? ' (' + filterCount + ')' : ''}
                    </button>
                  </div>
                )}
              </div>
              {journal.active &&
                journal.active !== journal.items.at(-1)?.id &&
                !busy && (
                  <div className="past-view">
                    <History size={14} /> Viewing an earlier answer{' '}
                    <button onClick={() => restore(journal.items.at(-1))}>
                      Latest <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              <div
                className="feed"
                ref={feed}
                onScroll={(e) => {
                  const box = e.currentTarget
                  following.current =
                    box.scrollHeight - box.scrollTop - box.clientHeight < 45
                }}
              >
                {analyst && (
                  <div className="lab-bar">
                    <button onClick={() => setModal('trace')}>
                      <Terminal size={15} />
                      MCP log ({(pending?.trace ?? trace).length})
                    </button>
                    <button onClick={() => setModal('guide')}>
                      <BookOpen size={15} />
                      QGIS workflow
                    </button>
                    <button
                      disabled={!analysis || busy}
                      title="Export ranked sites"
                      onClick={() => download(analysis)}
                    >
                      <Download size={16} />
                    </button>
                  </div>
                )}
                {!busy && !path.length && !analysis && (
                  <Welcome
                    chat={meta.openai}
                    start={(prompt, sample) => {
                      if (sample) return go({ ...config, ...sample })
                      setText(prompt)
                      field.current?.focus()
                    }}
                  />
                )}
                {turns.map((turn) => (
                  <Turn
                    key={turn.id}
                    {...{ turn, restore, inspect }}
                    live={turn === pending}
                    disabled={busy}
                  />
                ))}
                {!busy && (
                  <>
                    {!!trace.length && (
                      <button
                        className="trace"
                        onClick={() => setModal('trace')}
                      >
                        {analysis && trace.some((t) => t.name === 'rank_sites')
                          ? 'Analyzed ' +
                            analysis.total.toLocaleString('en-CA') +
                            (analysis.config.mode === 'lease'
                              ? ' storefronts'
                              : analysis.config.mode === 'build'
                                ? ' parcels'
                                : ' sites') +
                            (analysis.eligible < analysis.total
                              ? ' · ' +
                                analysis.eligible.toLocaleString('en-CA') +
                                ' matched'
                              : '')
                          : 'Analysis details'}
                        <ChevronRight size={14} />
                      </button>
                    )}
                    {analysis && (
                      <div className="results">
                        <div className="line result-head">
                          <h2>
                            Top locations <span>{result.length}</span>
                          </h2>
                          <div className="inline result-tools">
                            {result.length > 0 && (
                              <button
                                className="flow-quick"
                                aria-label="Traffic"
                                aria-pressed={!!view.flow}
                                onClick={() => {
                                  const mobile = window.innerWidth <= 750
                                  if (!view.flow)
                                    setView(
                                      changeView(view, {
                                        flow: {
                                          ...defaultFlow,
                                          mode: config.trafficMode,
                                          period: config.trafficPeriod,
                                          scope: 'buffer',
                                        },
                                      }),
                                    )
                                  else if (!mobile)
                                    setView(
                                      changeView(view, { hide: ['flow'] }),
                                    )
                                  if (mobile) setMobileMap(true)
                                }}
                              >
                                <Footprints size={15} /> Traffic
                              </button>
                            )}
                            <button
                              onClick={() => setModal('compare')}
                              disabled={!result.length}
                            >
                              <ChartNoAxesColumn size={15} />
                              Compare
                            </button>
                          </div>
                        </div>
                        {result.length > 0 &&
                          analysis.orderBy === 'Farthest from competitors' &&
                          analysis.mappedRivals > 0 && (
                            <p className="note">
                              Farthest from competitors first
                            </p>
                          )}
                        {config.orderBy === 'Farthest from competitors' &&
                          analysis.mappedRivals === 0 && (
                            <p className="note">
                              No competitor names matched. Showing suitability
                              order.
                            </p>
                          )}
                        {trafficActive(config) && (
                          <p className="traffic-note">
                            {config.trafficPeriod} · {config.trafficMode}
                            {config.trafficWeight > 0
                              ? ' · ' + config.trafficWeight + '% of score'
                              : ''}
                            {config.orderBy === 'Highest traffic'
                              ? ' · Highest first'
                              : ''}
                            <br />
                            {(
                              analysis.excluded.trafficMissing ?? 0
                            ).toLocaleString('en-CA')}{' '}
                            sites excluded without counts inside{' '}
                            {formatRadius(config.radius)}.
                          </p>
                        )}
                        {result.map((s, i) => (
                          <article
                            key={s.id}
                            className="site"
                            style={{
                              animationDelay: Math.min(i, 6) * 35 + 'ms',
                            }}
                            onMouseEnter={() => setHot(s.id)}
                            onMouseLeave={() => setHot('')}
                          >
                            <button
                              className="row"
                              onClick={() => focusSite(s)}
                            >
                              <span className="rank">{i + 1}</span>
                              <span className="location">
                                <strong>{s.address}</strong>
                                <small>
                                  {s.mode === 'lease' ? 'Storefront' : 'Parcel'}{' '}
                                  · {s.area}
                                  {analyst
                                    ? ' · ' + s.zone
                                    : s.rule.status === 'Needs review'
                                      ? ' · Check zoning'
                                      : ' '}
                                </small>
                                <small>
                                  {s.people.toLocaleString('en-CA')} residents ·{' '}
                                  {Math.round(s.transit)} m to rail
                                </small>
                                {s.flow && (
                                  <small className="site-flow">
                                    {s.flow.value.toLocaleString('en-CA')}{' '}
                                    {s.flow.mode === 'Pedestrians'
                                      ? 'crossings'
                                      : 'vehicles'}{' '}
                                    · {s.flow.period.toLowerCase()} peak
                                    <br />
                                    {s.flow.metres} m to survey ·{' '}
                                    {s.flow.periods[s.flow.period].date}
                                  </small>
                                )}
                                {competition.mode === 'all' &&
                                  s.nearestRival && (
                                    <small className="nearest-rival">
                                      Nearest · {s.nearestRival} ·{' '}
                                      {s.nearestRivalMetres.toLocaleString(
                                        'en-CA',
                                      )}{' '}
                                      m
                                    </small>
                                  )}
                                {(competition.mode !== 'off' ||
                                  config.radius !== 500 ||
                                  config.maxRivals != null ||
                                  config.minShops > 0) && (
                                  <small className="buffer-totals">
                                    <span>
                                      {formatRadius(config.radius)} ·{' '}
                                      {s.shops.toLocaleString('en-CA')} shops
                                    </span>
                                    {' · '}
                                    <span>
                                      {s.competition} possible{' '}
                                      {s.competition === 1 ? 'rival' : 'rivals'}
                                    </span>
                                  </small>
                                )}
                                {config.minSchool > 0 && (
                                  <small>
                                    {Math.round(s.school)} m to nearest school
                                  </small>
                                )}
                                {s.proximity?.map((hit, i) => (
                                  <small key={i}>
                                    {hit.metres} m to {hit.name}
                                  </small>
                                ))}
                              </span>
                              <Score value={s.score} />
                            </button>
                            {bookmark(s)}
                          </article>
                        ))}
                        {!result.length && (
                          <div className="stack">
                            <p>No sites match these filters.</p>
                            <button
                              className="primary"
                              onClick={() => setModal('filters')}
                            >
                              Adjust filters
                            </button>
                            {config.mode !== 'build' &&
                              config.zoning !== 'All districts' && (
                                <button
                                  className="outline"
                                  onClick={() =>
                                    patch({ zoning: 'All districts' })
                                  }
                                >
                                  Include unchecked districts
                                </button>
                              )}
                          </div>
                        )}
                        <p className="note">
                          Residents are estimates within{' '}
                          {formatRadius(config.radius)}.{' '}
                          {config.mode === 'all'
                            ? 'Includes surveyed storefronts and potential redevelopment parcels. Verify availability and permitted use.'
                            : config.mode === 'lease'
                              ? 'Vacant in the spring 2026 survey. Confirm availability and approved use.'
                              : 'Redevelopment scenarios only. Check acquisition, occupancy and setbacks.'}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="bottom">
                {error && (
                  <div role="alert">
                    <span>
                      {error}{' '}
                      {access?.enabled &&
                        /chat.*(limit|busy)|Other searches are running/i.test(
                          error,
                        ) && (
                          <button onClick={() => setModal('settings')}>
                            Enter access code
                          </button>
                        )}
                    </span>
                    <button
                      aria-label="Dismiss error"
                      onClick={() => setError('')}
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}
                <form
                  className="composer"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (meta.openai && text.trim() && !busy)
                      go(config, text.trim())
                  }}
                >
                  <textarea
                    rows="2"
                    maxLength={2000}
                    aria-label="Ask Sitewise"
                    ref={field}
                    disabled={!meta.openai}
                    placeholder={
                      meta.openai
                        ? path.length
                          ? 'Refine your search or ask about a site…'
                          : 'Describe your business or ask a question…'
                        : 'Connect an OpenAI API key to chat'
                    }
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault()
                        if (!busy) e.currentTarget.form.requestSubmit()
                      }
                    }}
                  />
                  <div className="line">
                    <button
                      className="agent"
                      type="button"
                      onClick={() => setModal('settings')}
                    >
                      <span className={meta.openai ? '' : 'offline'} />
                      GPT-6 Luna
                      {!meta.openai
                        ? ' · Key required'
                        : access?.until
                          ? ' · Unlimited'
                          : ''}
                    </button>
                    {busy ? (
                      <button
                        type="button"
                        key="stop"
                        aria-label="Stop response"
                        className="send stop"
                        onClick={stopReply}
                      >
                        <Square size={14} fill="currentColor" />
                      </button>
                    ) : (
                      <button
                        disabled={!meta.openai || !text.trim()}
                        className="send"
                        type="submit"
                        key="send"
                        aria-label="Send question"
                      >
                        <ArrowUp size={20} />
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </>
          )}
        </aside>
        <MapView
          {...{
            context,
            picked,
            meta,
            analysis: preview,
            view,
            setView,
            competitorLayer,
            competition,
            mapRevision,
            mapCommand,
            mapAction: mapAction?.turn === journal.active ? mapAction : null,
            analyst,
            hot,
            setHot,
            focus,
            mobileMap,
            setMobileMap,
          }}
          editRadius={() => !busy && setModal('filters')}
          onSelect={(site) => focusSite(site, pending?.analysis?.config)}
          filterArea={setArea}
        />
      </main>
      <button
        className="mobile-switch"
        onClick={() => setMobileMap(!mobileMap)}
      >
        {mobileMap ? <MessageCircle size={17} /> : <MapIcon size={17} />}
        {mobileMap ? 'Assistant' : 'Map'}
      </button>
      {modal && (
        <Modal
          title={
            {
              settings: 'Settings',
              guide: 'Project guide',
              rules: 'Zoning rules',
              filters: 'Search filters',
              history: 'Chat history',
              saved: 'Saved locations',
              compare: 'Compare locations',
              trace: 'Analysis details',
            }[modal]
          }
          wide={modal === 'compare' || modal === 'guide'}
          close={close}
        >
          {modal === 'settings' && (
            <Config
              {...{ meta, mode, access }}
              onAccess={(updated) => {
                setAccess(updated)
                setError('')
              }}
              guide={() => setModal('guide')}
            />
          )}
          {modal === 'guide' && <Guide meta={meta} />}
          {modal === 'rules' && <Guide meta={meta} initialTab="Rules" />}
          {modal === 'trace' && (
            <Trace
              analysis={inspected ? inspected.analysis : preview}
              trace={inspected?.trace ?? pending?.trace ?? trace}
              meta={meta}
              guide={() => setModal('guide')}
            />
          )}
          {modal === 'filters' && (
            <Filters meta={meta} initial={config} apply={go} />
          )}
          {modal === 'history' && (
            <HistoryList
              {...{ journal, restore, unavailable }}
              clear={() => resetSearch(true)}
              disabled={busy}
            />
          )}
          {modal === 'saved' && (
            <>
              {!saved.length && (
                <div className="empty">
                  <Bookmark size={32} />
                  <h3>Your shortlist is empty</h3>
                  <p>Bookmark a location to keep it on this device.</p>
                </div>
              )}
              {saved.map(({ site: s, config: c }) => (
                <article className="site" key={s.id}>
                  <button
                    className="row"
                    onClick={() => {
                      focusSite(s, c)
                    }}
                  >
                    <span className="location">
                      <strong>{s.address}</strong>
                      <small>
                        {c.business} · {s.mode} · {s.area}
                      </small>
                    </span>
                    <Score value={s.score} />
                  </button>
                  {bookmark(s, c)}
                </article>
              ))}
              {rows.length > 1 && <Compare sites={rows} saved />}
            </>
          )}
          {modal === 'compare' && (
            <Compare
              sites={comparison ?? result}
              onExport={() =>
                download({ ...analysis, results: comparison ?? result })
              }
              onSelect={focusSite}
            />
          )}
        </Modal>
      )}
    </div>
  )
}
const root = createRoot(document.getElementById('root'))
fetch('/api/meta')
  .then((r) => r.json())
  .then((meta) => root.render(<App meta={meta} />))
  .catch(() =>
    root.render(
      <p>Sitewise could not load the map data. Please reload in a moment.</p>,
    ),
  )
