import { TrafficProfile, TrafficComparison } from './Traffic'
import { modes, periods, trafficActive } from '../shared/traffic'
import { formatRadius } from './units.js'
import { Nearby } from './Context'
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
    dialog.current.showModal()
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
          <button onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="modal-content">{children}</div>
      </section>
    </dialog>
  )
}
const num = (n) => n.toLocaleString('en-CA')
export function Score({ value }) {
  return (
    <span
      className={'score ' + (value < 60 ? 'fair' : value < 75 ? 'good' : '')}
      title="Suitability score out of 100"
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
export function Filters({ meta, initial, apply }) {
  const [c, set] = useState(initial)
  const profile = meta.catalog.find((b) => b.name === c.business)
  const invalidWeights = c.customWeights?.every((w) => !w)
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
          <option key={o}>{o}</option>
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
        placeholder={optional ? 'Any' : undefined}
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
        apply(c)
      }}
    >
      <section className="buffer-controls">
        <div className="two">
          {number('radius', 'Buffer radius (m)', 50000, 1)}
          {number('limit', 'Results (1–30)', 30, 1)}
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
          Recalculate residents, storefronts and possible rivals around each
          site. Counts stop at the edge of the dataset.
        </p>
      </section>
      <details
        className="advanced"
        open={
          !!(
            initial.minResidents ||
            initial.minShops ||
            initial.maxRivals != null ||
            initial.customWeights
          )
        }
      >
        <summary>Buffer thresholds &amp; scoring</summary>
        <div className="two">
          {number('minResidents', 'Min. residents')}
          {number('minShops', 'Min. storefronts')}
          {number('maxRivals', 'Max. possible rivals', undefined, 0, true)}
        </div>
        <div className="line">
          <h3>Factor weights</h3>
          <button
            className="weight-action"
            type="button"
            onClick={() =>
              set({
                ...c,
                priority: 'Balanced',
                customWeights: c.customWeights ? null : [...profile.weights],
              })
            }
          >
            {c.customWeights ? 'Use profile' : 'Customize'}
          </button>
        </div>
        {c.customWeights && (
          <div className="two">
            {meta.factors.map((name, i) => (
              <label key={name}>
                {name}
                <input
                  type="number"
                  required
                  min={0}
                  max={100}
                  step="any"
                  value={c.customWeights[i]}
                  onChange={(e) =>
                    set({
                      ...c,
                      customWeights: c.customWeights.map((n, j) =>
                        i === j
                          ? e.target.value === ''
                            ? ''
                            : Number(e.target.value)
                          : n,
                      ),
                    })
                  }
                />
              </label>
            ))}
          </div>
        )}
        <p>
          {invalidWeights
            ? 'Give at least one factor a positive weight.'
            : c.customWeights
              ? 'Weights are normalized to 100%. Choosing a priority restores profile weights.'
              : 'The business profile sets the weights. Customize them to control how the sites rank.'}
        </p>
      </details>
      {select('area', 'Neighbourhood', ['All Vancouver', ...meta.areas])}
      {c.mode === 'build' && (
        <>
          <div className="two">
            {number('floor', 'Total floor area (m²)', 100000, 1, true)}
            {number('height', 'Height (m)', 200, 1, true)}
          </div>
          <p>
            Leave either field blank to skip that check. Limits assume a
            commercial-only building. Lots may be occupied. Review setbacks
            separately.
          </p>
        </>
      )}
      <div className="two">
        {select('priority', 'Prioritize', ['Balanced', ...meta.factors])}
        {select('zoning', 'Zoning screen', [
          'All districts',
          'Reviewed only',
          'Outright only',
        ])}
      </div>
      <p>
        Reviewed districts include C-1, C-2, C-2A and C-2C1. Outright use still
        requires site checks. Construction only covers these districts.
      </p>
      {select('orderBy', 'Order results by', [
        'Suitability',
        'Farthest from competitors',
        'Highest traffic',
      ])}
      {c.orderBy === 'Farthest from competitors' && (
        <p>
          Maximize the straight-line distance to the nearest possible rival in
          the Vancouver survey, even beyond the buffer. Suitability breaks ties.
        </p>
      )}
      <details className="advanced" open={trafficActive(c)}>
        <summary>Traffic &amp; scoring</summary>
        <div className="two">
          {select('trafficMode', 'Traffic type', modes)}
          {select('trafficPeriod', 'Peak period', periods)}
          {number('trafficWeight', 'Traffic weight (%)', 100)}
          {number('minTraffic', 'Min. per peak hour', 100000)}
        </div>
        <p>
          The closest measured junction inside your buffer supplies the count. A
          positive weight reserves that share of the score for traffic. A
          minimum, weight or traffic order requires survey coverage.
        </p>
      </details>
      <h3>Distance preferences</h3>
      {c.distances.map(({ name, category, target, relation, metres }, i) => (
        <div key={i} className="line">
          <p>
            {name || category || target} · {relation} {num(metres)} m
          </p>
          <button
            type="button"
            aria-label={'Remove distance to ' + (name || category || target)}
            onClick={() =>
              set({
                ...c,
                distances: c.distances.filter((_, idx) => idx !== i),
              })
            }
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <div className="two">
        {number('maxTransit', 'Max. to rapid transit (m)', 10000)}
        {number('minSchool', 'Min. from a school (m)', 5000)}
      </div>
      {number('separation', 'Minimum spacing between results (m)', 5000)}
      <p>
        Zero turns a preference off. These are straight-line distances you
        choose, independent of city regulations.
      </p>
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
          Reset filters
        </button>
        <button type="submit" disabled={invalidWeights} className="primary">
          Apply filters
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
      <h3>Chat access</h3>
      {unlocked ? (
        <>
          <p role="status">
            <Check size={16} /> Unlimited chat on this browser
          </p>
          <button className="outline" disabled={busy}>
            Return to public limits
          </button>
        </>
      ) : (
        <>
          <p>
            Enter a code to lift the shared chat limits for up to 12 hours on
            this browser.
          </p>
          <div className="inline">
            <input
              name="code"
              type="password"
              autoComplete="off"
              placeholder="Access code"
              aria-label="Chat access code"
              required
              maxLength={200}
            />
            <button className="primary" disabled={busy}>
              {busy ? 'Checking…' : 'Unlock'}
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export function Config({ meta, mode, guide, access, onAccess }) {
  return (
    <div className="stack">
      <h3>Workspace</h3>
      {mode}
      <p>
        Analyst mode adds the MCP log, factor weights, projected coordinates and
        spatial export.
      </p>
      {access?.enabled && meta.openai && (
        <ChatAccess access={access} onAccess={onAccess} />
      )}
      <h3>Chat history</h3>
      <p>
        This browser keeps up to 80 recent answers and their maps, depending on
        available storage. Start a new chat with the pencil. Use History to
        reopen an answer or clear the saved conversations.
      </p>
      <h3>OpenAI · GPT-6 Luna</h3>
      <p>
        {meta.openai
          ? 'When you send a message, Sitewise shares recent conversation, search settings and relevant tool results with OpenAI. Map controls and filters run without an API call.'
          : 'Chat requires OPENAI_API_KEY in the server’s .env file. Restart the server after adding it. Map layers and saved sites remain available.'}
      </p>
      <p>
        Try “Find a gym in Kitsilano”, “Use a 2 km buffer”, “Compare #1 and #2”
        or “Why #1?”
      </p>
      <button className="outline" onClick={guide}>
        <BookOpen size={17} />
        Open project guide
      </button>
    </div>
  )
}
const source = (url, text) => (
  <a className="link" target="_blank" rel="noreferrer" href={url}>
    {text}
    <ArrowUpRight size={14} />
  </a>
)
export function Details({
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
}) {
  const [tab, setTab] = useState(initialTab)
  const r = s.rule
  return (
    <div className="details">
      <div className="line">
        <button onClick={back}>
          <ArrowLeft size={17} />
          All results
        </button>
        {bookmark}
      </div>
      <div className="line">
        <h1>{s.address}</h1>
        <Score value={s.score} />
      </div>
      <p>
        {s.area} · {c.business} ·{' '}
        {s.mode === 'lease' ? 'Lease' : 'Construction'}
      </p>
      <div className="site-actions">
        <button className="outline phone" onClick={showMap}>
          View on map
        </button>
        <button className="outline" onClick={showPanorama}>
          <View size={16} />
          View site in 360°
        </button>
      </div>
      <div className="role detail-tabs">
        {['Overview', 'Nearby', 'Zoning'].map((k) => (
          <button
            className={tab === k ? 'on' : ''}
            key={k}
            onClick={() => setTab(k)}
          >
            {k}
          </button>
        ))}
      </div>
      {tab === 'Nearby' && <Nearby {...{ context, pick, analyst }} />}
      {tab === 'Overview' && (
        <>
          <div className="metrics">
            {[
              [Users, num(s.people), 'Est. residents'],
              [Store, s.shops, 'Active storefronts'],
              [
                TrainFront,
                num(Math.round(s.transit)) + ' m',
                'Nearest station',
              ],
              [BarChart3, s.competition, 'Possible rivals'],
            ].map(([Icon, n, label]) => (
              <div key={label}>
                <Icon size={17} />
                <b>{n}</b>
                <small>{label}</small>
              </div>
            ))}
          </div>
          <p>
            {formatRadius(s.radius)} radius · Population estimated from 2021
            census areas within the dataset. Storefront activity is a proxy for
            passing trade.
          </p>
          {s.proximity?.map(({ name, metres, target }, i) => (
            <p key={i}>
              Nearest matching {target} · {name} · {num(metres)} m
            </p>
          ))}
          <button className="explore" onClick={() => setTab('Nearby')}>
            <Layers size={18} />
            <span>
              <b>Explore surroundings</b>
              <small>Streets, buildings and nearby places</small>
            </span>
            <ChevronRight size={16} />
          </button>
          <TrafficProfile site={s} show={showTraffic} />
          <h3>Suitability breakdown</h3>
          {(s.components.length > 4
            ? [...meta.factors, s.flow.mode + ' · ' + s.flow.period]
            : meta.factors
          ).map((name, i) => (
            <div className="factor" key={name}>
              <div className="line">
                <span>
                  {name}
                  {analyst ? ' · ' + s.weights[i] + '% weight' : ''}
                </span>
                <b>{s.components[i]}</b>
              </div>
              <div>
                <i style={{ width: s.components[i] + '%' }} />
              </div>
            </div>
          ))}
          <p>
            {s.station} station is {num(Math.round(s.transit))} m away. The
            nearest school is {s.schoolName} at {num(Math.round(s.school))} m.
          </p>
          <p>
            {s.nearestRival && (
              <>
                Nearest possible rival · {s.nearestRival} ·{' '}
                {num(s.nearestRivalMetres)} m.{' '}
              </>
            )}
            Possible rivals are estimated from storefront names.{' '}
            {s.examples.length
              ? 'Examples include ' + s.examples.join(', ') + '.'
              : 'No name matches in the survey.'}
          </p>
          {source(
            s.trafficUrl,
            'Legacy study index · ' + s.trafficDistance + ' m away',
          )}
          <p>{s.traffic}</p>
          <button className="outline" onClick={() => setTab('Zoning')}>
            Zoning · {s.zone} · {r.status}
            <ChevronRight size={15} />
          </button>
        </>
      )}
      {tab === 'Zoning' && (
        <>
          <h3>Zoning and permits</h3>
          <div className="rule-box">
            <b>
              {s.zone} · {r.status}
            </b>
            <p>Assumed use · {r.use}</p>
            {r.section ? (
              <p>
                October 2026 schedule §2.1.{' '}
                {r.status === 'Conditional'
                  ? 'Discretionary approval required. '
                  : 'Review the listed use conditions. '}
                {s.zone === 'C-1'
                  ? 'Check local-serving requirements under §2.2.6. '
                  : ''}
                Mixed activities may change the use class.
              </p>
            ) : (
              <p>
                This district has no encoded use check. Confirm permissions with
                the City before proceeding.
              </p>
            )}
            {s.mode === 'build' && (
              <>
                <p>
                  {num(s.lot)} m² parcel · §{r.section} commercial scenario
                </p>
                <p>
                  Baseline height limit {r.height} m · Floor space ratio {r.fsr}
                  .{c.height != null && ' Proposed height ' + c.height + ' m.'}
                  {c.floor != null &&
                    ' Proposed floor space ratio ' +
                      (c.floor / s.lot).toFixed(2) +
                      '.'}
                  {c.height == null &&
                    c.floor == null &&
                    ' No dimensions tested.'}
                </p>
                <p>{r.yard}</p>
              </>
            )}
            {source(
              r.source,
              r.section ? 'Read district schedule' : 'Open zoning library',
            )}
          </div>
          <p>
            {s.mode === 'lease'
              ? 'Surveyed vacant in spring 2026. The mapped point can represent several units. Verify vacancy and approved use.'
              : 'The parcel may be developed or unavailable. Confirm yard dimensions, occupancy and site-specific exceptions.'}{' '}
            Obtain a business licence and verify required permits.
          </p>
          {source(meta.city, 'City licensing guidance')}
        </>
      )}
      {analyst && (
        <>
          <h3>Spatial record</h3>
          <code>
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
          Scores use each saved search’s settings and may have different
          weights.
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
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.id}>
                <td>
                  {onSelect ? (
                    <button onClick={() => onSelect(s)}>{s.address}</button>
                  ) : (
                    s.address
                  )}
                </td>
                <td>{s.mode === 'lease' ? 'Storefront' : 'Parcel'}</td>
                <td>
                  <Score value={s.score} />
                </td>
                <td>{formatRadius(s.radius)}</td>
                <td>{num(s.people)}</td>
                <td>{s.shops}</td>
                <td>{s.competition}</td>
                <td>
                  {s.nearestRivalMetres != null
                    ? num(s.nearestRivalMetres) + ' m'
                    : '—'}
                </td>
                <td>{Math.round(s.transit)} m</td>
                <td>{s.rule.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Nearest rival uses the whole survey. Residents, storefronts and possible
        rivals use each site’s listed radius. Rail distance is measured in a
        straight line. Rivals are possible name matches.
      </p>
      <TrafficComparison sites={sites} />
      {onExport && (
        <button className="outline" onClick={onExport}>
          <Download size={16} />
          Export GeoJSON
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
          flow,
          ...s
        },
        i,
      ) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: {
          ...s,
          rank: i + 1,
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
          <h3>Candidate screening</h3>
          <p>
            {num(analysis.total)} input sites → {num(analysis.eligible)} after
            filters → {analysis.results.length} distinct locations.
            {analysis.config.separation > 0 &&
              ' Minimum spacing ' +
                num(analysis.config.separation) +
                ' m.'}{' '}
            The map shows up to {analysis.config.limit} sites.
          </p>
          <p>
            {formatRadius(analysis.config.radius)} buffer ·{' '}
            {analysis.config.radius === 500
              ? 'Precomputed in QGIS'
              : 'Recalculated from QGIS geometries'}{' '}
            · EPSG:26910. Census polygons are weighted by their overlap with the
            buffer. Counts include only mapped features.
          </p>
          {Object.entries(analysis.excluded)
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div className="line" key={k}>
                <span>
                  {{
                    trafficMissing: 'No measured traffic in buffer',
                    trafficMinimum: 'Below traffic minimum',
                  }[k] ?? 'Excluded by ' + k}
                </span>
                <b>{num(v)}</b>
              </div>
            ))}
        </>
      )}
      <h3>MCP calls for this answer</h3>
      {!trace.length && <p>No tools were called for this reply.</p>}
      {trace.map((t, i) => (
        <details key={i}>
          <summary>{t.name}</summary>
          {t.running && <small>Running…</small>}
          {t.ms != null && (
            <small>
              {t.error ? 'Failed' : 'Completed'} · {t.ms} ms
            </small>
          )}
          <p>{meta.tools.find((x) => x.name === t.name)?.description}</p>
          <pre>
            {JSON.stringify({ input: t.args, output: t.output }, null, 2)}
          </pre>
        </details>
      ))}
      <button className="outline" onClick={guide}>
        <BookOpen size={16} />
        Explore QGIS workflow
      </button>
    </div>
  )
}
export function Guide({ meta, initialTab = 'QGIS workflow' }) {
  const [tab, set] = useState(initialTab)
  const cnt = meta.counts
  return (
    <div className="stack">
      <div className="role tabs">
        {['QGIS workflow', 'MCP tools', 'Rules', 'Data'].map((t) => (
          <button
            key={t}
            onClick={() => set(t)}
            className={tab === t ? 'on' : ''}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'QGIS workflow' && (
        <>
          <p>
            Built with QGIS {cnt.qgis}. Download both files into the same
            folder, then open Sitewise.qgz. Add an exported GeoJSON to see your
            rankings over the source layers.
          </p>
          <div className="inline">
            <a className="outline" href="/gis/Sitewise.qgz" download>
              <Download size={16} />
              QGIS project
            </a>
            <a className="outline" href="/gis/Vancouver.gpkg" download>
              <Download size={16} />
              GeoPackage
            </a>
          </div>
          {[
            [
              'Prepare the layers',
              'Reproject WGS 84 data to NAD83 / UTM zone 10N (EPSG:26910) in metres. Fix polygon geometries and create spatial indexes.',
            ],
            [
              'Find potential sites',
              'Keep ' +
                cnt.lease +
                ' surveyed vacancies, excluding under-construction units. Intersect ' +
                num(cnt['property-parcel-polygons']) +
                ' parcels with four commercial districts. Keep addressed parcels with ≥99% in one district, then use Point on Surface.',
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
              'Start with all sites. Apply only the requested use, height, floor space and distance filters. Scale residents to 10,000, use the square root of shops divided by 200, reduce rail access to zero at 1,800 m, and divide 100 by (1 + rivals / 5). Clamp each to 0–100. Normalize custom weights or triple a chosen priority in the business profile. Show distinct points in score order or sort by decreasing distance to the nearest competitor across the survey. Apply minimum spacing only when requested.',
            ],
          ].map(([title, text], i) => (
            <div className="step" key={title}>
              <span className="rank">{i + 1}</span>
              <div>
                <b>{title}</b>
                <p>{text}</p>
              </div>
            </div>
          ))}
          <p>
            Scores are a teaching model. They do not predict revenue, walking
            time, pedestrian counts, rent or permit approval.
          </p>
        </>
      )}
      {tab === 'MCP tools' && (
        <>
          <p>
            The site connects an MCP client to the same server available over
            stdio. PyQGIS runs during preparation. The tools query its outputs
            during a chat. The analysis details panel shows actual calls.
          </p>
          {meta.tools.map((t) => (
            <div key={t.name}>
              <code>{t.name}</code>
              <p>{t.description}</p>
            </div>
          ))}
        </>
      )}
      {tab === 'Rules' && (
        <>
          <p>
            Commercial-only baseline assumptions from the October 2026
            schedules. Verify the use mapping, §2.2 conditions, height planes,
            yards, frontage and exceptions. Existing units need approved-use
            checks. No result is a permit.
          </p>
          {Object.entries(meta.districts).map(([z, r]) => (
            <div key={z}>
              {source(
                'https://bylaws.vancouver.ca/Zoning/zoning-by-law-district-schedule-' +
                  z.toLowerCase() +
                  '.pdf',
                z + ' · §2.1 and §' + r.section,
              )}
              <p>
                {r.height} m baseline height · {r.fsr} floor space ratio
                {z === 'C-2C1' ? ' (1.2 for office uses)' : ''}. {r.yard}
              </p>
            </div>
          ))}
          {source(meta.city, 'Business licensing')}
        </>
      )}
      {tab === 'Data' && (
        <>
          <p>
            Contains information licensed under the{' '}
            {source(
              'https://opendata.vancouver.ca/pages/licence/',
              'Open Government Licence – Vancouver',
            )}
            . Storefront locations are approximate parcel centres. Surveyed in
            spring 2026.
          </p>
          {meta.traffic && (
            <p>
              {source(
                'https://vancouver.ca/streets-transportation/traffic-count-data.aspx',
                'City traffic counts',
              )}{' '}
              · {meta.traffic.junctions} intersections. Latest usable peak hours
              per period from 2018–2024. Morning 05–09, afternoon 12–16, evening
              16–24, local time. Survey dates vary. Each time link opens its
              source workbook.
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
                      name.replaceAll('-', ' '),
                    )}
                <b>{num(n)}</b>
              </div>
            ))}
          {source(
            'https://opendata.vancouver.ca/explore/dataset/property-parcel-polygons/',
            'Property parcel polygons · ' +
              num(cnt['property-parcel-polygons']),
          )}
          <p>
            Adapted from Statistics Canada, Census of Population, 2021. This
            does not constitute an endorsement by Statistics Canada. Census
            extract includes surrounding areas. Estimates assume uniform
            population within each polygon.
          </p>
          <p>
            Basemap © OpenStreetMap contributors (ODbL), © OpenMapTiles via
            OpenFreeMap. Analysis uses separate public datasets.
          </p>
        </>
      )}
    </div>
  )
}
