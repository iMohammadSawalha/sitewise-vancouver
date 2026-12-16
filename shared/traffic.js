export const periods = ['Morning', 'Afternoon', 'Evening']
export const modes = ['Pedestrians', 'Vehicles']
export const defaultFlow = {
  mode: 'Pedestrians',
  period: 'Morning',
  scope: 'city',
  street: '',
  sort: 'highest',
  limit: 0,
}
export const trafficActive = (c) =>
  !!(c?.trafficWeight || c?.minTraffic || c?.orderBy === 'Highest traffic')
export const junctionName = (s) =>
  s
    .toLowerCase()
    .replace(' and ', ' & ')
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bAv\b/g, 'Ave')
    .replace(/\bBc\b/g, 'BC')
const normalize = (s) =>
  s
    .toUpperCase()
    .replace(/\b(AVENUE|AVE)\b/g, 'AV')
    .replace(/\bSTREET\b/g, 'ST')
    .replace(/\bDRIVE\b/g, 'DR')
    .replace(/\bROAD\b/g, 'RD')
    .replace(/\b(EAST|WEST|NORTH|SOUTH)\b/g, (s) => s[0])
    .replace(/\bAND\b/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
export const distance = (s, p) => Math.hypot(s.x - p.x, s.y - p.y)
export function trafficQuery(records, view, sites, radius) {
  const settings = { ...defaultFlow, ...view.flow }
  const { period, mode, street, scope, sort, limit } = settings
  const field = mode.toLowerCase()
  const target = view.target
  const refs =
    typeof target === 'number' ? [sites[target - 1]].filter(Boolean) : sites
  const neighbourhood =
    typeof target === 'string' && !['results', 'city'].includes(target)
      ? target
      : null
  const words = normalize(street).split(' ').filter(Boolean)
  const rows = []
  for (const point of records) {
    const reading = point.periods[period]
    if (!reading || (neighbourhood && point.area !== neighbourhood)) continue
    if (words.length) {
      const label = normalize(point.name).split(' ')
      if (!words.every((w) => label.includes(w))) continue
    }
    const metres = refs.length
      ? Math.min(...refs.map((s) => distance(s, point)))
      : null
    if (scope === 'buffer' && (metres === null || metres > radius)) continue
    rows.push({
      ...point,
      value: reading[field],
      metres: metres == null ? null : Math.round(metres),
    })
  }
  rows.sort(
    (a, b) =>
      (sort === 'nearest'
        ? a.metres - b.metres
        : sort === 'lowest'
          ? a.value - b.value
          : b.value - a.value) || a.name.localeCompare(b.name),
  )
  return {
    settings,
    matched: rows.length,
    rows: limit ? rows.slice(0, limit) : rows,
  }
}

// Use the same projected nearest-neighbour join for server results and for
// displaying a pre-traffic shortlist saved on this device.
export function createTrafficIndex(records) {
  const stations = new Map(
    periods.map((period) => [period, records.filter((p) => p.periods[period])]),
  )
  const benchmarks = new Map()
  for (const [period, points] of stations) {
    for (const mode of modes) {
      const values = points
        .map((p) => p.periods[period][mode.toLowerCase()])
        .sort((a, b) => a - b)
      benchmarks.set(period + mode, values[Math.ceil(values.length * 0.95) - 1])
    }
  }
  const nearest = new Map()
  function trafficAt(site, config) {
    const period = config.trafficPeriod ?? 'Morning',
      mode = config.trafficMode ?? 'Pedestrians'
    const key = site.id + period
    if (!nearest.has(key)) {
      let best = Infinity,
        point
      for (const p of stations.get(period)) {
        const d = (site.x - p.x) ** 2 + (site.y - p.y) ** 2
        if (d < best) {
          best = d
          point = p
        }
      }
      nearest.set(key, { point, metres: Math.sqrt(best) })
    }
    const { point, metres } = nearest.get(key)
    const radius = config.radius ?? 500
    if (!point || metres > radius) return null
    const value = point.periods[period][mode.toLowerCase()]
    const p95 = benchmarks.get(period + mode)
    return {
      name: point.name,
      lat: point.lat,
      lon: point.lon,
      periods: point.periods,
      metres: Math.round(metres),
      period,
      mode,
      value,
      p95,
      component: Math.min(100, (100 * value) / p95),
    }
  }

  return {
    lookup: trafficAt,
    high: (period, mode) => benchmarks.get(period + mode),
  }
}
