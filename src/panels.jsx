import { RuleEditor, Survey, ActivityEvidence, premisesLabel } from './Fit'
import { bi } from './auditModel'
import { Criteria, Measure, featureName } from './Criteria'
import { TrafficProfile, TrafficComparison } from './Traffic'
import { modes, periods, trafficActive } from '../shared/traffic'
import { formatRadius } from './units.js'
import { Nearby } from './Context'
import {
  ScoreBreakdown,
  Facts,
  unverifiedText,
  measureName,
  archetypeName,
  premisesTypeText,
  occupancyText,
  zoningText,
} from './Premises'
import { SiteName } from './siteName'
import { opener, returnFocus } from './focus'
import { t, iso, metres, serverText, isArabic, toolText } from './i18n.js'
import React, { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  View,
  X,
  Download,
  ChevronRight,
  Layers,
  Check,
  BarChart3,
  ArrowUpRight,
  Users,
  Store,
  TrainFront,
  BookOpen,
} from 'lucide-react'

export function Modal({ title, children, close, wide }) {
  const dialog = useRef()
  useEffect(() => {
    const from = opener()
    dialog.current.showModal()
    return () => returnFocus(from)
  }, [])
  return (
    <dialog
      ref={dialog}
      className={wide ? 'wide' : ''}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <section>
        <div className="modal-head line">
          <h2>{title}</h2>
          <button onClick={close} aria-label={t('Close')}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-content">{children}</div>
      </section>
    </dialog>
  )
}
const num = (n) => n.toLocaleString('en-CA')
export function Score({ value, match }) {
  if (match != null) value = Number(match.toFixed(1))
  return (
    <span
      className={'score ' + (value < 60 ? 'fair' : value < 75 ? 'good' : '')}
      title={
        match != null
          ? bi('Personalized match out of 100', 'درجة المطابقة من 100')
          : t('Suitability score out of 100')
      }
    >
      <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor">
        <rect x="1" y="8" width="3" height="5" rx="1" />
        <rect x="5.5" y="5" width="3" height="8" rx="1" />
        <rect
          x="10"
          y="1"
          width="3"
          height="12"
          rx="1"
          opacity={value < 75 ? 0.3 : 1}
        />
      </svg>
      {value}
    </span>
  )
}
const distinctOptions = {
  premises: 'Building or parcel',
  point: 'Map point',
  address: 'Address',
  street: 'Street',
  neighbourhood: 'Neighbourhood',
}
const diversityOptions = {
  auto: 'Automatic',
  off: 'Off, strict score order',
  neighbourhood: 'Always',
}
const choiceLabels = {
  any: 'No preference',
  prefer: 'Prefer',
  require: 'Require',
  avoid: 'Avoid',
  include: 'Include',
  exclude: 'Exclude',
  only: 'Only these',
  keep: 'Keep, marked unverified',
}
const incomingLabels = {
  exclude: 'Leave out',
  include: 'Include, marked',
}
// The profile weights for this business, with the search's edits applied.
function baseWeights(c, meta, profile) {
  if (profile?.name === c.business && profile.base) return profile.base
  return meta.catalog.find((b) => b.name === c.business)?.weights ?? {}
}
export function effectiveWeights(c, meta, profile) {
  const w = { ...baseWeights(c, meta, profile) }
  for (const { measure, weight } of c.weights ?? [])
    if (weight > 0) w[measure] = weight
    else delete w[measure]
  return Object.entries(w)
}
function Assumptions({ c, set, meta, profile }) {
  const weights = effectiveWeights(c, meta, profile)
  const total = weights.reduce((sum, [, w]) => sum + (w > 0 ? w : 0), 0)
  const used = new Set(weights.map(([k]) => k))
  const comp = profile?.name === c.business ? profile.competitors : null
  const words =
    c.competitors?.terms ??
    (comp
      ? [
          ...(comp.terms ?? []),
          ...(comp.brands ?? []),
          ...(comp.stems ?? []).map((w) => w + '*'),
        ]
      : null)
  const excluded = c.competitors?.exclude ?? comp?.exclude ?? []
  const setWeight = (measure, weight) =>
    set({
      ...c,
      customWeights: null,
      priority: 'Balanced',
      weights: [
        ...Object.keys(baseWeights(c, meta, profile))
          .filter((k) => !used.has(k))
          .map((k) => ({ measure: k, weight: 0 })),
        ...weights
          .filter(([k]) => k !== measure)
          .map(([k, w]) => ({ measure: k, weight: w })),
        { measure, weight },
      ],
    })
  const list = (text) =>
    text
      .split(/[,،\n]/)
      .map((w) => w.trim())
      .filter(Boolean)
  return (
    <section className="assumptions">
      <div className="line">
        <h3>{t('Business assumptions')}</h3>
        {(c.weights || c.competitors || c.customWeights || c.archetype) && (
          <button
            className="weight-action"
            type="button"
            onClick={() =>
              set({
                ...c,
                weights: null,
                competitors: null,
                customWeights: null,
                archetype: null,
              })
            }
          >
            {t('Use profile')}
          </button>
        )}
      </div>
      {profile?.name === c.business && profile.customers && (
        <p>
          {t('Assumed customers: {who}', { who: t(profile.customers) })}
          {profile.archetype &&
            ' · ' +
              t('Closest profile: {name}', {
                name: archetypeName(profile.archetype),
              })}
        </p>
      )}
      {c.customWeights && (
        <p>
          {t(
            'Four legacy weights from chat are active. Editing a measure replaces them.',
          )}
        </p>
      )}
      {!meta.catalog.some((b) => b.name === c.business) && (
        <label>
          {t('Start from the profile for')}
          <select
            value={c.archetype ?? profile?.archetype ?? 'general'}
            onChange={(e) =>
              set({ ...c, archetype: e.target.value, weights: null })
            }
          >
            {meta.archetypes.map((a) => (
              <option key={a} value={a}>
                {archetypeName(a)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="weights">
        {weights.map(([k, w]) => (
          <label key={k} className="weight-row">
            <span>
              {measureName(meta, k)}
              <small>
                {total > 0 ? ' · ' + Math.round((100 * w) / total) + '%' : ''}
              </small>
            </span>
            <input
              type="number"
              min={0}
              max={100}
              step="any"
              value={w}
              onChange={(e) =>
                setWeight(k, e.target.value === '' ? 0 : Number(e.target.value))
              }
            />
          </label>
        ))}
      </div>
      <label>
        {t('Add a measure')}
        <select
          value=""
          onChange={(e) => e.target.value && setWeight(e.target.value, 10)}
        >
          <option value="">{t('Choose…')}</option>
          {Object.keys(meta.measures)
            .filter((k) => !used.has(k))
            .map((k) => (
              <option key={k} value={k}>
                {measureName(meta, k)}
              </option>
            ))}
        </select>
      </label>
      <p>
        {t(
          'Weights are relative and shown as shares. Zero removes a measure. Each measure is a percentile among the eligible sites, so a site is compared with the others in this search.',
        )}
      </p>
      {words && (
        <>
          <label>
            {t('Competitor names contain')}
            <textarea
              rows={2}
              dir="auto"
              value={words.join(', ')}
              onChange={(e) =>
                set({
                  ...c,
                  competitors: {
                    ...c.competitors,
                    terms: list(e.target.value),
                    exclude: excluded,
                  },
                })
              }
            />
          </label>
          <label>
            {t('But not')}
            <input
              dir="auto"
              value={excluded.join(', ')}
              onChange={(e) =>
                set({
                  ...c,
                  competitors: {
                    ...c.competitors,
                    terms: words,
                    exclude: list(e.target.value),
                  },
                })
              }
            />
          </label>
          <p>
            {t(
              'Whole words, separated by commas. End a word with * to match inside longer names. OpenStreetMap categories still count, and a place in both sources counts once.',
            )}
          </p>
        </>
      )}
    </section>
  )
}
function PremisesControls({ c, set, meta, profile }) {
  const p = { ...meta.premisesDefaults, ...c.premises }
  const lease = c.mode !== 'build',
    build = c.mode !== 'lease'
  const choice = (key, title, options, labels = choiceLabels) => (
    <label>
      {title}
      <select
        value={p[key]}
        onChange={(e) =>
          set({ ...c, premises: { ...c.premises, [key]: e.target.value } })
        }
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {t(labels[o])}
          </option>
        ))}
      </select>
    </label>
  )
  const open = Object.entries(c.premises ?? {}).some(
    ([k, v]) => v !== meta.premisesDefaults[k],
  )
  // What the business profile already favours, so "prefer" reads as a
  // strengthening rather than a no-op.
  const fit = profile?.name === c.business ? profile.premisesFit : null
  return (
    <details className="advanced" open={open}>
      <summary>{t('Premises')}</summary>
      <h4>{t('Kind of space')}</h4>
      <div className="two">
        {choice('streetFront', t('Street-facing'), [
          'any',
          'prefer',
          'require',
          'avoid',
        ])}
        {choice('shoppingCentre', t('In a shopping centre'), [
          'any',
          'prefer',
          'require',
          'avoid',
        ])}
        {choice('mainStreet', t('On a main street'), [
          'any',
          'prefer',
          'require',
          'avoid',
        ])}
      </div>
      {fit && (fit.streetFront > 0 || fit.shoppingCentre > 0) && (
        <p>
          {fit.shoppingCentre > 0 && fit.streetFront > 0
            ? t(
                'This profile already favours street-facing space and shopping centres. Prefer doubles that weight.',
              )
            : fit.shoppingCentre > 0
              ? t(
                  'This profile already favours shopping centres. Prefer doubles that weight.',
                )
              : t(
                  'This profile already favours street-facing space. Prefer doubles that weight.',
                )}
        </p>
      )}
      <h4>{t('Whether it is free')}</h4>
      <div className="two">
        {build &&
          choice('emptyParcel', t('Potentially vacant land'), [
            'any',
            'prefer',
            'require',
          ])}
        {lease &&
          choice('underConstruction', t('Units under construction'), [
            'include',
            'exclude',
            'only',
          ])}
        {lease &&
          choice(
            'incoming',
            t('Units with an incoming business'),
            ['exclude', 'include'],
            incomingLabels,
          )}
        {choice('unknown', t('When evidence is unknown'), ['keep', 'exclude'])}
      </div>
      <p>
        {t(
          'Street frontage and shopping-centre containment come from building outlines and street distances, so they are inferred, not verified. A site outside every mapped shopping centre counts as unknown, because centres can be unmapped. Potentially vacant land means no mapped building and no survey record, never confirmed bare land. Requiring land keeps parcels only; units under construction keep units only. Unit size, floor and availability are never inferred.',
        )}
      </p>
    </details>
  )
}
export function Filters({ meta, initial, apply, profile: searched }) {
  const [c, set] = useState(initial)
  const invalidWeights =
    c.customWeights?.every((w) => !w) ||
    (c.weights && !effectiveWeights(c, meta, searched).some(([, w]) => w > 0))
  const select = (key, title, opts) => (
    <label>
      {title}
      <select
        value={c[key]}
        onChange={(e) =>
          set({
            ...c,
            [key]: e.target.value,
            ...(key === 'priority' ? { customWeights: null } : {}),
          })
        }
      >
        {opts.map((o) => (
          <option key={o} value={o}>
            {t(o)}
          </option>
        ))}
      </select>
    </label>
  )
  const number = (key, title, max, min = 0, optional = false) => (
    <label>
      {title}
      <input
        type="number"
        required={!optional}
        placeholder={optional ? t('Any') : undefined}
        step={key === 'floor' || key === 'height' ? 'any' : 1}
        value={c[key] ?? ''}
        min={min}
        max={max}
        onChange={(e) =>
          set({
            ...c,
            [key]:
              e.target.value === ''
                ? optional
                  ? null
                  : ''
                : Number(e.target.value),
          })
        }
      />
    </label>
  )
  return (
    <form
      className="filter-form"
      onSubmit={(e) => {
        e.preventDefault()
        apply({ ...c, offset: 0 })
      }}
    >
      <section className="buffer-controls">
        <div className="two">
          {number('radius', t('Buffer radius (m)'), 50000, 1)}
          {number('limit', t('Results (1–30)'), 30, 1)}
        </div>
        <div className="radii">
          {[250, 500, 1000, 2000, 5000].map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={c.radius === m}
              onClick={() => set({ ...c, radius: m })}
            >
              {formatRadius(m)}
            </button>
          ))}
        </div>
        <p>
          {t(
            'Recalculate residents, storefronts and possible rivals around each site. Counts stop at the edge of the dataset.',
          )}
        </p>
      </section>
      <details
        className="advanced"
        open={
          !!(
            initial.minResidents ||
            initial.minShops ||
            initial.maxRivals != null ||
            initial.customWeights ||
            initial.weights ||
            initial.competitors
          )
        }
      >
        <summary>{t('Buffer thresholds & scoring')}</summary>
        <div className="two">
          {number('minResidents', t('Min. residents'))}
          {number('minShops', t('Min. storefronts'))}
          {number('maxRivals', t('Max. possible rivals'), undefined, 0, true)}
        </div>
        <Assumptions c={c} set={set} meta={meta} profile={searched} />
      </details>
      <PremisesControls c={c} set={set} meta={meta} profile={searched} />
      <label className="check">
        <input
          type="checkbox"
          checked={c.confirmedFirst !== false}
          onChange={(e) => set({ ...c, confirmedFirst: e.target.checked })}
        />
        {t(
          'List sites that meet every requirement before sites the data cannot check',
        )}
      </label>
      {select('area', t('Neighbourhood'), ['All Vancouver', ...meta.areas])}
      {c.mode === 'build' && (
        <>
          <div className="two">
            {number('floor', t('Total floor area (m²)'), 100000, 1, true)}
            {number('height', t('Height (m)'), 200, 1, true)}
          </div>
          <p>
            {t(
              'Leave either field blank to skip that check. Limits assume a commercial-only building. Lots may be occupied. Review setbacks separately.',
            )}
          </p>
        </>
      )}
      <div className="two">
        {select('priority', t('Prioritize'), ['Balanced', ...meta.factors])}
        {select('zoning', t('Zoning screen'), [
          'All districts',
          'Reviewed only',
          'Outright only',
        ])}
      </div>
      <p>
        {t(
          'Reviewed districts include C-1, C-2, C-2A and C-2C1. Outright use still requires site checks. Parcels in other districts are screened by land use only and need review.',
        )}
      </p>
      {select('orderBy', t('Order results by'), [
        'Suitability',
        'Farthest from competitors',
        'Highest traffic',
      ])}
      {c.orderBy === 'Farthest from competitors' && (
        <p>
          {t(
            'Maximize the straight-line distance to the nearest possible rival in the City survey or OpenStreetMap, even beyond the buffer. Suitability breaks ties.',
          )}
        </p>
      )}
      <details className="advanced" open={trafficActive(c)}>
        <summary>{t('Traffic & scoring')}</summary>
        <div className="two">
          {select('trafficMode', t('Traffic type'), modes)}
          {select('trafficPeriod', t('Peak period'), periods)}
          {number('trafficWeight', t('Traffic weight (%)'), 100)}
          {number('minTraffic', t('Min. per peak hour'), 100000)}
        </div>
        <p>
          {t(
            'The closest measured junction inside your buffer supplies the count. A positive weight reserves that share of the score for traffic. A minimum, weight or traffic order requires survey coverage.',
          )}
        </p>
      </details>
      <Criteria config={c} set={set} meta={meta} />
      <h3>{t('Distance preferences')}</h3>
      <RuleEditor c={c} set={set} />
      <div className="two">
        {number('maxTransit', t('Max. to rapid transit (m)'), 10000)}
        {number('minSchool', t('Min. from a school (m)'), 5000)}
      </div>
      {number('separation', t('Minimum spacing between results (m)'), 5000)}
      <div className="two">
        <label>
          {t('One result per')}
          <select
            value={c.distinct ?? 'premises'}
            onChange={(e) => set({ ...c, distinct: e.target.value })}
          >
            {Object.entries(distinctOptions).map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Spread across neighbourhoods')}
          <select
            value={c.diversity ?? 'auto'}
            onChange={(e) => set({ ...c, diversity: e.target.value })}
          >
            {Object.entries(diversityOptions).map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {number('opportunityAreas', t('Opportunity areas to suggest (0–20)'), 20)}
      <p>
        {t(
          'Spreading keeps at most a third of the shortlist in one neighbourhood. Each result keeps its raw rank. Opportunity areas are 250 m cells scored the same way, to investigate beyond listed premises.',
        )}
      </p>
      <p>
        {t(
          'Zero turns a preference off. These are straight-line distances you choose, independent of city regulations.',
        )}
      </p>
      {invalidWeights && (
        <p role="alert">{t('Give at least one factor a positive weight.')}</p>
      )}
      <div className="line actions">
        <button
          type="button"
          onClick={() =>
            set({
              ...meta.defaults,
              business: c.business,
            })
          }
        >
          {t('Reset filters')}
        </button>
        <button type="submit" disabled={invalidWeights} className="primary">
          {t('Apply filters')}
        </button>
      </div>
    </form>
  )
}
function ChatAccess({ access, onAccess }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const unlocked = !!access.until
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const code = unlocked ? null : form.elements.code.value.trim()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error || 'Could not change access.')
      form.reset()
      onAccess(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="chat-access" onSubmit={submit}>
      <h3>{t('Chat access')}</h3>
      {unlocked ? (
        <>
          <p role="status">
            <Check size={16} /> {t('Unlimited chat on this browser')}
          </p>
          <button className="outline" disabled={busy}>
            {t('Return to public limits')}
          </button>
        </>
      ) : (
        <>
          <p>
            {t(
              'Enter a code to lift the shared chat limits for up to 12 hours on this browser.',
            )}
          </p>
          <div className="inline">
            <input
              name="code"
              type="password"
              autoComplete="off"
              placeholder={t('Access code')}
              aria-label={t('Chat access code')}
              required
              maxLength={200}
            />
            <button className="primary" disabled={busy}>
              {busy ? t('Checking…') : t('Unlock')}
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{serverText(error)}</p>}
    </form>
  )
}

export function Config({ meta, mode, guide, access, onAccess, language }) {
  return (
    <div className="stack">
      <h3>{t('Language')}</h3>
      {language}
      <p>
        {t(
          'Arabic switches the whole interface and asks Luna to answer in everyday Arabic. Addresses, place names and GIS identifiers stay as mapped.',
        )}
      </p>
      <h3>{t('Workspace')}</h3>
      {mode}
      <p>
        {t(
          'Analyst mode adds the MCP log, factor weights, projected coordinates and spatial export.',
        )}
      </p>
      {access?.enabled && meta.openai && (
        <ChatAccess access={access} onAccess={onAccess} />
      )}
      <h3>{t('Chat history')}</h3>
      <p>
        {t(
          'This browser keeps up to 80 recent answers and their maps, depending on available storage. Start a new chat with the pencil. Use History to reopen an answer or clear the saved conversations.',
        )}
      </p>
      <h3>
        <bdi>OpenAI · GPT-6 Luna</bdi>
      </h3>
      <p>
        {meta.openai
          ? t(
              'When you send a message, Sitewise shares recent conversation, search settings and relevant tool results with OpenAI. Map controls and filters run without an API call.',
            )
          : t(
              'Chat requires OPENAI_API_KEY in the server’s .env file. Restart the server after adding it. Map layers and saved sites remain available.',
            )}
      </p>
      <p>
        {t(
          'Try “Find a gym in Kitsilano”, “Use a 2 km buffer”, “Compare #1 and #2” or “Why #1?”',
        )}
      </p>
      <button className="outline" onClick={guide}>
        <BookOpen size={17} />
        {t('Open project guide')}
      </button>
    </div>
  )
}
const source = (url, text) => (
  <a className="link" target="_blank" rel="noreferrer" href={url}>
    <bdi>{text}</bdi>
    <ArrowUpRight size={14} />
  </a>
)
export function Details({
  ask,
  s,
  c,
  meta,
  analyst,
  back,
  bookmark,
  showMap,
  showPanorama,
  showTraffic,
  context,
  pick,
  initialTab = 'Overview',
  onTab,
  sites,
}) {
  const [tab, setTab] = useState(initialTab)
  useEffect(() => onTab?.(tab), [tab])
  const r = s.rule
  return (
    <div className="details">
      <div className="line">
        <button onClick={back}>
          <ArrowLeft size={16} />
          {analyst ? t('All results') : t('Place summary')}
        </button>
        {bookmark}
      </div>
      <div className="line">
        <h1 tabIndex={-1}>
          <SiteName site={s} sites={sites} />
        </h1>
        <Score value={s.score} match={s.matchScore} />
      </div>
      <p>
        <bdi>{s.area}</bdi> · {t(c.business)} ·{' '}
        {s.mode === 'lease' ? premisesLabel(c) : t('Construction')}
      </p>
      <div className="site-actions">
        <button className="outline ask-place" onClick={ask}>
          {t('Ask about this place')}
        </button>
        <button className="outline phone" onClick={showMap}>
          {t('View on map')}
        </button>
        <button className="outline" onClick={showPanorama}>
          <View size={16} />
          {t('View site in 360°')}
        </button>
      </div>
      <div className="role detail-tabs">
        {['Overview', 'Nearby', 'Zoning'].map((k) => (
          <button
            className={tab === k ? 'on' : ''}
            key={k}
            onClick={() => setTab(k)}
          >
            {t(k)}
          </button>
        ))}
      </div>
      {tab === 'Nearby' && <Nearby {...{ context, pick, analyst }} />}
      {tab === 'Overview' && (
        <>
          <Survey record={s.premises ?? context?.premises} />
          {s.traits?.type && (
            <p className="premises-kind">
              {[premisesTypeText(s.traits), occupancyText(s.traits)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {s.unverified?.length > 0 && (
            <p className="unverified">
              {t('Unverified requirements')}:{' '}
              {s.unverified.map(unverifiedText).join(' · ')}
            </p>
          )}
          {s.premises?.facts?.length > 0 && (
            <details className="premises-facts" open={analyst}>
              <summary>{t('What is known about these premises')}</summary>
              <Facts facts={s.premises.facts} />
            </details>
          )}
          <ActivityEvidence s={s} />
          {s.matchScore != null && (
            <p>
              {bi('Personalized match', 'درجة المطابقة')} {s.matchScore}/100 ·{' '}
              {t('Suitability')} {s.score} · {bi('Preferences', 'التفضيلات')}{' '}
              {s.preferenceScore}
            </p>
          )}
          <div className="metrics">
            {[
              [Users, num(s.people), 'Est. residents'],
              [Store, s.shops, 'Active storefronts'],
              [TrainFront, metres(Math.round(s.transit)), 'Nearest station'],
              [BarChart3, s.competition, 'Possible rivals'],
            ].map(([Icon, n, label]) => (
              <div key={label}>
                <Icon size={17} />
                <b>{n}</b>
                <small>{t(label)}</small>
              </div>
            ))}
          </div>
          <p>
            {t(
              '{radius} radius · Population estimated from 2021 census areas within the dataset. Storefront activity is a proxy for passing trade.',
              { radius: formatRadius(s.radius) },
            )}
          </p>
          {s.measures
            ?.filter((item) => item.metric !== 'activity')
            .map((item, i) => (
              <p key={i}>
                <Measure item={item} />
              </p>
            ))}
          {s.proximity?.map(({ name, metres: m, target }, i) => (
            <p key={i}>
              {t('Nearest matching {target}', { target: featureName(target) })}{' '}
              ·{' '}
              {name !== target && (
                <>
                  <bdi>{name}</bdi> ·{' '}
                </>
              )}
              {metres(m)}
            </p>
          ))}
          <button className="explore" onClick={() => setTab('Nearby')}>
            <Layers size={18} />
            <span>
              <b>{t('Explore surroundings')}</b>
              <small>{t('Streets, buildings and nearby places')}</small>
            </span>
            <ChevronRight size={16} />
          </button>
          <TrafficProfile site={s} show={showTraffic} />
          <h3>{t('Suitability breakdown')}</h3>
          <ScoreBreakdown s={s} meta={meta} analyst={analyst} />
          <p>
            {t(
              '{station} station is {transit} m away. The nearest school is {school} at {schoolMetres} m.',
              {
                station: iso(s.station),
                transit: num(Math.round(s.transit)),
                school: iso(s.schoolName),
                schoolMetres: num(Math.round(s.school)),
              },
            )}
          </p>
          <p>
            {s.nearestRival && (
              <>
                {t('Nearest possible rival')} · <bdi>{s.nearestRival}</bdi> ·{' '}
                {metres(s.nearestRivalMetres)}.{' '}
              </>
            )}
            {t(
              'Possible rivals combine storefront names and OpenStreetMap categories.',
            )}{' '}
            {s.examples.length
              ? t('Examples include {names}.', {
                  names: s.examples.map(iso).join(isArabic() ? '، ' : ', '),
                })
              : t('No name matches in the survey.')}
          </p>
          {source(
            s.trafficUrl,
            t('Legacy study index · {n} m away', { n: s.trafficDistance }),
          )}
          <p>
            <bdi>{s.traffic}</bdi>
          </p>
          <button className="outline" onClick={() => setTab('Zoning')}>
            {t('Zoning')} · <bdi>{s.zone}</bdi> · {t(r.status)}
            <ChevronRight size={15} />
          </button>
        </>
      )}
      {tab === 'Zoning' && (
        <>
          <h3>{t('Zoning and permits')}</h3>
          <div className="rule-box">
            <b>
              <bdi>{s.zone}</bdi> · {t(r.status)}
            </b>
            <p>
              {t('Assumed use')} · {t(r.use)}
            </p>
            {r.section ? (
              <p>
                {t('October 2026 schedule §2.1.')}{' '}
                {r.status === 'Conditional'
                  ? t('Discretionary approval required.') + ' '
                  : t('Review the listed use conditions.') + ' '}
                {s.zone === 'C-1'
                  ? t('Check local-serving requirements under §2.2.6.') + ' '
                  : ''}
                {t('Mixed activities may change the use class.')}
              </p>
            ) : (
              <p>
                {t(
                  'This district has no encoded use check. Confirm permissions with the City before proceeding.',
                )}
              </p>
            )}
            {s.zoning && (
              <p>
                {zoningText(s.zoning)} ·{' '}
                {t(
                  'Zoning confidence {n}/100 in the score. A screening level, not an approval.',
                  { n: s.zoning.credit },
                )}
              </p>
            )}
            {s.mode === 'build' && r.section && (
              <>
                <p>
                  {t('{lot} m² parcel · §{section} commercial scenario', {
                    lot: num(s.lot),
                    section: r.section,
                  })}
                </p>
                <p>
                  {t(
                    'Baseline height limit {height} m · Floor space ratio {fsr}.',
                    { height: r.height, fsr: r.fsr },
                  )}
                  {c.height != null &&
                    ' ' + t('Proposed height {n} m.', { n: c.height })}
                  {c.floor != null &&
                    ' ' +
                      t('Proposed floor space ratio {n}.', {
                        n: (c.floor / s.lot).toFixed(2),
                      })}
                  {c.height == null &&
                    c.floor == null &&
                    ' ' + t('No dimensions tested.')}
                </p>
                <p>{t(r.yard)}</p>
              </>
            )}
            {source(
              r.source,
              r.section
                ? t('Read district schedule')
                : t('Open zoning library'),
            )}
          </div>
          <p>
            {s.mode === 'lease'
              ? t(
                  'Surveyed vacant in spring 2026. The mapped point can represent several units. Verify vacancy and approved use.',
                )
              : t(
                  'The parcel may be developed or unavailable. Confirm yard dimensions, occupancy and site-specific exceptions.',
                )}{' '}
            {t('Obtain a business licence and verify required permits.')}
          </p>
          {source(meta.city, t('City licensing guidance'))}
        </>
      )}
      {analyst && (
        <>
          <h3>{t('Spatial record')}</h3>
          <code dir="ltr">
            {s.id} · EPSG:26910
            <br />
            {s.x} E · {s.y} N<br />
            {s.lat}, {s.lon} · WGS 84
          </code>
        </>
      )}
    </div>
  )
}
export function Compare({ sites, saved, onSelect, onExport }) {
  return (
    <div className="stack">
      {saved && (
        <p>
          {t(
            'Scores use each saved search’s settings and may have different weights.',
          )}
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {[
                'Site',
                'Type',
                'Score',
                'Radius',
                'Residents',
                'Shops',
                'Rivals',
                'Nearest rival',
                'Rail',
                'Use check',
              ].map((s) => (
                <th key={s}>{t(s)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.id}>
                <td>
                  {onSelect ? (
                    <button onClick={() => onSelect(s)}>
                      <SiteName site={s} sites={sites} />
                    </button>
                  ) : (
                    <SiteName site={s} sites={sites} />
                  )}
                </td>
                <td>{s.mode === 'lease' ? t('Storefront') : t('Parcel')}</td>
                <td>
                  <Score value={s.score} match={s.matchScore} />
                </td>
                <td>{formatRadius(s.radius)}</td>
                <td>{num(s.people)}</td>
                <td>{s.shops}</td>
                <td>{s.competition}</td>
                <td>
                  {s.nearestRivalMetres != null
                    ? metres(s.nearestRivalMetres)
                    : '—'}
                </td>
                <td>{metres(Math.round(s.transit))}</td>
                <td>{t(s.rule.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {t(
          'Nearest rival uses the whole survey. Residents, storefronts and possible rivals use each site’s listed radius. Rail distance is measured in a straight line. Rivals are possible name matches.',
        )}
      </p>
      <TrafficComparison sites={sites} />
      {onExport && (
        <button className="outline" onClick={onExport}>
          <Download size={16} />
          {t('Export GeoJSON')}
        </button>
      )}
    </div>
  )
}
export function download(analysis) {
  if (!analysis) return
  const file = {
    type: 'FeatureCollection',
    features: analysis.results.map(
      (
        {
          lat,
          lon,
          rule,
          components,
          weights,
          examples,
          proximity,
          premises,
          activity,
          measures,
          flow,
          factors,
          tradeoffs,
          stability,
          unverified,
          traits,
          ...s
        },
        i,
      ) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: {
          ...s,
          survey_unit: premises?.unit ?? null,
          premises_kind: premises?.kind ?? null,
          frontage: premises?.frontage?.value ?? null,
          shopping_centre: premises?.mall?.name ?? null,
          building_id: premises?.building?.id ?? null,
          facts: JSON.stringify(premises?.facts ?? []),
          traits: JSON.stringify(traits ?? {}),
          unverified: JSON.stringify(unverified ?? []),
          stability: stability?.stable ?? null,
          rank_low: stability?.low ?? null,
          rank_high: stability?.high ?? null,
          factors: JSON.stringify(factors ?? []),
          ...Object.fromEntries(
            (factors ?? []).flatMap((f) => [
              ['pct_' + f.id, f.percentile],
              ['w_' + f.id, f.weight],
            ]),
          ),
          raw_rank: s.rank,
          availability: premises?.availability ?? null,
          address_records: JSON.stringify(premises?.sameAddress ?? []),
          activity: activity?.value ?? null,
          rank: (analysis.config.offset ?? 0) + i + 1,
          measures: JSON.stringify(measures ?? []),
          junction: flow?.name ?? null,
          traffic_m: flow?.metres ?? null,
          traffic_p95: flow?.p95 ?? null,
          ...Object.fromEntries(
            periods.flatMap((p) =>
              ['pedestrians', 'vehicles', 'time', 'date', 'url'].map((key) => [
                p.toLowerCase() + '_' + key,
                flow?.periods[p]?.[key] ?? null,
              ]),
            ),
          ),
          approval: rule.status,
          source: rule.source,
          criteria: JSON.stringify(analysis.config),
          proximity: JSON.stringify(proximity ?? []),
          weights: weights.join(','),
          components: components.join(','),
        },
      }),
    ),
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(file)], { type: 'application/geo+json' }),
  )
  a.download = 'Sitewise-' + analysis.config.mode + '.geojson'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 500)
}
export function Trace({ analysis, trace, meta, guide }) {
  return (
    <div className="stack">
      {analysis && (
        <>
          <h3>{t('Candidate screening')}</h3>
          <p>
            {t(
              '{total} input sites → {eligible} after filters → {results} distinct locations.',
              {
                total: num(analysis.total),
                eligible: num(analysis.eligible),
                results: analysis.results.length,
              },
            )}
            {analysis.config.separation > 0 &&
              ' ' +
                t('Minimum spacing {n} m.', {
                  n: num(analysis.config.separation),
                })}{' '}
            {t('The map shows up to {n} sites.', { n: analysis.config.limit })}
          </p>
          <p>
            {t('{radius} buffer', {
              radius: formatRadius(analysis.config.radius),
            })}{' '}
            ·{' '}
            {analysis.config.radius === 500
              ? t('Precomputed in QGIS')
              : t('Recalculated from QGIS geometries')}{' '}
            · <bdi>EPSG:26910</bdi>.{' '}
            {t(
              'Census polygons are weighted by their overlap with the buffer. Counts include only mapped features.',
            )}
          </p>
          {Object.entries(analysis.excluded)
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div className="line" key={k}>
                <span>
                  {{
                    criteria: t('Custom rules'),
                    trafficMissing: t('No measured traffic in buffer'),
                    trafficMinimum: t('Below traffic minimum'),
                  }[k] ?? t('Excluded by {key}', { key: k })}
                </span>
                <b>{num(v)}</b>
              </div>
            ))}
        </>
      )}
      <h3>{t('MCP calls for this answer')}</h3>
      {!trace.length && <p>{t('No tools were called for this reply.')}</p>}
      {trace.map((step, i) => (
        <details key={i}>
          <summary>{step.name}</summary>
          {step.running && <small>{t('Running…')}</small>}
          {step.ms != null && (
            <small>
              {step.error ? t('Failed') : t('Completed')} · {step.ms} ms
            </small>
          )}
          <p>
            {toolText(
              step.name,
              meta.tools.find((x) => x.name === step.name)?.description,
            )}
          </p>
          <pre dir="ltr">
            {JSON.stringify({ input: step.args, output: step.output }, null, 2)}
          </pre>
        </details>
      ))}
      <button className="outline" onClick={guide}>
        <BookOpen size={16} />
        {t('Explore QGIS workflow')}
      </button>
    </div>
  )
}
export function Guide({ meta, initialTab = 'QGIS workflow' }) {
  const [tab, set] = useState(initialTab)
  const cnt = meta.counts
  const label = (name) => t(name)
  return (
    <div className="stack">
      <div className="role tabs">
        {['QGIS workflow', 'MCP tools', 'Rules', 'Data'].map((name) => (
          <button
            key={name}
            onClick={() => set(name)}
            className={tab === name ? 'on' : ''}
          >
            {label(name)}
          </button>
        ))}
      </div>
      {tab === 'QGIS workflow' && (
        <>
          <p>
            {t(
              'Built with QGIS {version}. Save Sitewise.qgz and Vancouver.gpkg together, then open Sitewise.qgz. Drag Candidates.gpkg into QGIS for the expanded parcels, shopping centres, grid and premises evidence. Add your exported GeoJSON to see the rankings.',
              { version: cnt.qgis },
            )}
          </p>
          <div className="inline">
            <a className="outline" href="/gis/Sitewise.qgz" download>
              <Download size={16} />
              {t('QGIS project')}
            </a>
            <a className="outline" href="/gis/Vancouver.gpkg" download>
              <Download size={16} />
              Vancouver.gpkg
            </a>
            <a className="outline" href="/gis/Candidates.gpkg" download>
              <Download size={16} />
              Candidates.gpkg
            </a>
          </div>
          {[
            [
              'Prepare the layers',
              'Reproject WGS 84 data to NAD83 / UTM zone 10N (EPSG:26910) in metres. Fix polygon geometries and create spatial indexes.',
            ],
            [
              'Find potential sites',
              'Keep {lease} survey vacancies, including units under construction. Of {parcels} parcels, keep addressed parcels with ≥99% in one district when the district is commercial or historic, or the parcel holds a surveyed storefront. Use Point on Surface. candidates.py records every exclusion and tests each vacancy against building, shopping-centre and street geometry.',
            ],
            [
              'Measure access and demand',
              'Join by location to neighbourhoods and zoning. Intersect census polygons with the selected buffer. QGIS precomputes the default 500 m. Other radii use the same 128-sided geometry and projected layers on the server. Sum population × overlap area ÷ polygon area. Count active stores and measure nearest station and school distance.',
            ],
            [
              'Inspect surroundings',
              'Select a site to see street segments within 250 m and historical building outlines within 200 m. Use Nearby to inspect a feature or click it directly. Distances to buildings and roads are to the closest geometry. Nearby shops, stations and schools use the analysis buffer.',
            ],
            [
              'Explore place categories',
              'Open Explore places or ask for ranked features. Try “Show the closest library and the largest park within 2 km of #2.” Compare the school, storefront, park and station layers with the osm_places point layer. Park distance uses the nearest polygon edge and is zero inside. Area covers the full park. Named origins use a representative point. Wikipedia language counts measure coverage. Building height tags are incomplete.',
            ],
            [
              'Traffic surveys',
              'Join City turning movement workbooks to unambiguous street intersections, project to EPSG:26910 and join neighbourhoods. In traffic_peaks filter to one period before mapping. Each hour is the latest available survey for that junction and period. The nearest measured junction inside the buffer supplies the score. Divide its count by the city’s 95th percentile for that mode and period, cap at 100% and blend by the requested weight. Map colours show observed intensity. Gaps mean unknown coverage.',
            ],
            [
              'Filter, score and spread',
              'Apply the requested use, premises, height, floor space and distance filters first. Requirements the data cannot confirm stay, marked unverified. Each business profile weights its own measures. Every measure becomes a percentile among the eligible sites, 100 being best, and a missing value earns a low credit instead of a perfect one. Order by the unrounded score, keep one result per building or parcel and at most a third per neighbourhood unless turned off. Weight variations report how stable each result is.',
            ],
          ].map(([title, text], i) => (
            <div className="step" key={title}>
              <span className="rank">{i + 1}</span>
              <div>
                <b>{t(title)}</b>
                <p>
                  {t(text, {
                    lease: cnt.lease,
                    parcels: num(cnt['property-parcel-polygons']),
                  })}
                </p>
              </div>
            </div>
          ))}
          <p>
            {t(
              'Scores are a teaching model. They do not predict revenue, walking time, pedestrian counts, rent or permit approval.',
            )}
          </p>
        </>
      )}
      {tab === 'MCP tools' && (
        <>
          <p>
            {t(
              'The site connects an MCP client to the same server available over stdio. PyQGIS runs during preparation. The tools query its outputs during a chat. The analysis details panel shows actual calls.',
            )}
          </p>
          {meta.tools.map((tool) => (
            <div key={tool.name}>
              <code>{tool.name}</code>
              <p>{toolText(tool.name, tool.description)}</p>
            </div>
          ))}
        </>
      )}
      {tab === 'Rules' && (
        <>
          <p>
            {t(
              'Commercial-only baseline assumptions from the October 2026 schedules. Verify the use mapping, §2.2 conditions, height planes, yards, frontage and exceptions. Existing units need approved-use checks. No result is a permit.',
            )}
          </p>
          {Object.entries(meta.districts).map(([z, r]) => (
            <div key={z}>
              {source(
                'https://bylaws.vancouver.ca/Zoning/zoning-by-law-district-schedule-' +
                  z.toLowerCase() +
                  '.pdf',
                iso(z) +
                  ' · ' +
                  t('§2.1 and §{section}', { section: r.section }),
              )}
              <p>
                {t('{height} m baseline height · {fsr} floor space ratio', {
                  height: r.height,
                  fsr: r.fsr,
                })}
                {z === 'C-2C1' ? ' ' + t('(1.2 for office uses)') : ''}.{' '}
                {t(r.yard)}
              </p>
            </div>
          ))}
          {source(meta.city, t('Business licensing'))}
        </>
      )}
      {tab === 'Data' && (
        <>
          <p>
            {t('Contains information licensed under the')}{' '}
            {source(
              'https://opendata.vancouver.ca/pages/licence/',
              'Open Government Licence – Vancouver',
            )}
            .{' '}
            {t(
              'Storefront locations are approximate parcel centres. Surveyed in spring 2026.',
            )}
          </p>
          {meta.traffic && (
            <p>
              {source(
                'https://vancouver.ca/streets-transportation/traffic-count-data.aspx',
                t('City traffic counts'),
              )}{' '}
              ·{' '}
              {t(
                '{n} intersections. Latest usable peak hours per period from 2018–2024. Morning 05–09, afternoon 12–16, evening 16–24, local time. Survey dates vary. Each time link opens its source workbook.',
                { n: meta.traffic.junctions },
              )}
            </p>
          )}
          {Object.entries(cnt)
            .filter(
              ([key]) =>
                ![
                  'lease',
                  'build',
                  'active',
                  'qgis',
                  'qgisLease',
                  'qgisBuild',
                  'cells',
                  'shoppingCentres',
                  'property-parcel-polygons',
                ].includes(key),
            )
            .map(([name, n]) => (
              <div className="line source" key={name}>
                {name === 'census'
                  ? source(
                      'https://www.arcgis.com/home/item.html?id=60744ea8abfb43ccb2e3284e5fb6f832',
                      '2021 Census · Statistics Canada',
                    )
                  : source(
                      'https://opendata.vancouver.ca/explore/dataset/' +
                        name +
                        '/',
                      t(name.replaceAll('-', ' ')),
                    )}
                <b>{num(n)}</b>
              </div>
            ))}
          {source(
            'https://opendata.vancouver.ca/explore/dataset/property-parcel-polygons/',
            t('Property parcel polygons') +
              ' · ' +
              num(cnt['property-parcel-polygons']),
          )}
          <p>
            <bdi lang="en">
              Adapted from Statistics Canada, Census of Population, 2021. This
              does not constitute an endorsement by Statistics Canada.
            </bdi>{' '}
            {isArabic() && (
              <span className="translation">
                {t(
                  'Adapted from Statistics Canada, Census of Population, 2021. This does not constitute an endorsement by Statistics Canada.',
                )}{' '}
              </span>
            )}
            {t(
              'Census extract includes surrounding areas. Estimates assume uniform population within each polygon.',
            )}
          </p>
          <p>
            <bdi>
              Basemap © OpenStreetMap contributors (ODbL), © OpenMapTiles via
              OpenFreeMap.
            </bdi>{' '}
            {t('Analysis uses separate public datasets.')}
          </p>
        </>
      )}
    </div>
  )
}
