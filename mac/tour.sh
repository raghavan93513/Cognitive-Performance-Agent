#!/bin/bash
# Halftime for Mac with a synthetic student (sample data, nothing real, nothing sent): starts a local copy of the site with test-only keys (no real accounts, no
# team database), signs in with a test code, runs the real app with --selftest at test speed, then measures what it
# costs while idle. Output in .build/selftest/ (report.json + snapshots).
#   ./tour.sh            a new student through every feature: report.json + a picture per step
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
REPO="$(cd .. && pwd)"
PORT="${PORT:-3019}"; BASE="http://127.0.0.1:$PORT"
OUT="$HERE/.build/tour"; rm -rf "$OUT"; mkdir -p "$OUT"

# test-only values: nothing real, and the local server never writes to the team's database (serve.mjs)
export GOOGLE_OAUTH_CLIENT_ID=test-client GOOGLE_OAUTH_CLIENT_SECRET=test-secret FITBIT_COOKIE_KEY="selftest-$RANDOM-$RANDOM" WHOOP_CLIENT_ID=test-whoop WHOOP_CLIENT_SECRET=test-whoop-secret
unset SUPABASE_URL SUPABASE_KEY ALLOWED_EMAILS
node "$REPO/tools/site/serve.mjs" "$PORT" > "$OUT/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do curl -sf -o /dev/null "$BASE/v2" && break; sleep 0.25; done
curl -sf -o /dev/null "$BASE/v2" || { echo "test: the local site didn't start (see $OUT/server.log)" >&2; exit 1; }

# a sign-in code for a test person, the same shape the system sheet brings back (site/api/_native.js)
SIGNIN=$(cd "$REPO" && node --input-type=module -e '
const O = await import("./site/api/_oauth.js"), N = await import("./site/api/_native.js");
const secret = "selftest-" + Math.random().toString(36).slice(2), vh = N.hashOf(secret);
const code = O.seal({ k: "code", kind: "login", vh, user: { sub: "selftest", email: "tester@example.com", name: "Test Person", picture: "", at: Date.now() }, exp: Date.now() + 10 * 60000 });
console.log(`'"$BASE"'/api/native?op=finish&kind=login&code=${encodeURIComponent(code)}&v=${secret}`);')

./build.sh --app-only >/dev/null
"$HERE/dist/Halftime.app/Contents/MacOS/Halftime" -BaseURL "$BASE" --tour "$OUT" --signin "$SIGNIN" > "$OUT/app.log" 2>&1
python3 - "$OUT" <<'PY'
import json, sys
r = json.load(open(f"{sys.argv[1]}/report.json"))
for st in r["steps"]: print(("ok   " if st["ok"] else "FAIL ") + f"{st['n']:02d} {st['name']}  [{st['menuBar'] or '-'}]")
print(f"notifications: {[n['title'] for n in r['notifications']]}")
PY
