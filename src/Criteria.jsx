import React from 'react'
import { X, Plus } from 'lucide-react'
import { t, kindLabel, metres, num, iso } from './i18n.js'
import { contextLayers } from '../shared/context.js'
import { formatRadius } from './units.js'

const labels = {
  count: 'Place count',
  people: 'Residents',
  shops: 'Active storefronts',
  competition: 'Possible competitors',
  lot: 'Parcel area (m²)',
  capacity: 'Floor capacity (m²)',
  height: 'District height (m)',
  transit: 'Rapid transit (m)',
  school: 'School distance (m)',
  traffic: 'Peak-hour movements',
  score: 'Suitability',
  activity: 'Activity estimate',
  area: 'Neighbourhood',
  zone: 'Zoning district',
  address: 'Address',
  id: 'Site ID',
}
const groups = {
  point: 'Location',
  address: 'Address',
  street: 'Street',
  neighbourhood: 'Neighbourhood',
}
export const featureName = (target) =>
  contextLayers[target] ? t(contextLayers[target][0]) : kindLabel(target)
export function Measure({ item }) {
  return (
    <>
      {item.kind ? kindLabel(item.kind) : t(labels[item.metric])}
      {item.name && ' · ' + iso(item.name)}
      {item.radius && ' · ' + formatRadius(item.radius)} ·{' '}
      <b>{num(Math.round(item.value * 100) / 100)}</b>
    </>
  )
}
export function preferenceLabel(config) {
  const n = config.preferenceShare ?? 75
  return t(
    'Ranking uses {n}% preferences and {base}% suitability. Scores show personalized match.',
    { n, base: 100 - n },
  )
}
const field = (rule, key, value) => ({
  ...rule,
  ...(key === 'min' && { assumed: undefined }),
  [key]: value === '' ? undefined : Number(value),
})
export function Criteria({ config: c, set, meta }) {
  const rules = c.criteria ?? []
  const change = (i, rule) =>
    set({
      ...c,
      criteria: rule
        ? rules.map((r, j) => (i === j ? rule : r))
        : rules.filter((_, j) => j !== i),
    })
  return (
    <details
      className="advanced"
      open={!!(rules.length || (c.distinct && c.distinct !== 'point'))}
    >
      <summary>
        {t('Custom rules & grouping')}
        {rules.length ? ' · ' + rules.length : ''}
      </summary>
      <div className="two">
        <label>
          {t('One result per')}
          <select
            value={c.distinct ?? 'point'}
            onChange={(e) => set({ ...c, distinct: e.target.value })}
          >
            {Object.entries(groups).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Preference share (%)')}
          <input
            type="number"
            step="any"
            required
            min="0"
            max="100"
            value={c.preferenceShare ?? 75}
            onChange={(e) =>
              set({
                ...c,
                preferenceShare:
                  e.target.value === '' ? '' : Number(e.target.value),
              })
            }
          />
        </label>
      </div>
      <p>
        {t(
          'The remaining weight goes to suitability. With no preferences, the full suitability score applies.',
        )}
      </p>
      {rules.map((r, i) => {
        const update = (next) => change(i, next)
        const number = (key, label, min = 0, max) => (
          <label>
            {label}
            <input
              type="number"
              step={key === 'radius' ? 1 : 'any'}
              min={min}
              max={max}
              placeholder={key === 'radius' ? metres(c.radius) : t('Any')}
              value={r[key] ?? ''}
              onChange={(e) => update(field(r, key, e.target.value))}
            />
          </label>
        )
        return (
          <div className="rule-editor" key={i}>
            <div className="line">
              <b>{t(labels[r.metric])}</b>
              <button
                type="button"
                aria-label={t('Remove rule {n}', { n: i + 1 })}
                onClick={() => change(i, null)}
              >
                <X size={16} />
              </button>
            </div>
            {r.values ? (
              <>
                <p>
                  {r.exclude ? t('Exclude') : t('Include')} ·{' '}
                  {r.values.join(' / ')}
                </p>
              </>
            ) : (
              <>
                <div className="two">
                  <label>
                    {t('Measure')}
                    <select
                      value={r.metric}
                      onChange={(e) =>
                        update({
                          metric: e.target.value,
                          ...(e.target.value === 'count' && {
                            kind: 'bus_stop',
                          }),
                        })
                      }
                    >
                      {Object.keys(labels)
                        .slice(0, 12)
                        .map((k) => (
                          <option key={k} value={k}>
                            {t(labels[k])}
                          </option>
                        ))}
                    </select>
                  </label>
                  {r.kind && (
                    <label>
                      {t('Place type')}
                      <select
                        value={r.kind}
                        onChange={(e) => update({ ...r, kind: e.target.value })}
                      >
                        {meta.placeCatalog.types
                          .filter((k) => k !== 'any')
                          .map((k) => (
                            <option key={k} value={k}>
                              {kindLabel(k)}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </div>
                {r.kind && (
                  <div className="two">
                    <label>
                      {t('Name contains')}
                      <input
                        value={r.name ?? ''}
                        maxLength={100}
                        placeholder={t('Any')}
                        onChange={(e) =>
                          update({ ...r, name: e.target.value || undefined })
                        }
                      />
                    </label>
                    {number('radius', t('Buffer radius (m)'), 1, 50000)}
                  </div>
                )}
                <div className="two">
                  {number('min', t('Minimum'))}
                  {number('max', t('Maximum'), r.min ?? 0)}
                </div>
                <div className="two">
                  <label>
                    {t('Prefer')}
                    <select
                      value={r.prefer ?? ''}
                      onChange={(e) =>
                        update({ ...r, prefer: e.target.value || undefined })
                      }
                    >
                      <option value="">{t('No preference')}</option>
                      <option value="more">{t('Higher')}</option>
                      <option value="less">{t('Lower')}</option>
                    </select>
                  </label>
                  {r.prefer &&
                    number('weight', t('Relative weight'), 0.001, 1000)}
                </div>
              </>
            )}
          </div>
        )
      })}
      {rules.length < 24 && (
        <button
          type="button"
          className="outline add-rule"
          onClick={() =>
            set({
              ...c,
              criteria: [
                ...rules,
                { metric: 'count', kind: 'bus_stop', min: 1 },
              ],
            })
          }
        >
          <Plus size={15} />
          {t('Add rule')}
        </button>
      )}
    </details>
  )
}
