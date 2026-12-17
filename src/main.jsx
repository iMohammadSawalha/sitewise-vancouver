import { siteReference } from './mapChat'
import { SearchEvidence, Survey, ActivityEvidence, premisesLabel } from './Fit'
import { bi } from './auditModel'
import { useAttachments } from './Attachments'
import { Evidence } from './Evidence'
import { Measure, preferenceLabel, featureName } from './Criteria'
import { contextLayers } from '../shared/context'
import { useLegacyTraffic } from './Traffic'
import { changeView } from '../shared/map'
import { trafficActive, defaultFlow } from '../shared/traffic'
import { formatRadius } from './units.js'
import {
  t,
  tp,
  num,
  iso,
  serverText,
  setLanguage,
  useLanguage,
  inputDir,
  kindName,
} from './i18n.js'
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
  Languages,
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
import { Start, OwnerBar, OwnerTurn, Choices, Brief } from './Owner'
import './owner.css'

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
      <h2>{t('What would you like to open?')}</h2>
      <p>
        {chat
          ? t(
              'A business name is enough. I’ll map the top locations across Vancouver. You can narrow the results anytime.',
            )
          : t(
              'Start with a Vancouver site search, then use Filters to adjust how locations are ranked. Chat is unavailable.',
            )}
      </p>
      <h3>{chat ? t('Try a question') : t('Explore a sample search')}</h3>
      {(chat ? examples : sampleSearches).map(([Icon, prompt, sample]) => (
        <button key={prompt} onClick={() => start(t(prompt), sample)}>
          <Icon size={18} />
          <span>{t(prompt)}</span>
          <ChevronRight size={15} />
        </button>
      ))}
    </section>
  )
}
// Show the other language in its own script so either reader can find it.
function LanguageToggle() {
  const lang = useLanguage()
  const next = lang === 'ar' ? 'en' : 'ar'
  return (
    <button
      className="lang-toggle"
      lang={next}
      aria-label={lang === 'ar' ? 'English' : 'العربية'}
      title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
      onClick={() => setLanguage(next)}
    >
      <Languages size={18} />
      <span className="lang-full">{lang === 'ar' ? 'English' : 'العربية'}</span>
      <span className="lang-short" aria-hidden="true">
        {lang === 'ar' ? 'EN' : 'عربي'}
      </span>
    </button>
  )
}
function LanguageChoice() {
  const lang = useLanguage()
  return (
    <div className="role" role="group" aria-label={t('Language')}>
      {[
        ['en', 'English'],
        ['ar', 'العربية'],
      ].map(([code, name]) => (
        <button
          key={code}
          lang={code}
          className={lang === code ? 'on' : ''}
          aria-pressed={lang === code}
          onClick={() => setLanguage(code)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
const isMapCommand = (t) =>
  !t.running && !t.error && ['set_map_view', 'map_competitors'].includes(t.name)
function App({ meta }) {
  const lang = useLanguage()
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
  const uploads = useAttachments(meta.openai && !busy, setError)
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
  const [analyst, setAnalyst] = useState(
      () => new URLSearchParams(location.search).get('workspace') === 'analyst',
    ),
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
  const [reference, setReference] = useState(null)
  const [full, setFull] = useState(false)
  const [tools, setTools] = useState(false)
  const mapContext = useRef(null)
  const askPlace = React.useCallback((selection, compose = false) => {
    setReference(selection)
    if (!compose) return
    setFocus(null)
    setMobileMap(false)
    requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
  }, [])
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
    setFull(tab !== 'Overview')
    setReference(siteReference(s))
    setTools(false)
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
    uploads.reset()
    setReference(null)
    setFull(false)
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
    uploads.reset()
    setReference(null)
    select(turn.id, false, !!action, action?.view)
    if (action?.type === 'evidence') {
      setInspected(turn)
      setModal('evidence')
      return
    }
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
  const viewport = useRef(null)
  const go = async (c, message = '') => {
    if (busy) return
    close()
    setFocus(null)
    setHot('')
    if (message) setText('')
    setMapAction(null)
    const retry = await send(
      c,
      message,
      viewport.current?.(),
      message ? uploads.files : [],
      {
        audience: analyst ? 'analyst' : 'owner',
        mapContext: mapContext.current?.(reference),
      },
    )
    if (message && retry === false) uploads.reset()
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
        else if (tools) setTools(false)
        else if (focus) {
          if (!analyst && full) setFull(false)
          else {
            setFocus(null)
            setReference(null)
          }
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [modal, menu, focus, tools, analyst, full])
  useEffect(() => {
    if (!menu || analyst) return
    const dismiss = (event) => {
      if (!event.target.closest('.atlas-menu-toggle,.atlas-menu,.owner-area'))
        setMenu('')
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [menu, analyst])
  const patch = (change) => go({ ...config, offset: 0, ...change })
  useEffect(() => {
    setReference(null)
  }, [analysis])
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
    displayConfig.distances.length +
    (displayConfig.criteria?.length ?? 0) +
    Number(!!displayConfig.distinct && displayConfig.distinct !== 'point')
  const bookmark = (s, c = config) => (
    <button
      className={'bookmark ' + (isSaved(s) ? 'saved' : '')}
      title={isSaved(s) ? t('Remove from saved') : t('Save site')}
      aria-label={
        isSaved(s)
          ? t('Unsave {address}', { address: iso(s.address) })
          : t('Save {address}', { address: iso(s.address) })
      }
      onClick={() => store(s, c)}
    >
      <Bookmark size={17} fill={isSaved(s) ? 'currentColor' : 'none'} />
    </button>
  )
  const setArea = (area) => patch({ area })
  const areaName =
    config.area === 'All Vancouver' ? t('Vancouver, BC') : t(config.area)
  const mode = (
    <div className="role">
      <button
        className={!analyst ? 'on' : ''}
        onClick={() => setAnalyst(false)}
      >
        <BriefcaseBusiness size={16} />
        {t('Business owner')}
      </button>
      <button className={analyst ? 'on' : ''} onClick={() => setAnalyst(true)}>
        <Layers size={16} />
        {t('GIS analyst')}
      </button>
    </div>
  )
  const areaPicker = (
    <div className="selector">
      <button
        className="city-btn"
        title={areaName}
        aria-haspopup="true"
        aria-expanded={menu === 'area'}
        onClick={() => toggle('area')}
      >
        <MapPin size={17} />
        <span>{areaName}</span>
        <ChevronDown size={14} />
      </button>
      {menu === 'area' && (
        <div className="float dropdown areas">
          <small>{t('VANCOUVER, CANADA')}</small>
          {['All Vancouver', ...meta.areas].map((a) => (
            <button key={a} onClick={() => setArea(a)}>
              {t(a)}
              {config.area === a && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
  const panorama = () => {
    setPicked(null)
    setMapAction({ type: 'panorama', turn: journal.active })
    if (window.innerWidth <= 750) setMobileMap(true)
  }
  const details = focus && (
    <Details
      key={focus.id}
      ask={() => askPlace(siteReference(focus), true)}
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
      back={() => (analyst ? setFocus(null) : setFull(false))}
      showMap={() => setMobileMap(true)}
      showPanorama={panorama}
      showTraffic={(flow) => {
        setPicked(null)
        setView(
          changeView(view, {
            flow: {
              ...defaultFlow,
              scope: 'buffer',
              mode: flow?.mode ?? focusConfig.trafficMode ?? 'Pedestrians',
              period: flow?.period ?? focusConfig.trafficPeriod ?? 'Morning',
            },
          }),
        )
        refit((n) => n + 1)
        if (window.innerWidth <= 750) setMobileMap(true)
      }}
    />
  )
  const composer = (
    <div className="bottom">
      {error && (
        <div role="alert">
          <span>
            {serverText(error)}{' '}
            {access?.enabled &&
              /chat.*(limit|busy)|Other searches are running/i.test(error) && (
                <button onClick={() => setModal('settings')}>
                  {t('Enter access code')}
                </button>
              )}
          </span>
          <button aria-label={t('Dismiss error')} onClick={() => setError('')}>
            <X size={15} />
          </button>
        </div>
      )}
      <form
        className={'composer' + (uploads.drag ? ' dragging' : '')}
        onSubmit={(e) => {
          e.preventDefault()
          if (
            meta.openai &&
            (text.trim() || uploads.files.length) &&
            !busy &&
            !uploads.reading
          )
            go(
              config,
              text.trim() ||
                t('Explain the attached workflow and what Sitewise can apply.'),
            )
        }}
      >
        {reference &&
          !busy &&
          (analyst || reference.id !== focus?.id || !focus) && (
            <div className="ask-context">
              <MapPin size={15} />
              <span>{t('Asking about')}</span>
              <bdi title={reference.label}>{reference.label}</bdi>
              <button
                type="button"
                aria-label={t('Clear selected place')}
                onClick={() => {
                  setReference(null)
                  field.current?.focus()
                }}
              >
                <X size={15} />
              </button>
            </div>
          )}
        {!busy && uploads.tray}
        <textarea
          rows="2"
          maxLength={2000}
          aria-label={t('Ask Sitewise')}
          dir={inputDir(text)}
          ref={field}
          disabled={!meta.openai}
          placeholder={
            meta.openai
              ? reference
                ? t('What would you like to know?')
                : uploads.files.length && !busy
                  ? t('Ask about the workflow, or send to explain it…')
                  : !analyst
                    ? path.length
                      ? bi('Ask a follow-up…', 'اكتب سؤالك…')
                      : bi('I want to open…', 'بدي أفتح…')
                    : path.length
                      ? t('Refine your search or ask about a site…')
                      : t('Describe your business or ask a question…')
              : t('Connect an OpenAI API key to chat')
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
          {uploads.picker}
          {(analyst || !meta.openai) && (
            <button
              className="agent"
              type="button"
              onClick={() => setModal('settings')}
            >
              <span className={meta.openai ? '' : 'offline'} />
              <bdi>GPT-6 Luna</bdi>
              {!meta.openai
                ? ' · ' + t('Key required')
                : access?.until
                  ? ' · ' + t('Unlimited')
                  : ''}
            </button>
          )}
          {busy ? (
            <button
              type="button"
              key="stop"
              aria-label={t('Stop response')}
              className="send stop"
              onClick={stopReply}
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              disabled={
                !meta.openai ||
                uploads.reading ||
                (!text.trim() && !uploads.files.length)
              }
              className="send"
              type="submit"
              key="send"
              aria-label={t('Send question')}
            >
              <ArrowUp size={20} />
            </button>
          )}
        </div>
      </form>
    </div>
  )
  const readyChat = turns.length > 0 || !!analysis
  const owner = (
    <aside className="owner-panel" {...uploads.handlers}>
      <OwnerBar
        {...{ menu, toggle, busy }}
        language={<LanguageToggle />}
        open={setModal}
        reset={resetSearch}
        analyst={() => setAnalyst(true)}
        history={journal.items.length}
        hasChat={readyChat || !!focus}
        city={
          <button onClick={() => toggle('area')}>
            <MapPin size={16} />
            {areaName}
            <ChevronRight size={15} />
          </button>
        }
      />
      {menu === 'area' && <div className="owner-area">{areaPicker}</div>}
      {focus && full ? (
        details
      ) : (
        <>
          <div
            className="atlas-scroll"
            key={focus?.id ?? 'chat'}
            ref={feed}
            onScroll={(e) => {
              const b = e.currentTarget
              following.current =
                b.scrollHeight - b.scrollTop - b.clientHeight < 45
            }}
          >
            {focus ? (
              <Brief
                site={focus}
                config={focusConfig}
                back={() => {
                  setFocus(null)
                  setReference(null)
                }}
                bookmark={bookmark(focus, focusConfig)}
                more={() => setFull(true)}
                panorama={panorama}
                rank={result.findIndex((s) => s.id === focus.id) + 1}
                sites={result}
                select={focusSite}
              />
            ) : !readyChat ? (
              <Start
                chat={meta.openai}
                area={areaName}
                start={(title, sample) =>
                  sample ? go({ ...config, ...sample }) : go(config, title)
                }
              />
            ) : (
              <>
                {journal.active &&
                  journal.active !== journal.items.at(-1)?.id &&
                  !busy && (
                    <button
                      className="atlas-subtle"
                      onClick={() => restore(journal.items.at(-1))}
                    >
                      {t('Latest')}
                      <ChevronRight size={15} />
                    </button>
                  )}
                {turns.map((turn, i) => (
                  <OwnerTurn
                    key={turn.id}
                    {...{ turn, restore, busy }}
                    live={turn === pending}
                    latest={i === turns.length - 1}
                  />
                ))}
                {!busy && analysis && (
                  <Choices
                    key={journal.active}
                    {...{ analysis, focusSite, patch }}
                    open={setModal}
                    hot={setHot}
                    collapsed={
                      !!path.at(-1)?.question &&
                      !trace.some((step) => step.name === 'rank_sites')
                    }
                    traffic={() => {
                      setView(
                        changeView(
                          view,
                          view.flow
                            ? { hide: ['flow'] }
                            : { flow: { ...defaultFlow, scope: 'buffer' } },
                        ),
                      )
                      if (window.innerWidth <= 750) setMobileMap(true)
                    }}
                  />
                )}
              </>
            )}
          </div>
          {composer}
        </>
      )}
    </aside>
  )
  return (
    <div
      className={
        'app ' +
        (analyst ? 'lab ' : 'owner ') +
        (tools ? 'tools-open ' : '') +
        (mobileMap ? 'show-map' : '')
      }
      onClick={(e) => {
        if (!e.target.closest('.selector')) setMenu('')
      }}
    >
      {analyst && (
        <header>
          <div className="brand-side">
            <div className="brand">
              <img width="38" height="38" src="/logo.svg" alt="" />
              <span className="brand-name">Sitewise</span>
            </div>
            <div className="divider" />
            {areaPicker}
          </div>
          {mode}
          <nav>
            <LanguageToggle />
            <button
              className="saved-nav"
              aria-label={t('Saved')}
              onClick={() => setModal('saved')}
            >
              <Bookmark size={18} />
              <span>{t('Saved')}</span>
              {saved.length > 0 && <b>{saved.length}</b>}
            </button>
            <div className="divider" />
            <button
              title={t('Project guide')}
              aria-label={t('Project guide')}
              onClick={() => setModal('guide')}
            >
              <CircleHelp size={20} />
            </button>
            <button
              title={t('Settings')}
              aria-label={t('Settings')}
              onClick={() => setModal('settings')}
            >
              <Settings size={19} />
            </button>
          </nav>
        </header>
      )}
      <main>
        {analyst ? (
          <aside {...(!focus ? uploads.handlers : {})}>
            {focus ? (
              details
            ) : (
              <>
                <div className="side-head">
                  <div className="line">
                    <h1>
                      <span className="title-full">{t('Site assistant')}</span>
                      <span className="title-short">{t('Assistant')}</span>
                    </h1>
                    <div className="inline">
                      <button
                        className="history-trigger"
                        disabled={!journal.items.length || busy}
                        title={t('Chat history')}
                        aria-label={t('Chat history')}
                        onClick={() => setModal('history')}
                      >
                        <History size={16} /> <span>{t('History')}</span>
                      </button>
                      <button
                        className="new-chat"
                        title={t('Start a new chat')}
                        aria-label={t('Reset analysis')}
                        onClick={() => resetSearch()}
                      >
                        <SquarePen size={18} />
                      </button>
                    </div>
                  </div>
                  {preview && (
                    <div className="search-summary">
                      <span>
                        {t(displayConfig.business)} ·{' '}
                        {displayConfig.mode === 'lease'
                          ? premisesLabel(displayConfig)
                          : displayConfig.mode === 'build'
                            ? t('New construction')
                            : t('All sites')}
                      </span>
                      <button
                        className="radius-control"
                        aria-label={t(
                          'Change buffer radius, currently {radius}',
                          {
                            radius: formatRadius(displayConfig.radius),
                          },
                        )}
                        onClick={() => setModal('filters')}
                        disabled={busy}
                      >
                        <i />
                        {formatRadius(displayConfig.radius)}
                      </button>
                      <button
                        onClick={() => setModal('filters')}
                        disabled={busy}
                      >
                        <SlidersHorizontal size={15} /> {t('Filters')}
                        {filterCount > 0 ? ' (' + filterCount + ')' : ''}
                      </button>
                    </div>
                  )}
                </div>
                {journal.active &&
                  journal.active !== journal.items.at(-1)?.id &&
                  !busy && (
                    <div className="past-view">
                      <History size={14} /> {t('Viewing an earlier answer')}{' '}
                      <button onClick={() => restore(journal.items.at(-1))}>
                        {t('Latest')} <ChevronRight size={14} />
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
                        {t('MCP log')} ({(pending?.trace ?? trace).length})
                      </button>
                      <button onClick={() => setModal('guide')}>
                        <BookOpen size={15} />
                        {t('QGIS workflow')}
                      </button>
                      <button
                        disabled={!analysis || busy}
                        title={t('Export ranked sites')}
                        aria-label={t('Export ranked sites')}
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
                      {...{ turn, restore, inspect, analyst }}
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
                          {analysis &&
                          trace.some((s) => s.name === 'rank_sites')
                            ? (analysis.config.mode === 'lease'
                                ? t('Analyzed {n} storefronts', {
                                    n: num(analysis.total),
                                  })
                                : analysis.config.mode === 'build'
                                  ? t('Analyzed {n} parcels', {
                                      n: num(analysis.total),
                                    })
                                  : t('Analyzed {n} sites', {
                                      n: num(analysis.total),
                                    })) +
                              (analysis.eligible < analysis.total
                                ? ' · ' +
                                  t('{n} matched', {
                                    n: num(analysis.eligible),
                                  })
                                : '')
                            : t('Analysis details')}
                          <ChevronRight size={14} />
                        </button>
                      )}
                      {analysis && (
                        <div className="results">
                          <div className="line result-head">
                            <h2>
                              {t('Top locations')} <span>{result.length}</span>
                            </h2>
                            <div className="inline result-tools">
                              {result.length > 0 && (
                                <button
                                  className="flow-quick"
                                  aria-label={t('Traffic')}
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
                                  <Footprints size={15} /> {t('Traffic')}
                                </button>
                              )}
                              <button
                                onClick={() => setModal('compare')}
                                disabled={!result.length}
                              >
                                <ChartNoAxesColumn size={15} />
                                {t('Compare')}
                              </button>
                            </div>
                          </div>
                          {config.bounds && (
                            <button
                              className="outline clear-extent"
                              onClick={() => patch({ bounds: null })}
                            >
                              {t('Clear map boundary')} <X size={14} />
                            </button>
                          )}
                          <SearchEvidence
                            analysis={analysis}
                            config={config}
                            patch={patch}
                            edit={() => setModal('filters')}
                            disabled={busy}
                          />
                          {analysis.customProfile && (
                            <p className="note">
                              {t(
                                'General profile with equal weights. Rivals match the business name only. Zoning needs review.',
                              )}
                            </p>
                          )}
                          {analysis.orderBy === 'Distance preferences' &&
                            analysis.results.some(
                              (s) => s.matchScore != null,
                            ) && (
                              <p className="note">{preferenceLabel(config)}</p>
                            )}
                          {config.distances.some((d) =>
                            [
                              'residential building',
                              'residential area',
                              'main road',
                            ].includes(d.target),
                          ) && (
                            <p className="note">
                              {t(
                                'Distances start at the site point. Mapped homes may be incomplete. Road distance is to the centreline.',
                              )}
                            </p>
                          )}
                          {result.length > 0 &&
                            analysis.orderBy === 'Farthest from competitors' &&
                            analysis.mappedRivals > 0 && (
                              <p className="note">
                                {t('Farthest from competitors first')}
                              </p>
                            )}
                          {config.orderBy === 'Farthest from competitors' &&
                            analysis.mappedRivals === 0 && (
                              <p className="note">
                                {t(
                                  'No competitor names matched. Showing suitability order.',
                                )}
                              </p>
                            )}
                          {trafficActive(config) && (
                            <p className="traffic-note">
                              {t(config.trafficPeriod)} ·{' '}
                              {t(config.trafficMode)}
                              {config.trafficWeight > 0
                                ? ' · ' +
                                  t('{n}% of score', {
                                    n: config.trafficWeight,
                                  })
                                : ''}
                              {config.orderBy === 'Highest traffic'
                                ? ' · ' + t('Highest first')
                                : ''}
                              <br />
                              {t(
                                '{n} sites excluded without counts inside {radius}.',
                                {
                                  n: num(analysis.excluded.trafficMissing ?? 0),
                                  radius: formatRadius(config.radius),
                                },
                              )}
                            </p>
                          )}
                          {result.map((s, i) => (
                            <article
                              key={s.id}
                              className={
                                'site' +
                                (reference?.id === s.id ? ' current-place' : '')
                              }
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
                                  <strong>
                                    <bdi>{s.address}</bdi>
                                  </strong>
                                  <small>
                                    {s.mode === 'lease'
                                      ? t('Storefront')
                                      : t('Parcel')}{' '}
                                    · <bdi>{s.area}</bdi>
                                    {analyst ? (
                                      <>
                                        {' · '}
                                        <bdi>{s.zone}</bdi>
                                      </>
                                    ) : s.rule.status === 'Needs review' ? (
                                      ' · ' + t('Check zoning')
                                    ) : (
                                      ' '
                                    )}
                                  </small>
                                  <small>
                                    {t(
                                      '{people} residents · {metres} m to rail',
                                      {
                                        people: num(s.people),
                                        metres: Math.round(s.transit),
                                      },
                                    )}
                                  </small>
                                  <Survey record={s.premises} compact />
                                  <ActivityEvidence s={s} compact />
                                  {s.flow && (
                                    <small className="site-flow">
                                      {s.flow.mode === 'Pedestrians'
                                        ? t('{n} crossings', {
                                            n: num(s.flow.value),
                                          })
                                        : t('{n} vehicles', {
                                            n: num(s.flow.value),
                                          })}{' '}
                                      ·{' '}
                                      {t('{period} peak', {
                                        period: t(s.flow.period.toLowerCase()),
                                      })}
                                      <br />
                                      {bi('Historical', 'تاريخي')} ·{' '}
                                      {t('{n} m to survey', {
                                        n: s.flow.metres,
                                      })}{' '}
                                      ·{' '}
                                      <bdi>
                                        {s.flow.periods[s.flow.period].date}
                                      </bdi>
                                    </small>
                                  )}
                                  {(competition.mode === 'all' ||
                                    config.maxRivals != null ||
                                    config.orderBy ===
                                      'Farthest from competitors') &&
                                    !s.proximity?.some(
                                      (p) => p.target === 'competitor',
                                    ) &&
                                    s.nearestRival && (
                                      <small className="nearest-rival">
                                        {t('Nearest')} ·{' '}
                                        <bdi>{s.nearestRival}</bdi> ·{' '}
                                        {num(s.nearestRivalMetres)} {t('m')}
                                      </small>
                                    )}
                                  {(competition.mode !== 'off' ||
                                    s.proximity?.some(
                                      (p) => p.target === 'competitor',
                                    ) ||
                                    config.radius !== 500 ||
                                    config.maxRivals != null ||
                                    config.minShops > 0) && (
                                    <small className="buffer-totals">
                                      <span>
                                        {formatRadius(config.radius)} ·{' '}
                                        {tp(s.shops, '{n} shop', '{n} shops')}
                                      </span>
                                      {' · '}
                                      <span>
                                        {tp(
                                          s.competition,
                                          '{n} possible rival',
                                          '{n} possible rivals',
                                        )}
                                      </span>
                                    </small>
                                  )}
                                  {config.minSchool > 0 && (
                                    <small>
                                      {t('{n} m to nearest school', {
                                        n: Math.round(s.school),
                                      })}
                                    </small>
                                  )}
                                  {s.measures
                                    ?.filter(
                                      (item) => item.metric !== 'activity',
                                    )
                                    .map((item, i) => (
                                      <small key={i}>
                                        <Measure item={item} />
                                      </small>
                                    ))}
                                  {s.proximity?.map((hit, i) => (
                                    <small
                                      key={i}
                                      className={
                                        config.distances[i]?.metres != null
                                          ? 'fit-rule'
                                          : ''
                                      }
                                    >
                                      {config.distances[i]?.metres != null
                                        ? '✓ ' +
                                          t(hit.relation) +
                                          ' ' +
                                          config.distances[i].metres +
                                          ' ' +
                                          t('m') +
                                          ' · '
                                        : hit.relation === 'far'
                                          ? t('Prefer farther') + ' · '
                                          : t('Prefer closer') + ' · '}
                                      {t('{n} m to {name}', {
                                        n: hit.metres,
                                        name: contextLayers[hit.target]
                                          ? featureName(hit.target) +
                                            ' · ' +
                                            iso(hit.name)
                                          : hit.target ===
                                              'residential building'
                                            ? kindName(hit.target)
                                            : [
                                                  'main road',
                                                  'residential area',
                                                ].includes(hit.target)
                                              ? kindName(hit.target) +
                                                ' · ' +
                                                iso(hit.name)
                                              : iso(hit.name),
                                      })}
                                    </small>
                                  ))}
                                </span>
                                <Score value={s.score} match={s.matchScore} />
                              </button>
                              {bookmark(s)}
                            </article>
                          ))}
                          {(analysis.hasMore || config.offset > 0) && (
                            <div className="result-pages">
                              <button
                                disabled={!config.offset || !!pending}
                                onClick={() =>
                                  patch({
                                    offset: Math.max(
                                      0,
                                      config.offset - config.limit,
                                    ),
                                  })
                                }
                              >
                                {t('Previous sites')}
                              </button>
                              <span>
                                {result.length
                                  ? num((config.offset ?? 0) + 1) +
                                    ' – ' +
                                    num((config.offset ?? 0) + result.length)
                                  : ''}
                              </span>
                              <button
                                disabled={!analysis.hasMore || !!pending}
                                onClick={() =>
                                  patch({
                                    offset: (config.offset ?? 0) + config.limit,
                                  })
                                }
                              >
                                {t('Next sites')}
                              </button>
                            </div>
                          )}
                          {!result.length && (
                            <div className="stack">
                              <p>{t('No sites match these filters.')}</p>
                              <button
                                className="primary"
                                onClick={() => setModal('filters')}
                              >
                                {t('Adjust filters')}
                              </button>
                              {config.mode !== 'build' &&
                                config.zoning !== 'All districts' && (
                                  <button
                                    className="outline"
                                    onClick={() =>
                                      patch({ zoning: 'All districts' })
                                    }
                                  >
                                    {t('Include unchecked districts')}
                                  </button>
                                )}
                            </div>
                          )}
                          <p className="note">
                            {t('Residents are estimates within {radius}.', {
                              radius: formatRadius(config.radius),
                            })}{' '}
                            {config.mode === 'all'
                              ? t(
                                  'Includes surveyed storefronts and potential redevelopment parcels. Verify availability and permitted use.',
                                )
                              : config.mode === 'lease'
                                ? t(
                                    'Vacant in the spring 2026 survey. Confirm availability and approved use.',
                                  )
                                : t(
                                    'Redevelopment scenarios only. Check acquisition, occupancy and setbacks.',
                                  )}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
                {composer}
              </>
            )}
          </aside>
        ) : (
          owner
        )}
        <MapView
          {...{
            context: analyst || full ? context : null,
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
          onOverview={() => {
            setFocus(null)
            setReference(null)
          }}
          toggleTools={() => setTools((v) => !v)}
          tools={tools}
          referencedId={reference?.id}
          mapContext={mapContext}
          askPlace={askPlace}
          viewport={viewport}
          searchBounds={busy ? null : (bounds) => patch({ bounds })}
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
        {mobileMap ? t('Assistant') : t('Map')}
      </button>
      {modal && (
        <Modal
          title={t(
            {
              settings: 'Settings',
              guide: 'Project guide',
              rules: 'Zoning rules',
              filters: 'Search filters',
              history: 'Chat history',
              saved: 'Saved locations',
              compare: 'Compare locations',
              evidence: 'Measurements',
              trace: 'Analysis details',
            }[modal],
          )}
          wide={
            modal === 'evidence' || modal === 'compare' || modal === 'guide'
          }
          close={close}
        >
          {modal === 'evidence' && <Evidence turn={inspected} />}
          {modal === 'settings' && (
            <Config
              {...{ meta, mode, access }}
              language={<LanguageChoice />}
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
              {...{ journal, restore, unavailable, analyst }}
              clear={() => resetSearch(true)}
              disabled={busy}
            />
          )}
          {modal === 'saved' && (
            <>
              {!saved.length && (
                <div className="empty">
                  <Bookmark size={32} />
                  <h3>{t('Your shortlist is empty')}</h3>
                  <p>{t('Bookmark a location to keep it on this device.')}</p>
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
                      <strong>
                        <bdi>{s.address}</bdi>
                      </strong>
                      <small>
                        {t(c.business)} · {t(s.mode)} · <bdi>{s.area}</bdi>
                      </small>
                    </span>
                    <Score value={s.score} match={s.matchScore} />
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
      <p>
        {t('Sitewise could not load the map data. Please reload in a moment.')}
      </p>,
    ),
  )
