#!/usr/bin/env bash
# Copy Nestbox onto an exFAT stick.
# Without SOURCE, this copies the small dist payload and the repo content.
# With SOURCE, this clones one finished stick onto another.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VOLUME="${VOLUME:-${1:-}}"
SOURCE="${SOURCE:-}"

if [[ -z "$VOLUME" ]]; then
  echo "Set VOLUME to the stick. Example: VOLUME=/Volumes/Nestbox" >&2
  exit 1
fi
if [[ ! -d "$VOLUME" ]]; then
  echo "No such volume: $VOLUME" >&2
  exit 1
fi
VOLUME="$(cd "$VOLUME" && pwd)"

case "$VOLUME" in
  /|"")
    echo "Refusing to copy onto /" >&2
    exit 1
    ;;
  "$ROOT"|"$ROOT"/*)
    echo "Refusing to copy onto the repo at $ROOT" >&2
    exit 1
    ;;
esac

fs="$(mount | sed -n "s|.* on ${VOLUME} (\\([^,)]*\\).*|\\1|p")"
if [[ "$fs" != "exfat" ]]; then
  echo "Refusing: $VOLUME is ${fs:-not a mounted volume}, not exfat" >&2
  exit 1
fi

if [[ -n "$SOURCE" ]]; then
  if [[ ! -d "$SOURCE" ]]; then
    echo "No such source volume: $SOURCE" >&2
    exit 1
  fi
  SOURCE="$(cd "$SOURCE" && pwd)"
  if [[ "$SOURCE" == "$VOLUME" ]]; then
    echo "Source and destination are the same volume" >&2
    exit 1
  fi
  echo "Cloning $SOURCE onto $VOLUME"
  rsync -a \
    --exclude 'scratch/' \
    --exclude '.Spotlight-V100/' \
    --exclude '.fseventsd/' \
    --exclude '.Trashes/' \
    --exclude 'System Volume Information/' \
    "$SOURCE"/ "$VOLUME"/
else
  if [[ ! -d "$ROOT/dist-usb/NESTBOX" ]]; then
    echo "Run make dist first so the launchers exist in dist-usb/NESTBOX" >&2
    exit 1
  fi
  echo "Copying launchers from dist-usb/NESTBOX onto $VOLUME"
  rsync -a "$ROOT/dist-usb/NESTBOX"/ "$VOLUME"/
  echo "Copying content from the repo onto $VOLUME"
  mkdir -p "$VOLUME/content"
  rsync -a \
    --exclude 'wikipedia/wikipedia_en_100*.zim' \
    --exclude '*.partial' \
    "$ROOT/content"/ "$VOLUME/content"/
fi

echo
echo "Volume: $VOLUME"
du -sh "$VOLUME" || true
echo
echo "Windows: double-click Nestbox.exe"
echo "Mac: double-click Start-Nestbox.command"
echo "The browser opens at http://127.0.0.1:4780"
echo "Plugging the stick in does not start Nestbox."
