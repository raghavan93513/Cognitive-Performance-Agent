# Halftime for Chrome ↔ Halftime for Mac: the protocol

Status (2026-12-01): extension and relay built and tested (see README.md). **The Mac app side is not built yet**; this
page is what it has to do. Collecting these minutes from anyone outside the team needs the team's decision (ADR) and
consent v5 first.

```
Chrome tab events ─► extension (counts buckets) ◄─native messaging─► halftime-chrome-host ◄─Unix socket─► Halftime for Mac
                     never sends a site            (stdin/stdout)      allow-lists both ways   (one JSON per line)
```

## The socket

- Path: `~/Library/Application Support/Halftime/chrome.sock`. The folder is mode 0700 and the socket 0600.
  (`HALFTIME_CHROME_SOCK` overrides it, for tests.)
- **The app listens; the relay connects.** The relay retries every 2 s while the app isn't running, so the app can start
  before or after Chrome. One relay per Chrome; accept a new connection and drop the old one.
- Framing: UTF-8 JSON, one object per line (`\n`). Lines over 4 KB are dropped.

## Messages

Every request from the app carries `rid` (a string of letters, digits and `-`, ≤ 64), and its reply echoes it.
`id` is the session's id (8–64 characters, letters, digits and `-`, e.g. a UUID).

| App → extension | Reply (extension → app) |
|---|---|
| `{type:"hello", rid}` | `{type:"reply", rid, ok:true, v:5, ready, browser?}` |
| `{type:"start", rid, id, maxMin?}` (maxMin ≤ 360) | `{type:"reply", rid, ok:true, ready}` |
| `{type:"peek", rid, id}` | running: `{…, ok:true, running:true, sec:{7 buckets}, switches:{social,video,chat}}`; already ended: `{…, ok:true, running:false}` |
| `{type:"end", rid, id}` | `{type:"reply", rid, ok:true, min:{7 buckets}, switches:{social,video,chat}}` |
| `{type:"discard", rid, id}` | `{type:"reply", rid, ok:true}` (nothing kept) |
| anything else, or an `id` it wasn't counting | `{type:"reply", rid, ok:false}` |

Unprompted, the extension also sends `{type:"hello", v:5, ready, browser?}` when it connects and when the student changes picks.
`ready` = at least one site picked. The relay re-sends the latest hello each time the app (re)connects.

- The 7 buckets: `social, video, chat, other, outside, away, paused`. `sec` and `min` always have exactly these, as
  whole numbers; `switches` always has exactly `social, video, chat`. **No site, address or title is ever in a
  message**; the relay drops any message with another key or a non-number value, and so does the extension.
- **Buckets:** `social`, `video`, `chat` = the front Chrome tab is on a site the student picked, in that category.
  `other` = a Chrome tab that isn't picked. `outside` = Chrome isn't the front app (this includes Halftime itself,
  Safari and every other app). `away` = screen locked, or no keyboard/mouse input for 5 minutes, back-dated to the
  last input (the same rule as Halftime for Mac). Exception: on Video, idle time keeps counting as Video for up to
  30 minutes after the last input, since watching means not touching anything.
- **Breaks and away win.** The extension doesn't know about Halftime breaks, and Video keeps counting through idle for up
  to 30 min. While the app has the session on a break or away, it must ignore the extension's deltas (keep the peek baseline
  moving, add nothing), so break-time YouTube is never "video during study" and idle Video is never counted twice.
- `paused` = the student paused counting in the extension's popup. It is "not measured" for that stretch: never
  count it as study, away or distraction.
- `switches` = how many times the session moved INTO that category from any other bucket (starting on it counts; staying
  or moving between two sites of the same category doesn't; coming back after away does). A count, never a site.
- `browser` (v5) = the bundle id of the browser that launched this relay (e.g. `com.google.Chrome`,
  `company.thebrowser.Browser` for Arc, `com.microsoft.edgemac`). **The relay adds it, never the extension**: it reads its
  parent process's outermost `.app` bundle. Reverse-DNS characters only (letters, digits, `. - _`), at most 128; if it
  can't tell, the key is absent. A message from the extension that carries `browser` itself is dropped. It appears only
  on the unprompted hello and on the reply to the app's hello. The app splits browser time with these minutes only while
  the front app's bundle id equals `browser`; any other browser's time is "browser", unsplit.
- Version history: v3 = six buckets, no switches. v4 (2026-12-01) adds `paused` and `switches`. v5 (2026-12-01) adds
  `browser` to hello. The relay accepts only the v4/v5 shape. **Order:** the app must accept `browser` in hello before a v5
  relay is installed, or it drops the hello and Chrome minutes stay unsplit.
- `end` can be asked again for the same `id` and returns the same totals (only the last session is kept). A session
  that is never ended stops counting at `maxMin` (default and cap 360).

## The Mac app side (built 2026-12-01 by the Halftime-for-Mac session; uncommitted)

Code: `mac/Sources/Halftime/Laptop.swift` (`ChromeLink`, `AppCategories`, `LaptopMeter`), hooks in `AppDelegate.swift`,
`mac/build.sh` (bundles the relay), `site/assets/v2.js`. Hand-over: side-session-notes `chrome-minutes-app-side.md`.

| Plan item | State |
|---|---|
| Bundle the relay, register it with Chrome | Done (v5 in progress: register with every installed Chromium browser). Off by default: `defaults write study.halftime.mac LaptopMinutes -bool YES`, or `HALFTIME_LAPTOP=1` for one run. Registers **Chrome only**; `chrome/dev/install-host.sh` covers Edge, Brave, Arc, Vivaldi, Chromium |
| Listen on the socket, validate replies like the relay | Done (same allow-list; tested against the real relay, `mac/laptop-test.sh`) |
| start / peek every minute / end / discard | Done. **No retry at end yet**: if the relay is gone, Chrome minutes fall back to what the peeks counted |
| App categories (front app → social / video / chat / browser / other) | Done, by exact bundle id; unknown apps are "other", browsers other than Chrome are "browser" (not split) |
| App names | Done, **local only**: the menu bar menu shows "This session on this Mac: Xcode 22 min · …  Only you see this." Kept in memory for this and the last session; never sent to /v2, events or disk |
| `study_laptop` event (test-flagged) | Done, own `/api/collect` batch with `test: true`, only when sharing is on. Fields: `social_min, video_min, chat_min, other_min, browser_min, away_min, paused_min, social_n, video_n, chat_n, top, after`; value = source (`chrome+apps` / `apps`). With app categories, `other` = unpicked tabs + other apps, `browser` = unsplit browsers |
| Drift reason | Done, stricter than first planned: ≥ 4 of the last 10 study min on social+video+chat, once a session, only with ≥ 20 active min since the last break and B ≥ 0.75·T. Brings the card early; B unchanged. Event `study_drift` (test) |
| Session-end line, Week sleep-vs-drift | Done ("About 6 min on Video …, mostly after minute 20"; Week only with ≥ 5 sessions each side, else "not enough data") |
| `/admin` column, consent v5, Sources & privacy lines, Delete my data for these events | **Not done** |
