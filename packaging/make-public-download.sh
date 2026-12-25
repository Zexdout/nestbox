#!/usr/bin/env bash
# Build a cleaned Nestbox library tree and archive for a large-file host.
# Reads the filled stick. Does not write to any USB volume.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SOURCE="${SOURCE:-/Volumes/Nestbox}"
OUT="${OUT:-/Users/matthewnestor/Desktop/nestbox-scratch/public}"
TREE="$OUT/NESTBOX"
ARCHIVE="$OUT/Nestbox-library.zip"

if [[ ! -d "$ROOT/dist-usb/NESTBOX" ]]; then
  echo "Run make dist first so the launchers exist in dist-usb/NESTBOX" >&2
  exit 1
fi
if [[ ! -d "$SOURCE/content" ]]; then
  echo "No library content at $SOURCE" >&2
  exit 1
fi
SOURCE="$(cd "$SOURCE" && pwd)"
case "$SOURCE" in
  "/Volumes/Nestbox 1.1"|"/Volumes/Nestbox 1.1"/*)
    echo "Refusing to read from Nestbox 1.1" >&2
    exit 1
    ;;
esac
case "$OUT" in
  /Volumes/*)
    echo "Refusing to write the public package onto a mounted volume" >&2
    exit 1
    ;;
esac

rm -rf "$TREE" "$ARCHIVE" "$OUT/Nestbox-library.zip.sha256" "$OUT/DOWNLOAD.txt"
mkdir -p "$TREE" "$OUT"

echo "Copying rebuilt launchers"
rsync -a \
  --exclude '._*' \
  --exclude '.DS_Store' \
  "$ROOT/dist-usb/NESTBOX"/ "$TREE"/

echo "Copying library content from $SOURCE"
mkdir -p "$TREE/content"
rsync -a \
  --exclude '._*' \
  --exclude '.DS_Store' \
  --exclude '*.partial' \
  --exclude 'wikipedia/wikipedia_en_100*.zim' \
  --exclude '.Spotlight-V100/' \
  --exclude '.fseventsd/' \
  --exclude '.Trashes/' \
  --exclude 'System Volume Information/' \
  "$SOURCE/content"/ "$TREE/content"/

mkdir -p "$TREE/licenses"
cp "$ROOT/LICENSE" "$TREE/licenses/Nestbox-MIT.txt"
cp "$ROOT/licenses/"* "$TREE/licenses/"
cp "$ROOT/packaging/licenses/"* "$TREE/licenses/"
cp "$ROOT/packaging/README.txt" "$TREE/README.txt"

echo "Removing leftover junk from the package tree"
find "$TREE" \( -name '._*' -o -name '.DS_Store' -o -name '*.partial' \) -delete
rm -rf \
  "$TREE/.Spotlight-V100" \
  "$TREE/.fseventsd" \
  "$TREE/.Trashes" \
  "$TREE/System Volume Information"

if find "$TREE" \( -name '._*' -o -name '.DS_Store' -o -name '*.partial' \) | grep -q .; then
  echo "Junk files remain in $TREE" >&2
  exit 1
fi
if [[ ! -f "$TREE/content/wikipedia/wikipedia_en_selection_maxi.zim" ]]; then
  echo "Wikipedia selection ZIM is missing from the package" >&2
  exit 1
fi
if [[ ! -f "$TREE/licenses/kiwix-SOURCE.txt" || ! -f "$TREE/licenses/Nestbox-MIT.txt" ]]; then
  echo "License files are missing from the package" >&2
  exit 1
fi
if ! grep -q "copyrighted in other countries" "$TREE/README.txt"; then
  echo "Film copyright notice is missing from README.txt" >&2
  exit 1
fi

echo "Writing archive $ARCHIVE"
(
  cd "$OUT"
  zip -0 -r -X "Nestbox-library.zip" NESTBOX
)
(
  cd "$OUT"
  shasum -a 256 Nestbox-library.zip > Nestbox-library.zip.sha256
)

cat > "$OUT/DOWNLOAD.txt" <<'EOF'
Nestbox library download
========================

This folder is the ready-to-run Nestbox library. It is meant
for a large-file host such as the Internet Archive, not for
GitHub. GitHub cannot hold a library of this size.

Contents
  NESTBOX/                 cleaned drive tree
  Nestbox-library.zip      same tree, stored without extra compression
  Nestbox-library.zip.sha256

The zip and the folder contain the same files. After download,
open the NESTBOX folder or unzip the archive onto an exFAT
drive. Double-click Nestbox.exe on Windows, or
Start-Nestbox.command on a Mac. Plugging the drive in does
not start Nestbox.

Mac and Windows leftovers such as ._* files, Spotlight, and
System Volume Information are not included.

Licenses are in NESTBOX/licenses/. Some films are marked
public domain in the United States and may still be
copyrighted in other countries.
EOF

echo
echo "Public package: $OUT"
du -sh "$TREE" "$ARCHIVE"
echo "Checksum: $OUT/Nestbox-library.zip.sha256"
