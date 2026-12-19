<img src="public/logo.svg" width="44" height="44" alt="">

# Sitewise

Vancouver business site screening for a Spatial Data Analysis class. The website, 18-layer QGIS project, basemap and analysis snapshot work locally. Use the [class walkthrough](docs/CLASS.md) for a five-minute presentation with a reproducible example.

## Public demo

[Open Sitewise](https://sitewise-vancouver.onrender.com). The free Render service can take about a minute to wake up after inactivity. You can explore the map without a login.

[GitHub Actions](.github/workflows/deploy.yml) builds the site and runs the server and browser tests on pull requests and pushes to `main`. The Render web service follows `main` with **After CI Checks Pass** enabled. Only pushes to that branch deploy. In Render, use the Docker runtime, the repository's Dockerfile, the Free plan and the health check path `/`. Set `OPENAI_API_KEY` only in the service environment to enable public chat. Keep API keys out of builds and GitHub.

During the Docker build, [site-context.js](scripts/site-context.js) groups streets, parcels and buildings by candidate. Opening a site reads one compressed record. The local Node server continues to use the original citywide index. Browser tests run against the Docker image with a 512 MiB memory limit.

The public chat shares a limit across all visitors of four active requests, 20 starts per minute and 150 starts over a rolling 24 hours. The counters live in memory and reset on restart or redeployment. Each message can call the model several times, so these limits do not cap spending. Map interactions and manual filters do not use the chat quota.

Set `SITEWISE_ACCESS_CODE` in Render to enable **Settings → Chat access**. A valid code exempts that browser from Sitewise’s shared chat limits for up to 12 hours or until the service restarts. Use **Return to public limits** before leaving a shared computer. OpenAI usage charges and provider limits still apply. Never place the code in chat or source control.

## Launch

Use a recent Node.js release (tested with Node 26) and npm. No database, GIS installation, account or external tile key is required to run the saved analysis.

```sh
npm ci
npm run build
npm start
```

Open [Sitewise](http://127.0.0.1:5173). For development, use `npm run dev` in place of the build and start commands. Restart the process after changing server code or data. The server binds to loopback. This classroom app has no login or per-user API spending controls.

- Type “Coffee shop” to rank all 3,733 Vancouver records and map the top six distinct locations by default. Try “Only new construction”, “At least 300 m from schools” or “Within 200 m of a park”. Height and total floor area are optional for construction. The pencil starts over.
- Ask “Make the buffer 2 km” or click the radius beside **Filters**. A single radius around each candidate controls the population estimate, active shops, possible competitors and nearby places. Use a preset or enter any whole number of metres from 1 to 50,000. Large circles still count only the available data.
- Try “Show zoning, parks and transit in Kitsilano” before starting a business search. Follow with “Find two coffee shop sites with a 2 km buffer, hide zoning and show schools and stations inside the buffers.” Then try “Zoom to #2 and show historical building footprints.” Use **Layers** or the × beside a layer name to change the map manually. Select **View map** or **View sites** to return to a saved view.
- Choose **Explore places** on the map or ask for a selection. Try “Show the three closest cafés and the closest library to Stanley Park”, “The largest park within 2 km of #2”, or “One pharmacy and the nearest bus stop for each site”. The editor supports multiple independent searches, custom distances, result limits, name or detail matching and per-candidate ranking. Use the **any** category for a cross-category name search. Click a result to open its map popup.
- Ask “Show competitors on the map” or choose **Layers → Possible competitors → All**. Click an orange marker for distances to the numbered sites, or open the competitor count to locate a business by name. Overlapping buffers share markers. History remembers the layer for each answer.
- **Low competition** gives more weight to fewer matches inside the buffer. **Filters → Order results by → Farthest from competitors** puts the site with the greatest distance to its nearest match first. The nearest match can be outside the buffer. Matches come from storefront names in the Vancouver survey and can miss or misclassify businesses, especially near city limits.
- Set **Results** to 1–30. Under **Buffer thresholds & scoring**, set minimum residents, minimum shops or a maximum number of possible rivals. A blank maximum allows any number and zero excludes all possible rivals. Choose **Customize** to set relative weights for the four scoring factors.
- The owner view shows three addresses first. Select a pin or an address to open its **Place summary** with **What works** and **What to check**. Open **Full details** to inspect the evidence. **Nearby** lists businesses, schools, stations, streets, parcels and historical buildings. Click a feature to locate it and use the map legend to hide categories.
- Open **Search options** beside the shortlist for filters, comparison and traffic. **Filters** lets you adjust the area, zoning screen, proximity preferences and minimum spacing. **All districts** includes storefronts outside the four reviewed zoning districts. These results flag the need for review. Redevelopment data covers only the four reviewed districts. **Reset filters** keeps your business and restores the citywide search.
- **Compare** shows metrics and exports the shortlist as GeoJSON. Bookmarks persist on this device. Changing filters keeps the conversation. Ask GPT-6 Luna to compare two ranks, inspect nearby places or refine the search.
- **GIS analyst** adds the MCP log, scoring weights, UTM coordinates and QGIS workflow. Choose it from the menu beside the language switch. Use the same menu to return to **Business owner** with your selection intact. This browser remembers the last workspace after a reload. A link with `?workspace=owner` or `?workspace=analyst` opens that workspace. On phones use the Map and Assistant buttons to switch views.
- Several parcels or storefront units can share one civic address. Sitewise then adds a qualifier to tell them apart in rows, headings, bookmarks, Compare, chat and History. A pair that is clearly apart is named by direction, such as **5301 Joyce St · North parcel** and **South parcel**. Other groups use **Parcel {id}** or **Storefront ref. {id}**. A saved or compared place keeps the qualifier from its original shortlist.
- Open [Sitewise.qgz](gis/Sitewise.qgz) with [Vancouver.gpkg](gis/Vancouver.gpkg) beside it. Drag [Candidates.gpkg](gis/Candidates.gpkg) into QGIS to add the expanded layers. All three files are available from the in-app project guide.

## Move around the map

- Scroll over the map to zoom towards the pointer. Pinch on a touchscreen, or use the zoom buttons. With the map focused, use the arrow keys to pan and + or − to zoom. Levels 18 and 19 enlarge the existing map and add no source detail.
- The back and forward arrows revisit camera positions from this session. They preserve the current shortlist and overlays. Use chat History to restore an earlier analysis. **Show Vancouver** frames the city and **Fit all results** brings the shortlist back into view.
- On a desktop, selecting a pin opens the place directly: the **Place summary** for owners and **Site details** for analysts. On phones, and on the expanded analyst map, a pin first shows a preview card with the address and score. Step through candidates there or open **Place summary** (owner) or **Site details** (analyst). **Expand map** hides the desktop sidebar. Short connecting lines point from displaced numbers to the original site coordinates.
- The owner map stays uncluttered. Open **Map tools** at the lower corner for the key, the ruler, **Show Vancouver**, **Fit all results**, zoom and the back and forward camera arrows. The analyst map always shows them.
- Search for a neighbourhood, shortlisted address, named place or street block such as `3284 East Broadway`. Arrow keys and Enter select a suggestion. Neighbourhood names move the map. The filter icon beside a neighbourhood applies it to the search. Street matches highlight a surveyed segment in that block and offer Street View. These are approximate block locations.
- Choose the ruler and click or tap a sequence of points. **Distance** adds the straight-line segments. **Area** closes a polygon after three points and shows approximate square metres and perimeter. Draw the boundary in order without crossing edges. Use Undo or Backspace to remove a point, or Escape to leave the tool. Measurements are temporary spherical estimates for exploration. Use projected source geometry in QGIS for site analysis.

## Ask about a place

Select a numbered pin, use the candidate arrows or click a mapped feature. **Ask about this place** takes you to the composer. Check the selected label above your question and use × to clear it. The label stays with the sent question and in History, including the qualifier of a shared address, and follows the interface language. In the owner view you can ask directly from a place summary. **Back to chat** clears that selection.

When you send a question, the agent receives the selected label and coordinates, the candidate ID when available, the map bounds, active layers and up to 20 visible feature labels. These labels are examples, not a count of everything in view. The selected reference is saved with the question in browser history. Selecting a place alone sends no chat request.

## Combine map layers and search rules

- Open **Layers** to search 30 standard overlays, including mapped shopping centres, and 549 additional point categories. Try cycle paths, industrial zoning, main roads and bus stops together. Use **Search this map area** to restrict candidate points to a snapshot of the visible rectangle. Panning afterwards leaves that restriction in place until you clear it.
- Try “Find sites for a 300 m² gym away from homes, near cycle paths, with at least three bus stops within 400 m. One result per street.” Inspect each candidate’s measurements. Under **Filters → Custom rules**, change the limits and rerun the search. **Filters → One result per** sets the grouping and **Filters → Assumptions** the weights.
- Ask “Compare 250 m and 800 m buffers for the top two and measure the distance between them.” Reopen the measurements from the answer without reranking. Ask “What would be left if I required 10 stops?” for a preview.
- The 30 built-in business profiles weight a few measurements each from a registry of 25, including the kind of space each business favours and a zoning confidence level that is a quarter of the default score. **Filters → Premises** separates the kind of space (street-facing, in a mapped shopping centre, on a main street) from whether it is free (potentially vacant land, units under construction, units with an incoming business). Unknown evidence stays unknown and is never scored as a match. Any other business, named in chat or in **Filters**, starts from the closest of eight archetypes, takes competitor words from its name and is marked **Needs review** for zoning even in a district with known height and floor space limits. **Filters → Assumptions** shows and edits the archetype, every weight and the competitor words. See [How the site search works](docs/SEARCH.md).
- A search can combine 24 distance rules, 24 other criteria and up to 24 map selections. The app pages through up to 30 candidate sites at a time and up to 500 features per ranked place selection. A full point layer can display more than 500 features. Filter a large category by name, neighbourhood or distance for easier inspection.

## Explore a block in 3D or Street View

Vancouver opens in 3D on devices with WebGL 2. Select a pin or use the candidate arrows to zoom to a site. Green marks the building containing the storefront survey point, or the parcel when only that boundary is known. A building may contain several units. For construction sites the highlight follows the parcel ID. **Fit all candidates** returns to the shortlist overview. Click a building to inspect its height source.

Opening or reloading the site starts in 3D. Select **2D** on the 3D toolbar to switch to the flat map, or open **Map tilt** to rotate, tilt, reset the camera or choose **Back to 2D**. Either keeps the current page in 2D until you select **3D** or reload. A link with `?map=2d` opens directly in 2D. Use **Layers** in 3D to combine zoning, population, transport, traffic counts, stores, competitors and other evidence. Select a feature to inspect it. Layer toggles preserve the camera. Chat requests and map search can frame new results in 3D. The analytical overlays use the same geographic data and buffer filters in both modes. The ruler is available in 2D, which also works when WebGL is unavailable. Buildings and the basemap are served locally. Street label fonts load from OpenFreeMap.

Select **360°** to click a street or search for a block such as `3200 East Broadway`. A focused site starts on a public street within 100 m, preferring the road named in the address. The card groups the camera controls: **Recenter on site**, **Along street**, **Wide view** and **Reverse direction** to look the other way. Its one filled button opens **Google Street View**, or **Show 360° panorama** when inline panoramas are enabled. Use **3D** to inspect the block. The [panorama link](https://developers.google.com/maps/documentation/urls/get-started#street-view-action) opens Google Maps separately without an API key. Google chooses the nearest available imagery. It can be older or on a different block.

Choose **View site in 360°** in the candidate details to face the site. You can also choose a candidate in the street picker, select a 3D building, use **View in 360°** from a nearby feature, or click **Aim at map** and choose a point. These controls aim at mapped positions. An address can refer to a whole parcel and imagery may show a different entrance.

With embedded imagery enabled, the small map shows the estimated starting camera in blue, the target in purple and a cone for the requested horizontal field of view. Click the small map to aim, turn in 15° steps with the arrows beside **Reverse direction**, or choose **Wide view**. **Recenter on site** restores the original viewpoint even after you walk or drag inside the panorama. The arrows beside the address move between candidates. **Full screen** expands the viewer and the **Starting viewpoint** map together. Press Escape or **Exit full screen** to return to the same panorama. These controls request a fresh view at the original street position. Navigating inside Google's viewer does not move the diagram.

For optional [inline panoramas](https://developers.google.com/maps/documentation/embed/embedding-map#streetview_mode), set `PUBLIC_MAPS_EMBED_KEY` on the server and restart. Use a dedicated browser key restricted to the Maps Embed API and your website origins. The key is visible to visitors through `/api/meta`. The map sends the selected position and direction to Google only when a visitor opens the link or requests the embed.

## Traffic counts

Open **Layers → Traffic heatmap** or choose **Traffic** next to **Compare**. Use **Find a street** to filter the map, switch between pedestrian and vehicle counts, or list the busiest intersections. Click a point for all reported peak hours. Each time links to a City workbook. **Traffic studies** is the separate legacy index of 659 study locations.

The snapshot contains 1,512 peak hours at 650 intersections from 2018–2024. Counts measure crossings or vehicle movements during a surveyed hour. Coverage varies by period. Comparing two hours may also compare different dates, weekdays, seasons or years. The colours show the intensity of recorded counts with a soft halo around each point. Unmeasured streets have no assigned volume.

- “Find two coffee shops with high foot traffic in the morning.”
- “Give pedestrian traffic 40% of the score and require at least 200 crossings per peak hour.”
- “Show evening vehicle counts along East Broadway, keeping the same candidates.”

**Filters → Traffic & scoring** sets the mode, period, minimum and weight. The default traffic share is zero. A positive share, minimum or **Highest traffic** sort requires a measured junction inside the buffer. The nearest eligible intersection provides the count. The heatmap controls change only the display. Compare uses the same reference junction for all three periods of each site.

[City reports](https://vancouver.ca/streets-transportation/traffic-count-data.aspx) come from [VanMap](https://maps.vancouver.ca/server/rest/services/VanMapViewer/Traffic_and_Transportation/MapServer) and are joined to [street intersections](https://opendata.vancouver.ca/explore/dataset/street-intersections/). The bundled layer works offline. To download and reprocess the reports, run `npm run traffic` with QGIS installed. It caches the source files in `data/raw/traffic`. Move that cache aside for a fresh download. Rebuild the website and restart Node together after a data change.

## GPT-6 Luna chat

Copy [.env.example](.env.example) to `.env` in the project root and set `OPENAI_API_KEY` on the server. Restart the server, reload the page and check Settings. Every chat message uses [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) through the Responses API. A missing key disables chat. Example searches, the basemap, layer controls and saved sites remain available. Sending a message shares recent chat, settings, ranked IDs, addresses and requested tool outputs and may incur charges. The key stays on the server. Never put it in a Vite variable or commit it.

[Chat routing](server/chat.js) uses the [Responses function calling protocol](https://developers.openai.com/api/docs/guides/function-calling) with up to twelve model turns. The server gets tool schemas from MCP, validates tool inputs via the SDK and returns outputs to the model. Model text cannot supply replacement map coordinates. Only a successful rank_sites call updates the candidate set. See the [OpenAI quickstart](https://developers.openai.com/api/docs/quickstart) for account setup. The automated test simulates model responses and invokes the actual local MCP server.

### Requirements and storefront evidence

- For a firm request without a number, chat can apply an editable assumption. The defaults are 250 m away from competitors or other features, 75 m away from housing, within 500 m for proximity, or within 1 km for a university or college. These are teaching choices, not municipal rules. Change individual distances or switch between filters and preferences in **Filters**. A flexible request uses ranking alone.
- A firm request for a lively area starts at 50/100. **Custom rules** lets you edit the minimum or just prefer higher activity. The proxy combines active shops (30 points), category mix (15), food and leisure destinations (15), rail proximity (10), mapped universities (5) and historical pedestrian crossings (25). See **QGIS methods** for the formula. Student enrolment and live customer counts are unknown.
- **One result per** building or parcel is the default: units in one building, and a vacant unit together with the parcel that contains it, appear once. Map point, address, street and neighbourhood are alternatives. **Spread across neighbourhoods** keeps at most a third of each page in one neighbourhood; every card keeps its raw rank, and **Off, strict score order** turns it off. Minimum spacing can spread suggestions further. Multiple addresses may share a survey point, so distances may not describe the precise entrance.
- Existing premises are the 910 vacant and 99 vacant-under-construction records of the 2026 survey, for either purchase or rental enquiries. There is no verified listing feed. Construction candidates are 5,475 parcels: 2,823 in the four reviewed districts, 1,044 in other districts with a surveyed storefront and 1,608 in other commercial or historic-area districts. The source ledger in **Project guide → Data** accounts for every survey record and parcel.
- Each candidate lists what is verified, measured, inferred or unknown: the containing building and shopping centre, whether it likely faces its addressed street, main-street distance and, for parcels, frontage, corner position, building cover and surveyed occupancy. Availability, floor, unit area and ownership are always unknown. **Filters → Premises** can require, prefer or avoid a street front, a shopping centre or a main street, and decides whether unknown evidence is kept as unconfirmed or excluded.
- Run `python3 scripts/units.py` and then `data/raw/osm-env/bin/python scripts/candidates.py` after preparing the survey snapshot. The first verifies the ordering against the QGIS export and builds the same-address index. The second builds the candidate universe, premises evidence and opportunity grid described in [How the site search works](docs/SEARCH.md).

### Attach a workflow

Use the paperclip, drop files into chat, or paste an image. Sitewise accepts up to four files per message, 8 MiB combined. Use PDF, PNG, JPEG, WebP or a UTF-8 text workflow (TXT, Markdown, CSV, JSON, XML or QGIS .model3 up to 128 KiB each). For diagrams with small labels, attach a cropped screenshot alongside the PDF.

Ask “Draw the workflow” or attach a GIS workflow to see a diagram in the conversation. Blue inputs feed yellow operations and green outputs. Select a step for its parameters, expand to zoom or download an SVG. The preview records the model’s interpretation. Check thresholds and connections against the source. In **GIS analyst** mode, **View workflow** opens a report for the last successful ranking in that reply. Select a filter to see its first failures, search all site decisions by address or ID, and export the filtered rows to CSV. **Score breakdown** shows each shortlisted site's measurements, normalized weights and ranking preferences. **QGIS methods** includes the project, GeoPackage and JSON search settings. The server replays the saved inputs against the installed snapshot and checks exclusion totals and shortlisted results before displaying details. It makes no model call.

Send attachments alone for an explanation. Or ask “Which steps can you run for my Vancouver shortlist? Keep the original thresholds and list missing inputs.” The agent can read diagrams and call existing tools. A report does not supply its underlying raster or vector datasets. Uploaded model files are read as text and never executed.

Sending shares the attachments with OpenAI for that turn and may increase API charges. Remove personal details before uploading. Sitewise keeps filenames and the conversation in browser history, including any information in the answer. It does not save the file bytes in history or write uploads to disk. Reattach a file to inspect it again on a later turn.

### Live answers and history

Your question appears immediately. The answer streams while the map previews newly ranked sites. Expand **Activity** to see elapsed time, any public summary Luna returned, and actual MCP calls with their inputs and outputs. The stop button cancels the current response and keeps the last completed results. Map filters still work without calling OpenAI.

Each map answer has a shortcut in chat and History. For example, **Show Starbucks** restores the layers, selection and shortlist from that answer and opens its details. Under **Layers → Possible competitors**, **All** shows mapped competitors for the shortlist, **Off** hides them and **Nearest only** or **Selection** returns to the filtered set. These controls keep your zoom and pan. Asking for a “main” competitor uses proximity as a proxy because the survey has no market share figures. For older chats the original map can be recovered when the saved tool results include it.

Click **View sites** under any answer to restore its shortlist, or click the address to inspect that candidate. **History** searches questions, answers and addresses. A follow-up to an earlier answer continues from that point. Later answers remain accessible. The pencil starts a fresh conversation. Use **History → Clear history** to remove conversations from this browser. Saved bookmarks are separate.

Recent answers, summaries, tool traces, settings and ranking snapshots are kept in browser storage, up to 80 entries or the storage budget. This is a shared device history for the current site origin. The chat sends the latest four question and answer pairs from the active path along with the current settings and candidate references. The server streams newline-delimited JSON to clients requesting `application/x-ndjson`. It also supports regular JSON requests. A completed response commits the snapshot.

## MCP and data

The website connects the SDK client and server in memory. For an independent MCP host, run `node /absolute/path/to/server/mcp.js` over standard input/output. The entry point resolves data relative to the source files. No OpenAI key is required for this transport. See [tool definitions](server/tools.js), [scoring and zoning](server/analysis.js) and [feature lookup](server/nearby.js).

The source snapshot was collected on 16 December 2026. Refreshing mutable public sources can change results. Back up any manual project edits before rebuilding. With the included QGIS 3.40-compatible scripts, use the following commands from the project root.

```sh
bash scripts/download.sh
npm run gis
node scripts/basemap.js
npm run build
```

The [QGIS launcher](scripts/qgis.sh) defaults to /Applications/QGIS-LTR.app/Contents. Set QGIS_ROOT for a different macOS bundle. Elsewhere, use a Python environment with PyQGIS and the Processing plugin on its path and set QGIS_PREFIX_PATH. Only macOS QGIS 3.40.5 was used for this build. The basemap download is independent of QGIS.

| Output | Purpose |
|---|---|
| gis/Sitewise.qgz and gis/Vancouver.gpkg | Relative-path QGIS project with symbology and metric geometries |
| data/sites.json | Site attributes, precomputed measurements and storefront identifiers |
| data/catchments.json.gz | Full precision projected census rings, candidate coordinates and point layers for adjustable radii |
| data/places.json.gz | EPSG:26910 place coordinates, full park rings, areas, article coverage and web points |
| data/osm-places.json.gz and data/languages.json | Frozen OSM subset and optional Wikipedia language counts for the QGIS rebuild |
| data/nearby.json.gz | Deduplicated geometries and per-site indexes for inspection |
| data/candidates.json.gz | Source ledger, expanded candidates, premises evidence and the 250 m opportunity grid from `scripts/candidates.py` |
| data/nearby-extra.json.gz | Local context for the candidates added by `scripts/candidates.py` |
| gis/Candidates.gpkg | Expanded parcels, shopping centres, opportunity grid and premises evidence for QGIS, in EPSG:26910 |
| public/data | Web layers in longitude and latitude, counts and storefront lookup |
| public/buildings | Zoom 14 building tiles with height, base and source method for the 3D view |
| public/base | Local vector tile extract, source endpoint and attribution |

Refresh all derived layers together. Storefront lookup IDs are internal to one run. The web map uses EPSG:3857 for display, GeoJSON uses WGS 84 longitude and latitude, and analysis uses EPSG:26910.

For a custom radius the [buffer calculation](server/catchments.js) clips census rings against a 128-sided polygon using the QGIS project CRS. Storefronts, schools and rail stations use point distances. The map displays the selected circle. The Nearby panel keeps a quick preview of streets within 250 m and 2015 buildings within 200 m. Use Explore places for wider footprint searches. To rebuild the metric inputs and independent test fixtures from the existing GeoPackage, run `bash scripts/qgis.sh scripts/catchments.py`. The full GIS build includes this step.

### Refresh the optional place catalogue

The regular GIS build uses the bundled OSM subset and language counts. To update those sources after downloading the city boundaries, run these commands from the project root. The extraction runs in its own Python environment. The QGIS import runs under PyQGIS. Changing the snapshot can change the tests.

```sh
python3 -m venv data/raw/osm-env
data/raw/osm-env/bin/python -m pip install osmium==4.4.0 shapely==2.2.0 pyproj
curl -fL https://download.bbbike.org/osm/bbbike/Vancouver/Vancouver.osm.pbf -o data/raw/Vancouver.osm.pbf
data/raw/osm-env/bin/python scripts/extract_places.py
python3 scripts/languages.py
bash scripts/qgis.sh scripts/places.py
bash scripts/qgis.sh scripts/check_project.py
```

### Refresh the 3D view

Use the City GeoJSON downloads from `scripts/download.sh`, the Vancouver PBF and Python environment above, and GDAL with the MVT driver (`ogr2ogr` on PATH). Run `data/raw/osm-env/bin/python scripts/buildings3d.py` before building the website. The checked-in tiles are sufficient to run it.

The [builder](scripts/buildings3d.py) selects OpenStreetMap building polygons and parts by a point inside each geometry falling within Vancouver. It prefers numeric heights in metres and estimates missing heights from storey counts at 3 m per level. A spatial index removes 2015 City outlines with an interior point inside a retained OSM polygon. Other outlines use a neutral 6 m placeholder. Historical shapes and parts can overlap or be missing. The 3D view has no effect on site scores or zoning checks.

The builder also writes `public/data/site-shapes.json` before tiling. Run `data/raw/osm-env/bin/python scripts/buildings3d.py --index-only` to refresh just this index. A spatial join tests which polygons cover each survey point. Tagged buildings take priority over historical outlines, then the highest roof and smallest footprint break ties. Of 1,009 survey premises, 878 match buildings, 130 match only parcels and one stays a point. Construction candidates use the parcel layers in `public/data/lots.json` and, for the expanded set, `public/data/lots-extra.json`.

The derived storefront index and building tiles in `public/buildings` use © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via BBBike and City of Vancouver building footprints and boundaries. The tile database is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

## Verification

```sh
npm test
bash scripts/qgis.sh scripts/check_project.py
# With the website running and Playwright Chromium installed
npm run test:ui
# Before and after search benchmark, see docs/BENCHMARK.md
node scripts/benchmark.js . docs/benchmark/after.json
```

## Sources and limits

Contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/). The exact source IDs and download parameters are in [download.sh](scripts/download.sh). See [storefronts](https://opendata.vancouver.ca/explore/dataset/storefronts-inventory/), [zoning](https://opendata.vancouver.ca/explore/dataset/zoning-districts-and-labels/), [parcels](https://opendata.vancouver.ca/explore/dataset/property-parcel-polygons/), [public streets](https://opendata.vancouver.ca/explore/dataset/public-streets/), [buildings](https://opendata.vancouver.ca/explore/dataset/building-footprints-2015/) and the source links under Project guide → Data.

Adapted from Statistics Canada, 2021 Census of Population, [population and dwelling counts by dissemination area](https://www.arcgis.com/home/item.html?id=60744ea8abfb43ccb2e3284e5fb6f832). This does not constitute an endorsement by Statistics Canada. [Statistics Canada Open Licence](https://www.statcan.gc.ca/en/reference/licence).

Basemap data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, via [OpenFreeMap](https://openfreemap.org/) and © [OpenMapTiles](https://openmaptiles.org/). The MVT files are provided as a separate local extract in public/base. Street-level cartography enlarges zoom 13 tiles. The contextual analysis uses City and census data independently.

The place catalogue uses © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/) via the [BBBike Vancouver extract](https://download.bbbike.org/osm/bbbike/Vancouver/) of 12 December 2026. The derived OSM subset is included in `data/osm-places.json.gz` under the same licence. Entries reflect mapped tags and can be missing, stale or duplicated. Possible competitors combine the City storefront survey with OSM points; a place in both sources is counted once. The “famous” order counts linked Wikipedia language editions via [MediaWiki language links](https://www.mediawiki.org/wiki/API:Langlinks) for matched articles only. Missing coverage stays unknown.

The system screens potential sites. Actual rent, live traffic, footfall at a specific doorway, current vacancy, building condition, available floor area and permit decisions are unknown. Results use explicitly stated proxies. See the [class walkthrough](docs/CLASS.md) for district references and limitations.

### Distance preferences

After refreshing sites, streets, zoning or the Vancouver OSM extract, run `data/raw/osm-env/bin/python scripts/site_distances.py`. The derived `data/site-distances.json.gz` joins each candidate point to its nearest explicitly tagged OSM housing footprint (© OpenStreetMap contributors, ODbL), City residential zoning polygon including rental and inclusive districts, and City arterial or secondary arterial centreline. The script uses a spatial index in EPSG:26910. Reproduce in QGIS with **Join attributes by nearest** on projected candidate points, setting neighbours to 1 for each filtered layer. Distances are zero inside polygons. Untagged homes, mixed uses and missing features can overstate separation. These measurements cannot establish setbacks or direct access.

In `rank_sites`, numeric limits exclude sites before ranking. Qualitative near/far rules use midrank percentiles of whole-metre distances among eligible sites, reversed for near. A secondary preference carries half weight by default. Numeric preferences use the same percentile method. Relative weights and the overall preference share are adjustable. The defaults give preferences 75% and base suitability 25%. Preference-ranked cards show the personalized match. The overview keeps the original suitability score. Explicit traffic or competitor ordering takes precedence, with preferences breaking ties.

### Rebuild the additional spatial indexes

After refreshing the City GeoJSON, QGIS web exports and regional PBF, run these steps in order using the place catalogue environment.

```sh
data/raw/osm-env/bin/python scripts/candidates.py
data/raw/osm-env/bin/python scripts/site_distances.py
data/raw/osm-env/bin/python scripts/context_layers.py
data/raw/osm-env/bin/python scripts/footprint_index.py
data/raw/osm-env/bin/python scripts/buildings3d.py --index-only
```

The [context builder](scripts/context_layers.py) filters City streets and zones, extracts regional ways intersecting Vancouver and computes nearest joins. The [footprint builder](scripts/footprint_index.py) groups 154,124 historical City outlines and a separate set of explicitly tagged residential polygons into compressed 500 m blocks. The block index covers the full polygon extents. Proximity tests use the projected geometry. Nearby searches may intersect housing outside city limits, while citywide and neighbourhood housing totals use representative points inside Vancouver. A footprint can contain several units. The OSM-derived lines, home footprints and joins use © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), from the same BBBike snapshot as the place catalogue.
