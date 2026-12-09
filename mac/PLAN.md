# Halftime for Mac: build plan (2026-11-30, updated 2026-12-01)

**Status (2026-12-01):** built on Heramb's go-ahead. Server, web and app are done and tested locally (see "Status" at
the end); not deployed, not installed, not committed.

**Halftime is the Mac app, and only the Mac app** (Heramb, 2026-12-01; a phone app maybe later). There's no browser
version to fall back to. The app is a small native window around `https://halftime-study.vercel.app/v2`: `/v2` is the
app's screens, not a website people open. It brings the sign-in, sessions and break formula, and the app adds what a
web page can't do: **seeing that you stepped away from the Mac**. Five minutes with no keyboard or trackpad input, or a locked screen, counts as a break,
so the study clock counts **active study minutes** instead of minutes since you pressed Start.

This is a team-only pilot on 4 MacBooks, built and signed on each Mac with no Apple developer account, the same way as
Peesta for Mac (`~/Desktop/Build/peesta/game-mac/mac/`). The decisions about the laptop path come from the team:
laptop-only for now, a Mac app instead of Chrome's Idle Detection, and, after Raghavan's feedback, no app or website
tracking and no keystrokes.

## What the app adds

| | |
|---|---|
| Window | `/v2` in a native window that opens at once in paper colour (no white flash), about 600×860, and remembers its size and place. Today · Week sit as a segmented control in the title bar, not a tab bar at the bottom |
| Away detection | Seconds since the last keyboard, mouse or trackpad input, plus screen lock, display sleep and Mac sleep. Read **only while a session is running**. See "How away works" below |
| Menu bar | The pill-with-dot mark plus the study clock (`0:42`). The menu shows the break score and when the next suggestion is due, plus Start studying · Take a break (5 / 15 min) · End session. While "Consider a break?" is waiting, the dot turns mint and the menu leads with Start break · Not now |
| Notifications | Native (UserNotifications): "Consider a break?" with **Start break** and **Not now** buttons, and "Break's over". Shown only when you aren't looking at the window. Never shown while you're already away |
| Sign-in | Google (Halftime's invite list), WHOOP and Fitbit open in the **system sign-in sheet** (ASWebAuthenticationSession). Google refuses sign-in inside an app's own web view |
| Menus | ⌘N Start studying · ⌘B Take a break · ⌘E End session… · ⌘1 ⌘2 Today, Week · ⌘, Sources & privacy · ⌘R reload · ⌘+ ⌘− ⌘0 text size · ⌃⌘F full screen · Help ▸ What Halftime reads |
| Links | Anything that isn't Halftime opens in your browser |
| Offline | A quiet "Can't reach Halftime" page that reopens by itself when the connection is back (Peesta's) |
| First run | One local screen before `/v2`: the one thing the app reads, and that it asks for no permissions. Then Sign in with Google |

## Decisions

| Question | Decision | Why |
|---|---|---|
| Where the screens are drawn | In `/v2` (web), unchanged except for a small `mac-app` mode | There's one source of truth for sessions, the formula and consent. A native copy would drift |
| How `/v2` knows it's in the app | A bridge injected before the first paint (WKUserScript, main frame only): `window.halftimeMac = Object.freeze({ version, build, run })`, the message handler `window.webkit.messageHandlers.halftime`, `html.mac-app`, and the user-agent suffix `HalftimeMac/<version>`. `/v2` treats itself as "in the app" only when `window.halftimeMac` and the handler both exist. `?mac=1` fakes it on 127.0.0.1 only, for layout tests | The user agent alone is easy to copy, so the injected bridge is the real signal. This isn't a security boundary: Google sign-in and the invite list are |
| Browsers | `const BROWSER = true` in `v2.js`, the same pattern as `PHONE = false`. While it's true, `/v2` still works in a browser so the team isn't locked out before the app ships. After the app ships (Heramb's call) it flips to `false`, and a browser sees one screen: "Halftime runs in the Mac app. Ask the team for it." | One switch, no lock-out during the build |
| Reading idle time | `CGEventSource.secondsSinceLastEventType(.combinedSessionState, .anyInputEvent)`: one number. It's checked every 30 s while a session runs (10 s tolerance), and every 10 s while you're away | It needs no Accessibility, Input Monitoring or Screen Recording permission, and it can't see which key or which app |
| Screen lock and sleep | `com.apple.screenIsLocked` / `screenIsUnlocked` (distributed notifications), and NSWorkspace screensDidSleep / willSleep / didWake / sessionDidResignActive | These are events with no content. Unlock gives an exact return time |
| Who owns the session | `/v2`. The app only reports away periods and runs the commands `/v2` already has (start, break, end, take, keep) | The page keeps one code path for everything a session can do |
| Who owns the clock while the window is hidden | The app. `/v2` tells it when the next suggestion is due (`cueAt`; break-v0's `fireMin` makes this computable). The app fires the notification at that time and asks `/v2` for a new `cueAt` after any away period | WebKit throttles timers in hidden windows. Web Push doesn't exist in WKWebView |
| Sign-in | From day one, only through the system sheet (there's no browser route left): system sheet → `halftime://done?code=…` → the app opens `/api/native?op=finish&code=…&v=…` in its window, which sets the normal sealed cookie in the app's own cookie store | The sheet uses Safari's cookies, not the app's. The code is useless without the app's one-time secret (see below) |
| Google / WHOOP settings | No changes. The sheet runs the existing web flow with the same redirect URIs (`/api/fitbit-callback`, `/api/whoop-callback`) | No console edits. The Testing-mode test-user list stays the invite list |
| Signing | Ad-hoc (`codesign --sign -`), built on each Mac with `./build.sh` | Team pilot. A build made on your own Mac carries no quarantine flag, so Gatekeeper doesn't block it |

## How away works (the rule)

- Active minutes and away breaks **always** come from the app (the Mac's idle time and screen lock). There's no
  "no Mac app" fallback in the formula. `/v2`'s own out-of-view tracking is off (`PHONE = false`).
- **Under 5 minutes without input** still counts as studying (reading, thinking, writing on paper).
- **5 minutes or more without input** counts as a break, back-dated to the last input. The study clock doesn't count
  those minutes, and break-v0's D (study minutes since the last break) starts again from when you come back. This is
  the same as a break you started yourself.
- **A locked screen, or the Mac asleep (lid closed)**, for 5 minutes or more is a break, counted from the moment it
  locked or slept. Shorter than that still counts as studying, the same as a short pause at the keyboard (decided with
  break-v1, 2026-12-01: "a pause under 5 min still counts").
- With break-v1, a break doesn't always start the clock from zero: `afterBreak` winds the active minutes back by the
  break's length (15 minutes or more is a full reset). Away breaks go through the same code as any other break.
- When you come back, `/v2` says so once, in plain words: "Welcome back. You were away 12 min (screen locked), so
  Halftime counted it as a break." The session's line shows the away stretch in mint, like a break.
- During a break you started yourself, nothing more happens: away time inside a break is just the break.
- A "Consider a break?" that comes due while you're away isn't shown, because you're already on one.

## The bridge (app ⇄ `/v2`)

Page → app (`window.webkit.messageHandlers.halftime.postMessage`), sent on change only, never every second:
- `session` `{ state: "none"|"live"|"card"|"break", startAt, studyMin, at, plan, B, T, cueAt, breakEndAt, card }`:
  this drives the menu bar and the notification timer. The app works out the live clock from `studyMin` + `at`.
- `notify` `{ kind: "consider"|"break-over", title, body }`: the page writes the words, so they match the card.
- `signin-done`, `route` (the page is ready for commands), `drag` (window drag from the title strip).
- `appearance` `{ to: "light"|"dark" }`: the light/dark button in the title strip (2026-12-08, see "Appearance").

App → page (`window.halftimeMac.run(cmd, arg)`, added to `v2.js`):
- `away` `{ from, to, why: "idle"|"lock"|"sleep" }` (the page decides whether it's a break, using the rule above, and
  stores it in the session's `away` list), `back`, `start`, `take`, `keep`, `break` (5|15), `end`, `go` ("today"|"week"),
  `settings`.
- Messages are accepted only from the main frame of halftime-study.vercel.app (or the local test server).

## Appearance (2026-12-08, Heramb; ADR-009)

The app follows the Mac's light or dark mode until the person picks one. Dark is "Lamp off" (`design/mockups/mac-dark-mode/`, direction A).
- **Where it's set:** `Config.look` is `system|light|dark`, saved in UserDefaults `Appearance`.
  `MainWindowController.setLook` sets `window.appearance` (`nil` / `.aqua` / `.darkAqua`). The window's paper is a
  dynamic colour, so it follows with no flash.
- **How the page follows:** WebKit passes the window's appearance to the page as `prefers-color-scheme`. The bridge
  script copies it into `html[data-theme]` before the first paint and on every change. `/v2`'s dark colours key on
  `html.mac-app[data-theme="dark"]`. The first-run and offline pages use the media query directly.
- **Ways to switch:**
  - The button at the right of the title strip (`#look` in `site/v2.html`) posts `appearance`. The page can only ask
    for light or dark.
  - View ▸ Appearance ▸ Match Mac / Light / Dark.
- **Older apps:** they don't set `halftimeMac.appearance`, so the button hides and they stay light.
- **The menu-bar mark:** the full-colour logo has a light rim, so it holds on a dark menu bar.

## `/v2` changes (agree each one with Heramb before touching `site/`; another session is editing it too)

0. `BROWSER` switch in `v2.js` and the "Halftime runs in the Mac app" screen (a `laptoponly`-style view). `true`
   until the app ships.
1. The bridge lives in `v2.js` (a `Mac` section, not a separate `mac.js`: it needs the session's state): it checks for
   the bridge, registers with `window.halftimeMac.on`, and posts `session` when the session changes (and once a study
   minute while one runs). break-v1 runs new sessions when `HalftimeBreak.v1` is there (`fx()`), with today's active
   minutes from the app.
2. `v2.js`: an `away` handler that subtracts away minutes from the study clock and turns a stretch of 5+ minutes into
   a break with `from: "away"`. A "Welcome back" toast. `deliveryLine()` says "Halftime for Mac shows it as a
   notification". In the app, the Push setup is skipped.
3. `v2.html`: `html.mac-app` CSS. The tabs move into the 52 px title strip, the window-drag area, paper behind the
   traffic lights.
4. Consent and Sources & privacy: one added line, only in the app: "On this Mac: how long since you last used the
   keyboard or trackpad, and when the screen locks. Never which app, website or key." *(This changes what's collected,
   so it's a team decision.)*
5. `site/api/native.js` (new), native sign-in:
   - `GET ?op=start&kind=login|whoop|fitbit&vh=<sha256(secret)>[&t=<ticket>]`: puts `{ s, kind, native, vh }` in the
     existing state cookie and redirects to Google or WHOOP, as `/api/me?op=start` and the tracker starts do now.
   - `POST ?op=ticket` (called from inside the app's window, signed in): a sealed 2-minute ticket naming the signed-in
     person, bound to `vh`. The sheet has Safari's cookies, not the app's, and only a signed-in tester may connect a
     tracker.
   - The callbacks (`_fitbit-callback.js`, `_whoop-callback.js`, served by `fitbit.js` and `whoop.js`): when the state says `native`, they don't set cookies.
     They redirect to `halftime://done?kind=…&code=<sealed {cookie payload, vh, exp: 2 min}>` (or `&result=denied`,
     `not_invited` and so on).
   - `GET ?op=finish&code=…&v=<secret>`: unseals the code, checks `sha256(v) == vh` and the expiry, sets the same
     sealed cookie the web flow sets, and redirects to `/v2?signin=ok` (or `?whoop=connected`, `?fitbit=connected`).
   - Nothing is stored on the server. The code is sealed (AES-256-GCM, the existing `FITBIT_COOKIE_KEY`), lasts 2
     minutes, and only works with the secret that never leaves the app. *Without a database it can't be made
     strictly single-use. The secret binding and the 2-minute expiry are the protection.*
   - The app intercepts `/api/me?op=start`, `/api/whoop?op=start` and `/api/fitbit?op=start` in its window and opens
     the sheet instead. The callbacks' web branch stays only while `BROWSER` is true (the team's pre-ship access);
     taking it out is a later clean-up.

## Privacy

- The app reads **two things**: how many seconds since the last input (a number), and lock, sleep and wake events.
  It reads them only while a session is running. It reads no key, app, window title, URL, screen or microphone, and it
  asks for no macOS permission except notifications (asked at the first session, when it's useful).
- `/v2`'s phone parts are off (`PHONE = false` in `v2.js`, Heramb, 2026-12-01): no phone use, no out-of-view tracking
  from the browser, no "phone pull" question. Away periods come **only** from this app's idle time and screen lock.
- What leaves the Mac: only when you've agreed to share, and only once the team OKs the consent line for idle and
  lock, the number of times away and the minutes away per session (`away_n`, `away_min`), plus `src: "mac"`. Until
  then away periods only change the study clock on this Mac and aren't sent. No timestamps of individual inputs.
- WHOOP and Fitbit tokens stay in the person's sealed HttpOnly cookie, now in the app's own cookie store. The app never
  sees them.
- The repo is public, so it holds no secrets or emails. The app has no secrets in it: everything secret lives in Vercel.

## Build and install

```bash
cd mac && ./build.sh          # builds dist/Halftime.app, signs it ad hoc, installs to /Applications, opens it
```

It's a SwiftPM executable (`Package.swift`, macOS 13+). `tools/icon.swift` draws the icon (the pill with a mint dot on
paper). The bundle ID is `study.halftime.mac`. Each teammate needs the Xcode Command Line Tools
(`xcode-select --install`) and runs `./build.sh` on their own Mac. Fallback: a zipped app plus System Settings →
Privacy & Security → Open Anyway. The screens come from the website, so a web deploy updates the app by itself. Only
the Mac parts need a rebuild.

Before the pilot: add Alexa's and Yulee's Google accounts as test users in the `halftime-study` project (Heramb, in
Google Cloud). Sessions live in the app's own storage. Sessions made in a browser before the app ships are test-only
and don't carry over.

Point a build at a local copy: `defaults write study.halftime.mac BaseURL http://127.0.0.1:3007`. Back to the live
site: `defaults delete study.halftime.mac BaseURL`. Web Inspector: `defaults write study.halftime.mac WebInspector -bool YES`.

## Files (`mac/`)

Reused from Peesta, with the names and paths changed: `main.swift`, `Config.swift`, `MainWindow.swift` (window,
navigation, offline page, system-sheet sign-in, downloads, zoom), `build.sh`, `test.sh`, `tools/icon.swift`,
`SelfTest.swift` (structure).
New: `Away.swift` (idle polling, lock and sleep events, an `IdleSource` protocol so the self-test can fake input).
The menu bar, notifications (Start break / Not now) and menus are in `AppDelegate.swift`, and the first-run page is in
`MainWindow.swift` (local first-run page). Peesta's Find bar, ⌥Space panel and hot key aren't needed.

## Test

```bash
cd site && vercel dev --listen 127.0.0.1:3007     # or any static server plus the API routes
cd mac && ./test.sh
```

`test.sh` builds the app and runs it with `--selftest` against the local copy, using `?speed=60`, a fake idle source
and no Google sign-in (QA mode skips the invite gate only on 127.0.0.1). It checks:
- the window opens in paper colour, traffic lights sit in the title strip, Today · Week switch, every menu command and key;
- start a session → the menu bar shows `0:00` and counts, and `session` messages arrive;
- 4 fake idle minutes → still studying. 6 fake idle minutes → one break `from: "away"`, the study clock is 6 minutes
  shorter, D restarts, and "Welcome back" appears;
- a simulated lock of 1 minute → minutes off, no break. Of 7 minutes → a break;
- `cueAt` reached with the window hidden → one notification request (checked through a test hook, not on screen).
  Start break from it → `/v2` is on a break. Due while away → no notification;
- the bridge: `window.halftimeMac` and the handler exist in the app's window and nowhere else; with `BROWSER` false,
  a plain browser gets the "runs in the Mac app" screen, and the app doesn't;
- link routing: `/api/me?op=start` and the tracker starts open the sheet route, other sites go to the browser;
- snapshots of every state at 600×860 and 1024×768 in `.build/selftest/`, then idle CPU and memory with no session
  running and with one running.
Server: `node tools/qa/native-auth-test.mjs` covers seal and unseal, wrong secret, expiry, tampered code, a ticket for a
signed-out person, and the callbacks' native and web branches. `tools/qa/break-test.mjs` gains the away rule (back-dating,
the 5-minute line, lock under and over 5 minutes, D restart).
Not covered automatically: a real Google, WHOOP or Fitbit sign-in in the sheet (Heramb does it once by hand), and
real-world idle on each teammate's Mac.

## Power rules (from Peesta)

- No session running means no timers: no idle polling and no menu-bar clock updates.
- While a session runs: one 30 s idle check (10 s tolerance), one menu-bar update a minute aligned to the minute, and
  one timer for `cueAt`. While away: a 10 s check until input comes back (unlock ends it at once).
- Animations come from `/v2`'s rules: transform and opacity, under 300 ms, none at rest.

## Order (each step: build, test, then commit only when Heramb asks)

1. **Plan + mockups** (this file, `design/mockups/mac-app/`). Mockups approved by Heramb (2026-12-01).
1b. **Break formula update (another session, with Heramb):** combines WHOOP/Fitbit data with the app's laptop data
   (active minutes, away breaks). **The app build waits for it and for Heramb's go-ahead.** The bridge's `session` and
   `away` messages carry whatever the new formula needs from the laptop; the app itself computes nothing.
2. **Server:** `api/native.js` + the callbacks' native branch + `native-auth-test.mjs`.
3. **Web:** the bridge and the away rule in `v2.js`, break-v1 wiring, `mac-app` CSS, the consent line.
4. **Native app:** window, menus, bridge, sign-in sheet, offline page, first run.
5. **Native extras:** away detection, menu-bar item, notifications.
6. **Test:** `test.sh` self-test, the server tests, `/v2` in a browser with `BROWSER` true and false (device-walk at
   laptop sizes), idle cost.
7. **Ship (needs Heramb's OK):** deploy `site/` to Vercel, `./build.sh` on Heramb's Mac, first real sign-in, then the
   other three Macs. Then, on Heramb's word, flip `BROWSER` to `false` and deploy. Target: working before the Dec 4 integration checkpoint, shown at the Dec 11 demo.

## Open questions for Heramb (and the team)

1. ~~Lock under 5 minutes~~: decided, it still counts as studying (break-v1, 2026-12-01).
2. The consent line for idle and lock is in (shown only in the app, in consent and Sources & privacy). The team should
   still OK the wording, since it changes what's collected. What's sent is unchanged in shape: an away break is a
   break (`study_break` "away" with its length and why), not a list of inputs.
3. When to flip `BROWSER` to `false`: after the first teammate besides Heramb has the app working? (Heramb's call.)

## Status (2026-12-01)

Built in this order, each tested before the next:
- **Server:** `site/api/native.js` + `_native.js`, and the native branch in `_fitbit-callback.js` and `_whoop-callback.js`.
  `node tools/qa/native-auth-test.mjs`: 26/26 (start, ticket, the three callbacks, finish with the wrong secret, a
  tampered or expired code, and the unchanged web branch).
- **Web:** `site/assets/v2.js` (`MAC`, `BROWSER = true`, the away rule, break-v1 wiring and its See why rows, the Mac
  bridge, "Halftime runs in the Mac app" screen) and `site/v2.html` (`html.mac-app` styles). The existing QA tests
  still pass (break, link, study-rule, night). In a plain browser, `/v2` is unchanged and has no console errors.
- **App:** `mac/` (SwiftPM, macOS 13+): `MainWindow.swift`, `AppDelegate.swift`, `Away.swift`, `SelfTest.swift`,
  `build.sh`, `test.sh`, `tools/icon.swift`. `./test.sh`: 42/42 against a local copy of the site with test-only keys.
  Launch to ready about 1 s; with no session, 0.00 % CPU and about 95 MB (app + page).
- **Not done:** deploy `site/` (the app needs `/api/native` live), install on Heramb's Mac, a real Google / WHOOP /
  Fitbit sign-in in the sheet, a day of real idle and lock use, and the other three Macs. `BROWSER` stays `true`.
