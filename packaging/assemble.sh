#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -z "${GO:-}" ]]; then
  if [[ -x "$HOME/sdk/go/bin/go" ]]; then
    GO="$HOME/sdk/go/bin/go"
  elif command -v go >/dev/null 2>&1 && [[ "$(command -v go)" != "/usr/bin/go" ]]; then
    GO="$(command -v go)"
  fi
fi
DIST="$ROOT/dist-usb/NESTBOX"

if [[ ! -d "$ROOT/cmd/nestbox/dist" ]]; then
  echo "UI is not built. Run make web first." >&2
  exit 1
fi

mkdir -p "$ROOT/bin"
if [[ -n "${GO:-}" ]]; then
  echo "Building Nestbox binaries with $GO"
  CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 "$GO" build -o "$ROOT/bin/Nestbox-arm64" "$ROOT/cmd/nestbox"
  CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 "$GO" build -o "$ROOT/bin/Nestbox-amd64" "$ROOT/cmd/nestbox"
  CGO_ENABLED=0 GOOS=windows GOARCH=amd64 "$GO" build -o "$ROOT/bin/Nestbox.exe" "$ROOT/cmd/nestbox"
  cp "$ROOT/bin/Nestbox-arm64" "$ROOT/bin/Nestbox"
fi
if [[ ! -f "$ROOT/bin/Nestbox" || ! -f "$ROOT/bin/Nestbox-amd64" || ! -f "$ROOT/bin/Nestbox.exe" ]]; then
  echo "Missing Nestbox binaries in bin/. Install Go and rerun, or run: make nestbox" >&2
  exit 1
fi

rm -rf "$ROOT/dist-usb"
mkdir -p "$DIST/app/services/kiwix" \
  "$DIST/content/wikipedia" \
  "$DIST/content/preparedness" \
  "$DIST/content/maps" \
  "$DIST/content/media/literature" \
  "$DIST/content/media/music" \
  "$DIST/content/media/movies" \
  "$DIST/content/media/television" \
  "$DIST/content/media/sheet-music" \
  "$DIST/config" \
  "$DIST/licenses"

# Keep separate architecture binaries so packaging does not need Xcode lipo.
cp "$ROOT/bin/Nestbox" "$DIST/Nestbox"
cp "$ROOT/bin/Nestbox-amd64" "$DIST/Nestbox-amd64"
chmod +x "$DIST/Nestbox" "$DIST/Nestbox-amd64"
cp "$ROOT/bin/Nestbox.exe" "$DIST/Nestbox.exe"
cp "$ROOT/packaging/Start-Nestbox.command" "$DIST/Start-Nestbox.command"
chmod +x "$DIST/Start-Nestbox.command"
cp "$ROOT/packaging/README.txt" "$DIST/README.txt"
cp "$ROOT/config/nestbox.json" "$DIST/config/nestbox.json"

copy_kiwix() {
  local src="$1"
  local dst="$2"
  if [[ -e "$src" ]]; then
    mkdir -p "$(dirname "$dst")"
    cp -R "$src" "$dst"
  fi
}

copy_kiwix "$ROOT/app/services/kiwix/darwin-arm64" "$DIST/app/services/kiwix/darwin-arm64"
copy_kiwix "$ROOT/app/services/kiwix/darwin-amd64" "$DIST/app/services/kiwix/darwin-amd64"
copy_kiwix "$ROOT/app/services/kiwix/windows-amd64" "$DIST/app/services/kiwix/windows-amd64"

# Content stays in the repo and is copied by copy-to-drive. A 15 GB
# library plus the Wikipedia source does not fit twice on this Mac.
echo "Launchers assembled. Content is copied by: make copy-drive VOLUME=/Volumes/Nestbox"

if [[ -d "$ROOT/licenses" ]]; then
  cp "$ROOT/licenses/"* "$DIST/licenses/" 2>/dev/null || true
fi
cp "$ROOT/packaging/licenses/"* "$DIST/licenses/" 2>/dev/null || true
cp "$ROOT/LICENSE" "$DIST/licenses/Nestbox-MIT.txt"

echo "USB launchers assembled at $DIST"
echo "Copy them and the library with: make copy-drive VOLUME=/Volumes/Nestbox"
