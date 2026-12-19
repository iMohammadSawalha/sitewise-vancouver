import React from 'react'
import { t, num, isArabic } from './i18n.js'

// Evidence about premises and the score, shared by the owner summary, the
// analyst details and comparisons. Every line keeps its evidence status so
// a survey record, a geometry measurement and an inference never look alike.

export const statusLabel = {
  verified: 'Verified',
  measured: 'Measured',
  inferred: 'Inferred',
  unknown: 'Unknown',
  conflicting: 'Conflicting',
}

const percent = (n) => Math.round((n ?? 0) * 100)

export function factText(f) {
  switch (f.id) {
    case 'surveyVacant':
      return t('Vacant in the {year} storefront survey', { year: f.year })
    case 'surveyUnderConstruction':
      return f.incoming
        ? t(
            'Under construction in the {year} storefront survey · incoming {name}',
            { year: f.year, name: f.incoming },
          )
        : t('Under construction in the {year} storefront survey', {
            year: f.year,
          })
    case 'availability':
      return t('Whether it can be rented or bought is not known')
    case 'incomingTenant':
      return t('The survey names an incoming business: {name}', {
        name: f.name,
      })
    case 'shoppingCentreUnknown':
      return t(
        'Not inside a mapped shopping centre. An unmapped centre is possible',
      )
    case 'parcelPotentiallyVacant':
      return t(
        'Potentially vacant land: no mapped building and no survey record. Not confirmed',
      )
    case 'parcelConstruction':
      return t('A mapped construction site covers {n}% of the parcel', {
        n: percent(f.share),
      })
    case 'parcelBuiltNoStorefront':
      return t('Built, without an active storefront in the survey')
    case 'parcelLandUnknown':
      return t(
        'Only a small mapped structure. Whether the land is free is unknown',
      )
    case 'mainRoadUnknown':
      return t('Distance to a main road unknown')
    case 'unit':
      return t('Unit {unit} recorded', { unit: f.unit })
    case 'unitMissing':
      return t('No unit number recorded')
    case 'building':
      return t('Inside a {sqm} m² building outline', { sqm: num(f.sqm) })
    case 'buildingTenants':
      return t(
        'The building holds {active} active and {vacant} other vacant survey records',
        { active: num(f.active), vacant: num(f.vacant) },
      )
    case 'noBuilding':
      return t('No mapped building outline contains the survey point')
    case 'shoppingCentre':
      return t('Inside the {name} shopping centre outline', {
        name: f.name === 'Unnamed shopping centre' ? t(f.name) : f.name,
      })
    case 'frontageLikely':
      return t('Probably faces the street, inferred from the outline')
    case 'frontageInterior':
      return t('May be an interior or set-back unit, inferred from the outline')
    case 'frontageConflicting':
      return t('Street frontage evidence conflicts')
    case 'frontageUnknown':
      return t('Street frontage unknown')
    case 'addressedStreet':
      return t('{street} is {metres} m from the survey point', {
        street: f.street,
        metres: num(f.metres),
      })
    case 'floorUnknown':
      return t('Floor level unknown')
    case 'unitAreaUnknown':
      return t('Unit floor area unknown')
    case 'bia':
      return t('In the {name} business improvement area', { name: f.name })
    case 'parcel':
      return t('Parcel of {sqm} m²', { sqm: num(f.sqm) })
    case 'parcelOccupied':
      return t('{active} active storefronts recorded on the parcel', {
        active: num(f.active),
      })
    case 'parcelNoStorefront':
      return t('No active storefront recorded on the parcel')
    case 'parcelBuildings':
      return f.anyCoverage != null && f.anyCoverage !== f.coverage
        ? t(
            'Building outlines cover {n}% of the parcel, {any}% counting buildings shared with neighbours',
            { n: percent(f.coverage), any: percent(f.anyCoverage) },
          )
        : t('Building outlines cover {n}% of the parcel', {
            n: percent(f.coverage),
          })
    case 'ownershipUnknown':
      return t('Ownership and willingness to sell unknown')
    case 'parcelFronts':
      return f.corner
        ? t('Corner parcel on {street}', { street: f.street })
        : t('Fronts {street}', { street: f.street })
    case 'parcelSetBack':
      return f.metres == null
        ? t('Street frontage unknown')
        : t('{street} is {metres} m from the parcel edge', {
            street: f.street,
            metres: num(f.metres),
          })
    case 'landUse':
      return t('Zoned {zone} · {classification}', {
        zone: f.zone,
        classification: t(f.classification),
      })
    case 'mainRoad':
      return t('Main road {street} is {metres} m away', {
        street: f.street,
        metres: num(f.metres),
      })
    default:
      return f.id
  }
}

export function Facts({ facts }) {
  if (!facts?.length) return null
  return (
    <ul className="fact-list">
      {facts.map((f, i) => (
        <li key={f.id + i} className={'fact ' + f.status}>
          <span className="fact-status">{t(statusLabel[f.status])}</span>
          <span dir="auto">{factText(f)}</span>
        </li>
      ))}
    </ul>
  )
}

const requirementName = {
  streetFront: 'Street-facing',
  shoppingCentre: 'Shopping centre',
  mainStreet: 'Main street',
  emptyParcel: 'Potentially vacant land',
  height: 'Height',
  floor: 'Floor area',
}
const reasonText = {
  unknown: 'evidence unknown',
  unmapped: 'not in a mapped centre, an unmapped one is possible',
  inferred: 'inferred, not verified',
  districtNotReviewed: 'district limits not reviewed',
  unitAreaUnknown: 'unit size unknown',
}
export function unverifiedText(u) {
  return (
    t(requirementName[u.requirement] ?? u.requirement) +
    ' · ' +
    t(reasonText[u.reason] ?? u.reason)
  )
}

// The kind of space, kept apart from whether it is free.
const typeName = {
  street: 'Street-facing, inferred',
  interior: 'Interior or set back, inferred',
  shoppingCentre: 'In a mapped shopping centre',
  building: 'In a building, frontage unknown',
  setBack: 'Set back from its street',
  unknown: 'Kind of space unknown',
}
const occupancyName = {
  vacant: 'Vacant in the 2026 survey',
  underConstruction: 'Under construction in the 2026 survey',
  incomingTenant: 'Incoming business named in the survey',
  potentiallyVacant: 'Potentially vacant land, unconfirmed',
  activeStorefronts: 'Active storefronts on the parcel',
  vacantStorefronts: 'Vacant storefronts on the parcel',
  constructionSite: 'Mapped construction site',
  builtNoStorefront: 'Built, no active storefront',
  unknown: 'Occupancy unknown',
}
export const premisesTypeText = (traits) =>
  traits?.type ? t(typeName[traits.type] ?? traits.type) : null
export const occupancyText = (traits) =>
  traits?.occupancy
    ? t(occupancyName[traits.occupancy] ?? traits.occupancy)
    : null

// Zoning confidence is a screening level for ordering, never an approval.
const zoningName = {
  outright: 'Reviewed schedule: outright use',
  conditional: 'Reviewed schedule: conditional use',
  reviewedDistrict: 'Reviewed district, use not in the reviewed list',
  existingStorefront: 'Existing storefront, district not reviewed',
  unreviewedDistrict: 'Commercial or historic district, not reviewed',
  other: 'Other land use, not reviewed',
}
export const zoningText = (z) => (z ? t(zoningName[z.level] ?? z.level) : null)

// Why the list is in this order.
export function orderingText(a) {
  const o = a?.ordering
  if (
    !o ||
    ['Highest traffic', 'Farthest from competitors'].includes(a.orderBy)
  )
    return null
  if (o.confirmedFirst && o.unknown > 0)
    return t(
      'Sites that meet your requirements come first. {n} sites where the data cannot check a requirement follow.',
      { n: num(o.unknown) },
    )
  if (!o.confirmedFirst && o.unknown > 0)
    return t(
      'Ordered by score only. {n} sites have a requirement the data cannot check.',
      { n: num(o.unknown) },
    )
  return null
}
export const zoningWeightText = (a) =>
  a?.ordering?.zoningWeight > 0
    ? t(
        'Zoning confidence is {n}% of the score. A reviewed outright use counts most. A screening level, not an approval.',
        { n: num(a.ordering.zoningWeight) },
      )
    : null

const limitName = {
  zoning: 'zoning filter',
  'criteria:zone': 'zoning district rule',
  'criteria:address': 'address rule',
  'criteria:id': 'site rule',
  'criteria:lot': 'lot size rule',
  'criteria:capacity': 'floor capacity rule',
  'criteria:height': 'height limit rule',
  'criteria:score': 'score rule',
  'premises:streetFront': 'street-facing requirement',
  'premises:shoppingCentre': 'shopping centre requirement',
  'premises:mainStreet': 'main street requirement',
  'premises:emptyParcel': 'potentially vacant land',
  'premises:underConstruction': 'units under construction',
  floor: 'floor area',
  height: 'building height',
}
const limits = (list) => list.map((k) => t(limitName[k] ?? k)).join(', ')
// Opportunity areas are 250 m cells. Rules that need a site cannot be
// measured for them, so the interface says which were not applied.
export function areaLimitText(areas) {
  if (areas?.suppressed?.length)
    return t('No areas suggested: {list} cannot be checked for a 250 m area.', {
      list: limits(areas.suppressed),
    })
  if (areas?.unmeasured?.length)
    return t('Not checked for areas: {list}.', {
      list: limits(areas.unmeasured),
    })
  return null
}

const archetypeNames = {
  food: 'Food and drink',
  leisure: 'Leisure venue',
  lessons: 'Lessons and classes',
  studio: 'Creative studio',
  health: 'Health clinic',
  fitness: 'Fitness',
  retail: 'Retail shop',
  general: 'General business',
}
export const archetypeName = (id) => t(archetypeNames[id] ?? id)

export const measureName = (meta, id) => {
  const m = meta?.measures?.[id]
  if (!m) return id === 'traffic' ? t('Measured traffic') : id
  return isArabic() ? (m.ar ?? m.label) : m.label
}

const evidenceName = {
  strong: 'Strong evidence',
  moderate: 'Moderate evidence',
  limited: 'Limited evidence',
}
export const evidenceLabel = (level) => t(evidenceName[level] ?? level)

export function stabilityText(s) {
  if (!s.stability) return null
  return t('Stays in the shortlist in {n}% of weight variations', {
    n: s.stability.stable,
  })
}

function valueText(meta, f) {
  if (f.value == null) return t('not measured')
  const unit = meta?.measures?.[f.id]?.unit
  const n = num(Math.round(f.value * 10) / 10)
  return unit === 'm' ? t('{n} m', { n }) : unit === '%' ? n + '%' : n
}

// Each measure: its share of the weight, its percentile in the eligible pool
// and the points it contributes. Missing measures say so instead of
// scoring as perfect.
export function ScoreBreakdown({ s, meta, analyst }) {
  if (!s.factors?.length) return null
  return (
    <>
      <p className="score-summary">
        {t('{score} / 100', { score: s.score })} ·{' '}
        {t('{n}% of weight measured', { n: s.coverage })}
        {s.evidence ? ' · ' + evidenceLabel(s.evidence) : ''}
      </p>
      {s.factors.map((f) => (
        <div className="factor" key={f.id}>
          <div className="line">
            <span>
              {measureName(meta, f.id)} ·{' '}
              {t('{n}% weight', { n: num(f.weight) })}
            </span>
            <b>
              {f.na
                ? t('n/a')
                : f.percentile == null
                  ? t('missing')
                  : num(Math.round(f.percentile))}
            </b>
          </div>
          <div>
            <i style={{ width: (f.percentile ?? 0) + '%' }} />
          </div>
          {analyst && (
            <small>
              {valueText(meta, f)} · {t('{n} points', { n: num(f.points) })}
            </small>
          )}
        </div>
      ))}
      <p>
        {t(
          'Each measure is a percentile among the eligible sites in this search, 100 being the best. A missing measurement earns {n} and lowers the measured share.',
          { n: meta?.missingCredit ?? 25 },
        )}{' '}
        {stabilityText(s)}
      </p>
    </>
  )
}

// One line each for what the place does best and worst in this search.
export function tradeoffLines(s, meta) {
  const names = (ids) => ids.map((id) => measureName(meta, id)).join(', ')
  const out = []
  if (s.tradeoffs?.strengths?.length)
    out.push([
      'strength',
      t('Stronger than most sites on {list}', {
        list: names(s.tradeoffs.strengths),
      }),
    ])
  if (s.tradeoffs?.weaknesses?.length)
    out.push([
      'weakness',
      t('Weaker on {list}', { list: names(s.tradeoffs.weaknesses) }),
    ])
  if (s.tradeoffs?.missing?.length)
    out.push([
      'missing',
      t('Not measured here: {list}', { list: names(s.tradeoffs.missing) }),
    ])
  return out
}
