#!/bin/bash
# Dark-mode parity, the whole local "CI" run (2026-12-09, ADR-009): light and dark must behave exactly the same, with
# only colours different, and browsers and phones must not change at all.
#   tools/qa/dark-parity.sh              everything: Chrome checks (dark-parity.mjs), then the Mac app's self-test twice
#   tools/qa/dark-parity.sh --no-mac     only the Chrome checks (any machine with Chrome; what CI runs)
#   tools/qa/dark-parity.sh --quick      a short crawl, for iterating; any other --flag goes to dark-parity.mjs
# The Mac part runs mac/test.sh (it builds into mac/dist and never touches /Applications) with the window light, then
# dark (UserDefaults study.halftime.mac Appearance), and always puts the setting back to "system" (Match Mac).
# Output in .crits/dark-parity-<time>/ (gitignored): report.md, results.json, mac-light.log, mac-dark.log.
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$REPO"
MAC=1; PASS=()
for a in "$@"; do if [ "$a" = "--no-mac" ]; then MAC=0; else PASS+=("$a"); fi; done
[ "$(uname)" = "Darwin" ] && command -v swift >/dev/null 2>&1 || MAC=0
OUT="$REPO/.crits/dark-parity-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$OUT"
echo "== Chrome: button logic, motion, layout, contrast, pixels  →  $OUT"
node tools/qa/dark-parity.mjs --out="$OUT" ${PASS[@]+"${PASS[@]}"}; WEB=$?

LIGHT=skipped; DARK=skipped
if [ "$MAC" = 1 ]; then
  restore() { defaults write study.halftime.mac Appearance system; }
  trap restore EXIT INT TERM
  for look in light dark; do
    echo "== Mac app self-test (WebKit), window $look"
    defaults write study.halftime.mac Appearance "$look"
    if (cd mac && ./test.sh) > "$OUT/mac-$look.log" 2>&1; then r=pass; else r=FAIL; fi
    grep -E '^checks:|^FAIL ' "$OUT/mac-$look.log" | sed 's/^/   /'
    [ "$look" = light ] && LIGHT=$r || DARK=$r
  done
  restore
fi

echo
echo "== summary"
echo "   Chrome parity:            $([ $WEB = 0 ] && echo pass || echo FAIL)   ($OUT/report.md)"
echo "   Mac self-test, light:     $LIGHT"
echo "   Mac self-test, dark:      $DARK"
[ $WEB = 0 ] && [ "$LIGHT" != FAIL ] && [ "$DARK" != FAIL ]
