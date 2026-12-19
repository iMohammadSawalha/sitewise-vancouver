# Additional data layers

Fetched by `scripts/download_extra.sh` and `python3 scripts/fetch_census_profile.py` into
`data/raw/extra/` (ignored by git, about 420 MB). None of these are wired into scoring yet;
the last column says what each one is for.

Snapshot: 19 December 2026.

## Demand and customers

| Layer | Records | Source | Use |
|---|---:|---|---|
| `census-profile-2021-da.csv` | 1,729 dissemination areas, 49 measures | Statistics Canada 2021 Census Profile (SDMX API, DF_DA) | Household income, age bands (children, 20–34, 65+), household size, renters vs owners, apartment share, education, unemployment, low income, commute mode (car, transit, walk, bike). Joins to `data/raw/census.geojson` on `DAUID`. Lets a daycare, a bar, a premium grocer or a seniors' pharmacy weight different people instead of one population count |
| `business-licences-2025-2026.geojson` | 145,323 | City of Vancouver | Authoritative business type and subtype at each address, employee counts, status. Replaces name matching for competitors and complements; employees give a daytime worker population; "Gone Out of Business" gives churn per block |
| `translink-gtfs.zip` | 8,940 stops, 238 routes, 1.85 M stop times | TransLink GTFS static | Every bus, SeaBus and SkyTrain stop with its timetable. Departures per hour within 400 m replaces the 22 rapid transit stations as the transit measure |
| `bc-childcare.csv` | 5,991 (553 in Vancouver) | BC Ministry of Education and Child Care | Family demand, complements for kids' businesses, separation rules |
| `cultural-spaces.geojson` | 1,942 | City of Vancouver | Theatres, studios, venues with seat counts: evening and destination activity |
| `community-centres`, `libraries`, `parks-facilities.csv`, `farmers-markets.csv`, `public-art`, `food-vendors` | 27 / 22 / 645 / 91 / 752 / 91 | City of Vancouver | Footfall generators and complements |

## Cost, stock and change

| Layer | Records | Source | Use |
|---|---:|---|---|
| `property-tax-2026.csv` | 229,251 | City of Vancouver (BC Assessment values) | Land and improvement value, year built, zoning per folio. Land value per m² is a rent proxy; a low improvement-to-land ratio flags redevelopment; strata lots show units inside one parcel. Joins to parcels on `land_coordinate` = parcel `tax_coord` (93,384 of 93,741 parcel coordinates match) |
| `building-permits-2023-2026.geojson` | 18,646 | City of Vancouver | New buildings, tenant improvements and changes of use: where space is being fitted out and where the area is growing |
| `property-addresses.geojson` | 99,705 | City of Vancouver | Civic address to parcel link for licences, permits and tax rows |
| `city-owned-properties.geojson` | 4,452 | City of Vancouver | Public land, usually not available to lease |
| `non-market-housing.geojson` | 632 | City of Vancouver | Social housing, new residents not yet in the 2021 census |
| `rental-standards-current-issues.geojson` | 199 | City of Vancouver | Buildings with outstanding standards issues |

## Access

| Layer | Records | Source | Use |
|---|---:|---|---|
| `parking-meters.geojson` | 3,521 | City of Vancouver | Hourly rates and limits: rate is a parking demand proxy, presence means short-stay customer parking |
| `disability-parking`, `motorcycle-parking`, `electric-vehicle-charging-stations` | 163 / 223 / 54 | City of Vancouver | Accessibility and parking options |
| `bikeways.geojson`, `greenways.geojson`, `bike-racks.csv`, `shared-e-scooter-stations-lime-docking-stations.geojson` | 3,774 / 24 / 1,731 / 250 | City of Vancouver | Cycling access |
| `lanes.geojson` | 7,859 | City of Vancouver | Rear lane for loading and deliveries (supermarkets, restaurants) |
| `one-way-streets`, `truck-routes`, `traffic-signals`, `street-intersections`, `right-of-way-widths` | 314 / 2 / 966 / 6,125 / 26,869 | City of Vancouver | Vehicle access, signalised corners, street width |
| `directional-traffic-count-locations.geojson` | 6,680 | City of Vancouver | Counter locations only, with no counts |
| `sidewalk-condition-rating.geojson` | 15,580 | City of Vancouver | Walking quality per block |

## Constraints and risk

| Layer | Records | Source | Use |
|---|---:|---|---|
| `heritage-sites.geojson` | 2,479 | City of Vancouver | Heritage register: limits on alterations and signage |
| `view-cones.geojson` | 24 | City of Vancouver | Protected views: height limits for new construction |
| `designated-floodplain.geojson` | 8 | City of Vancouver | Flood construction levels |
| `noise-control-areas.geojson` | 3 | City of Vancouver | Noise rules for bars, venues, gyms |
| `building-lines.geojson` | 1,640 | City of Vancouver | Required setbacks from the street |
| `business-improvement-areas-bia.geojson` | 24 | City of Vancouver | BIA levy and marketing support |
| `downtown-district-sub-areas.geojson` | 29 | City of Vancouver | Downtown Official Development Plan sub-areas |
| `road-ahead-projects-under-construction`, `road-ahead-upcoming-projects` | 68 / 199 | City of Vancouver | Street works that cut frontage access |
| `vpd-crime-2024.zip` … `vpd-crime-2026.zip` | 33,748 / 32,530 / 31,306 | Vancouver Police Department GeoDASH | Property and person offences per hundred block. **Free, non-commercial public use only** |
| `graffiti.geojson`, `311-requests-last-12-months.csv` | 7,683 / 201,371 | City of Vancouver | Street disorder and complaint density |
| `homeless-shelter-locations.geojson` | 17 | City of Vancouver | Context only |

## Environment

| Layer | Records | Source | Use |
|---|---:|---|---|
| `public-trees.geojson` | 184,362 | City of Vancouver | Street greenery for patios, cafés, walkability |
| `community-gardens-and-food-trees`, `drinking-fountains`, `public-washrooms`, `fire-halls`, `block-outlines`, `free-and-low-cost-food-programs` | 170 / 278 / 162 / 20 / 4,633 / 77 | City of Vancouver | Amenity context; block outlines for block-level aggregation |

## Licences

- City of Vancouver Open Data: Open Government Licence – Vancouver.
- Statistics Canada: Statistics Canada Open Licence.
- TransLink GTFS: TransLink Transit Data Terms of Use.
- BC child care: Open Government Licence – British Columbia.
- VPD GeoDASH: free, non-commercial public use. Offence locations are offset to the hundred block, and offences against a person carry no location.

## Still missing

- **Pedestrian counts.** The City does not publish them. A proxy from licences with employees, transit boardings, cultural seats and storefront density is the best open option.
- **Commercial rents and vacancy listings.** Not open. Land value per m² from the tax report is the proxy.
- **Overture Maps places and buildings** (CDLA-Permissive 2.0) would add POI categories with confidence and building heights. Fetching them needs DuckDB, which is not installed.
