import { t, isArabic } from './i18n'
import { trafficActive } from '../shared/traffic'
import { formatRadius } from './units'

export const bi = (en, ar) => (isArabic() ? ar : en)
export const fmt = (n) =>
  n == null
    ? '—'
    : typeof n === 'number'
      ? Number(n.toFixed(3)).toLocaleString('en-CA')
      : String(n)
export const keyFor = (r) =>
  r.index == null ? r.reason : r.reason + '-' + r.index
export const target = (d) =>
  [d.category || d.target, d.name, d.latitude, d.longitude]
    .filter((x) => x != null)
    .join(' · ')
export function ruleText(r, c) {
  if (r.target)
    return (
      target(r) +
      ' ' +
      (r.metres != null
        ? (r.relation === 'within' ? '≤ ' : '≥ ') + r.metres + ' m'
        : t(r.relation)) +
      (r.assumed ? bi(' (assumed)', ' (مفترض)') : '')
    )
  const field = r.kind
    ? [r.kind, r.name, formatRadius(r.radius ?? c.radius)]
        .filter(Boolean)
        .join(' · ')
    : r.metric === 'activity'
      ? t('Activity estimate')
      : r.metric
  return [
    field,
    r.values &&
      (r.metric === 'address'
        ? r.exclude
          ? 'excludes '
          : 'contains '
        : r.exclude
          ? '∉ '
          : '∈ ') + r.values.join(', '),
    r.min != null && '≥ ' + r.min,
    r.max != null && '≤ ' + r.max,
    r.prefer,
    r.assumed && bi('(assumed)', '(مفترض)'),
  ]
    .filter(Boolean)
    .join(' ')
}

export function stages({ analysis: a, rows }) {
  const c = a.config,
    counters = new Map()
  for (const row of rows)
    counters.set(keyFor(row), (counters.get(keyFor(row)) || 0) + 1)
  const filters = []
  let remaining = a.total
  function add(key, label, rule, active = true) {
    if (!active && !counters.get(key)) return
    const n = counters.get(key) || 0
    remaining -= n
    filters.push({ key, label, rule, n, remaining })
  }
  add(
    'area',
    bi('Study area', 'منطقة الدراسة'),
    [t(c.area), c.bounds && 'EPSG:4326 ' + JSON.stringify(c.bounds)]
      .filter(Boolean)
      .join(' · '),
  )
  add('zoning', bi('Zoning review', 'التنظيم'), t(c.zoning))
  add(
    'height',
    bi('District height', 'ارتفاع المنطقة'),
    'height ≥ ' + c.height + ' m',
    c.height != null,
  )
  add(
    'floor',
    bi('Floor capacity', 'المساحة الطابقية'),
    'lot × FSR ≥ ' + c.floor + ' m²',
    c.floor != null,
  )
  add(
    'transit',
    t('Rapid transit'),
    'station ≤ ' + c.maxTransit + ' m',
    c.maxTransit,
  )
  add(
    'school',
    bi('School setback', 'البعد عن المدارس'),
    'school ≥ ' + c.minSchool + ' m',
    c.minSchool,
  )
  c.distances.forEach((d, i) =>
    add(
      'proximity-' + i,
      bi('Distance', 'المسافة'),
      ruleText(d, c),
      d.metres != null,
    ),
  )
  c.criteria.forEach((r, i) =>
    add(
      'criteria-' + i,
      bi('Custom rule', 'شرط مخصص') + ' ' + (i + 1),
      ruleText(r, c),
    ),
  )
  add('residents', t('Residents'), '≥ ' + c.minResidents, c.minResidents)
  add('storefronts', t('Active storefronts'), '≥ ' + c.minShops, c.minShops)
  add(
    'rivals',
    t('Possible competitors'),
    '≤ ' + c.maxRivals,
    c.maxRivals != null,
  )
  add(
    'trafficMissing',
    bi('Survey coverage', 'توفر الرصد'),
    t(c.trafficMode) +
      ' · ' +
      t(c.trafficPeriod) +
      ' ≤ ' +
      formatRadius(c.radius),
    trafficActive(c),
  )
  add(
    'trafficMinimum',
    bi('Observed movements', 'الحركة المرصودة'),
    '≥ ' + c.minTraffic,
    c.minTraffic,
  )
  const outcomes = [
    [
      'group',
      bi('Same group as a retained site', 'ضمن مجموعة موقع سابق'),
      c.distinct,
    ],
    [
      'spacing',
      bi('Too close to a retained site', 'قريب من موقع سابق'),
      '≥ ' + c.separation + ' m',
    ],
    ['previous', bi('Earlier page', 'صفحة سابقة'), 'offset = ' + c.offset],
    ['shown', bi('Shown on this page', 'معروض هنا'), 'limit = ' + c.limit],
    [
      'next',
      bi('First site on next page', 'أول موقع في الصفحة التالية'),
      'offset + limit + 1',
    ],
    [
      'unexamined',
      bi('Ranked beyond page check', 'بعد حد فحص الصفحة'),
      bi('Grouping and spacing untested', 'لم يُفحص التجميع والتباعد'),
    ],
  ]
    .map(([key, label, rule]) => ({
      key,
      label,
      rule,
      n: counters.get(key) || 0,
    }))
    .filter((s) => s.n || s.key === 'shown')
  const preferences = [
    ...c.distances.filter((r) => r.metres == null),
    ...c.criteria.filter((r) => r.prefer),
  ].map((r) => ruleText(r, c) + ' × ' + (r.weight ?? (r.secondary ? 0.5 : 1)))
  return { filters, outcomes, preferences }
}

export function methods({ counts: n, analysis: a, pattern }) {
  const c = a.config,
    r = formatRadius(c.radius)
  const steps = [
    [
      'QGIS ' + n.qgis,
      'native:reprojectlayer → native:fixgeometries → QgsSpatialIndex',
      bi(
        'City layers projected to NAD83 / UTM 10N (EPSG:26910). Repair polygon layers. Search bounding boxes before exact geometry tests. Web coordinates use EPSG:4326.',
        'توحيد الطبقات بالمتر في EPSG:26910 وإصلاح المضلعات والفهرسة قبل الفحص الهندسي. العرض على الخريطة بنظام EPSG:4326.',
      ),
    ],
    [
      'areas · zoning',
      fmt(n['local-area-boundary']) +
        ' / ' +
        fmt(n['zoning-districts-and-labels']) +
        ' · QgsGeometry.intersects()',
      bi(
        'Join point locations to neighbourhoods and storefronts to zoning. The four reviewed districts use an assumed business classification. This is preliminary screening.',
        'ربط النقاط بالأحياء والمحلات بمناطق التنظيم. التقييم أولي بحسب تصنيف مفترض للنشاط في أربع مناطق.',
      ),
    ],
  ]
  if (c.mode !== 'build')
    steps.push([
      'storefronts_2026 → survey_vacancies',
      fmt(n['storefronts-inventory']) +
        ' → ' +
        fmt(n.lease) +
        " · general_business_category = 'Vacant'",
      bi(
        'Survey points only. Vacant UC is excluded. Availability and interior dimensions are unverified.',
        'محلات شاغرة حسب المسح، باستثناء ما هو تحت الإنشاء. التوفر والأبعاد غير مؤكدة.',
      ),
    ])
  if (c.mode !== 'lease')
    steps.push([
      'commercial_lots → redevelopment',
      fmt(n['property-parcel-polygons']) +
        ' → ' +
        fmt(n.build) +
        ' · native:extractbyexpression → native:extractbylocation → native:fixgeometries',
      bi(
        'Intersect C-1, C-2, C-2A or C-2C1. Require site ID, civic number, street, area ≥ 1 m² and ≥ 99% overlap with one supported zone. QgsGeometry.pointOnSurface() supplies the analysis point. Lot × FSR is a capacity estimate before setbacks.',
        'اختيار القطع ذات الرقم والعنوان ومساحة لا تقل عن 1 م² وتداخل 99% مع منطقة واحدة من C-1 أو C-2 أو C-2A أو C-2C1. تؤخذ نقطة داخل القطعة. المساحة × FSR تقدير قبل الارتدادات.',
      ),
    ])
  steps.push(
    [
      'population_2021 · ' + fmt(n.census),
      r +
        ' · ' +
        (c.radius === 500
          ? 'native:buffer · SEGMENTS=32 · DISSOLVE=false'
          : 'populationAt() · 128 edges') +
        ' · Σ(Population2021 × area(DA ∩ buffer) / area(DA))',
      bi(
        'At 500 m PyQGIS computes QgsGeometry.buffer() and intersection().area(). Other radii use polygon clipping on the exported geometry. Assumes uniform density within each census area. Coverage ends at the dataset boundary.',
        'حساب السكان بنسبة مساحة التقاطع مع نطاق البحث بافتراض كثافة موحدة داخل كل منطقة تعداد. أُعد نطاق 500 م في QGIS وتُقص المضلعات للأنصاف الأخرى حسب الطلب.',
      ),
    ],
    [
      'storefronts_2026 · ' + fmt(n.active),
      r + ' · distance ≤ radius · /' + pattern + '/i',
      bi(
        'Active inventory excludes Vacant and Vacant UC. Name matches indicate possible rivals. Nearest rival distance is independent of the buffer.',
        'استبعاد المحلات الشاغرة وتحت الإنشاء وتحديد المنافسين المحتملين بالاسم. قياس أقرب منافس مستقل عن النطاق.',
      ),
    ],
    [
      'stations · schools',
      fmt(n['rapid-transit-stations']) +
        ' / ' +
        fmt(n.schools) +
        ' · QgsSpatialIndex.nearestNeighbor() → QgsPointXY.distance()',
      bi(
        'Point-to-point metres, independent of the population buffer. Walking routes and barriers are not modelled.',
        'مسافة مباشرة بالمتر مستقلة عن نطاق السكان، دون مسارات المشي أو العوائق.',
      ),
    ],
  )
  if (c.distances.length || c.criteria.length)
    steps.push([
      'measurement() · compileCriteria()',
      [...c.distances, ...c.criteria].map((d) => ruleText(d, c)).join(' · '),
      bi(
        'Housing uses tagged OSM footprints. Residential zones and arterial or secondary arterial streets use City layers. Shapely STRtree.nearest measures to those geometries. Other targets use indexed features, with local distance approximations for streets and coordinates. Count rules have their own radii.',
        'السكن من بصمات مباني OSM، والمناطق السكنية والشوارع الرئيسية من بيانات البلدية. تُقاس المسافات إليها عبر STRtree.nearest، وبقية المعالم عبر فهارس مكانية. لكل شرط عد نطاقه الخاص.',
      ),
    ])
  steps.push([
    'traffic_studies · traffic-peaks',
    t(c.trafficMode) + ' · ' + t(c.trafficPeriod) + ' · ' + r,
    bi(
      'Nearest junction with an observed peak hour in range. Missing coverage differs from zero. Surveys are historical.',
      'أقرب تقاطع مرصود في ساعة الذروة داخل النطاق. الرصد تاريخي وغيابه يختلف عن الصفر.',
    ),
  ])
  if (c.criteria.some((r) => r.metric === 'activity'))
    steps.push([
      t('Activity estimate'),
      '30 × shops/150 + 15 × categories/6 + 15 × venues/40 + 10 × (1 − rail/1500) + 5 × universities + 25 × pedestrians/P95',
      bi(
        'Clamp each ratio to 0–1. Scale shops and food/leisure venues by (500 m / radius)². Count mapped university points, not students. With no pedestrian observation, rescale the remaining 75 points to 100. This is an illustrative activity index.',
        'تحصر النسب بين 0 و1. تُضبط أعداد المحلات وأماكن الطعام والترفيه بمعامل (500 / نصف القطر)². تُعد نقاط الجامعات ولا تتوفر أعداد الطلبة. عند غياب رصد المشاة تُحوّل الـ75 نقطة المتبقية إلى 100. هذا تقدير تعليمي.',
      ),
    ])
  return steps
}
