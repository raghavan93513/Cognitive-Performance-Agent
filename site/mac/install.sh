#!/bin/bash
# Halftime for Mac: download and install. No Xcode, no git, no build.
#   curl -fsSL https://halftime-study.vercel.app/mac/install.sh | bash
# What it does: checks your macOS, downloads Halftime.zip from halftime-study.vercel.app, puts Halftime in your
# Applications folder (replacing an older copy), and opens it. Nothing else on your Mac is touched.
set -euo pipefail
ZIP="${HALFTIME_ZIP:-https://halftime-study.vercel.app/mac/Halftime.zip}"

major="$(sw_vers -productVersion | cut -d. -f1)"
if [ "${major:-0}" -lt 13 ]; then echo "Halftime needs macOS 13 or newer. This Mac has $(sw_vers -productVersion)." >&2; exit 1; fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
echo "Downloading Halftime…"
curl -fsSL "$ZIP" -o "$TMP/Halftime.zip" || { echo "Couldn't download Halftime. Check your internet and try again." >&2; exit 1; }
ditto -x -k "$TMP/Halftime.zip" "$TMP"
[ -d "$TMP/Halftime.app" ] || { echo "The download looks broken. Try again in a minute." >&2; exit 1; }

# an older copy that's open: ask it to quit and wait until it has (an update), so the new one can open
osascript -e 'tell application id "study.halftime.mac" to quit' >/dev/null 2>&1 || true
for _ in $(seq 1 20); do pgrep -x Halftime >/dev/null || break; sleep 0.25; done
pkill -x Halftime 2>/dev/null || true
DEST="/Applications"; [ -w "$DEST" ] || DEST="$HOME/Applications"; mkdir -p "$DEST"
rm -rf "$DEST/Halftime.app"
cp -R "$TMP/Halftime.app" "$DEST/"
xattr -dr com.apple.quarantine "$DEST/Halftime.app" 2>/dev/null || true

echo "Done. Halftime is in $DEST and is opening now."
open "$DEST/Halftime.app" 2>/dev/null || { sleep 1; open "$DEST/Halftime.app"; }
