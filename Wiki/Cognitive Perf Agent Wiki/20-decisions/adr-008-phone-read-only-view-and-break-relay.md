---
title: "ADR-008 — The phone: a read-only view of your Mac's sessions, and your Mac's breaks on your phone"
category: 20-decisions
tags: [decision, privacy, phone, notifications]
status: proposed
decided_on: 2026-12-08
deciders: [Heramb Chaudhari]
sources: ["site/api/_mine.js", "site/api/me.js", "site/api/push.js", "site/assets/v2.js", "tools/site/supabase.sql", "ICP testing/ICP testing 2 - 2026-12-08 build b5bf007 - new insights, sign-up, Settings, Board, Done/REPORT.md"]
summary: "On an iPhone, /v2 signs in with Google and shows what the Mac already shared (no new data), and can get the Mac session's break notifications. Scope by Heramb; team to confirm."
base_confidence: 0.6
lifecycle: draft
lifecycle_changed: 2026-12-08
tier: supporting
created: 2026-12-08T23:59:00Z
updated: 2026-12-09T04:00:00Z
---

# ADR-008 — The phone: a read-only view of your Mac's sessions, and your Mac's breaks on your phone

**Decided by:** Heramb (scope, 2026-12-08) · **Team:** to confirm. Changes what users see and adds one data link (below), so it is a team decision under `CLAUDE.md`.

## Context

Since 2026-12-01 Halftime runs in the Mac app; on a phone `/v2` said "Halftime runs on a laptop for now" and had no sign-in. Users are students and athletes on iPhones. In ICP round 2 (finding #10), Ethan asked for one account across phone and laptop, and for a phone view of what the laptop recorded. The options put to Heramb were: (a) a read-only phone view after Google sign-in, (b) the phone as the break notifier during a Mac session, (c) typing last night's sleep on the phone. Heramb picked **(a) and (b)**.

## Options considered

| Option | For | Against |
|---|---|---|
| Phone reads back what the Mac already sends (chosen) | Nothing new is collected; consent v6 already covers it; works today for people who share | Shows no plan text, app names, break-by-break detail or tracker nights (they stay on the Mac); nothing for people who don't share |
| Mac uploads a fuller copy (log, nights) for the phone | The phone would match the Mac exactly | New health data (tracker nights) on the server; breaks "Kept only on this Mac"; needs a new consent version |
| Phone connects its own tracker | Nights on the phone | Scope creep before Dec 11; two connections to one tracker |

## Decision

1. **Read-only phone view.** On a phone, `/v2` asks for Google sign-in, then shows Today (studied today, sessions, patterns), Week, each day and each session, the Board and Settings, from `GET /api/me?op=sessions`. The server rebuilds your finished sessions from your own `study_start`, `study_end`, `study_checkin`, `study_feedback` and `study_extend` events of the last 35 days (`halftime_my_events`, test-speed rows left out). It reads only the signed-in person's coded id and needs the server key. The phone runs no sessions, edits no nights, and says what stays on the Mac. The sample (`?demo=week`) on a phone shows the same view, stripped to what a phone would get.
2. **Your Mac's breaks on your phone (the relay).** On the phone, "Get your Mac's breaks on this phone" (Home Screen app, notifications allowed, consent on that phone) links the phone's push address to the person's coded id (`halftime_push_link`). A session on the Mac or a laptop browser then queues the same fixed-template notifications (`suggest_*`, `break_over`, `pomo_*`) for those phones (`halftime_push_relay`), worded "Your Mac session, 40 min in. The reasons are on your Mac." They never carry a reading. The phone's copy still goes out when the Mac shows the card itself (it is for when you've stepped away). It is cancelled when you answer on the Mac or the session ends.
3. **The one new data link:** a push address can now carry the person's coded id (never a name or email), only after that person turns the relay on, on that phone. It is undone by "Turn off", by sign-out on the phone, and by "Delete my data", which now also removes every linked phone.

## Consequences

- The phone needs no new consent version. The consent screen on a phone adds "On this phone" and says the push address carries the coded number. **The team should decide whether this needs consent v7.**
- **Before deploy (done 2026-12-09):** run the `2026-12-08 · phone` section of `tools/site/supabase.sql` in Supabase. Until then the phone says it couldn't reach the server, and the relay links nothing.
- People who use the Mac without sharing see "Nothing from your Mac yet" on the phone. That is honest, but it may confuse; the copy says sharing must be on.
- Not checked: a real iPhone, a real push through Apple, and the live database (the SQL was run against a throwaway local Postgres with synthetic rows).

## Testing (2026-12-08/09, branch `phone-viewer`)

Against a local server, a throwaway Postgres and a synthetic test account; no real participant data.

- **Sizes** (commit f18dc91): every iPhone from SE to Pro Max, the iPhone Duo closed, open and held either way, and Android at 360, 384 and 412 px. On wide phones (700 px and up) Today shows two columns; held sideways, the tab bar is slimmer. Shots with `node tools/qa/device-walk.mjs` (new presets `iphone-*`, `duo-*`, `android-*`).
- **Every button:** about 440 automated taps across iPhone 16, Android 360 and the Duo (open and closed), signed in, signed out and in the sample. Two broken buttons found and fixed (commit 6d1363f):
  - In Safari, before Halftime is on the Home Screen, Settings' "Your Mac's breaks on this phone" went through consent and ended in "Notifications weren't turned on". It now opens Today with the Home Screen steps showing. Blocked or switched-off notifications show their reason.
  - In the sample, the same row did nothing. It is now plain information.
- **The relay on the server** (decision 2 and 3): turning it on links the phone; a Mac break is queued for the phone; answering on the Mac cancels the phone's copy; Turn off unlinks the phone and later breaks stop coming; Delete my data from the Mac removes the phone's link and queue; a link is refused when signed out or without Halftime's own header.
- **In the Simulator (iPhone Duo, Safari):** sign-in, Today, Check again, Show me how / Hide the steps, Settings, and the fixed row.
- **Deployed** to https://halftime-study.vercel.app on 2026-12-09 from `phone-viewer` (commit e39961b), at Heramb's request, before the team's confirmation and before the Supabase SQL section. The live site had matched `main`, so only the phone work changed. Checked live: `/v2` at phone and laptop sizes, no console errors; the laptop view unchanged; the phone APIs refuse when signed out.
- **Supabase:** the `2026-12-08 · phone` section ran on the live project on 2026-12-09, at Heramb's request, as migration `halftime_2026_12_08_phone`. Checked first: every helper, table and column it uses existed, and the live `halftime_forget` and `halftime_push_take` differed from the new versions only by the phone additions. Checked after: the five functions and three columns exist; without the server key they answer `key`; the `authenticated` role can't call them; no phone linked yet.
- **Not checked:** adding to the Home Screen and allowing notifications in the Simulator (Safari's share menu kept missing taps), "Send a test", a notification arriving through Apple, sign-out in a browser (it runs the same unlink as Turn off), a real iPhone, and the live database.

## Related

- [[20-decisions/adr-004-accounts-in-supabase|ADR-004 — Accounts in Supabase]] · [[20-decisions/adr-006-require-tracker-and-notifications|ADR-006 — Require a tracker and notifications]] · [[24-synthesis/open-decisions|Open decisions]]
