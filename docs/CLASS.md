# A five-minute Sitewise demonstration

**Research question**  Which Vancouver storefronts offer a useful combination of residential demand, commercial activity, rapid transit access and lower competition for a coffee shop?

## 1. Start from the map

Start a fresh chat with the pencil icon and type “Coffee shop”. The first search scores 6,484 candidates across Vancouver. They are 1,009 storefronts marked vacant or vacant under construction in the spring 2026 survey, and 5,475 parcels that could be redeveloped. The result list shows the six highest scores, one per building or parcel and at most two per neighbourhood. Each card keeps its raw rank. Check the MCP log to see that no distance, zoning or dimension filters were applied. **Project guide → Data** shows the source ledger: why each of the 99,662 parcels and 9,610 survey records is or is not a candidate. See [How the site search works](SEARCH.md).

Then ask “Only leases in reviewed districts, with at least 2 km between results.” The four zoning schedules cover 325 of the 1,009 survey premises. This spacing is a diversification preference chosen for the demonstration.

Choose **5303 Joyce St**, site **S3888** in this snapshot. Open **Nearby**, click the parcel, a street and a building. The nearest mapped Joyce Street segment is classified as a secondary arterial. The 305 m² parcel and a historical 224 m² footprint are different measurements. Neither tells us how much shop space is available. Select **Rivals** to see possible competitors. Multiple storefronts can share a point because the City assigns them to parcel centres. Expand **What is known and unknown**: the survey verifies the vacancy and the door address, the building containment and street distance are measured, “likely street-facing” is inferred, and availability, floor and unit area are unknown.

## 2. Show the QGIS work

Open [Sitewise.qgz](../gis/Sitewise.qgz). In the survey_vacancies attribute table select by expression `"site" = 'S3888'` and zoom to the selection. Filter catchments_500m using the same expression before turning it on. Toggle population_2021, zoning, streets, site_parcels, footprints_2015, storefronts_2026, stations and schools in turn. Filter removal restores the full layer. The [preparation script](../scripts/prepare.py) runs real PyQGIS processing. The [styling script](../scripts/style_project.py) adds graduated census shading and categorizes reviewed zoning districts.

| GIS operation | What it contributes |
|---|---|
| Reproject layer and Fix geometries | Converts source geometries to NAD83 / UTM zone 10N in metres and repairs polygon inputs before overlays. |
| Extract by expression and Extract by location | Screens 99,662 parcels against the four district polygons. A parcel needs an ID, address, area of at least 1 m² and ≥99% overlap with one reviewed polygon. This leaves 2,823 possible redevelopment sites. |
| Point on Surface and point-in-polygon | Places a representative point inside each selected parcel. Joins candidate points to the neighbourhood and zoning polygon. Lease points come directly from the City. |
| Spatial index and nearest neighbour | Uses bounding-box lookups to shortlist features, then exact geometry tests. Measures nearest station, school and traffic-study point. |
| Buffer, intersection and area weighting | Makes 500 m buffers with 32 segments per quadrant. Intersects each with census areas. Counts active storefronts by a direct 500 m point-distance test. |
| Local context extraction | Finds streets within 250 m, 2015 footprints within 200 m and parcels containing the representative point within 5 cm rounding tolerance. Keeps nearby geometries for interactive inspection. |

For an independent check, run **Intersection** between the single selected buffer and population_2021. Before intersecting, store the original census polygon area using `area($geometry)` in a field called `original_m2`. On each intersection piece compute `"Population2021" * area($geometry) / "original_m2"`. Sum the results and round once. Expect about **9,949 residents**. This assumes population spreads uniformly within each area. The calculation uses a planar circle and ignores barriers such as water and railway tracks.

## 3. Explain the score

Open the site details and read **Suitability breakdown**. In analyst mode it also lists each raw value and its points, and **View workflow → Score breakdown** shows the same numbers for the whole shortlist. The coffee profile weights nine measurements. Each one is converted to a midrank percentile among the 1,009 eligible existing premises: 0 is the weakest observation and 100 the strongest, after reversing distances and competition where less is better. The score is the weighted mean of these percentiles at full precision.

| Measurement | 5303 Joyce St (S3888) | Percentile | Weight | Points |
|---|---|---|---|---|
| Residents in 500 m | 9,949 | 74.4 | 12 | 8.93 |
| Offices and workplaces | 9 | 39.3 | 15 | 5.90 |
| Active storefronts | 152 | 44.3 | 10 | 4.43 |
| Distance to rapid transit | 279.87 m | 85.3 | 12 | 10.24 |
| Bus stops | 25 | 67.0 | 5 | 3.35 |
| Measured pedestrians | 207 | 50.4 | 10 | 5.04 |
| Distance to a college or university | 2,751.6 m | 9.7 | 6 | 0.58 |
| Competitor pressure | 1.89 | 84.3 | 20 | 16.87 |
| Street-facing storefront | likely | 58.7 | 10 | 5.87 |

The total is **61.2**, rank 249 of 1,009 leases. Competitor pressure adds `1 − distance / 500` for each possible competitor inside the buffer, so a café next door counts more than one at the edge. A measurement with no observation would earn 25, never full credit, and lower the coverage shown on the card. The line “Stays in the shortlist in N% of weight variations” comes from repeating the ranking 200 times with randomly perturbed weights.

Edit any weight, add a measurement or change the competitor words under **Filters → Assumptions**. The profile weights and competitor words are teaching assumptions. Name rules can miss businesses and can count unrelated places. Retail activity is a proxy for demand.

Ask “Compare #1 and #2”, then “Prioritize low competition”. Show how the result changes. In analyst mode export GeoJSON and drag it into QGIS. The export stores rank, score, criteria, use status and source. Join its id to the site field to compare results with the project layers.

### Change the analysis scale

Ask “Make the buffer 2 km” and open **MCP log**. The `rank_sites` call changes `radius` to 2000. The separate `separation` setting still controls the spacing between shortlisted pins. Changing the radius reranks the candidates, so compare the same site ID across runs to isolate the effect of scale.

In this snapshot, for **S3888** the estimated population changes from **9,949** at 500 m to **84,498** at 2 km. Active storefronts change from **152** to **481**. Use `inspect_site` with the same ID, business and each radius to reproduce the comparison. The population, activity and competition measurements depend on the radius. The distance to the nearest station stays constant. Percentiles are recomputed among all eligible sites at the new radius, so a site's score changes only relative to the others. A buffer near the edge of the study area can miss residents and stores beyond the data coverage.

The [QGIS export](../scripts/catchments.py) preserves full projected coordinates and stores each census area's population per square metre. The [runtime calculation](../server/catchments.js) clips the rings to a buffer with 32 segments per quadrant, subtracts holes and sums density times overlap area. It counts active storefront points by metric distance, then checks the business name pattern for possible rivals. The QGIS project retains its original 500 m layer. To reproduce a different radius in QGIS, select the site in the relevant points layer, run **Buffer** with the chosen distance and 32 segments, then use **Intersection** with population_2021. Compute original polygon areas before intersecting. The [reference cases](../tests/qgis-buffers.json) use PyQGIS intersections at three additional radii.

### Compare a count with a nearest-neighbour distance

3284 and 3295 E Broadway (P005097291 and P008597022) face each other across the street. Call `map_competitors` with both IDs, the coffee shop business and a 2,000 m radius, or select both and ask “Show competitors on the map.” The two buffers intersect 15 distinct possible competitors, 15 around the first site and 14 around the second. Some come from the City survey, some only from OpenStreetMap, and a place found in both sources is counted once. In QGIS, buffer the two candidate points by 2,000 m in EPSG:26910, select the matching coffee storefronts and run **Join attributes by location** with a separate row per match. Click the surveyed Starbucks on the map to see the two distances of 586 m and 600 m.

Then ask “Coffee shop, 2 km buffer, put me as far as possible from competitors.” The engine measures the distance from each eligible site to its closest matching competitor across Vancouver, then sorts those distances from largest to smallest. In this snapshot 2285 E 61st Ave leads at 1,262 m from Bubble Waffle Cafe, with 8 possible competitors inside 2 km. A low count and a large nearest-neighbour distance answer different questions. Name matching can miss or misclassify competitors, and missing data beyond the city boundary can inflate distances.

## 4. Demonstrate regulatory screening

Start a fresh chat and type “I want to build a supermarket in Vancouver.” Show how the tool ranks all 5,475 parcels without testing dimensions. Then add “20 m high and 200 m² total floor area.” In this snapshot the baseline height check removes 504 reviewed parcels and the floor space ratio check removes five more. The 2,652 parcels outside the four reviewed schedules stay in the list, each marked with an unconfirmed height and floor requirement. Open the MCP log to inspect the counts. Try 24 m: every reviewed parcel now fails, and only unreviewed parcels remain. Add “reviewed districts only” to see the empty baseline shortlist, or set **Unknown evidence → Exclude** under **Filters → Premises**. Exceptions can change real approvals.

The [rule matrix](../server/analysis.js) maps 30 profiles to 13 assumed uses across four October 2026 schedules. Each profile needs confirmation of its actual operations. For example, gaming café assumes an arcade, while a food-led café assumes Restaurant Class 1. Each schedule's §2.1 table distinguishes outright and conditional uses. Review §2.2 and the other provisions before relying on any classification.

| District and official source | Commercial scenario used for screening |
|---|---|
| [C-1](https://bylaws.vancouver.ca/Zoning/zoning-by-law-district-schedule-c-1.pdf) | §3.1 baseline 9.2 m height, FSR 1.20. Check neighbourhood-serving conditions in §2.2.6. |
| [C-2](https://bylaws.vancouver.ca/Zoning/zoning-by-law-district-schedule-c-2.pdf) | §3.2 baseline 13.8 m for a first-storey height under 5.2 m, FSR 0.75. Rear height envelope and density exceptions need review. |
| [C-2A](https://bylaws.vancouver.ca/Zoning/zoning-by-law-district-schedule-c-2a.pdf) | §3.1 baseline 23 m and FSR 2.50 for the modeled uses. Transit-area provisions may change height. |
| [C-2C1](https://bylaws.vancouver.ca/Zoning/zoning-by-law-district-schedule-c-2c1.pdf) | §3.2 baseline 10.7 m, FSR 3.00 or 1.20 for offices. Check commercial frontage and street-facing floor area. |

FSR means total proposed floor area divided by parcel area. Yard depths, angular planes, frontage, conditional approvals, transit exceptions, mixed uses and existing unit permits require manual confirmation. The engine does not derive a buildable footprint. School separation is a user preference. See the City's [licensing and approved-use guidance](https://vancouver.ca/doing-business/types-of-businesses.aspx).

### Optional distance exercise

Try “Within 250 m of Main Street and at least 100 m from a park”. Open a result to see the nearest matching street segment and park. The [distance calculation](../server/proximity.js) uses the QGIS nearest-school and nearest-station values for whole-layer queries. Competitor filters use the same projected coordinates as the map distances. Parks and OpenStreetMap place categories use projected coordinates. Other named targets, streets and storefronts use approximate straight-line distances on the exported geometries in a local plane. Points inside a park have zero distance. Street distances refer to road centrelines. Each test starts at the candidate point, so these measurements cannot establish property setbacks. “Near a park” immediately favours shorter distances. “Within 250 m of a park” excludes more distant sites.

## 5. Explain the agent

The website uses an MCP client connected to the [tool server](../server/tools.js). GPT-6 Luna receives function schemas and returns calls. The Node server forwards calls to MCP and sends the results back to the model. Every chat message requires the OpenAI API. Once the search is complete, the optional spatial filters call MCP directly. The [search configuration](../server/search.js) requires only a business to rank sites. Each follow-up changes the active settings. Unspecified dimensions remain blank. A change of business starts a fresh search unless the user asks to carry over preferences. GIS preprocessing is reproducible separately from the chat. The system does not remotely drive a live QGIS desktop.

| Tool | Demonstration |
|---|---|
| list_layers | Returns source counts, the candidate ledger, the measurement registry, the layer inventory, business profiles and CRS. |
| zoning_rules | Returns use status, numerical baselines, manual checks and bylaw links. |
| show_workflow | Draws a proposed workflow in chat. Inspect the numbered dependencies in `from` and compare branches, units and overlay weights with the source. Only earlier steps may feed a node. This tool runs no spatial operations. |
| rank_sites | Screens sites with the hard rules, scores percentiles of the weighted measurements and pages through up to 30 sites at a time. Six is the default. Group by building or parcel, point, address, street or neighbourhood, and spread across neighbourhoods. |
| inspect_site | Retrieves measured attributes and a score breakdown for one site. |
| nearby_features | Returns sampled context for chat or full geometry for the map. |
| set_map_view | Adds, hides or replaces overlays, frames a neighbourhood or ranked candidate, and counts distinct features in selected buffers. |
| map_competitors | Shows or hides the shortlist’s competitor layer. Returns distinct storefronts, candidate distances and the nearest outside match for empty buffers. |
| compare_sites | Compares two to 30 sites with the same settings and reports whether each was shown, eligible or excluded. |
| discover_areas | Scores 250 m grid cells with the same measurements and suggests areas to investigate beyond listed premises. |
| explain_score | Returns the business profile or archetype, weights and their origin, competitor words, normalization and assumptions. |
| search_layers | Discover layer keys and feature categories by keyword. Try “bus stop”. |
| find_features | Resolve a named park, shop or site address to mapped coordinates and identifiers. |
| count_features | Count nearby features for each site using a separate radius per category. |
| compare_buffers | Compare population, stores, rivals and traffic at different scales for the same candidates. |
| measure_sites | Compute pairwise point distances in EPSG:26910. |
| summarize_areas | Compare neighbourhood site inventories and category counts. |
| preview_scenario | Test a rule change and inspect exclusion counts without changing the shortlist. |

Expand **Activity** beside an answer to inspect each MCP tool name, duration and result. An optional model-generated summary describes the approach. Use the recorded tool inputs and outputs to verify which analysis ran. Select the address beside that answer to inspect the candidate, then use **History** to restore a different buffer and its saved rankings without a fresh query.

The web log summarizes ranking outputs. The Nearby tab also shows its own lookup in analyst mode. To demonstrate the independent MCP interface, point a stdio client at [server/mcp.js](../server/mcp.js) using Node. Call list_layers with an empty object, then nearby_features with the following input.

```json
{"id":"S3888","business":"Coffee shop","radius":2000,"map":false}
```

### Demonstrate a combined request

1. Ask “Show parks and zoning in Kitsilano.” Open **Activity** and inspect `set_map_view`. This frames the neighbourhood and loads citywide geometry. A change of map extent leaves the search area unchanged.
2. Ask “Find two coffee shop sites across Vancouver, use a 2 km buffer, hide zoning, show competitors and show schools and stations within the buffers.” Inspect `rank_sites` and the layer actions. The server supplies the current candidate IDs and radius to the map tools. The model chooses the requested operations and the site data supplies the coordinates.
3. Ask “Focus on #2 and add building footprints.” The point counts now cover just the second site. The 2015 footprint layer uses the separate 200 m context prepared in QGIS. Click a footprint to see its area. Select the previous answer to restore both sites.
4. To check the spatial join independently, select both candidate points in QGIS, buffer them in EPSG:26910, dissolve the buffers and use **Extract by location** on the school and station layers. Compare the counts with `scopedCounts`. The application tests projected point distances against the radius and deduplicates overlapping matches by source record. A polygon approximation of a circle can differ for points at the edge.

Schools, rapid transit stations, parks, active storefronts and point layers such as `poi:bus_stop` support the `within` option. Use `places` for ranked or more specific queries. The rapid transit overlay includes rail lines when displayed citywide. The legacy traffic layer locates studies. Use the flow option for measured traffic. A neighbourhood target centres the view and leaves the full city layers available while panning.

### Reproduce a multi-criteria search

1. Try “Build a 300 m² gym away from residential buildings and near cycle paths. Require three bus stops within 400 m. Give me one result per street.” In **Activity**, check the call to `rank_sites`. The 400 m radius belongs to the stop count. The population buffer stays at its previous value. The two distance preferences reorder eligible sites without inventing minimum distances.
2. In a standalone MCP client, try the following input to reproduce the settings.

```json
{"business":"Gym","mode":"build","floor":300,"distinct":"street","criteria":[{"metric":"count","kind":"bus_stop","min":3,"radius":400}],"distances":[{"target":"residential building","relation":"far"},{"target":"cycleways","relation":"near"}]}
```

3. Drag [cycleways.json](../public/data/cycleways.json) into QGIS and use **Reproject layer** to EPSG:26910. Run **Join attributes by nearest** from the redevelopment points. Filter `osm_places` to `"kind" = 'bus_stop'`, buffer the candidate points by 400 m without dissolving, then run **Count points in polygon**. Compare with the measurements in the answer. A point close to the edge can fall outside a polygon approximation of a circle.
4. Each eligible site gets a percentile for each preference. Equal distances share a midrank. Near reverses the percentile. The weighted mean of those percentiles accounts for 75% of the default ordering and the base score accounts for 25%. Change the weights under Filters. The card shows the personalized match and the overview shows both scores. Grouping keeps the highest ranked qualifying site on each street.
5. Try “Compare 250 m and 800 m buffers for the first two sites and measure how far apart they are.” Check `compare_buffers` and `measure_sites`. Then ask for a preview with a higher minimum stop count. The original results remain available.

### Check footprint counts independently

Call `count_features` with this input.

```json
{"business":"Gym","ids":["S3888"],"features":[{"kind":"building","radius":200},{"kind":"building","radius":500},{"kind":"housing","radius":500}]}
```

The snapshot returns 245 and 1,340 historical footprints, plus 795 mapped residential polygons. Use the full [City 2015 source](https://opendata.vancouver.ca/explore/dataset/building-footprints-2015/) for the first two counts. Reproject it to EPSG:26910, select S3888 in `survey_vacancies` and run **Extract within distance** on the footprints at each radius. A footprint counts once if any part is in range. The GeoPackage's small context layer omits more distant buildings. The housing value uses OSM building tags and cannot tell you how many households live there.

The additional [context layers](../scripts/context_layers.py) and [footprint blocks](../scripts/footprint_index.py) are prepared with Python, Shapely and pyproj alongside the PyQGIS exports. An STRtree accelerates nearest joins. At runtime Node reads precomputed site distances and indexed polygon blocks. These web layers can be loaded alongside the 18 layers in the original QGIS project.

## 6. Explore and rank nearby features

The [extractor](../scripts/extract_places.py) clips representative points to Vancouver, joins split roundabout segments by shared node, and retains mapped mini roundabouts. A feature can have multiple categories. The [PyQGIS import](../scripts/places.py) reprojects these points to NAD83 / UTM zone 10N, assigns neighbourhoods using a spatial index and an intersection test, and writes the hidden `osm_places` layer. Its 44,773 category records include 269 roundabouts. Survey competitors are evaluated separately. Full City park polygons supply area and distance. Simplified park outlines are only used for rendering.

1. In QGIS filter `survey_vacancies` to site `S3888`. Use **Join attributes by nearest** with the parks layer. The nearest park is Gaston Park at about 135 m. Run the join again with `osm_places` filtered to `"kind" = 'roundabout'`. The nearest junction centre is about 675 m away.
2. In the agent use **Explore places** or ask for several categories in one message. A standalone MCP client can call `set_map_view` with the following arguments.

```json
{"ids":["S3888"],"radius":500,"places":[{"kind":"park","sort":"largest","range":2000,"limit":3},{"kind":"roundabout","sort":"nearest"},{"kind":"library","sort":"nearest","minDistance":700,"range":2000}]}
```

3. Open **Activity** to inspect the matched, eligible and displayed counts. A missing measurement excludes that record from the corresponding ranking. Switch a selection to **Farthest**. With multiple candidates, the combined query sorts by distance to the nearest candidate. **Rank separately for each site** takes the top results independently and merges shared records. A custom range applies to the place selection without changing population or suitability. A query may include up to 24 selections with up to 500 features per page in each selection.
4. Try “Where could I open a café within 200 m of a pharmacy and at least 100 m from a roundabout?” The `rank_sites` tool uses distance rules with `target` set to `place` and a mapped category. This changes candidate eligibility. Asking to display those features uses `set_map_view` and preserves the rankings.

### Interpret the measures

- A nearby park qualifies when its polygon is within range. Distance is zero inside the polygon. Size is the entire projected polygon area. A named search origin such as Stanley Park uses a representative point, so distances from that origin have a different interpretation.
- The quick Nearby preview covers 200 m. A building size query can search historical 2015 outlines over a custom radius or across the city. Housing queries use a separate set of explicitly tagged OSM polygons. The separate tower catalogue uses [OSM height tags](https://wiki.openstreetmap.org/wiki/Key:height) in metres, including tower parts. The study uses 50 m as the tower cutoff and 150 m as the skyscraper cutoff. Nearby parts of the same named tower are grouped using a 30 m tolerance. There are eight qualifying skyscraper records. Missing height tags prevent a complete skyline inventory.
- “Most famous” uses the number of Wikipedia language editions for a matched article. Of 256 City parks, only 15 have a matched measure. Stanley Park leads those 15 with 31 editions. This measures international article coverage. Pedestrian activity, popularity and visitor counts remain unknown.

## 7. Verify the traffic analysis

1. Ask “Show pedestrian counts at Rupert Street and East Broadway.” Open **Activity** and inspect the `flow` argument and the matching intersection returned by `set_map_view`. Its street filter matches words in both street names. The map colours scale with counts up to the citywide 95th percentile for that mode and period. The screen-space halos help locate clusters. Only the dots have measurements.
2. In QGIS enable **traffic_peaks**. Set the layer filter to `"period" = 'Morning'`. Use **Join attributes by nearest** from redevelopment sites to the filtered layer, with one neighbour and a 2,000 m maximum distance. Look up 3284 and 3295 E Broadway. Both use Rupert St and E Broadway, about 56 and 57 metres away. Counting those readings twice would overstate exposure.
3. The [2022 City workbook](https://maps.vancouver.ca/server/rest/services/VanMapViewer/Traffic_and_Transportation/MapServer/217/10104/attachments/11284) reports 167 crossings and 4,388 vehicles from 07:55–08:55, then 168 crossings and 5,016 vehicles from 16:10–17:10. The [afternoon observation](https://maps.vancouver.ca/server/rest/services/VanMapViewer/Traffic_and_Transportation/MapServer/21/8234/attachments/9407) comes from September 2020. These samples cannot establish a same-day trend.
4. Ask “Find two coffee shop sites with a 500 m buffer and give morning pedestrian traffic 40% of suitability.” Inspect `rank_sites`. The nearest observed junction in the radius supplies the count. The traffic component is the count's percentile among eligible sites. With a 40% traffic weight the other measurements share 60% in their existing proportions, and the profile's own pedestrian measurement is replaced. **Highest traffic** orders by raw count with suitability as the tie-breaker. The analysis details distinguish missing counts from results below a minimum. Export GeoJSON to check the junction, distance, percentile benchmark, counts, times and sources.

### Preparation and limits

[The importer](../scripts/traffic.py) joins unique normalized pairs of street names to municipal coordinates and reads the City workbook's summary cells for peak times and total intersection movements. Only supported workbooks with matching dates and complete one-hour counts are included. We checked 1,363 matched workbooks and skipped 22 that failed validation. Other records can be absent due to ambiguous street names, attachment format or missing reports.

The latest valid observation at each junction is kept separately for morning (05–09), afternoon (12–16) and evening (16–24), Vancouver time. Repeated peaks outside their designated window are discarded. The extracted snapshot has 638 morning, 238 afternoon and 636 evening observations. [PyQGIS](../scripts/traffic_qgis.py) transforms coordinates to EPSG:26910, uses a spatial index and point-in-polygon tests to assign neighbourhoods, and writes the graduated point layer to the GeoPackage. Each row represents one junction and one period. Survey coverage, age, weather and the straight-line nearest-junction assumption limit what can be inferred about a particular storefront.

## 8. Inspect a block in 3D and at street level

Start in the default 3D view. Select an existing storefront, then a redevelopment candidate. Explain the difference between a spatial join and an attribute join. For the storefront, reproduce the point-in-polygon check in QGIS with **Join attributes by location** using survey points and building polygons with the **intersect** predicate. Keep multiple matches to inspect overlapping building parts. The website prefers mapped heights or floor estimates over historical footprints, then the highest roof. A parcel is shown when only a parcel covers the point. For redevelopment, match the candidate ID to the parcel ID. Neither approach identifies the boundaries of an individual shop.

In 3D, open **Layers**, enable **Population density** and **Rapid transit**, then identify a census polygon. Add bus stops and restrict them to the analysis buffers. Compare the count with the 2D view. Both renderers use the same spatial selection. The buildings are extruded for display and distances remain horizontal. The traffic heatmap visualizes observed junction counts, without estimating unmeasured streets.

1. Focus a coffee shop candidate. Click **360°** or find `3200 E Broadway`. The picker uses the public street lines exported from the GIS project. It projects the click onto each segment in a local metre approximation, clamps to the endpoints and takes the closest point within 100 m. Compare the highlighted block with the public streets layer in QGIS.
2. Reverse direction. The camera bearing follows the chosen segment and reverses by 180°. Open Google Street View. The panorama location depends on imagery coverage, so verify the street and capture date before interpreting a storefront.
3. Choose **3D**, tilt the scene and click a building. MapLibre extrudes polygons using vector tiles prepared separately with Shapely and GDAL. The snapshot includes 11,400 tagged heights, 12,054 estimates from floors and 133,711 historical outlines with unknown heights. These counts include building parts. Unknown heights use 6 m solely to make the outlines visible.
4. Return to 2D. Compare the candidate score and zoning evidence. Neither the visual heights nor Street View imagery enters the MCP site search. A height limit in a planning rule and an existing building's mapped height answer different questions.

### Explain the camera geometry

Run the 2 km coffee shop comparison. Use **View site in 360°** for 3284 E Broadway. Switch to 3295 E Broadway in the candidate menu. Both use the same road, but the first starting heading is 180° (south) and the other is 0° (north).

- The street picker projects the site onto a line within 100 m. A matching address street takes priority at corners. For a building or parcel, the target is the centre of the footprint's bounding box. This can fall outside a concave footprint. A target almost on the road line gets a viewpoint offset along the segment when possible.
- In local east and north coordinates, the bearing is `atan2(east, north)` converted to degrees clockwise from north. The cone extends half the field of view either side of this bearing. Test **Wide view** to change it from 85° to 100°. Its drawn length is illustrative.
- The inset uses the same local basemap as the main map. The dot is the requested camera position. Google chooses the available panorama and may shift the camera. Panning or moving inside the iframe cannot update this estimate. Avoid inferring an exact entrance, sightline or unit boundary.

## Demonstrate a decision from the underlying data

1. In **GIS analyst**, ask “Build a 300 m² gym away from residential buildings and preferably near a main road.” Open **View workflow** under the reply.
2. In **Selection**, inspect the floor-capacity row. A parcel fails when its area multiplied by the district floor space ratio is below 300 m². Each site contributes to its first failed filter only. Select the row and expand a record for its ID, projected position and measured value.
3. In **Score breakdown**, check the selected parcel's measured distances and component contributions. The two qualitative preferences change the ranking. Ask for a specific minimum distance and compare both replies. A numeric exclusion runs before the preference percentiles are calculated.
4. Export **Site decisions** to CSV. Join its `id` to `site` in `redevelopment` or `survey_vacancies` using QGIS. The x and y columns are EPSG:26910 metres. Separate first failures from eligible records skipped by grouping or spacing. Rows marked `unexamined` are eligible candidates beyond the extra record needed for pagination.
5. Download the settings and inspect the workflow SVG. Source preparation lives in `scripts/prepare.py`, `scripts/catchments.py` and `scripts/site_distances.py`. The server replays `rank_sites` using `server/analysis.js`. The replay uses the installed data. Historical layers are not archived with each chat.
