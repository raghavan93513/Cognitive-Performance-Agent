#!/bin/bash
# Halftime for Mac: makes the download people install with one line (see GUIDE.md):
#   site/mac/Halftime.zip    the app, built for Apple silicon and Intel, signed on this Mac (ad hoc)
#   site/mac/install.sh      the installer it's served with (kept in the repo; this only checks it's there)
#   site/mac/version.json    its build and checksum, for the app's Check for updates
# Run it after changing the Mac app (mac/Sources), commit Halftime.zip and version.json together, then deploy site/. The screens come from the website, so a web
# change never needs a new download.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
UNIVERSAL=1 ./build.sh --app-only >/dev/null
lipo -info dist/Halftime.app/Contents/MacOS/Halftime
codesign --verify --deep dist/Halftime.app
mkdir -p ../site/mac
rm -f ../site/mac/Halftime.zip
ditto -c -k --keepParent dist/Halftime.app ../site/mac/Halftime.zip
# what Settings → Check for updates compares with (mac/Sources/Halftime/Updater.swift): this build and the zip's checksum
BUILD_N="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' dist/Halftime.app/Contents/Info.plist)"
SUM="$(shasum -a 256 ../site/mac/Halftime.zip | awk '{print $1}')"
# NOTES="One line on what changed" ./release.sh: shown as "What's new" in the update prompt (U4, Ethan's Mac test)
BUILD_N="$BUILD_N" SUM="$SUM" NOTES="${NOTES:-}" python3 -c 'import json, os; n = os.environ["NOTES"].strip()[:200]; print(json.dumps({"build": os.environ["BUILD_N"], "sha256": os.environ["SUM"], **({"notes": n} if n else {})}))' > ../site/mac/version.json
[ -n "${NOTES:-}" ] || echo "release: no NOTES given, so the update prompt won't say what's new" >&2
# forget the build copy in dist/, so a notification click opens the installed Halftime, not this one (2026-12-10)
"/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister" -u "$HERE/dist/Halftime.app" >/dev/null 2>&1 || true
[ -f ../site/mac/install.sh ] || { echo "release: site/mac/install.sh is missing" >&2; exit 1; }
ls -lh ../site/mac/Halftime.zip | awk '{print "download: site/mac/Halftime.zip, " $5}'
