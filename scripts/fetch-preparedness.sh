#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/content/preparedness"
WIKI="${ZIM_WIKI:-https://download.kiwix.org/zim/wikipedia}"
BOOKS="${ZIM_WIKIBOOKS:-https://download.kiwix.org/zim/wikibooks}"
OTHER="${ZIM_OTHER:-https://download.kiwix.org/zim/other}"

mkdir -p "$DEST"

fetch() {
  local url="$1"
  local file="$2"
  if [[ -f "$DEST/$file" ]]; then
    echo "Already have $file"
    return
  fi
  echo "Fetching $file"
  curl -fL --retry 3 --retry-delay 2 -C - -o "$DEST/$file.partial" "$url/$file"
  mv "$DEST/$file.partial" "$DEST/$file"
}

# Small packs first so the Preparedness shelf is usable while larger files download.
fetch "$OTHER" "${ZIM_WATER:-zimgit-water_en_2024-08.zim}"
fetch "$OTHER" "${ZIM_KNOTS:-zimgit-knots_en_2024-08.zim}"
fetch "$OTHER" "${ZIM_SURVIVAL_MED:-zimgit-medicine_en_2024-08.zim}"
fetch "$OTHER" "${ZIM_FOOD:-zimgit-food-preparation_en_2025-04.zim}"
fetch "$OTHER" "${ZIM_DISASTER:-zimgit-post-disaster_en_2024-05.zim}"
fetch "$OTHER" "${ZIM_APPROPEDIA:-appropedia_en_all_maxi_2026-02.zim}"
fetch "$WIKI" "${ZIM_MEDICINE:-wikipedia_en_medicine_maxi_2026-10.zim}"
fetch "$BOOKS" "${ZIM_WIKIBOOKS_FILE:-wikibooks_en_all_maxi_2026-10.zim}"

echo "ZIM files in $DEST:"
ls -lh "$DEST"/*.zim
