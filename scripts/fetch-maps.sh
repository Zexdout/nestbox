#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/content/maps"
PMTILES="${PMTILES_BIN:-$HOME/sdk/pmtiles/pmtiles}"
BUILD="${PMTILES_BUILD:-https://build.protomaps.com/20261219.pmtiles}"

# west,south,east,north — slightly padded state outlines
declare -a REGIONS=(
  "oregon|-124.85,41.92,-116.40,46.35"
  "washington|-124.85,45.50,-116.90,49.05"
  "idaho|-117.30,41.98,-111.00,49.05"
  "california|-124.50,32.50,-114.10,42.05"
)

mkdir -p "$DEST"

if [[ ! -x "$PMTILES" ]]; then
  echo "pmtiles CLI not found at $PMTILES" >&2
  echo "Download it from https://github.com/protomaps/go-pmtiles/releases" >&2
  exit 1
fi

for region in "${REGIONS[@]}"; do
  name="${region%%|*}"
  bbox="${region#*|}"
  out="$DEST/${name}.pmtiles"
  if [[ -f "$out" ]]; then
    echo "Already have $out"
  else
    echo "Extracting $name from $BUILD"
    echo "Bounding box $bbox"
    "$PMTILES" extract "$BUILD" "$out" --bbox="$bbox" --download-threads=8
  fi
  "$PMTILES" show "$out" || true
  ls -lh "$out"
done
