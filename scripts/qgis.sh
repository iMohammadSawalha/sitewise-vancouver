#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
P="${QGIS_ROOT:-/Applications/QGIS-LTR.app/Contents}"
export QT_QPA_PLATFORM=offscreen
if [[ -d "$P" ]]; then
  export PROJ_LIB="$P/Resources/proj" GDAL_DATA="$P/Resources/gdal" QGIS_PREFIX_PATH="$P/MacOS" PYTHONPATH="$P/Resources/python:$P/Resources/python/plugins"
  exec "$P/MacOS/bin/python3" -u "$@"
fi
exec python3 -u "$@"
