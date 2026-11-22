#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${KIWIX_TOOLS_VERSION:-3.8.2}"
WIN_VERSION="${KIWIX_TOOLS_WIN_VERSION:-3.8.1}"
BASE="${KIWIX_TOOLS_BASE:-https://download.kiwix.org/release/kiwix-tools}"
DEST="$ROOT/app/services/kiwix"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

download() {
  local url="$1"
  local out="$2"
  echo "Fetching $url"
  curl -fL --retry 3 --retry-delay 2 -o "$out" "$url"
}

extract_unix() {
  local archive="$1"
  local dest="$2"
  mkdir -p "$dest"
  tar -xzf "$archive" -C "$TMP/extract"
  local bin
  bin="$(find "$TMP/extract" -type f -name kiwix-serve -print -quit)"
  if [[ -z "$bin" ]]; then
    echo "kiwix-serve not found in $archive" >&2
    exit 1
  fi
  cp "$bin" "$dest/kiwix-serve"
  chmod +x "$dest/kiwix-serve"
  rm -rf "$TMP/extract"
  mkdir -p "$TMP/extract"
}

extract_win() {
  local archive="$1"
  local dest="$2"
  mkdir -p "$dest"
  unzip -q -o "$archive" -d "$TMP/extract"
  local bin
  bin="$(find "$TMP/extract" -type f \( -name 'kiwix-serve.exe' -o -name 'kiwix-serve' \) -print -quit)"
  if [[ -z "$bin" ]]; then
    echo "kiwix-serve.exe not found in $archive" >&2
    exit 1
  fi
  cp "$bin" "$dest/kiwix-serve.exe"
  rm -rf "$TMP/extract"
  mkdir -p "$TMP/extract"
}

mkdir -p "$TMP/extract" "$DEST"

# macOS Apple Silicon
if [[ ! -x "$DEST/darwin-arm64/kiwix-serve" ]]; then
  download "$BASE/kiwix-tools_macos-arm64-${VERSION}.tar.gz" "$TMP/macos-arm64.tar.gz"
  extract_unix "$TMP/macos-arm64.tar.gz" "$DEST/darwin-arm64"
fi

# macOS Intel
if [[ ! -x "$DEST/darwin-amd64/kiwix-serve" ]]; then
  download "$BASE/kiwix-tools_macos-x86_64-${VERSION}.tar.gz" "$TMP/macos-x86_64.tar.gz"
  extract_unix "$TMP/macos-x86_64.tar.gz" "$DEST/darwin-amd64"
fi

# Windows x64 (3.8.2 was not published for Windows at the time of writing)
if [[ ! -f "$DEST/windows-amd64/kiwix-serve.exe" ]]; then
  download "$BASE/kiwix-tools_win-x86_64-${WIN_VERSION}.zip" "$TMP/win-x86_64.zip"
  extract_win "$TMP/win-x86_64.zip" "$DEST/windows-amd64"
fi

mkdir -p "$ROOT/licenses"
if [[ ! -f "$ROOT/licenses/kiwix-GPL-3.0.txt" ]]; then
  echo "Fetching GPL-3.0 for bundled kiwix-serve"
  curl -fL --retry 3 -o "$ROOT/licenses/kiwix-GPL-3.0.txt" "https://www.gnu.org/licenses/gpl-3.0.txt"
fi

echo "kiwix-tools ${VERSION} ready under app/services/kiwix/"
