#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/content/maps"
OUT="$DEST/oregon.pmtiles"
PMTILES="${PMTILES_BIN:-$HOME/sdk/pmtiles/pmtiles}"
BUILD="${PMTILES_BUILD:-https://build.protomaps.com/20261122.pmtiles}"
# west,south,east,north — slightly padded Oregon
BBOX="${OREGON_BBOX:--124.85,41.92,-116.40,46.35}"

mkdir -p "$DEST"

if [[ ! -x "$PMTILES" ]]; then
  echo "pmtiles CLI not found at $PMTILES" >&2
  echo "Download it from https://github.com/protomaps/go-pmtiles/releases" >&2
  exit 1
fi

if [[ -f "$OUT" ]]; then
  echo "Already have $OUT"
else
  echo "Extracting Oregon from $BUILD"
  echo "Bounding box $BBOX"
  "$PMTILES" extract "$BUILD" "$OUT" --bbox="$BBOX" --download-threads=8
fi

"$PMTILES" show "$OUT" || true
ls -lh "$OUT"
