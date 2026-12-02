#!/bin/bash
# Halftime for Mac: download and install. No Xcode, no git, no build.
#   curl -fsSL https://halftime-study.vercel.app/mac/install.sh | bash
# What it does: checks your macOS, downloads Halftime.zip from halftime-study.vercel.app, puts Halftime in your
# Applications folder (replacing an older copy), and opens it. Nothing else on your Mac is touched.
# It also counts the install, so the team knows how many people installed and whether it worked: a random id for this
# run, your macOS version, Apple or Intel chip, new or update, and which step failed if one did (plus, as for any
# visit to the site, your internet address, kept only for spam and abuse limits). No name, email or location.
# To skip the count: curl -fsSL https://halftime-study.vercel.app/mac/install.sh | HALFTIME_NO_COUNT=1 bash
set -euo pipefail
ZIP="${HALFTIME_ZIP:-https://halftime-study.vercel.app/mac/Halftime.zip}"
API="${HALFTIME_API:-https://halftime-study.vercel.app/api/collect}"
VER="$(sw_vers -productVersion 2>/dev/null || echo ?)"
ARCH="$(uname -m)"
UPD=false; { [ -d /Applications/Halftime.app ] || [ -d "$HOME/Applications/Halftime.app" ]; } && UPD=true
RUN="$(uuidgen 2>/dev/null | tr 'A-Z' 'a-z' || echo "i$RANDOM$RANDOM$RANDOM$RANDOM")"; SEQ=0
count() { # count started | ok | failed [step]: never slows or stops the install
  [ -n "${HALFTIME_NO_COUNT:-}" ] && return 0
  curl -fsS -m 3 -o /dev/null -H 'content-type: application/json' "$API" -d "{\"events\":[{\"visitor\":\"$RUN\",\"session\":\"$RUN\",\"seq\":$SEQ,\"event\":\"mac_install\",\"value\":\"$1\",\"page\":\"/mac/install\",\"client\":\"installer\",\"device\":\"desktop\",\"os\":\"macOS\",\"extra\":{\"macos\":\"$VER\",\"arch\":\"$ARCH\",\"update\":$UPD,\"step\":\"${2:-}\"}}]${HALFTIME_TEST:+,\"test\":true}}" >/dev/null 2>&1 || true
  SEQ=$((SEQ + 1))
}
STEP=start
trap 'count failed "$STEP"' ERR
count started

major="${VER%%.*}"
if [ "${major:-0}" -lt 13 ] 2>/dev/null; then count failed macos; echo "Halftime needs macOS 13 or newer. This Mac has $VER." >&2; exit 1; fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
echo "Downloading Halftime…"
STEP=download
curl -fsSL "$ZIP" -o "$TMP/Halftime.zip" || { count failed download; echo "Couldn't download Halftime. Check your internet and try again." >&2; exit 1; }
STEP=unzip
ditto -x -k "$TMP/Halftime.zip" "$TMP"
[ -d "$TMP/Halftime.app" ] || { count failed unzip; echo "The download looks broken. Try again in a minute." >&2; exit 1; }

# an older copy that's open: ask it to quit and wait until it has (an update), so the new one can open
osascript -e 'tell application id "study.halftime.mac" to quit' >/dev/null 2>&1 || true
for _ in $(seq 1 20); do pgrep -x Halftime >/dev/null || break; sleep 0.25; done
pkill -x Halftime 2>/dev/null || true
STEP=copy
DEST="/Applications"; [ -w "$DEST" ] || DEST="$HOME/Applications"; mkdir -p "$DEST"
rm -rf "$DEST/Halftime.app"
cp -R "$TMP/Halftime.app" "$DEST/"
xattr -dr com.apple.quarantine "$DEST/Halftime.app" 2>/dev/null || true

trap - ERR
count ok
echo "Done. Halftime is in $DEST and is opening now."
open "$DEST/Halftime.app" 2>/dev/null || { sleep 1; open "$DEST/Halftime.app"; }
