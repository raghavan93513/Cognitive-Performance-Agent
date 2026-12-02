#!/bin/zsh
# Internal testing only, until Halftime for Mac installs the relay itself.
# Copies the relay to ~/Library/Application Support/Halftime/ and registers it with every Chromium browser this user
# has (Chrome, Edge, Brave, Arc, Vivaldi, Chromium): one small JSON file in each browser's NativeMessagingHosts folder.
# A browser that has never been opened on this Mac is skipped. Undo everything: ./dev/install-host.sh --remove
set -euo pipefail
cd "${0:A:h}/.."
DIR="$HOME/Library/Application Support/Halftime"
AS="$HOME/Library/Application Support"
NAME="study.halftime.chrome"
EXT_ID="hgenhjkhjkkoenmjmggocollkdbdlond"
# browser label | its user-data folder under ~/Library/Application Support (the relay file goes in <that>/NativeMessagingHosts)
BROWSERS=(
  "Chrome|Google/Chrome"
  "Edge|Microsoft Edge"
  "Brave|BraveSoftware/Brave-Browser"
  "Arc|Arc/User Data"
  "Vivaldi|Vivaldi"
  "Chromium|Chromium"
)

if [[ "${1:-}" == "--remove" ]]; then
  for b in $BROWSERS; do rm -f "$AS/${b#*|}/NativeMessagingHosts/$NAME.json"; done
  rm -f "$DIR/halftime-chrome-host"
  echo "removed the relay and its registration from every browser"; exit 0
fi

# rebuild when the relay's source is newer than the build (or there's no build)
if [[ ! -x build/halftime-chrome-host || host/main.swift -nt build/halftime-chrome-host ]]; then ./build.sh; fi
mkdir -p "$DIR"; chmod 700 "$DIR"
# copy then rename: a relay Chrome is running right now keeps its old file until Chrome restarts it, instead of crashing
cp build/halftime-chrome-host "$DIR/.halftime-chrome-host.new" && mv -f "$DIR/.halftime-chrome-host.new" "$DIR/halftime-chrome-host"
echo "relay installed: $DIR/halftime-chrome-host"
for b in $BROWSERS; do
  label="${b%%|*}"; data="$AS/${b#*|}"
  if [[ ! -d "$data" ]]; then echo "  skipped $label (not used on this Mac)"; continue; fi
  mkdir -p "$data/NativeMessagingHosts"
  cat > "$data/NativeMessagingHosts/$NAME.json" <<JSON
{
  "name": "$NAME",
  "description": "Halftime for Mac: relays study-session minutes for the Halftime for Chrome extension",
  "path": "$DIR/halftime-chrome-host",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXT_ID/"]
}
JSON
  echo "  registered with $label"
done
echo "Next: load chrome/extension unpacked in each browser you use (chrome://extensions, edge://extensions,"
echo "brave://extensions, arc://extensions → Developer mode → Load unpacked), then node chrome/dev/fake-app.mjs"
