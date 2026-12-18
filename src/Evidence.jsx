import { siteName } from './siteName'
import React from 'react'
import { t, kindLabel, num, metres } from './i18n.js'
import { formatRadius } from './units.js'
export function Evidence({ turn }) {
  const sites = turn.analysis?.results
  const address = (id) => {
    const site = sites?.find((s) => s.id === id)
    return site ? siteName(site, sites) : id
  }
  return (
    <div className="stack">
      {turn.trace.map(({ name, output, error, args }, index) => {
        if (error || !Array.isArray(output)) return null
        let columns, rows
        switch (name) {
          case 'measure_sites':
            columns = ['From', 'To', 'Straight-line distance']
            rows = output.map((r) => [
              address(r.from),
              address(r.to),
              metres(r.metres),
            ])
            break
          case 'compare_buffers':
            columns = [
              'Site',
              'Radius',
              'Residents',
              'Shops',
              'Rivals',
              args.trafficMode ?? 'Pedestrians',
            ]
            rows = output.flatMap((r) =>
              r.buffers.map((b) => [
                address(r.id),
                formatRadius(b.radius),
                num(b.people),
                num(b.shops),
                num(b.competition),
                b.traffic == null ? '—' : num(b.traffic),
              ]),
            )
            break
          case 'count_features':
            columns = ['Site', 'Place type', 'Radius', 'Count']
            rows = output.flatMap((r) =>
              r.counts.map((f) => [
                address(r.id),
                [kindLabel(f.kind), f.name].filter(Boolean).join(' · '),
                formatRadius(f.radius),
                num(f.count),
              ]),
            )
            break
          case 'summarize_areas':
            columns = ['Neighbourhood', 'Study parcels', 'Survey vacancies']
            rows = output.map((r) => [
              r.area,
              num(r.parcels),
              num(r.surveyVacancies),
              ...r.features.map((f) => (f.error ? '—' : num(f.count))),
            ])
            columns.push(
              ...(output[0]?.features ?? []).map((f) => kindLabel(f.kind)),
            )
            break
          default:
            return null
        }
        return (
          <section key={index}>
            {name === 'compare_buffers' && (
              <p>
                {t(args.trafficPeriod ?? 'Morning')} ·{' '}
                {t('Peak-hour movements')}
              </p>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {columns.map((c, i) => (
                      <th key={i}>{t(c)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>
                          <bdi>{cell}</bdi>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}
