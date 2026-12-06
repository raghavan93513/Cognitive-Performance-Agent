# Halftime for Mac

**New here? Read [GUIDE.md](GUIDE.md): ask to join, install, sign in, connect WHOOP or Fitbit, and use it, in 5 minutes.**

Halftime is the Mac app (team decision, 2026-12-01). It's a native window around halftime-study.vercel.app/v2 that adds
what a web page can't do: it notices when you step away from the Mac, so the study clock counts **active study
minutes**, and five minutes away counts as a break. It's built and signed on each Mac, with no App Store and no Apple
account, the same way as Peesta for Mac. Plan and decisions: [PLAN.md](PLAN.md).

## Install

One line in Terminal (no Xcode, no git, about 10 seconds):

```bash
curl -fsSL https://halftime-study.vercel.app/mac/install.sh | bash
```

It downloads `Halftime.zip` (built for Apple silicon and Intel) from the Halftime site, puts the app in Applications and
opens it. The installer is [site/mac/install.sh](../site/mac/install.sh), short enough to read first. It counts each run (a random id, macOS version, chip, new or update, and the failed step if any) as a `mac_install` event, shown in /admin → Requests & installs; `HALFTIME_NO_COUNT=1` skips it and `HALFTIME_TEST=1` marks it a test.

**For developers:** `./build.sh` builds from source on this Mac, signs it ad hoc, installs it and opens it (needs the
Xcode Command Line Tools). After changing the Mac app (`mac/Sources`), run `./release.sh` to refresh
`site/mac/Halftime.zip` and `site/mac/version.json` (its build and checksum; commit both together), then deploy `site/`. Settings → Check for updates in the app compares its build with `version.json` and, if the site has a newer one, downloads the zip, checks the checksum, bundle id, build and signature, swaps itself and reopens (`Sources/Halftime/Updater.swift`). The screens come from the website, so a web deploy updates every installed
app by itself; only Mac-side changes need a new download.

## What it reads from the Mac

Only these, and only while a session is running:
- how many seconds since the last keyboard, mouse or trackpad input (one number: never which key);
- when the screen locks or the Mac sleeps;
- if you pick distraction apps (Settings, or the first-run step; all off by default): whether one of them is the app in
  front (`NSWorkspace.frontmostApplication`, `Distraction.swift`). App names and per-app minutes stay on this Mac; /v2
  sends only a session's total minutes. Apps, not websites.
- Laptop minutes (`Laptop.swift`) is a separate team test, off unless turned on.

It asks for no Accessibility, Input Monitoring or Screen Recording permission, only for notifications (at the first
session).

## What the app adds

| | |
|---|---|
| Window | `/v2` on paper, about 600 × 860, with Today · Week in the title strip. It remembers its size and place |
| Away | 5+ minutes without input, or a locked or sleeping Mac for 5+ minutes, is a break: it comes off the study clock, and break-v1 winds the clock back by its length. "Welcome back" says what happened |
| Menu bar | The pill mark and the study clock. The menu shows the break score and when the next suggestion is due, plus Take a Break · End Session. While a suggestion waits, the mark turns into the coloured logo and says "Break?" |
| Notifications | "Consider a break?" with Start break and Not now, and "Break's over". Only when you're not looking at Halftime, and never while you're away |
| Sign-in | Google, WHOOP and Fitbit in the system sign-in sheet, then `/api/native` sets the usual sealed cookie in the app |
| Menus | ⌘N start studying · ⌘B 5-minute break · ⇧⌘B 15-minute break · ⌘E end session · ⌘1 ⌘2 Today, Week · ⌘, Sources & privacy · ⌘R reload · ⌘+ ⌘− ⌘0 text size |
| Offline | "Can't reach Halftime", and it reopens by itself when the connection is back |

## Laptop minutes (team test, off by default)

With `defaults write study.halftime.mac LaptopMinutes -bool YES`, the app also notes, during a session only, which
kind of app is in front: social, video, chat, other, or a browser it can't look inside, by exact bundle id, decided on
the Mac. With Halftime for Chrome (`../chrome/`, protocol in `../chrome/PROTOCOL.md`) it splits browser tabs too, in
whichever Chromium browser the extension runs in. Breaks and time away never count. /v2 gets only counts per kind
(drift reason, end-of-session line, Week comparison) and stores them as test data. App names appear only in the menu
bar menu and are never sent or saved. The team still has to decide on it (ADR, consent v5) before anyone else uses it.
`./laptop-test.sh` checks the app's side against the real relay.

## Test

```bash
./test.sh                                   # the app, end to end, against a local copy of the site
node ../tools/qa/native-auth-test.mjs       # the sign-in server side
```

`test.sh` runs one at a time (a second run waits for the first). It starts `tools/site/serve.mjs` with test-only keys (no real accounts, and never the team's database), signs
in a test person, and runs the real app with `--selftest` at test speed (a study minute per second) with a fake idle
source. It checks the bridge, the window, the menus, a session in the menu bar, stepping away (idle, and a short and a
long lock), the suggestion as a notification with the window hidden, Start break from it, ending the session, and
sign-in routing. Snapshots go to `.build/selftest/`, and then it measures the idle cost.

Point a build at another copy of the site: `defaults write study.halftime.mac BaseURL http://127.0.0.1:3007`. Back to the
real one: `defaults delete study.halftime.mac BaseURL`. Web Inspector: `defaults write study.halftime.mac WebInspector -bool YES`.
