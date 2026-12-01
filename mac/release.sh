#!/bin/bash
# Halftime for Mac: makes the download people install with one line (see GUIDE.md):
#   site/mac/Halftime.zip    the app, built for Apple silicon and Intel, signed on this Mac (ad hoc)
#   site/mac/install.sh      the installer it's served with (kept in the repo; this only checks it's there)
# Run it after changing the Mac app (mac/Sources), then deploy site/. The screens come from the website, so a web
# change never needs a new download.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
UNIVERSAL=1 ./build.sh --app-only >/dev/null
lipo -info dist/Halftime.app/Contents/MacOS/Halftime
codesign --verify --deep dist/Halftime.app
mkdir -p ../site/mac
rm -f ../site/mac/Halftime.zip
ditto -c -k --keepParent dist/Halftime.app ../site/mac/Halftime.zip
[ -f ../site/mac/install.sh ] || { echo "release: site/mac/install.sh is missing" >&2; exit 1; }
ls -lh ../site/mac/Halftime.zip | awk '{print "download: site/mac/Halftime.zip, " $5}'
