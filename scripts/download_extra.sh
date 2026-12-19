#!/bin/bash
# Fetch the additional layers listed in docs/DATA-SOURCES.md into data/raw/extra.
# Re-running skips files that already exist; delete a file to refresh it.
set -u
cd "$(dirname "$0")/.."
out=data/raw/extra
mkdir -p "$out"
api=https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets

fetch() { # url file
  [[ -s "$out/$2" ]] && { echo "skip $2"; return 0; }
  if curl --retry 4 --retry-delay 5 -fsSL "$1" -o "$out/$2.part"; then
    mv "$out/$2.part" "$out/$2"; echo "ok   $2 $(du -h "$out/$2" | cut -f1)"
  else
    rm -f "$out/$2.part"; echo "FAIL $2" >&2
  fi
}
export -f fetch; export out api

# City of Vancouver Open Data, GeoJSON exports (whole dataset)
geo=(
  parking-meters disability-parking motorcycle-parking electric-vehicle-charging-stations
  bikeways shared-e-scooter-stations-lime-docking-stations greenways
  traffic-signals street-intersections one-way-streets lanes truck-routes directional-traffic-count-locations
  business-improvement-areas-bia downtown-district-sub-areas block-outlines property-addresses city-owned-properties
  cultural-spaces community-centres libraries public-washrooms drinking-fountains food-vendors fire-halls
  community-gardens-and-food-trees free-and-low-cost-food-programs public-art
  non-market-housing homeless-shelter-locations rental-standards-current-issues
  heritage-sites view-cones designated-floodplain noise-control-areas building-lines right-of-way-widths
  road-ahead-projects-under-construction road-ahead-upcoming-projects
  graffiti sidewalk-condition-rating public-trees
)
jobs=()
for d in "${geo[@]}"; do jobs+=("$api/$d/exports/geojson $d.geojson"); done
# Filtered or tabular exports
jobs+=(
  "$api/business-licences/exports/geojson?where=folderyear%20in%20(%2725%27%2C%2726%27) business-licences-2025-2026.geojson"
  "$api/issued-building-permits/exports/geojson?where=issuedate%3E%3Ddate%272023-01-01%27 building-permits-2023-2026.geojson"
  "$api/3-1-1-service-requests/exports/csv?where=service_request_open_timestamp%3E%3Ddate%272025-12-01%27&delimiter=%2C 311-requests-last-12-months.csv"
  "$api/property-tax-report/exports/csv?where=report_year%3D%272026%27&delimiter=%2C property-tax-2026.csv"
  "$api/bike-racks/exports/csv?delimiter=%2C bike-racks.csv"
  "$api/community-food-markets-and-farmers-markets/exports/csv?delimiter=%2C farmers-markets.csv"
  "$api/parks-facilities/exports/csv?delimiter=%2C parks-facilities.csv"
  # TransLink GTFS: every bus, SeaBus and SkyTrain stop with its schedule, for service frequency
  "https://gtfs-static.translink.ca/gtfs/google_transit.zip translink-gtfs.zip"
  # BC licensed child care, for separation rules (cannabis, liquor) and family demand
  "https://catalogue.data.gov.bc.ca/dataset/4cc207cc-ff03-44f8-8c5f-415af5224646/resource/9a9f14e1-03ea-4a11-936a-6e77b15eeb39/download/childcare_locations.csv bc-childcare.csv"
)
printf '%s\n' "${jobs[@]}" | xargs -P 6 -L 1 bash -c 'fetch "$0" "$1"'
