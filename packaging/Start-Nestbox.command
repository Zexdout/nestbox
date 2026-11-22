#!/bin/bash
cd "$(dirname "$0")"
ARCH="$(uname -m)"
BIN="./Nestbox"
if [[ "$ARCH" == "x86_64" && -x ./Nestbox-amd64 ]]; then
  BIN="./Nestbox-amd64"
fi
if [[ ! -x "$BIN" ]]; then
  echo "Nestbox launcher not found next to this file."
  echo "If macOS blocked it, right-click the Nestbox file, choose Open, then try again."
  read -r -p "Press Return to close. "
  exit 1
fi
exec "$BIN"
