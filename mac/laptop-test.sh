#!/bin/bash
# Laptop minutes (Laptop.swift): the app's side of chrome/PROTOCOL.md against the real relay, in a temp folder.
# Nothing touches the installed app, Chrome or ~/Library/Application Support/Halftime.   ./laptop-test.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/.." && pwd)"
TMP="$(mktemp -d)"; trap 'kill ${EXT:-} 2>/dev/null || true; rm -rf "$TMP"' EXIT
export HALFTIME_CHROME_SOCK="$TMP/sock/chrome.sock"
export HALFTIME_LAPTOP=1 # the counter is on for this run only
export HALFTIME_RELAY_BROWSER="company.thebrowser.Browser" # v5: the relay reports its browser (Arc here)
[ -x "$REPO/chrome/build/halftime-chrome-host" ] || zsh "$REPO/chrome/build.sh" >/dev/null
cp "$HERE/tools/laptop-check.swift" "$TMP/main.swift" # top-level code lives in main.swift
swiftc -O "$HERE/Sources/Halftime/Laptop.swift" "$TMP/main.swift" -o "$TMP/laptop-check" 2>&1 | grep -v warning || true
"$TMP/laptop-check" | while IFS= read -r line; do
  if [ "$line" = "READY" ]; then node "$HERE/tools/laptop-ext.mjs" "$REPO/chrome/build/halftime-chrome-host" "$HALFTIME_CHROME_SOCK" & EXT=$!; else echo "$line"; fi
done
