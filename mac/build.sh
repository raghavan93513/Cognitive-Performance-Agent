#!/bin/bash
# Halftime for Mac: one command builds the app, signs it on this Mac (no App Store, no Apple account) and installs it.
#   ./build.sh             build + install to /Applications + open
#   ./build.sh --no-open   build + install only
#   ./build.sh --app-only  dist/Halftime.app only (tests: ./test.sh)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
NAME="Halftime"; EXE="Halftime"; ID="study.halftime.mac"; VER="1.0"
BUILD="$(date -u +%y%m%d%H%M)"

# UNIVERSAL=1 builds for Apple silicon and Intel in one app (release.sh uses it for the download). Each chip is built
# on its own and joined with lipo, so it works with only the Command Line Tools (`swift build --arch a --arch b` needs Xcode).
if [ "${UNIVERSAL:-}" = "1" ]; then
  # copy each chip's binary out as soon as it's built: newer SwiftPM puts both triples in one Products folder, so the
  # second build would overwrite the first (lipo then sees x86_64 twice)
  BIN="$HERE/.build/universal/$EXE"; mkdir -p "$(dirname "$BIN")"
  for A in arm64 x86_64; do
    swift build -c release --triple "$A-apple-macosx13.0" >/dev/null
    cp "$(swift build -c release --triple "$A-apple-macosx13.0" --show-bin-path)/$EXE" "$BIN-$A"
    lipo "$BIN-$A" -verify_arch "$A" || { echo "build: the $A build came out as $(lipo -archs "$BIN-$A")" >&2; exit 1; }
  done
  lipo -create -output "$BIN" "$BIN-arm64" "$BIN-x86_64"
else
  swift build -c release
  BIN="$(swift build -c release --show-bin-path)/$EXE"
fi

# The icon, drawn from the brand mark (tools/icon.swift), at every size macOS asks for.
ICONSET="$HERE/.build/AppIcon.iconset"
if [ ! -f "$HERE/.build/AppIcon.icns" ] || [ "$HERE/tools/icon.swift" -nt "$HERE/.build/AppIcon.icns" ]; then
  rm -rf "$ICONSET"; mkdir -p "$ICONSET"
  swift "$HERE/tools/icon.swift" "$HERE/.build/icon-1024.png"
  for s in 16 32 128 256 512; do
    sips -z $s $s "$HERE/.build/icon-1024.png" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
    sips -z $((s * 2)) $((s * 2)) "$HERE/.build/icon-1024.png" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o "$HERE/.build/AppIcon.icns"
fi

APP="$HERE/dist/$NAME.app"
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/$EXE"
cp "$HERE/.build/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
# Halftime for Chrome's relay (chrome/PROTOCOL.md), used only when LaptopMinutes is on (team test): built if it's out of date
CHROME="$HERE/../chrome"
if [ -f "$CHROME/build.sh" ]; then
  if [ ! -f "$CHROME/build/halftime-chrome-host" ] || [ "$CHROME/host/main.swift" -nt "$CHROME/build/halftime-chrome-host" ]; then zsh "$CHROME/build.sh" >/dev/null; fi
  cp "$CHROME/build/halftime-chrome-host" "$APP/Contents/MacOS/halftime-chrome-host"
fi
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleIdentifier</key><string>$ID</string>
  <key>CFBundleExecutable</key><string>$EXE</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VER</string>
  <key>CFBundleVersion</key><string>$BUILD</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.education</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoads</key><false/><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>NSAppleEventsUsageDescription</key><string>Only if you pick distraction websites: during a study session, Halftime checks whether the front tab is one of them. The address is compared on this Mac and not kept.</string>
  <key>NSHumanReadableCopyright</key><string>Halftime, a class project (BINF 4070)</string>
</dict></plist>
PLIST
codesign --force --deep --sign - "$APP"

[ "${1:-}" = "--app-only" ] && { echo "app: $APP"; exit 0; }

osascript -e 'tell application id "study.halftime.mac" to quit' >/dev/null 2>&1 || true
pkill -x "$EXE" 2>/dev/null || true
DEST="/Applications"; [ -w "$DEST" ] || DEST="$HOME/Applications"; mkdir -p "$DEST"
rm -rf "$DEST/$NAME.app"; cp -R "$APP" "$DEST/"
echo "installed: $DEST/$NAME.app"
[ "${1:-}" = "--no-open" ] || open "$DEST/$NAME.app"
