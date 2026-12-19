import { siteName, SiteName } from './siteName'
import React, { useEffect, useState, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { X, Workflow, ChevronRight, Download } from 'lucide-react'
import { t, num } from './i18n'
import { formatRadius } from './units'
import { bi, fmt, keyFor, stages, methods, ruleText } from './auditModel'
import { Facts, measureName, stabilityText, zoningText } from './Premises'
import './audit.css'

// Profile weights as measure shares, or the legacy four weights from chat.
const weightText = (c, base = {}) =>
  c.customWeights
    ? bi('Legacy weights', 'أوزان قديمة') + ' ' + c.customWeights.join(' / ')
    : Object.entries(base)
        .map(([k, w]) => k + ' ' + w)
        .join(' · ') +
      (c.weights?.length
        ? ' · ' +
          bi('edited', 'معدلة') +
          ' ' +
          c.weights.map((w) => w.measure + ' ' + w.weight).join(' · ')
        : '') +
      (c.priority !== 'Balanced' ? ' · ' + t(c.priority) + ' × 3' : '')

function exportData(name, content, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = 'sitewise-' + name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function csv(rows, lookup) {
  const fields = [
    'id',
    'address',
    'area',
    'zone',
    'x',
    'y',
    'reason',
    'rule',
    'value',
    'feature',
    'rank',
    'position',
    'score',
    'coverage',
    'orderGroup',
    'requirements',
    'zoning',
    'preference',
    'combined',
    'people',
    'shops',
    'competition',
    'transit',
    'traffic',
    'rival',
    'activity',
    'distances',
    'measures',
    'factors',
  ]
  function cell(v) {
    const text = Array.isArray(v) ? JSON.stringify(v) : String(v ?? '')
    return (
      '"' +
      (typeof v === 'string' && /^\s*[=+@-]/.test(text) ? "'" : '') +
      text.replaceAll('"', '""') +
      '"'
    )
  }
  const lines = rows.map((r) =>
    fields
      .map((k) => cell(k === 'rule' ? lookup.get(keyFor(r))?.rule : r[k]))
      .join(','),
  )
  exportData(
    'decisions.csv',
    '\ufeff' + [fields.join(','), ...lines].join('\r\n'),
    'text/csv;charset=utf-8',
  )
}
const titles = () => [
  bi('Selection', 'الاختيار'),
  bi('Site decisions', 'قرارات المواقع'),
  bi('Score breakdown', 'تفاصيل الدرجات'),
  bi('QGIS methods', 'أساليب QGIS'),
  t('Workflow diagram'),
]
function Stats({ a }) {
  return (
    <div className="audit-stats">
      {[
        [a.total, bi('Screened', 'فُحص')],
        [a.total - a.eligible, bi('Excluded', 'استُبعد')],
        [a.eligible, bi('Eligible', 'مطابق')],
        [a.results.length, bi('Shown', 'معروض')],
      ].map(([n, l]) => (
        <span key={l}>
          <b>{num(n)}</b>
          {l}
        </span>
      ))}
    </div>
  )
}
export function SearchAudit({ turn, Card }) {
  const [tab, setTab] = useState(null)
  const a = turn.analysis
  const config = turn.trace.findLast(
    (s) => s.name === 'rank_sites' && !s.running && !s.error,
  ).args
  return (
    <div className="audit-card">
      {/* One row opens the report, whose tabs hold every count and method. */}
      <button onClick={() => setTab(0)}>
        <Workflow size={17} />
        <span>
          {t('View workflow')} · {t(config.business)}
          <small>{titles().slice(1, 4).join(' · ')}</small>
        </span>
        <ChevronRight size={16} />
      </button>
      {tab != null &&
        createPortal(
          <Report {...{ a, config, tab, setTab, Card }} />,
          document.body,
        )}
    </div>
  )
}
function Report({ a, config, tab, setTab, Card }) {
  const ref = useRef(null)
  const [data, setData] = useState()
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    const controller = new AbortController()
    fetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const d = await r.json()
        const signature = (s) =>
          JSON.stringify([
            s.total,
            s.eligible,
            s.excluded,
            s.orderBy,
            s.results.map((x) => [
              x.id,
              x.score,
              x.people,
              x.shops,
              x.competition,
            ]),
          ])
        if (signature(a) !== signature(d.analysis)) throw Error()
        setData(d)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [])
  const model = useMemo(() => data && stages(data), [data])
  const lookup = useMemo(
    () =>
      model &&
      new Map([...model.filters, ...model.outcomes].map((s) => [s.key, s])),
    [model],
  )
  function showRows(key) {
    setFilter(key)
    setPage(0)
    setQuery('')
    setTab(1)
  }
  const c = data?.analysis.config
  const shown = data?.analysis.results[index]
  const matches =
    tab === 1 && data
      ? data.rows.filter(
          (r) =>
            (!filter || keyFor(r) === filter) &&
            [r.address, siteName(r), r.id, r.zone, r.area]
              .join(' ')
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        )
      : []
  return (
    <dialog
      ref={ref}
      className="audit"
      aria-label={bi('Search audit', 'تدقيق البحث')}
      onClose={() => setTab(null)}
    >
      <div className="audit-head">
        <div>
          <small>rank_sites · EPSG:26910 · {formatRadius(config.radius)}</small>
          <h2>
            {t(config.business)} · {t(config.area)}
          </h2>
        </div>
        <button aria-label={t('Close')} onClick={() => ref.current.close()}>
          <X size={20} />
        </button>
      </div>
      <nav>
        {titles().map((title, i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {title}
          </button>
        ))}
      </nav>
      <div className="audit-body" key={tab}>
        {error ? (
          <p role="alert">
            {bi(
              'Could not reproduce this saved ranking. Run a fresh search to inspect current data.',
              'تعذرت مطابقة نتائج البحث المحفوظ. أعد البحث لفحص البيانات الحالية.',
            )}
          </p>
        ) : !data ? (
          <p role="status">
            {bi(
              'Checking the saved ranking against the GIS snapshot…',
              'جارٍ التحقق من الترتيب المحفوظ باستخدام البيانات المكانية…',
            )}
          </p>
        ) : (
          <>
            {tab === 0 && (
              <>
                <Stats a={a} />
                <h3>{bi('Filter sequence', 'تسلسل التصفية')}</h3>
                <p>
                  {bi(
                    'Each site is counted at its first failed rule. Select a row to inspect excluded sites.',
                    'يُحسب كل موقع عند أول شرط لم يحققه. اختر صفاً لرؤية المواقع المستبعدة.',
                  )}
                </p>
                <div className="audit-line heading">
                  <span>{bi('Rule', 'الشرط')}</span>
                  <span>{bi('Removed', 'المستبعد')}</span>
                  <span>{bi('Remaining', 'المتبقي')}</span>
                </div>
                {model.filters.map((s) => (
                  <button
                    className="audit-line"
                    disabled={!s.n}
                    key={s.key}
                    onClick={() => showRows(s.key)}
                  >
                    <span>
                      <b>{s.label}</b>
                      <small dir="auto">{s.rule}</small>
                      <i
                        style={{ width: (100 * s.remaining) / a.total + '%' }}
                      />
                    </span>
                    <strong>{s.n ? '−' + num(s.n) : '0'}</strong>
                    <b>{num(s.remaining)}</b>
                  </button>
                ))}
                <h3>
                  {bi('Ranking and page selection', 'الترتيب واختيار الصفحة')} ·{' '}
                  {t(a.orderBy)}
                </h3>
                <Ranking {...{ model, c, a }} />
                {model.outcomes.map((s) => (
                  <button
                    className="audit-line outcome"
                    key={s.key}
                    onClick={() => showRows(s.key)}
                  >
                    <span>
                      <b>{s.label}</b>
                      <small>{s.rule}</small>
                    </span>
                    <b>{num(s.n)}</b>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </>
            )}
            {tab === 1 && (
              <>
                <div className="audit-controls">
                  <input
                    type="search"
                    aria-label={bi(
                      'Search site decisions',
                      'بحث في قرارات المواقع',
                    )}
                    placeholder={bi(
                      'Address, site ID, zone or area',
                      'العنوان أو رقم الموقع أو المنطقة',
                    )}
                    value={query}
                    onChange={(e) => {
                      setPage(0)
                      setQuery(e.target.value)
                    }}
                  />
                  <select
                    aria-label={bi('Decision', 'القرار')}
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value)
                      setPage(0)
                    }}
                  >
                    <option value="">{bi('All outcomes', 'كل النتائج')}</option>
                    {[...lookup]
                      .filter(([, s]) => s.n)
                      .map(([key, s]) => (
                        <option key={key} value={key}>
                          {s.label} · {s.rule} ({s.n})
                        </option>
                      ))}
                  </select>
                  <button
                    disabled={!matches.length}
                    onClick={() => csv(matches, lookup)}
                  >
                    <Download size={14} /> CSV
                  </button>
                </div>
                <div className="audit-controls">
                  <b>
                    {num(matches.length)} {bi('records', 'سجل')}
                  </b>
                  <button disabled={!page} onClick={() => setPage(page - 1)}>
                    {bi('Previous', 'السابق')}
                  </button>
                  {page + 1} / {Math.max(1, Math.ceil(matches.length / 40))}
                  <button
                    disabled={matches.length <= (page + 1) * 40}
                    onClick={() => setPage(page + 1)}
                  >
                    {bi('Next', 'التالي')}
                  </button>
                </div>
                {matches.slice(page * 40, page * 40 + 40).map((r) => (
                  <Decision
                    key={r.id}
                    {...{ r, c }}
                    stage={lookup.get(keyFor(r))}
                  />
                ))}
              </>
            )}
            {tab === 2 &&
              (shown ? (
                <>
                  <select
                    aria-label={bi('Inspect score', 'تفاصيل الدرجة')}
                    value={index}
                    onChange={(e) => setIndex(+e.target.value)}
                  >
                    {a.results.map((s, i) => (
                      <option key={s.id} value={i}>
                        #{i + 1} · {siteName(s, a.results)} · {s.id}
                      </option>
                    ))}
                  </select>
                  <Scoring
                    baseWeights={data.baseWeights}
                    meta={data}
                    profile={a.profile}
                    s={shown}
                    row={data.rows.find((r) => r.id === shown.id)}
                    {...{ c, model }}
                  />
                </>
              ) : (
                <button onClick={() => setTab(0)}>
                  {bi(
                    'No shortlisted sites. Inspect exclusions.',
                    'لا توجد مواقع مختارة. راجع أسباب الاستبعاد.',
                  )}
                </button>
              ))}
            {tab === 3 && (
              <>
                <p>
                  {bi(
                    'PyQGIS prepares the GeoPackage offline. The server runs rank_sites on the exported data. This audit replays the saved settings and checks counts and the shortlist.',
                    'يُجهّز PyQGIS البيانات مسبقاً. ينفّذ الخادم rank_sites على البيانات المصدرة. يعيد التدقيق تطبيق الإعدادات ويتحقق من الأعداد والمواقع.',
                  )}
                </p>
                <div className="audit-controls">
                  <a download href="/gis/Sitewise.qgz">
                    Sitewise.qgz
                  </a>
                  <a download href="/gis/Vancouver.gpkg">
                    Vancouver.gpkg
                  </a>
                  <a download href="/gis/Candidates.gpkg">
                    Candidates.gpkg
                  </a>
                  <button
                    onClick={() =>
                      exportData(
                        'ranking.json',
                        JSON.stringify(
                          {
                            tool: 'rank_sites',
                            arguments: c,
                            analysis: data.analysis,
                            methods: methods(data),
                          },
                          null,
                          2,
                        ),
                        'application/json',
                      )
                    }
                  >
                    rank_sites.json
                  </button>
                </div>
                {methods(data).map(([name, method, detail]) => (
                  <section className="audit-method" key={name}>
                    <b>{name}</b>
                    <code dir="ltr">{method}</code>
                    <p>{detail}</p>
                  </section>
                ))}
              </>
            )}
            {tab === 4 && <Card graph={graph(data, model)} executed expanded />}
          </>
        )}
      </div>
    </dialog>
  )
}

function Ranking({ model, c, a }) {
  return (
    <div className="audit-note">
      {model.preferences.length > 0 && (
        <>
          <b>
            {bi(
              'Preferences change rank without excluding sites',
              'التفضيلات تغيّر الترتيب دون الاستبعاد',
            )}
          </b>
          {model.preferences.map((text, i) => (
            <div key={i}>{text}</div>
          ))}
          <p>
            {bi(
              'Weighted midrank percentiles across eligible sites. Near and lower reverse the percentile. Equal values share a rank.',
              'مئينات مرجّحة بين المواقع المطابقة. يُعكس المئين للأقرب والأقل وتتساوى القيم المتطابقة.',
            )}
          </p>
          <code>
            {c.preferenceShare}% × {bi('preference', 'التفضيل')} +{' '}
            {100 - c.preferenceShare}% × {t('Suitability')}
          </code>
        </>
      )}
      <p>
        {bi(
          'Explicit traffic or rival-distance ordering takes priority. Otherwise, with confirmed requirements first, sites whose requirements are met or inferred come before sites where a requirement is unknown. Within each group the preference blend orders when active, then suitability, coverage and site ID. Keep the first passing site in each group and check spacing against all retained points.',
          'الأولوية لترتيب الحركة أو مسافة المنافس إن طُلب. وإلا تأتي المواقع التي تحقق شروطها أو يُستنتج تحقيقها قبل المواقع التي لا تستطيع البيانات فحص أحد شروطها. داخل كل مجموعة يُرتب بالتفضيلات ثم الملاءمة ثم التغطية ثم الرقم. يؤخذ أول موقع يحقق التجميع والتباعد عن كل المواقع المختارة.',
        )}
      </p>
      {a?.ordering && (
        <p>
          {bi('Confirmed requirements first', 'الشروط المؤكدة أولًا')} ·{' '}
          {a.ordering.confirmedFirst ? bi('on', 'مفعّل') : bi('off', 'متوقف')} ·{' '}
          {bi('met', 'متحققة')} {fmt(a.ordering.met)} ·{' '}
          {bi('inferred', 'مستنتجة')} {fmt(a.ordering.inferred)} ·{' '}
          {bi('unknown', 'غير معروفة')} {fmt(a.ordering.unknown)} ·{' '}
          {bi('Zoning confidence weight', 'وزن موثوقية التصنيف')}{' '}
          {fmt(a.ordering.zoningWeight)}%
        </p>
      )}
      {a?.ordering && (
        <code dir="ltr">
          {Object.entries(a.ordering.zoningLevels)
            .map(
              ([k, v]) =>
                k + ' ' + v + ' (' + fmt(a.ordering.zoning?.[k] ?? 0) + ')',
            )
            .join(' · ')}
        </code>
      )}
      {a?.sensitivity && (
        <p>
          {a.sensitivity.consistent
            ? bi(
                'The sensitivity check reproduces this order with unperturbed weights.',
                'فحص الحساسية يعيد هذا الترتيب بالأوزان الأصلية.',
              )
            : bi(
                'The sensitivity check does not reproduce this order. Treat stability as approximate.',
                'فحص الحساسية لا يعيد هذا الترتيب. اعتبر الثبات تقريبيًا.',
              )}
        </p>
      )}
      <code>
        {c.distinct} · ≥ {c.separation} m · offset {c.offset} · limit {c.limit}
      </code>
    </div>
  )
}
function Decision({ r, c, stage }) {
  return (
    <details className="audit-decision">
      <summary>
        <span>
          <span>
            <SiteName site={r} />
          </span>
          <small>
            {r.id} · {r.zone}
          </small>
        </span>
        <span>
          {stage.label}
          <small dir="auto">{stage.rule}</small>
        </span>
        <b>{r.rank ? '#' + r.rank : fmt(r.value)}</b>
      </summary>
      <div>
        <bdi>
          {r.area} · EPSG:26910 · {r.x}, {r.y}
        </bdi>
        {r.value != null && (
          <p>
            {bi('Observed', 'القيمة الفعلية')} · {fmt(r.value)}{' '}
            {['spacing', 'proximity', 'school', 'height', 'transit'].includes(
              r.reason,
            )
              ? 'm'
              : r.reason === 'floor'
                ? 'm²'
                : ''}
          </p>
        )}
        {r.feature && (
          <p>
            {bi('Reference', 'المرجع')} · {r.feature}
          </p>
        )}
        {r.rank && (
          <>
            <p>
              {t('Suitability')} {r.score} · {t('Residents')} {fmt(r.people)} ·{' '}
              {t('Active storefronts')} {r.shops} · {t('Possible competitors')}{' '}
              {r.competition} · {t('Rapid transit')} {r.transit} m
            </p>
            {r.combined != null && (
              <p>
                {bi('Preference', 'التفضيل')} {fmt(r.preference)} ·{' '}
                {bi('Blended rank score', 'الدرجة المرجّحة')} {fmt(r.combined)}
              </p>
            )}
            {r.distances?.map((m, i) => (
              <p key={i}>
                {ruleText(c.distances[i], c)} · {m} m
              </p>
            ))}
            {r.measures?.map((v, i) => (
              <p key={i}>
                {ruleText(c.criteria.filter((x) => !x.values)[i], c)} · {fmt(v)}
              </p>
            ))}
          </>
        )}
      </div>
    </details>
  )
}
function PassedRules({ s, c, model }) {
  const values = {
    area: c.bounds ? [s.area, s.lon, s.lat].join(' · ') : s.area,
    zoning: s.zone + ' · ' + t(s.rule.status),
    height: s.rule.height + ' m',
    floor: fmt(s.lot * s.rule.fsr) + ' m²',
    transit: s.transit + ' m',
    school: s.school + ' m',
    residents: fmt(s.people),
    storefronts: s.shops,
    rivals: s.competition,
    trafficMissing: s.flow?.name,
    trafficMinimum: s.flow?.value,
  }
  s.proximity?.forEach(
    (p, i) => (values['proximity-' + i] = fmt(p.exactMetres) + ' m'),
  )
  let j = 0
  for (const [i, r] of c.criteria.entries())
    values['criteria-' + i] = r.values
      ? s[r.metric]
      : fmt(s.measures[j++].value)
  return (
    <>
      <h3>{bi('Passed rules', 'الشروط المستوفاة')}</h3>
      {model.filters.map((f) => (
        <div className="audit-line pass" key={f.key}>
          <span>
            <b>{f.label}</b>
            <small>{f.rule}</small>
          </span>
          <b>{values[f.key]}</b>
        </div>
      ))}
    </>
  )
}
function Scoring({ s, row, c, model, baseWeights, meta, profile }) {
  const total = s.factors.reduce((sum, f) => sum + f.points, 0)
  return (
    <>
      <h3>
        {t('Suitability')} {s.score}/100 ·{' '}
        {bi('Rank before grouping', 'الترتيب قبل التجميع')} #
        {row?.rank ?? s.rank}
      </h3>
      <p>
        {weightText(c, baseWeights)} ·{' '}
        {bi(
          'Midrank percentile, (rank − ½) ÷ n, of each measure among the eligible sites, oriented so 100 is best. Premises evidence earns 100 for yes and 0 for no, and zoning confidence earns its screening level. Weights are normalized. A missing value earns ' +
            (meta?.missingCredit ?? 25) +
            '. Ranking uses the unrounded sum.',
          'رتبة مئوية، (الرتبة − ½) ÷ n، لكل مقياس بين المواقع المؤهلة بحيث 100 هو الأفضل. أدلة المحل تأخذ 100 للنعم و0 للا، وموثوقية التصنيف تأخذ مستواها. تُطبّع الأوزان. القيمة المفقودة تأخذ ' +
            (meta?.missingCredit ?? 25) +
            '. يُرتب بالمجموع غير المقرب.',
        )}
      </p>
      <div className="audit-line heading">
        <span>{bi('Measure and value', 'المقياس والقيمة')}</span>
        <span>{bi('Weight', 'الوزن')}</span>
        <span>{bi('Points', 'النقاط')}</span>
      </div>
      {s.factors.map((f) => (
        <div key={f.id} className="audit-line">
          <span>
            <b>
              {measureName(meta, f.id)} · {fmt(f.value)}
            </b>
            <small dir="ltr">
              {f.id} · {meta?.measures?.[f.id]?.operation ?? ''} · P
              {f.percentile == null ? '—' : fmt(f.percentile)}
              {profile?.origin?.[f.id] ? ' · ' + profile.origin[f.id] : ''}
            </small>
            <i style={{ width: (f.percentile ?? 0) + '%' }} />
          </span>
          <b>{fmt(f.weight)}%</b>
          <b>{fmt(f.points)}</b>
        </div>
      ))}
      <h3 dir="ltr">
        Σ {fmt(total)} → {fmt(s.exactScore)} → {s.score} / 100 · {s.coverage}%
      </h3>
      {s.zoning && (
        <p>
          {zoningText(s.zoning)} · {s.zoning.credit}/100 ·{' '}
          {bi('A screening level, not an approval.', 'مستوى فرز وليس موافقة.')}
        </p>
      )}
      {s.requirements && (
        <p>
          {s.requirements === 'unknown'
            ? bi(
                'A requirement is unknown here, so with confirmed requirements first this site follows every site whose requirements are met or inferred.',
                'أحد الشروط غير معروف هنا، لذلك يأتي هذا الموقع بعد كل المواقع التي تحقق شروطها أو يُستنتج تحقيقها.',
              )
            : s.requirements === 'inferred'
              ? bi(
                  'Requirements are met by inference, not verified.',
                  'الشروط متحققة بالاستنتاج وليست مؤكدة.',
                )
              : bi('Requirements are met.', 'الشروط متحققة.')}
        </p>
      )}
      {s.stability && (
        <p>
          {stabilityText(s)} · {bi('5–95% rank', 'نطاق الترتيب 5–95%')}{' '}
          {s.stability.low}–{s.stability.high}
        </p>
      )}
      {s.premises?.facts && <Facts facts={s.premises.facts} />}
      <PassedRules {...{ s, c, model }} />
      <Decision
        r={row}
        c={c}
        stage={model.outcomes.find((x) => x.key === 'shown')}
      />
      <p>
        {s.zone} · {t(s.rule.status)} · {s.rule.use} ·{' '}
        <a target="_blank" rel="noreferrer" href={s.rule.source}>
          {bi('District source', 'مصدر التنظيم')}
        </a>
      </p>
      {s.lot != null && (
        <code dir="ltr">
          {s.lot} m² × {s.rule.fsr} FSR = {fmt(s.lot * s.rule.fsr)} m² ·{' '}
          {s.rule.height} m
        </code>
      )}
      {s.proximity?.map((p, i) => (
        <p key={i}>
          {ruleText(c.distances[i], c)} · {p.metres} m · {p.osm ?? p.name}
        </p>
      ))}
      <p>
        {bi('Nearest rival', 'أقرب منافس')} · {s.nearestRival ?? '—'} ·{' '}
        {fmt(s.nearestRivalMetres)} m
      </p>
      {s.flow && (
        <p>
          {s.flow.name} · {t(s.flow.period)} · {t(s.flow.mode)} · {s.flow.value}{' '}
          · P95 {s.flow.p95}
        </p>
      )}
      {s.preferenceDetails && (
        <>
          <h3>{bi('Preference calculation', 'حساب التفضيلات')}</h3>
          <p>
            {bi(
              'Percentiles use the midpoint of tied positions, scaled from 0 to 100. Near and lower use 100 minus the percentile.',
              'يُحسب المئين من منتصف المراتب المتساوية على مقياس من 0 إلى 100. للأقرب والأقل يُطرح المئين من 100.',
            )}
          </p>
          {s.preferenceDetails.map((d, i) => (
            <div key={i} className="audit-line">
              <span>
                <b>{model.preferences[i]}</b>
                <small>
                  {bi('Value', 'القيمة')} {fmt(d.value)} ·{' '}
                  {bi('Percentile', 'المئين')} {fmt(d.percentile)}
                </small>
              </span>
              <b>{fmt(d.weight)}%</b>
              <b>+{fmt(d.points)}</b>
            </div>
          ))}
        </>
      )}
      {row.combined != null && (
        <h3>
          {bi('Blended rank score', 'الدرجة المرجّحة')} · {fmt(row.combined)} (
          {fmt(row.preference)} × {c.preferenceShare}% + {s.score} ×{' '}
          {100 - c.preferenceShare}%)
        </h3>
      )}
      <Ranking {...{ model, c }} />
    </>
  )
}
function graph(data, model) {
  const a = data.analysis,
    c = a.config,
    nodes = []
  const add = (kind, label, detail, ...from) =>
    nodes.push({ kind, label, detail, from })
  const sources = methods(data)

  const branches = sources
    .filter(([name]) => name.includes('→'))
    .map(([name, method, detail]) => {
      const [source, layer] = name.split(' → ')
      const input = add('input', source, method)
      return add('operation', layer, detail, input)
    })
  const zones = add('input', sources[1][0], sources[1].slice(1).join(' · '))
  let last = add(
    'operation',
    'EPSG:26910 · ' + fmt(a.total) + ' ' + c.mode,
    sources[0].join(' · '),
    ...branches,
    zones,
  )
  for (const [name, method, detail] of sources.slice(2)) {
    if (name.includes('→') || name === t('Activity estimate')) continue
    const layer = add('input', name, detail)
    const label = name.startsWith('population')
      ? 'Buffer · ' + formatRadius(c.radius)
      : name.startsWith('storefronts')
        ? 'distance ≤ ' + formatRadius(c.radius)
        : name.startsWith('stations')
          ? 'nearestNeighbor()'
          : name.startsWith('traffic')
            ? 'trafficAt()'
            : 'measurement()'
    last = add('operation', label, method + ' · ' + detail, last, layer)
  }
  function screen(s) {
    const stage = add(
      'operation',
      s.label + ' · ' + fmt(s.remaining),
      s.rule + ' · −' + fmt(s.n),
      last,
    )
    if (s.n) add('excluded', '−' + fmt(s.n) + ' · ' + s.label, s.rule, stage)
    last = stage
  }
  const beforeScore = model.filters.filter(
    (s) =>
      ['area', 'zoning', 'height', 'floor', 'transit', 'school'].includes(
        s.key,
      ) || s.key.startsWith('proximity-'),
  )
  beforeScore.forEach(screen)
  const activity = sources.find(([name]) => name === t('Activity estimate'))
  if (activity)
    last = add('operation', activity[0], activity.slice(1).join(' · '), last)
  last = add(
    'operation',
    'score() · ' + fmt(beforeScore.at(-1).remaining),
    weightText(c, data.baseWeights),
    last,
  )
  model.filters.slice(beforeScore.length).forEach(screen)
  if (model.preferences.length)
    last = add(
      'operation',
      'preferenceRanks() · ' + c.preferenceShare + '%',
      model.preferences.join(' · '),
      last,
    )
  last = add(
    'operation',
    t(a.orderBy) + ' · ' + fmt(a.eligible) + ' · ' + c.distinct,
    model.outcomes.map((s) => s.label + ' ' + s.n).join(' · '),
    last,
  )
  last = add(
    'operation',
    '≥ ' + c.separation + ' m · limit ' + c.limit,
    'offset ' + c.offset,
    last,
  )
  add(
    'output',
    t('{n} sites shown', { n: a.results.length }),
    a.results.map((r) => siteName(r, a.results)).join(', ') || '0',
    last,
  )
  return { title: t('Workflow diagram') + ' · ' + c.business, nodes }
}
