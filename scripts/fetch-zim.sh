#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/content/wikipedia"
BASE="${ZIM_BASE:-https://download.kiwix.org/zim/wikipedia}"
# wikipedia_en_100_mini is no longer published; the current top-100 snapshot is the small Wikipedia sample.
MINI="${ZIM_MINI:-wikipedia_en_100_2026-08.zim}"
SIMPLE="${ZIM_SIMPLE:-wikipedia_en_simple_all_maxi_2026-05.zim}"

mkdir -p "$DEST"

fetch() {
  local file="$1"
  if [[ -f "$DEST/$file" ]]; then
    echo "Already have $file"
    return
  fi
  echo "Fetching $file"
  curl -fL --retry 3 --retry-delay 2 -C - -o "$DEST/$file.partial" "$BASE/$file"
  mv "$DEST/$file.partial" "$DEST/$file"
}

fetch "$MINI"

if [[ "${FETCH_SIMPLE_ENGLISH:-}" == "1" ]]; then
  fetch "$SIMPLE"
fi

echo "ZIM files in $DEST:"
ls -lh "$DEST"/*.zim
