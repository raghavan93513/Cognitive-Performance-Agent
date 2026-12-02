#!/bin/zsh
# Builds the native-messaging relay into chrome/build/halftime-chrome-host (universal: arm64 + x86_64).
# Halftime for Mac's build would copy it into Halftime.app/Contents/MacOS/ (see PROTOCOL.md, "For the Mac app").
set -euo pipefail
cd "${0:A:h}"
mkdir -p build
for arch in arm64 x86_64; do
  swiftc -O -target "$arch-apple-macos13" host/main.swift -o "build/host-$arch"
done
# build to a temp name, sign it, then rename: a relay that's running from build/ (a test) keeps its old file
lipo -create build/host-arm64 build/host-x86_64 -output build/.halftime-chrome-host.new
rm build/host-arm64 build/host-x86_64
codesign --force --sign - build/.halftime-chrome-host.new
mv -f build/.halftime-chrome-host.new build/halftime-chrome-host
echo "built chrome/build/halftime-chrome-host"
