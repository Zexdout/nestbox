#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required for make fetch-media" >&2
  exit 1
fi
if ! command -v curl >/dev/null 2>&1; then
  echo "curl is required for make fetch-media" >&2
  exit 1
fi
exec python3 "$ROOT/scripts/fetch_media.py"
