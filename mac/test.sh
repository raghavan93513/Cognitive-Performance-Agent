#!/bin/bash
# Halftime for Mac, end to end on this Mac: starts a local copy of the site with test-only keys (no real accounts, no
# team database), signs in with a test code, runs the real app with --selftest at test speed, then measures what it
# costs while idle. Output in .build/selftest/ (report.json + snapshots).
#   ./test.sh            (also: node ../tools/qa/native-auth-test.mjs for the sign-in server side)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"
REPO="$(cd .. && pwd)"
PORT="${PORT:-3019}"; BASE="http://127.0.0.1:$PORT"
# one run at a time: two runs share dist/Halftime.app and .build/selftest, and would break each other's app mid-run
LOCK="$HERE/.build/selftest.lock"; mkdir -p "$HERE/.build"
for _ in $(seq 1 900); do
  if mkdir "$LOCK" 2>/dev/null; then echo $$ > "$LOCK/pid"; break; fi
  OTHER="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [ -n "$OTHER" ] && ! kill -0 "$OTHER" 2>/dev/null; then rm -rf "$LOCK"; continue; fi # a run that died
  [ "${_}" = 1 ] && echo "test: another run is going; waiting for it…" >&2
  sleep 1
done
[ -d "$LOCK" ] && [ "$(cat "$LOCK/pid" 2>/dev/null)" = "$$" ] || { echo "test: still waiting after 15 minutes" >&2; exit 1; }
OUT="$HERE/.build/selftest"; rm -rf "$OUT"; mkdir -p "$OUT"

# test-only values: nothing real, and the local server never writes to the team's database (serve.mjs)
export GOOGLE_OAUTH_CLIENT_ID=test-client GOOGLE_OAUTH_CLIENT_SECRET=test-secret FITBIT_COOKIE_KEY="selftest-$RANDOM-$RANDOM" WHOOP_CLIENT_ID=test-whoop WHOOP_CLIENT_SECRET=test-whoop-secret
unset SUPABASE_URL SUPABASE_KEY ALLOWED_EMAILS OPENAI_API_KEY
export HALFTIME_NO_DOTENV=1 # no AI calls from tests (tools/site/serve.mjs)
node "$REPO/tools/site/serve.mjs" "$PORT" > "$OUT/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$LOCK"' EXIT
for _ in $(seq 1 40); do curl -sf -o /dev/null "$BASE/v2" && break; sleep 0.25; done
curl -sf -o /dev/null "$BASE/v2" || { echo "test: the local site didn't start (see $OUT/server.log)" >&2; exit 1; }

# a sign-in code for a test person, the same shape the system sheet brings back (site/api/_native.js)
SIGNIN=$(cd "$REPO" && node --input-type=module -e '
const O = await import("./site/api/_oauth.js"), N = await import("./site/api/_native.js");
const secret = "selftest-" + Math.random().toString(36).slice(2), vh = N.hashOf(secret);
const code = O.seal({ k: "code", kind: "login", vh, user: { sub: "selftest", email: "tester@example.com", name: "Test Person", picture: "", at: Date.now() }, exp: Date.now() + 10 * 60000 });
console.log(`'"$BASE"'/api/native?op=finish&kind=login&code=${encodeURIComponent(code)}&v=${secret}`);')

./build.sh --app-only >/dev/null
IDLE=40
"$HERE/dist/Halftime.app/Contents/MacOS/Halftime" -BaseURL "$BASE" --selftest "$OUT" --signin "$SIGNIN" --idle $IDLE > "$OUT/app.log" 2>&1 &
APP=$!
for _ in $(seq 1 600); do [ -f "$OUT/report.json" ] && break; sleep 1; done
[ -f "$OUT/report.json" ] || { echo "test: no report after 10 minutes" >&2; kill $APP 2>/dev/null; exit 1; }
WEB=$(python3 -c "import json;print(json.load(open('$OUT/report.json')).get('webProcessPid',0))")
sleep 8
for i in $(seq 1 6); do ps -o %cpu=,rss= -p "$APP" -p "$WEB" 2>/dev/null | tr '\n' ' '; echo; sleep 5; done > "$OUT/idle.txt"
wait $APP 2>/dev/null || true
# forget this test copy, so a notification click opens the installed Halftime, not this one (2026-12-10)
"/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister" -u "$HERE/dist/Halftime.app" >/dev/null 2>&1 || true
python3 - "$OUT" <<'PY'
import json, sys
out = sys.argv[1]
r = json.load(open(f"{out}/report.json"))
rows = [l.split() for l in open(f"{out}/idle.txt") if l.strip()]
cpu = [float(x[0]) + (float(x[2]) if len(x) > 2 else 0) for x in rows]
mem = [(int(x[1]) + (int(x[3]) if len(x) > 3 else 0)) / 1024 for x in rows]
for c in r['checks']: print(("ok   " if c['ok'] else "FAIL ") + c['name'] + ("" if c['ok'] or not c['detail'] else f"  ({c['detail']})"))
print(f"\nchecks: {r['passed']} passed, {len(r['failed'])} failed")
print(f"launch to ready: {r.get('launchToReadySeconds', 0):.2f} s")
if r.get('notificationBody'): print("notification:", r['notificationBody'])
if cpu: print(f"idle CPU (app + page, no session), 6 samples over 30 s: avg {sum(cpu)/len(cpu):.2f}%  max {max(cpu):.2f}%")
if mem: print(f"memory (app + page): {sum(mem)/len(mem):.0f} MB")
sys.exit(1 if r['failed'] else 0)
PY
