# Search benchmark

[benchmark.js](../scripts/benchmark.js) runs the protocol from section “Reproduce the failure” of [SEARCH-PLAN.md](SEARCH-PLAN.md). It uses the checked-in snapshot, six results, a 500 m buffer and no user filters. Each of the 30 catalogue businesses, plus a pottery studio, a board game lounge and a piano school, runs in all, lease and build modes. That makes 33 searches and 198 results per mode.

```sh
# Measure an older commit in a separate worktree
git worktree add --detach ../sitewise-before f060823
(cd ../sitewise-before && npm ci)
node scripts/benchmark.js ../sitewise-before docs/benchmark/before.json
node scripts/benchmark.js . docs/benchmark/after.json
git worktree remove ../sitewise-before
```

Each output records the commit, whether tracked files had uncommitted changes, every shortlist and the summary below. The after figures were measured on uncommitted changes on top of f060823.

## Results

| Mode | Measure | Before (f060823) | After |
|---|---|---|---|
| all | Unique sites in 198 results | 61 | 139 |
| | Most frequent winner | 772 Granville St, 13 of 33 | 401 Kingsway, 3 |
| | Groups of businesses with an identical ordered shortlist | 2 (7 and 3 businesses) | 0 |
| | Mean pairwise overlap (Jaccard) | 0.162 | 0.019 |
| | Duplicate addresses or points within a shortlist | 1 | 0 |
| | Neighbourhoods / largest share | 5 / Downtown 163 | 13 / Downtown 49 |
| | Results needing zoning review | 195 | 96 |
| | Median search time | 31 ms | 242 ms |
| lease | Unique sites | 60 | 102 |
| | Most frequent winner | 772 Granville St, 13 | 799 Robson St, 6 |
| | Identical shortlist groups | 2 | 0 |
| | Mean overlap | 0.163 | 0.059 |
| | Neighbourhoods / largest share | 5 / Downtown 164 | 14 / Downtown 57 |
| | Results needing zoning review | 197 | 118 |
| | Median time | 8 ms | 41 ms |
| build | Unique sites | 22 | 132 |
| | Most frequent winner | 5301 Joyce St, 29 of 33 | 725 Granville St, 4 |
| | Identical shortlist groups | 5 | 0 |
| | Mean overlap | 0.456 | 0.022 |
| | Duplicate addresses within a shortlist | 48 | 0 |
| | Neighbourhoods / largest share | 3 / Renfrew-Collingwood 172 | 12 / Downtown 47 |
| | Results needing zoning review | 18 | 93 |
| | Median time | 17 ms | 173 ms |

Zoning confidence of the 198 results in each mode (see [SEARCH.md](SEARCH.md#zoning-confidence)):

| Mode | Reviewed, outright | Reviewed, conditional | Reviewed district, use not listed | Existing storefront, district not reviewed |
|---|---|---|---|---|
| all | 98 | 4 | 2 | 94 |
| lease | 78 | 2 | 2 | 116 |
| build | 101 | 4 | 2 | 91 |

The gaming café, physiotherapy clinic, photo studio, bowling alley, pottery studio, board game lounge and piano school gave one identical shortlist in all and lease modes before, and three different shortlists in build mode. After the change they give seven different shortlists in every mode.

Unknown evidence is now missing, not a number. A site outside every mapped shopping centre has unknown containment, because a centre can be unmapped, and street frontage that cannot be measured is unknown too. Both earn the lower-quartile credit and lower coverage. 38, 45 and 39 shortlisted results in all, lease and build modes have one missing observation each: shopping-centre containment for profiles that weight it (38, 40 and 39) and street frontage for 5 lease results. Before the change, unknown frontage was scored as 0.25 and counted as observed, and no profile weighted shopping centres.

The whole protocol took 2.1 s before and 17.3 s after on the development machine, including the first-call cache warm-up.

## How to read the changes

- **Diversity is partly a display rule.** With **Spread across neighbourhoods → Off, strict score order**, Downtown holds 109, 127 and 106 of 198 results in all, lease and build modes, and Mount Pleasant holds the next largest share. Percentile scoring of density measures still favours central Vancouver. Shortlists differ between businesses because profiles weight different layers, not because of the cap.
- **Zoning confidence decides fewer results by default.** Zoning confidence is a quarter of each built-in profile's suitability weight. Its levels run from 100 for an outright use in a reviewed schedule down to 10 for other land uses, so a parcel in an unreviewed Downtown district no longer outranks a reviewed one on density alone. An earlier version of this change, without zoning confidence, left 196 of 198 build results needing review. **Leave zoning out of the score** in the shortlist, or a zoningConfidence weight of 0, restores the previous ordering. **Zoning → Reviewed only** gives the previous build-mode candidate set. Zoning confidence is a screening level for ordering, never an approval.
- **Searches with requirements list sites that pass them first.** A 300 m² gym in build mode now leads with 5301 Joyce St, a reviewed conditional-use parcel whose recorded capacity meets the floor area. The 2,652 parcels with no recorded capacity follow, still in score order. **Order by score only** turns this off. A default search has no requirements, so the default benchmark is unaffected.
- **Searches are slower.** Pools are larger (6,484 against 3,733 sites), up to ten measurements are scored instead of four, and every search runs a 200-draw sensitivity check. The slowest single search was 0.9 s.

## Memory on a 512 MiB container

Both commits were built with the repository Dockerfile and run with `docker run --memory=512m --memory-swap=512m`. Node set its heap limit to 268 MiB from the container limit. Memory is the container usage reported by `docker stats`.

| Load | Before (f060823) | After |
|---|---|---|
| Idle after start | 114 MiB | 181 MiB |
| 90 audits across 10 businesses, three modes and three radii, each followed by a competitor map and a Nearby lookup | 203 MiB | not rerun |
| Two passes of 90 searches (30 businesses, three modes, some with floor area, premises and area rules), each followed by an audit, a competitor map and a Nearby lookup, six at a time | not measured | 401 MiB peak, 395 MiB after |
| The full browser suite, 123 tests, four workers | not measured | 355 MiB peak |

No run was killed or returned an error. The after peak leaves about 110 MiB of headroom. The extra memory comes from the larger candidate pool, the premises evidence, OpenStreetMap competitor and measurement grids, and per-radius measurement caches. Every cache is bounded: 80 measurement keys, 24 competitor sets, 64 kind grids, 12 recent analyses, 6 footprint datasets, 8 footprint totals and 4 population radii.
