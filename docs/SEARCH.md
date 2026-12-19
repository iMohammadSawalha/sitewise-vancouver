# How the site search works

This note explains the search behind the owner and analyst views, chat, MCP, the map, comparisons, history replay, the audit and exports. All of them call one function, `analyze` in [analysis.js](../server/analysis.js), with the same settings. Section 7 describes the before and after benchmark. Every figure here comes from the snapshot checked into this repository: City of Vancouver downloads of 16 December 2026, the 2021 census and the BBBike OpenStreetMap extract of 12 December 2026.

The search screens places worth a visit. It does not say a unit is for lease, how large it is, which floor it is on, who owns it or whether the City will approve a use.

## 1. Candidate universe

[candidates.py](../scripts/candidates.py) accounts for every source record and writes the result to the ledger in `data/candidates.json.gz`. MCP `get_metadata` returns the same ledger, and **Project guide → Data** shows it.

| Source | Records | Candidates | Excluded, with reason |
|---|---|---|---|
| Storefront survey 2026 | 9,610 | 910 vacant and 99 vacant under construction, as existing premises | 8,601 active records are occupancy and competition evidence, not candidates. 8 of the units under construction name an incoming business and are left out by default (section 2) |
| Property parcels | 99,662 | 5,475 redevelopment parcels | 63,454 Residential Inclusive, 23,352 Residential, 3,057 Comprehensive Development, 2,349 Industrial, 165 Limited Agriculture and 22 Residential Rental parcels with no storefront inside; 1,358 incomplete records; 235 duplicate geometries; 193 split across districts; 1 outside zoning; 1 duplicate ID |
| 250 m grid | 2,640 squares | 1,960 cells with at least 20% city land | 596 outside the city, 84 mostly water or outside |

The parcels form three tiers. Each result shows its tier:

- **Reviewed** (2,823): parcels at least 99% inside C-1, C-2, C-2A or C-2C1. These are the only districts whose schedules this project encodes. They are the same parcels as the original QGIS export.
- **Storefront** (1,044): parcels in any other district with at least one surveyed storefront inside. A business already operates there, so commercial use exists, but the district schedule was not reviewed.
- **District** (1,608): parcels in a Commercial or Historical Area district without a surveyed storefront.

Parcels outside these tiers are excluded for land-use reasons and are never scored. A storefront or district parcel always carries the status **Needs review** with the message “District schedule not reviewed”. The search never infers a zoning approval.

The grid is a separate continuous search, described in section 5. A cell is an area to investigate, never a premises.

### QGIS equivalents

All geometry is planar in NAD83 / UTM zone 10N (EPSG:26910), and buffers use 32 segments per quarter circle, as in the QGIS project. The layers are also written to `gis/Candidates.gpkg`: `expanded_parcels`, `shopping_centres`, `opportunity_grid` and `premises_evidence`.

| Step | QGIS tool |
|---|---|
| Reproject and repair | Reproject layer to EPSG:26910, Fix geometries |
| Largest district per parcel | Intersection with zoning, then `area($geometry)` share; keep ≥ 0.99 |
| Survey records inside a parcel | Count points in polygon |
| Duplicate geometries | Delete duplicate geometries |
| Representative point | Point on surface |
| Grid | Create grid (rectangle, 250 m), Clip to local areas, area share ≥ 0.2 |
| Land-use share per cell | Intersection with zoning, aggregate area by `zoning_classification` |
| Residents in 500 m | Buffer, Intersection with census, population × piece area ÷ original area |

## 2. Premises evidence

Each candidate carries what the layers say, with a status for every fact:

- **Verified** means a City record states it, for example the survey unit, door address, business improvement area or a vacant-under-construction status.
- **Measured** means a geometry operation produced it, for example containment in a building or shopping centre, or a distance to the addressed street.
- **Inferred** means a rule combined measurements, for example “likely street-facing”.
- **Unknown** means no layer answers it. This always covers availability, floor, unit floor area and ownership for every candidate.

### Building containment

A survey point is tested against OpenStreetMap buildings and the City 2015 outlines. A City outline is used only where no OSM building covers its interior point. When several polygons contain a point, mapped OSM buildings come first, then the smallest. Of the 1,009 survey premises, 905 fall inside a building and 104 do not. Survey points often sit at parcel centres, so containment says which building the record belongs to. It does not locate the door.

### Shopping centres

Containment in a `shop=mall` or `amenity=marketplace` area. The 16 mapped centres in the city are in `public/data/shoppingCentres.json` and on the map under **Shopping centres**. A parcel counts as inside when at least half of its area is inside. 17 vacant premises and 17 parcels fall inside a centre. Absence is **unknown**, never “outside”, because a centre can be missing from OpenStreetMap. The evidence reads “Not inside a mapped shopping centre. An unmapped centre is possible”, and the measurement is a missing observation, not a zero.

### Street frontage

Frontage is separate from containment, because a unit in a mall can open onto the street. For existing premises the rule is:

| Evidence | Result |
|---|---|
| No containing building, or the addressed street cannot be matched | Unknown |
| Building edge within 25 m of the addressed street centreline | Street-facing, likely (medium confidence) |
| …but a building of 4,000 m² or more inside a shopping centre | Unknown |
| …but a building of 4,000 m² or more with 8 or more other surveyed units | Interior possible |
| Building more than 25 m from its addressed street | Interior possible |
| A unit number of 200 or above, which usually marks an upper floor or interior unit, on a likely street-facing record | Conflicting |

The thresholds come from break points in the measured distributions. A centreline sits roughly half a road width from the property line, and wider arterials put walls further away. Results: 833 likely street-facing, 130 unknown, 44 interior possible and 2 conflicting. Geometry alone never makes frontage verified. Unknown and conflicting frontage is a missing observation in the score (section 4), not a fractional value.

For parcels, frontage means the parcel boundary lies within 20 m of the centreline of its addressed street. Two or more named streets within 20 m mark a corner lot. Building cover is the share of the parcel covered by buildings that are at least half inside it. Any-building cover also counts buildings shared with neighbours. Construction share is the share covered by OpenStreetMap `building=construction` or `landuse=construction` areas (318 in the city). Occupancy is the count of surveyed active, vacant and under-construction records inside the parcel. `gis/Candidates.gpkg` → `premises_evidence` carries the three cover shares.

### Potentially vacant land

No active survey business does not mean empty land: 1,890 parcels have no active survey record, and most have buildings, such as offices, homes or warehouses. A parcel counts as **potentially vacant land** only when all of these hold: no survey record of any kind inside, construction share below 10%, building cover below 10%, no building at least half inside, and any-building cover of 2% or less. 117 parcels pass (72 reviewed, 45 district). 36 parcels with only a small structure are **unknown**. The rest are **not vacant**. The result always reads “Potentially vacant land, unconfirmed” and is inferred with low confidence. The search never calls land bare or available, because the City outlines date from 2015 and OpenStreetMap misses some buildings.

### Kind of space and occupancy

Each candidate carries two separate descriptions, shown on cards, in summaries and in the audit:

- **Kind of space:** in a mapped shopping centre, street-facing (inferred), interior or set back (inferred), in a building with unknown frontage, set back from its street, or unknown.
- **Occupancy:** for existing premises, vacant, under construction or an incoming business named in the survey. For parcels, potentially vacant, active storefronts, vacant storefronts, a mapped construction site, built with no active storefront, or unknown.

An existing premises that names an incoming business is not treated as available. **Units with an incoming business → Leave out** is the default. **Include, marked** keeps them with the incoming name as verified evidence.

Mapped entrance nodes within 2 m of a building edge are counted but used only as context, because few buildings have them.

### Premises controls

**Filters → Premises** and the `premises` argument of `rank_sites` take these settings:

| Control | Choices |
|---|---|
| Street-facing | any, prefer, require, avoid |
| In a shopping centre | any, prefer, require, avoid |
| On a main street (within 25 m of an arterial) | any, prefer, require, avoid |
| Potentially vacant land | any, prefer, require (parcels only) |
| Units under construction | include, exclude, only (existing premises only) |
| Units with an incoming business | leave out (default), include, marked |
| When evidence is unknown | keep, exclude |

**Require** and **avoid** are hard filters, and they apply in mixed searches too. Requiring potentially vacant land keeps parcels only, and **Units under construction → only** keeps existing premises only, because the other kind has no such evidence. A main-street distance that is unavailable is unknown and never passes a requirement.

With **keep**, a site whose evidence is unknown stays in the list and shows the requirement as unconfirmed. With **exclude**, it is removed. A required street front that is only inferred is always shown as unconfirmed. Shopping centres are stricter: **require** keeps only sites inside a mapped centre, and **avoid** keeps sites outside every mapped centre as unconfirmed (“an unmapped centre is possible”), or removes them with **exclude**.

**Prefer** strengthens what the business profile already weights: it doubles an existing weight, or adds a weight of 10 when the profile has none. Explicit weights from **Filters → Assumptions** or chat are applied last and win.

## 3. Eligibility before suitability

Hard rules run before any score: area and map bounds, zoning, premises, height, floor area, transit, school distance, distance rules, numeric criteria, resident, storefront and rival limits, and traffic minimums. Each exclusion is counted by reason, and the audit shows the first failures for each filter. Regulatory rules are separate from commercial ones:

- **Regulatory.** District status (outright, conditional or needs review) applies only in the four reviewed districts. The height and floor-area-ratio checks are planning screens, not approvals. Zoning confidence (section 4) orders sites by how much of this is known, never as an approval. A construction parcel outside them stays, marked “district not reviewed”, unless **Unknown evidence → exclude** or **Zoning → Reviewed only** is set. A required floor area for existing premises is always unconfirmed, because unit areas are unknown.
- **Commercial.** Business profiles, weights, competitors and complements are teaching assumptions, editable in **Filters → Assumptions** and through chat.

Follow-up requests change only what they mention. The rest of the settings carry over. History replay and the audit rerun the saved settings against the installed snapshot.

## 4. Scoring

### Measurement registry

`server/model.js` lists 25 measurements in 16 families. Each has a direction (more or less is better), a unit, a source and the operation that produces it. The inventory lists every project layer as scored, a candidate source, a filter, premises evidence or context, with a reason for any layer that is not scored. For example, rapid transit lines are context because stations already measure boarding access, and the traffic study index is context because counted junctions supersede it.

A business profile weights a handful of measurements, not every layer. For example, the coffee profile weights residents 12, workers 15, storefronts 10, rapid transit 12, bus stops 5, measured pedestrians 10, students 6, competition 20 and street frontage 10. The kind of space is part of the profile. Food, everyday retail, hair and barber profiles weight street frontage (5 or 10). Clothing, shoe, jewellery, electronics, gift, bubble tea, nail salon and bookstore profiles weight shopping-centre containment (5 to 15). Destination uses such as gyms, studios, clinics, laundromats and bowling alleys weight neither. **Filters → Premises** says which of the two the chosen profile already favours. Profiles for the 30 catalogue businesses are in `model.js`. A business outside the catalogue is matched to one of eight archetypes: food, leisure, lessons, studio, health, fitness, retail or general. Its competitor words come from the business name. The chosen archetype and every weight are visible and editable.

### Normalization

For each weighted measurement, the score uses the **midrank percentile** across the eligible pool, (rank − ½) ÷ n × 100 after direction is applied. Equal values share the same percentile. The half-rank keeps small pools away from the extremes: two sites score 25 and 75, not 0 and 100, and a pool of one scores 50. The score is the weighted mean of credits, kept at full precision for ordering. Cards round it for display. The audit shows each site's raw value, percentile, weight share and points.

Evidence measurements (street-facing, in a shopping centre, on a main street, potentially vacant land) are yes-or-no facts, and zoning confidence is a level. They use a fixed scale instead of a percentile: yes earns 100, no earns 0, and zoning confidence earns its level. A sparse yes is not inflated because few sites have it, and a common one is not deflated.

A **missing observation** earns 25, the lower-quartile credit. It never earns full credit. **Coverage** is the weighted share of measurements that were observed. Unknown frontage, unknown shopping-centre containment and an unavailable main-road distance are missing observations. A measurement that does not apply to a candidate is left out of its total, for example potentially vacant land for an existing premises, or premises and zoning measurements for an opportunity area.

### Zoning confidence

Only 4 district schedules are encoded, so most candidates have no reviewed use. Zoning confidence makes that explicit in the default suitability score instead of letting dense, unreviewed Downtown parcels win on demand alone:

| Level | Credit |
|---|---|
| Reviewed schedule, outright use | 100 |
| Reviewed schedule, conditional use | 60 |
| Reviewed district, use not in the reviewed list | 45 |
| Existing storefront, district not reviewed | 45 |
| Commercial or Historical Area district, not reviewed | 20 |
| Other land use, not reviewed | 10 |

Zoning confidence is a quarter of each built-in profile's weight: its weight is a third of the commercial weights. It is listed with the other weights, so **Leave zoning out of the score**, a weight of 0, or any explicit weight changes it. Searches with custom priority shares keep their shares and no zoning weight. A level is a screening statement, never an approval, and the card says which level applies.

Pairs of weighted measurements whose percentiles correlate at |ρ| ≥ 0.8 across the pool are reported as overlap warnings. The profiles avoid weighting two measurements from the same family where one would do.

### Competitors

Competitors combine the City survey with OpenStreetMap:

- Survey records match by survey category and by name. Names match as whole words or brands, plus stems that may appear inside a word, such as `coffee` or `barber`.
- Exclusion words veto a match. For example, “coffee beans” is not a café, and a barber is not a hair salon. **Keep** words override exclusions. For example, “Hair & Barber” is still a hair salon.
- OpenStreetMap points add places by kind, cuisine and named rules. An OSM point is the same place as a survey record when the names are equal or one contains the other within 100 m, or when they share more than half their words within 40 m. The two sources are counted once.
- Names compare word by word. Plural and ordinal endings are ignored, and a word of four or more letters matches a longer word that starts with it, so “LT Fashion” and “LT Fashions”, or “Everest Barbers/Barbershop” and “Everest Barbers”, are one name.
- The survey records some businesses under several neighbouring civic numbers on one point, such as H&M at 609 and 633 Granville St. Survey records with the same name within 30 m count as one competitor. Every record stays a competitor ID, so none of them becomes a candidate. Two OpenStreetMap points with similar names within 25 m, or the same name within 40 m, are also one place.
- Pressure sums `1 − distance / radius` over competitors inside the buffer, so a café next door weighs more than one at the edge.

Edit the words in **Filters → Assumptions → Competitors**. A trailing `*` makes a stem. The map's competitor layer, Nearby and the audit use the same edited set.

### Ordering, ties and diversity

Sites are sorted by score, then by coverage, then by ID, so ties never depend on input order. An explicit order, such as highest traffic or farthest from competitors, takes precedence, and score breaks its ties.

**Requirements first.** With a requirement the data can check for some sites but not others, such as a 300 m² floor area for parcels with and without recorded capacity, sites fall into three groups: met, met by inference (for example inferred frontage), and unknown. By default the groups are listed in that order, each in score order, so a 300 m² gym leads with parcels whose capacity is recorded. Unknown sites stay in the results and the audit, marked **Unconfirmed needs**. **Order by score only** (`confirmedFirst: false`) or any explicit order turns grouping off. The shortlist states how many unknown sites follow, and the audit lists each site's group.

An empty weight list (`weights: []`) restores the profile's weights.

**One result per** controls grouping. The default, **premises**, keeps one result per building for existing premises and one per address for parcels. A vacant unit and the parcel that contains it are treated as the same place. Other choices are point, address, street and neighbourhood.

**Spread across neighbourhoods** (automatic for suitability ordering) allows at most ⌈limit ÷ 3⌉ results per neighbourhood on each page. Skipped sites keep their raw rank, and the audit lists them with the reason “diversity”. If the list would come up short, they fill the remaining places in rank order. Turn spreading off to see the strict score order. Every card shows its raw rank.

### Sensitivity and evidence quality

Each weight is multiplied by `exp(0.35 × N(0,1))` over 200 draws, seeded from the settings so a replay gives the same answer. Draws keep the requirement groups and the traffic share, so they perturb the same ordering the list uses. The audit reports a consistency check: the unperturbed weights must reproduce the listed order. A shortlisted site is stable in a draw when it stays within twice its rank, and at least within the shortlist size. Cards show the stable share and the 5th to 95th percentile rank range. Removing one measurement at a time shows which layer moves the shortlist most.

The evidence level is **strong** when coverage is at least 90%, the district is reviewed and nothing is unconfirmed. It is **moderate** when coverage is at least 70% with at most one unconfirmed requirement. Otherwise it is **limited**.

## 5. Opportunity areas

With **Opportunity areas to suggest** in Filters (`opportunityAreas`, or the `discover_areas` tool), shown to owners as **Areas worth a look**, the 1,960 grid cells are scored with the same measurements, measured from each cell centre. A cell is skipped when commercial and historical-area zoning cover less than 5% of it and it contains no survey record or candidate parcel. The same area and map-bounds, land-use, distance, transit, school, neighbourhood-criteria, resident, storefront, rival and traffic rules apply, and soft distance and criterion preferences rank cells as they rank premises. Premises and zoning measurements do not apply to cells. Suggested cells are at least 750 m apart. Each cell reports its land-use shares, survey counts and the number of candidate premises inside. A cell is not a listing, a parcel or a zoning approval.

Some rules cannot be measured for a 250 m cell. When a hard rule cannot be checked (a zoning filter, an address, site, lot or district rule, a premises requirement or avoidance, potentially vacant land, or units under construction only), no areas are suggested, and the list says why. When only a soft preference or a unit-level size cannot be checked (premises preferences, floor area, height), areas are still suggested with a “Not checked for areas” note.

Each area is the exact 250 m grid square in EPSG:26910, converted to latitude and longitude on the server. Both the 2D map and the default 3D map draw it as a dashed amber square with a light fill, distinct from the numbered pins for premises, and the legend labels it “Opportunity area, not premises”.

## 6. Rebuild order

```sh
bash scripts/qgis.sh scripts/prepare.py
python3 scripts/units.py
data/raw/osm-env/bin/python scripts/candidates.py
data/raw/osm-env/bin/python scripts/site_distances.py
data/raw/osm-env/bin/python scripts/context_layers.py
data/raw/osm-env/bin/python scripts/buildings3d.py --index-only
node scripts/site-context.js   # only for the hosted image; the Dockerfile runs it
```

`candidates.py` writes `data/candidates.json.gz`, `data/nearby-extra.json.gz`, `public/data/lots-extra.json`, `public/data/shoppingCentres.json` and `gis/Candidates.gpkg`. The compressed JSON outputs are byte-stable for the same inputs. The **Candidate parcels** map layer, in 2D and 3D, combines the 2,823 reviewed parcels of `public/data/lots.json` with `lots-extra.json`, drawing parcels outside the reviewed districts in grey.

## 7. Limitations

- No layer reports availability, rent, unit size, floor, ownership or current occupancy. Survey vacancies date from spring 2026 and may be stale.
- Frontage is inferred from geometry. Survey points at parcel centres, missing OSM buildings and unmatched street names produce unknown or wrong results.
- Shopping centre coverage depends on OpenStreetMap. Some centres are unmapped and others include markets. Because absence is unknown, **avoid** can never confirm a site is outside a centre.
- Potentially vacant land is inferred from missing buildings. A building added after the 2015 City outlines and missing from OpenStreetMap, a parking structure or a narrow sliver can pass.
- Only four district schedules are encoded. Zoning confidence ranks reviewed outright and conditional uses first by default, but about half of the default results still carry **Needs review** (96, 118 and 93 of 198 in all, lease and build modes). The zoning share is a modelling choice, editable like any weight. Use **Zoning → Reviewed only** to restrict to the encoded districts.
- Competitor names are word rules. They still miss unnamed or unusually named businesses and can admit false matches. The restaurant set is broad.
- Census populations are from 2021, and buffers are planar circles that ignore water and rail barriers.
- Sensitivity covers suitability ordering only. It does not test explicit sorts or the percentile pool itself.
- Opportunity areas are scored at the cell centre. Premises and zoning measurements, floor area and height are not checked for areas.
