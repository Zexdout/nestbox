#!/usr/bin/env bash
# Copy Nestbox lite onto an exFAT stick. Does not touch Nestbox 1.1.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VOLUME="${VOLUME:-${1:-}}"
LIMIT=$((10 * 1024 * 1024 * 1024))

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
  "/Volumes/Nestbox 1.1"|"/Volumes/Nestbox 1.1"/*)
    echo "Refusing to write to Nestbox 1.1" >&2
    exit 1
    ;;
esac

fs="$(mount | sed -n "s|.* on ${VOLUME} (\\([^,)]*\\).*|\\1|p")"
if [[ "$fs" != "exfat" ]]; then
  echo "Refusing: $VOLUME is ${fs:-not a mounted volume}, not exfat" >&2
  exit 1
fi
if [[ ! -d "$ROOT/dist-usb/NESTBOX" ]]; then
  echo "Run make dist first so the launchers exist in dist-usb/NESTBOX" >&2
  exit 1
fi
if [[ ! -d "$ROOT/content-lite/wikipedia" ]]; then
  echo "Run make lite first so content-lite is ready" >&2
  exit 1
fi

echo "Copying launchers from dist-usb/NESTBOX onto $VOLUME"
rsync -a "$ROOT/dist-usb/NESTBOX"/ "$VOLUME"/
echo "Copying lite content onto $VOLUME"
mkdir -p "$VOLUME/content"
rsync -a --exclude '*.partial' "$ROOT/content-lite"/ "$VOLUME/content"/

size=$(du -sk "$VOLUME" 2>/dev/null | awk '{print $1 * 1024}')
if [[ -z "${size}" || "$size" == "0" ]]; then
  size=$(df -k "$VOLUME" | awk 'NR==2 {print $3 * 1024}')
fi
echo "Lite stick size: $size bytes"
if (( size > LIMIT )); then
  echo "Lite stick is over 10 GB" >&2
  exit 1
fi

echo
echo "Volume: $VOLUME"
du -sh "$VOLUME" || true
echo
echo "Windows: double-click Nestbox.exe"
echo "Mac: double-click Start-Nestbox.command"
echo "The browser opens at http://127.0.0.1:4780"
echo "Plugging the stick in does not start Nestbox."
