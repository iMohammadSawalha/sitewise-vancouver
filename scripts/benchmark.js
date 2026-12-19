// Reproducible search benchmark. Runs every catalogue business, plus three
// businesses without a built-in profile, in all, lease and build modes with
// the default six results, a 500 m buffer and no user filters.
//
//   node scripts/benchmark.js [checkout] [output.json]
//
// The checkout defaults to this repository. Pass a `git worktree` of an older
// commit to measure the same protocol before a change. The script only calls
// the exported search function, so it measures the code as shipped.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const root = resolve(process.argv[2] ?? '.')
const output = process.argv[3]
const load = (path) => import(pathToFileURL(resolve(root, path)).href)
const analysis = await load('server/analysis.js')
const search = await load('server/search.js')
const base = search.initialSearch ?? analysis.defaults
const extra = ['Pottery studio', 'Board game lounge', 'Piano school']
const businesses = [...analysis.catalog.map((b) => b.name), ...extra]
const modes = ['all', 'lease', 'build']
const runs = []
const started = performance.now()
for (const mode of modes)
  for (const business of businesses) {
    const t0 = performance.now()
    const result = analysis.analyze({ ...base, business, mode })
    const ms = performance.now() - t0
    runs.push({
      mode,
      business,
      ms: Math.round(ms),
      eligible: result.eligible,
      results: result.results.map((s) => ({
        id: s.id,
        address: s.address,
        area: s.area,
        building: s.premises?.building?.id ?? null,
        point: [s.lat, s.lon].join(),
        status: s.rule?.status ?? s.regulation?.status ?? null,
        zoning: s.zoning?.level ?? null,
        requirements: s.requirements ?? null,
        score: s.score,
        exactScore: s.exactScore ?? null,
        coverage: s.coverage ?? null,
        missing: missingCount(s),
      })),
    })
  }
const total = performance.now() - started

function missingCount(s) {
  // Newer results list the factors that had no observation. Older results
  // carry four always-present numbers, plus optional traffic.
  if (Array.isArray(s.factors))
    return s.factors.filter((f) => f.value == null && !f.na).length
  return ['people', 'shops', 'competition', 'transit'].filter(
    (k) => s[k] == null,
  ).length
}
const jaccard = (a, b) => {
  const left = new Set(a),
    right = new Set(b)
  const both = [...left].filter((x) => right.has(x)).length
  return both / (left.size + right.size - both || 1)
}
function summary(mode) {
  const set = runs.filter((r) => r.mode === mode)
  const ids = set.flatMap((r) => r.results.map((s) => s.id))
  const winners = new Map()
  for (const r of set)
    if (r.results[0])
      winners.set(r.results[0].id, (winners.get(r.results[0].id) ?? 0) + 1)
  const [topId, topWins] = [...winners].sort((a, b) => b[1] - a[1])[0] ?? []
  const topAddress = set
    .flatMap((r) => r.results)
    .find((s) => s.id === topId)?.address
  const ordered = new Map()
  for (const r of set) {
    const key = r.results.map((s) => s.id).join()
    ordered.set(key, [...(ordered.get(key) ?? []), r.business])
  }
  const identical = [...ordered.values()].filter((g) => g.length > 1)
  let pairs = 0,
    overlap = 0
  for (let i = 0; i < set.length; i++)
    for (let j = i + 1; j < set.length; j++) {
      pairs++
      overlap += jaccard(
        set[i].results.map((s) => s.id),
        set[j].results.map((s) => s.id),
      )
    }
  const results = set.flatMap((r) => r.results)
  const dupAddress = set.reduce(
    (n, r) =>
      n + r.results.length - new Set(r.results.map((s) => s.address)).size,
    0,
  )
  const dupPoint = set.reduce(
    (n, r) =>
      n + r.results.length - new Set(r.results.map((s) => s.point)).size,
    0,
  )
  const dupBuilding = set.reduce((n, r) => {
    const b = r.results.map((s) => s.building).filter(Boolean)
    return n + b.length - new Set(b).size
  }, 0)
  const areas = new Map()
  for (const s of results) areas.set(s.area, (areas.get(s.area) ?? 0) + 1)
  const times = set.map((r) => r.ms).sort((a, b) => a - b)
  return {
    mode,
    searches: set.length,
    results: results.length,
    uniqueSites: new Set(ids).size,
    topWinner: topId ? { id: topId, address: topAddress, wins: topWins } : null,
    identicalOrderedShortlists: identical,
    meanPairwiseOverlap: Math.round((1000 * overlap) / (pairs || 1)) / 1000,
    duplicateAddresses: dupAddress,
    duplicatePoints: dupPoint,
    duplicateBuildings: dupBuilding,
    neighbourhoods: areas.size,
    topNeighbourhood: [...areas].sort((a, b) => b[1] - a[1])[0],
    reviewNeeded: results.filter(
      (s) => !s.status || /review|unknown/i.test(s.status),
    ).length,
    zoningLevels: Object.fromEntries(
      [...new Set(results.map((s) => s.zoning))].map((k) => [
        k,
        results.filter((s) => s.zoning === k).length,
      ]),
    ),
    missingObservations: results.reduce((n, s) => n + s.missing, 0),
    medianMs: times[Math.floor(times.length / 2)],
    maxMs: times.at(-1),
  }
}
const named = [
  'Gaming café',
  'Physiotherapy clinic',
  'Photo studio',
  'Bowling alley',
]
const report = {
  // The commit, not the local path, identifies what was measured.
  commit: execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'])
    .toString()
    .trim(),
  uncommittedChanges:
    execFileSync('git', [
      '-C',
      root,
      'status',
      '--porcelain',
      '--untracked-files=no',
    ]).length > 0,
  protocol: { limit: base.limit, radius: base.radius, businesses, modes },
  totalMs: Math.round(total),
  summary: modes.map(summary),
  sameShortlist: modes.map((mode) => ({
    mode,
    businesses: [...named, ...extra],
    shortlists: [...named, ...extra].map(
      (b) =>
        runs
          .find((r) => r.mode === mode && r.business === b)
          ?.results.map((s) => s.id) ?? [],
    ),
  })),
  runs,
}
if (output) writeFileSync(output, JSON.stringify(report, null, 1))
for (const s of report.summary)
  console.log(
    [
      s.mode.padEnd(5),
      'unique ' + s.uniqueSites + '/' + s.results,
      'top ' + (s.topWinner?.address ?? '-') + ' ×' + (s.topWinner?.wins ?? 0),
      'identical groups ' + s.identicalOrderedShortlists.length,
      'overlap ' + s.meanPairwiseOverlap,
      'dup addr ' + s.duplicateAddresses,
      'dup point ' + s.duplicatePoints,
      'dup bldg ' + s.duplicateBuildings,
      'areas ' + s.neighbourhoods,
      'max area ' + s.topNeighbourhood?.join(':'),
      'review needed ' + s.reviewNeeded,
      'zoning ' + JSON.stringify(s.zoningLevels),
      'missing ' + s.missingObservations,
      'median ' + s.medianMs + ' ms',
    ].join(' | '),
  )
for (const s of report.sameShortlist) {
  const keys = s.shortlists.map((l) => l.join())
  console.log(
    s.mode,
    'distinct shortlists among',
    s.businesses.length,
    'named businesses:',
    new Set(keys).size,
  )
}
console.log('total', report.totalMs, 'ms')
