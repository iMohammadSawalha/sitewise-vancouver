#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p data/raw
fetch() {
  curl --retry 4 -fsSL "$1" -o "data/raw/$2.part"
  mv "data/raw/$2.part" "data/raw/$2"
}
pids=()
for layer in building-footprints-2015 storefronts-inventory zoning-districts-and-labels local-area-boundary rapid-transit-stations rapid-transit-lines property-parcel-polygons schools intersection-traffic-movement-counts parks-polygon-representation public-streets; do
  filter=""
  if [[ "$layer" == storefronts-inventory ]]; then filter="?where=year_recorded%3D%272026%27"; fi
  fetch "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/$layer/exports/geojson$filter" "$layer.geojson" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
fetch 'https://services.arcgis.com/wjcPoefzjpzCgffS/arcgis/rest/services/Canadian_Population_and_Dwelling_Counts_2021/FeatureServer/3/query?where=1%3D1&geometry=-123.235,49.194,-123.012,49.325&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=DAUID,Population2021,PopPerSqKm2021&outSR=4326&f=geojson' census.geojson
