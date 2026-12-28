#!/usr/bin/env bash
# Assemble Nestbox lite content: maps, survival and medicine libraries,
# the 100-article Wikipedia sample, and 100 public-domain PDF books.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/content-lite"
FULL="$ROOT/content"
LIMIT=$((10 * 1024 * 1024 * 1024))

mkdir -p "$DEST/maps" "$DEST/preparedness" "$DEST/wikipedia" "$DEST/media/literature"

link_or_copy() {
  local src="$1"
  local dst="$2"
  if [[ -f "$dst" ]]; then
    echo "Already have $(basename "$dst")"
    return
  fi
  if [[ -f "$src" ]]; then
    ln "$src" "$dst" 2>/dev/null || cp "$src" "$dst"
    echo "Linked $(basename "$dst")"
    return
  fi
  return 1
}

fetch() {
  local url="$1"
  local dst="$2"
  if [[ -f "$dst" ]]; then
    echo "Already have $(basename "$dst")"
    return
  fi
  echo "Fetching $(basename "$dst")"
  curl -fL --retry 3 --retry-delay 2 -C - -o "$dst.partial" "$url"
  mv "$dst.partial" "$dst"
}

for name in oregon washington idaho california; do
  if ! link_or_copy "$FULL/maps/${name}.pmtiles" "$DEST/maps/${name}.pmtiles"; then
    echo "Missing map ${name}.pmtiles. Run make fetch-maps first." >&2
    exit 1
  fi
done

PREP_BASE_OTHER="${ZIM_OTHER:-https://download.kiwix.org/zim/other}"
PREP_BASE_WIKI="${ZIM_WIKI:-https://download.kiwix.org/zim/wikipedia}"
prep_files=(
  "zimgit-water_en_2024-08.zim|$PREP_BASE_OTHER"
  "zimgit-knots_en_2024-08.zim|$PREP_BASE_OTHER"
  "zimgit-medicine_en_2024-08.zim|$PREP_BASE_OTHER"
  "zimgit-food-preparation_en_2025-04.zim|$PREP_BASE_OTHER"
  "zimgit-post-disaster_en_2024-05.zim|$PREP_BASE_OTHER"
  "appropedia_en_all_maxi_2026-02.zim|$PREP_BASE_OTHER"
  "wikipedia_en_medicine_maxi_2026-10.zim|$PREP_BASE_WIKI"
)
for entry in "${prep_files[@]}"; do
  file="${entry%%|*}"
  base="${entry#*|}"
  if ! link_or_copy "$FULL/preparedness/$file" "$DEST/preparedness/$file"; then
    fetch "$base/$file" "$DEST/preparedness/$file"
  fi
done

WIKI_FILE="${ZIM_MINI:-wikipedia_en_100_2026-08.zim}"
if ! link_or_copy "$FULL/wikipedia/$WIKI_FILE" "$DEST/wikipedia/$WIKI_FILE"; then
  fetch "https://download.kiwix.org/zim/wikipedia/$WIKI_FILE" "$DEST/wikipedia/$WIKI_FILE"
fi

PYTHON="${ROOT}/.venv/bin/python"
if [[ ! -x "$PYTHON" ]]; then
  PYTHON="/usr/bin/python3"
fi
"$PYTHON" "$ROOT/scripts/fetch-lite-books.py" --content "$DEST"

size=$(du -sk "$DEST" | awk '{print $1 * 1024}')
echo "Lite content size: $size bytes"
if (( size > LIMIT )); then
  echo "Lite content is over 10 GB" >&2
  exit 1
fi
echo "Nestbox lite content is ready in $DEST"
