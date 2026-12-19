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
  const wanted = Object.entries(c.premises ?? {}).filter(
    ([k, v]) =>
      !['any', 'include', 'keep'].includes(v) && !(k === 'unknown' && !v),
  )
  add(
    'premises',
    bi('Premises requirements', 'متطلبات المحل'),
    wanted.map(([k, v]) => k + ' = ' + v).join(' · '),
    wanted.length > 0,
  )
  add(
    'height',
    bi('District height', 'ارتفاع المنطقة'),
    'height ≥ ' + c.height + ' m',
    c.height != null,
  )
  add(
    'floor',
    bi('Floor capacity', 'المساحة الطابقية'),
    'lot × FSR ≥ ' +
      c.floor +
      ' m² · ' +
      bi('unit sizes unverified', 'مساحات الوحدات غير مؤكدة'),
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
    [
      'diversity',
      bi(
        'Neighbourhood already holds a third of the shortlist',
        'الحي فيه ثلث القائمة بالفعل',
      ),
      'diversity = ' + c.diversity,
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
        " · general_business_category IN ('Vacant', 'Vacant UC')",
      bi(
        'Survey points only, including units under construction. Each point is tested against OpenStreetMap and 2015 City building outlines, OSM shopping-centre polygons and street centrelines in candidates.py. Frontage is inferred. Availability, floor, entrance and interior size are unverified.',
        'نقاط المسح فقط، ومنها الوحدات قيد الإنشاء. تُفحص كل نقطة مع مخططات المباني ومراكز التسوق ومحاور الشوارع في candidates.py. الواجهة مستنتجة، والتوفر والطابق والمدخل والمساحة الداخلية غير مؤكدة.',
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
        'Reviewed parcels intersect C-1, C-2, C-2A or C-2C1 as in QGIS. candidates.py adds parcels in other commercial or historic-area districts and parcels holding a surveyed storefront, with the same address, area and ≥ 99% single-district tests. Their zoning is not reviewed. QgsGeometry.pointOnSurface() supplies the analysis point. Lot × FSR is a capacity estimate before setbacks, for reviewed districts only.',
        'القطع المراجعة تتقاطع مع C-1 أو C-2 أو C-2A أو C-2C1 كما في QGIS. يضيف candidates.py قطعًا في مناطق تجارية أو تاريخية أخرى وقطعًا فيها محل في المسح، بنفس شروط العنوان والمساحة والتداخل 99%. تنظيمها غير مراجع. المساحة × FSR تقدير قبل الارتدادات للمناطق المراجعة فقط.',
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
      r + ' · distance ≤ radius · whole words /' + pattern + '/i',
      bi(
        'Active inventory excludes Vacant and Vacant UC. Possible rivals match whole words, brands and survey categories, plus OpenStreetMap tags. An OSM place within 40 m of a similarly named survey record counts once. Pressure sums 1 − distance / radius. Nearest rival distance is independent of the buffer.',
        'استبعاد المحلات الشاغرة وتحت الإنشاء. المنافسون المحتملون بكلمات كاملة وعلامات تجارية وفئات المسح مع وسوم OpenStreetMap. المكان في المصدرين ضمن 40 م يُعد مرة واحدة. الضغط مجموع 1 − المسافة / نصف القطر. أقرب منافس مستقل عن النطاق.',
      ),
    ],
    [
      'measures · percentiles',
      Object.keys(a.profile?.weights ?? {}).join(' · '),
      bi(
        'Each weighted measure is turned into a midrank percentile, (rank − ½) ÷ n, among the eligible sites, oriented so 100 is best. Premises evidence earns 100 for yes and 0 for no; zoning confidence earns its screening level and is ' +
          (a.ordering?.zoningWeight ?? 0) +
          '% of the weight. The score is the weighted mean. A missing observation, including unknown frontage or absence from a mapped shopping centre, earns ' +
          (a.missingCredit ?? 25) +
          ' and lowers coverage. ' +
          (a.ordering?.confirmedFirst
            ? 'Sites whose requirements are met or inferred come first, then sites with an unknown requirement. Within each group results'
            : 'Results') +
          ' are ordered by the unrounded score, then coverage, then ID.',
        'يتحول كل مقياس موزون إلى رتبة مئوية، (الرتبة − ½) ÷ n، بين المواقع المؤهلة بحيث 100 هو الأفضل. أدلة المحل تأخذ 100 للنعم و0 للا، وموثوقية التصنيف تأخذ مستواها ووزنها ' +
          (a.ordering?.zoningWeight ?? 0) +
          '%. الدرجة هي المتوسط الموزون. القياس المفقود، ومنه الواجهة غير المعروفة أو الغياب عن مراكز التسوق المرسومة، يأخذ ' +
          (a.missingCredit ?? 25) +
          ' ويخفض التغطية. ' +
          (a.ordering?.confirmedFirst
            ? 'تأتي المواقع التي تحقق شروطها أو يُستنتج تحقيقها أولًا، ثم المواقع ذات الشرط غير المعروف. داخل كل مجموعة '
            : '') +
          'الترتيب حسب الدرجة غير المقربة ثم التغطية ثم المعرف.',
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
