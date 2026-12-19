import React from 'react'
import { bi } from './auditModel'
import { metres, t, num } from './i18n'
import { featureName } from './Criteria'
import { requiredDistance } from '../shared/requirements'
import { orderingText, zoningWeightText } from './Premises'
import './fit.css'

export function premisesLabel(c) {
  return c.tenure === 'buy'
    ? bi('Purchase', 'شراء')
    : c.tenure === 'either'
      ? bi('Rent or buy', 'إيجار أو شراء')
      : c.tenure === 'rent'
        ? bi('Rent', 'إيجار')
        : bi('Existing premises', 'محلات قائمة')
}
export function Survey({ record: p, compact = false }) {
  // Parcels carry evidence facts instead of a survey vacancy record.
  if (!p?.sameAddress) return null
  const conflict = p.sameAddress.some(
    (o) => o.relation === 'same unit conflict',
  )
  const unknown = p.sameAddress.some((o) => o.relation === 'unit unknown')
  const status = conflict
    ? bi('Conflicting unit records', 'تضارب في سجلات الوحدة')
    : p.status === 'Vacant, under construction'
      ? bi('Under construction in 2026 survey', 'قيد الإنشاء في مسح 2026')
      : bi('Vacant in 2026 survey', 'شاغر في مسح 2026')
  if (compact) {
    // The list states the survey limits once; rows flag only what differs.
    const flags = [
      conflict && status,
      p.sameAddress.length > 0 && bi('Shared address', 'عنوان مشترك'),
      p.sharedPoint > 1 && bi('Shared pin', 'نقطة مشتركة'),
    ].filter(Boolean)
    return flags.length ? (
      <small className="survey-flag">{flags.join(' · ')}</small>
    ) : null
  }
  return (
    <section className="survey-panel">
      <b>
        {status}
        {p.unit && ' · ' + bi('Unit', 'وحدة') + ' ' + p.unit}
      </b>
      <div>
        {bi(
          'Rent and sale availability, price and interior size are unverified.',
          'التوفر للإيجار أو البيع والسعر والمساحة الداخلية غير مؤكدة.',
        )}
      </div>
      {p.sharedPoint > 1 && (
        <div>
          {p.sharedPoint}{' '}
          {bi(
            'survey vacancy records share these coordinates. Verify the entrance.',
            'سجلات شغور في نفس الإحداثيات. تحقّق من المدخل.',
          )}
        </div>
      )}
      {!!p.sameAddress.length && (
        <>
          <strong>
            {bi('Also surveyed at', 'سُجّل أيضاً في')} <bdi>{p.address}</bdi>
          </strong>
          {p.sameAddress.map((o, i) => (
            <div key={i}>
              <bdi>{o.name}</bdi> ·{' '}
              {o.unit
                ? bi('Unit', 'وحدة') + ' ' + o.unit
                : bi('Unit unspecified', 'رقم الوحدة غير معروف')}
            </div>
          ))}
          <div>
            {conflict
              ? bi(
                  'Check the conflicting records before relying on this vacancy.',
                  'تحقّق من السجلات المتضاربة قبل الاعتماد على الشغور.',
                )
              : unknown
                ? bi(
                    'A shared address cannot establish occupancy of this unit.',
                    'العنوان المشترك لا يكفي لإثبات إشغال هذه الوحدة.',
                  )
                : bi(
                    'These businesses were recorded in different units.',
                    'سُجّلت هذه الأنشطة في وحدات أخرى.',
                  )}
          </div>
        </>
      )}
    </section>
  )
}

export function ActivityEvidence({ s, compact = false }) {
  const a = s.activity
  if (!a) return null
  const minimum = s.measures?.find((m) => m.metric === 'activity')?.min
  if (compact)
    return (
      <small className="activity-evidence">
        {bi('Activity estimate', 'تقدير الحيوية')} {a.value}/100{' '}
        {minimum != null && <bdi>✓ ≥ {minimum}</bdi>} · {a.destinations}{' '}
        {bi('food & leisure venues', 'مكان طعام وترفيه')}
        {a.pedestrians == null &&
          ' · ' + bi('No pedestrian survey', 'لا يوجد رصد للمشاة')}
      </small>
    )
  return (
    <section className="survey-panel activity-panel">
      <b>
        {bi('Activity estimate', 'تقدير الحيوية')} · {a.value}/100
      </b>
      <div>
        {s.shops} {bi('storefronts', 'محل')} · {a.categories}/6{' '}
        {bi('business categories', 'فئات تجارية')} · {a.destinations}{' '}
        {bi('food & leisure venues', 'مكان طعام وترفيه')}
      </div>
      <div>
        {metres(Math.round(s.transit))} {bi('to rail', 'للقطار')} ·{' '}
        {a.universities} {bi('mapped university points', 'نقاط جامعية مسجلة')}
      </div>
      <div>
        {a.pedestrians == null
          ? bi(
              'No pedestrian survey in range. Other factors were reweighted.',
              'لا يوجد رصد للمشاة ضمن النطاق. أُعيد توزيع الوزن على العوامل الأخرى.',
            )
          : bi('Historical pedestrian crossings', 'عبور مشاة تاريخي') +
            ' · ' +
            num(a.pedestrians) +
            ' · ' +
            metres(a.metres) +
            ' · ' +
            a.date}
      </div>
      <small>
        {bi(
          'An area proxy. No live footfall or student counts.',
          'مؤشر للمنطقة. لا توجد أعداد مباشرة للمشاة أو الطلبة.',
        )}
      </small>
    </section>
  )
}

export function SearchEvidence({
  analysis: a,
  config: c,
  patch,
  edit,
  disabled,
}) {
  const assumed = [...c.distances, ...(c.criteria ?? [])].filter(
    (r) => r.assumed,
  )
  const point = c.distinct === 'point'
  const building = (c.distinct ?? 'premises') === 'premises'
  // Spreading may skip higher raw ranks; say so instead of hiding it.
  const spread = a.results.some((s, i) => s.rank > (c.offset ?? 0) + i + 1)
  const grouped = a.eligiblePoints != null && a.eligiblePoints < a.eligible
  const streets = new Set(
    a.results.map((s) => s.address.replace(/^(?:.*? – )?\d+\s+/, '')),
  )
  const clustered = streets.size < a.results.length
  return (
    <div className="fit-controls">
      {c.mode === 'lease' && (
        <div>
          {bi(
            '2026 vacancy survey only. No verified rental or sale listings.',
            'مسح الشواغر لعام 2026 فقط. لا توجد عروض إيجار أو بيع مؤكدة.',
          )}
        </div>
      )}
      {!!assumed.length && (
        <button disabled={disabled} className="fit-assumed" onClick={edit}>
          <b>{bi('Edit assumed limits', 'تعديل الحدود المفترضة')}</b>
          {assumed.map((r, i) => (
            <span key={i}>
              {r.target ? (
                <>
                  {featureName(r.category || r.target)} · {t(r.relation)}{' '}
                  {metres(r.metres)}
                </>
              ) : (
                bi('Activity', 'الحيوية') + ' ≥ ' + r.min + '/100'
              )}
            </span>
          ))}
        </button>
      )}
      {a.unverified > 0 && !orderingText(a) && (
        <div>
          {t('{n} eligible sites keep a requirement the data cannot confirm.', {
            n: num(a.unverified),
          })}
        </div>
      )}
      {orderingText(a) && (
        <div className="fit-order">
          {orderingText(a)}{' '}
          <button
            disabled={disabled}
            onClick={() =>
              patch({ confirmedFirst: !a.ordering.confirmedFirst })
            }
          >
            {a.ordering.confirmedFirst
              ? t('Order by score only')
              : t('Confirmed requirements first')}
          </button>
        </div>
      )}
      {zoningWeightText(a) && (
        <div className="fit-zoning">
          {zoningWeightText(a)}{' '}
          <button
            disabled={disabled}
            onClick={() =>
              patch({
                weights: [
                  ...(c.weights ?? []).filter(
                    (w) => w.measure !== 'zoningConfidence',
                  ),
                  { measure: 'zoningConfidence', weight: 0 },
                ],
              })
            }
          >
            {t('Leave zoning out of the score')}
          </button>
        </div>
      )}
      {spread && c.diversity !== 'off' && (
        <div>
          {t(
            'Spread across neighbourhoods. Some higher-scoring sites in the same area were skipped.',
          )}{' '}
          <button
            disabled={disabled}
            onClick={() => patch({ diversity: 'off' })}
          >
            {t('Strict score order')}
          </button>
        </div>
      )}
      {grouped && (
        <div>
          {num(a.eligible)} {bi('eligible records', 'سجل مطابق')} ·{' '}
          {num(a.eligiblePoints)}{' '}
          {bi(
            a.eligiblePoints === 1 ? 'map location' : 'map locations',
            'موقع على الخريطة',
          )}
        </div>
      )}
      <div className="spread-choices">
        {grouped && (point || building) && !c.separation && (
          <button
            disabled={disabled}
            onClick={() => patch({ distinct: 'address', separation: 0 })}
          >
            {bi('Separate units', 'فصل الوحدات')}
          </button>
        )}
        {!point && !building && (
          <button
            disabled={disabled}
            onClick={() => patch({ distinct: 'point' })}
          >
            {bi('One per pin', 'نتيجة لكل نقطة')}
          </button>
        )}
        {!building && (
          <button
            disabled={disabled}
            onClick={() => patch({ distinct: 'premises' })}
          >
            {t('One per building')}
          </button>
        )}
        {clustered && c.distinct !== 'street' && (
          <button
            disabled={disabled}
            onClick={() => patch({ distinct: 'street' })}
          >
            {bi('One per street', 'نتيجة لكل شارع')}
          </button>
        )}
        {(a.results.length > 1 || c.separation > 0) && (
          <button
            disabled={disabled}
            onClick={() => patch({ separation: c.separation ? 0 : 250 })}
          >
            {c.separation
              ? bi('Remove spacing', 'إلغاء التباعد') +
                ' · ' +
                metres(c.separation)
              : bi('Space by 250 m', 'تباعد 250 م')}
          </button>
        )}
      </div>
    </div>
  )
}
export function RuleEditor({ c, set }) {
  return c.distances.map((d, i) => {
    const { metres: m, secondary, assumed, ...base } = d
    const hard = m != null
    const far = ['far', 'at least'].includes(d.relation)
    const update = (next) =>
      set({
        ...c,
        distances: c.distances.map((item, j) => (i === j ? next : item)),
      })
    const name = d.name || featureName(d.category || d.target)
    return (
      <div className="rule-editor" key={i}>
        <div className="line">
          <b>
            <bdi>{name}</bdi> ·{' '}
            {hard
              ? t(d.relation) + ' ' + metres(m)
              : far
                ? t('Prefer farther')
                : t('Prefer closer')}
            {secondary && ' · ' + t('Lower priority')}
          </b>
          <button
            type="button"
            aria-label={t('Remove distance to {name}', { name })}
            onClick={() =>
              set({ ...c, distances: c.distances.filter((_, j) => i !== j) })
            }
          >
            ×
          </button>
        </div>
        <div className="two">
          <label>
            {bi('Rule type', 'نوع الشرط')}
            <select
              value={d.relation}
              onChange={(e) => {
                const relation = e.target.value
                if (['near', 'far'].includes(relation))
                  update({
                    ...base,
                    relation,
                    ...(secondary && { secondary }),
                  })
                else if (hard) update({ ...base, relation, metres: m, assumed })
                else
                  update(
                    requiredDistance({
                      ...base,
                      relation: relation === 'within' ? 'near' : 'far',
                    }),
                  )
              }}
            >
              {['near', 'far', 'within', 'at least'].map((v) => (
                <option key={v} value={v}>
                  {v === 'near'
                    ? t('Prefer closer')
                    : v === 'far'
                      ? t('Prefer farther')
                      : t(v)}
                </option>
              ))}
            </select>
          </label>
          {hard && (
            <label>
              {assumed
                ? bi('Assumed limit (m)', 'الحد المفترض (م)')
                : bi('Distance limit (m)', 'حد المسافة (م)')}
              <input
                type="number"
                min="1"
                max="50000"
                required
                step="any"
                value={m}
                onChange={(e) =>
                  update({
                    ...base,
                    metres: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
              />
            </label>
          )}
        </div>
      </div>
    )
  })
}
