---
title: "ICP_6 — Ethan Park"
category: 03-users
tags: [users, students, evaluation]
sources: [".claude/agents/icp-6.md"]
summary: "Synthetic tester ICP_6 (Ethan Park) — profile, review ledger and open asks. Fiction: a rehearsal, never evidence."
base_confidence: 0.3
lifecycle: draft
lifecycle_changed: 2026-11-14
tier: supporting
created: 2026-11-14T21:30:00Z
updated: 2026-12-07T00:30:00Z
---

# ICP_6 — Ethan Park (he/him)

> [!warning] Synthetic persona
> Fiction written to rehearse reviews before real users see the product. Nothing here is user research, and no quote from it goes into the proposal, the writeup or the demo as a real person's words.

**Profile:** 24, MS in Data Science at Columbia; club rower, 6 am practice six days a week; WHOOP 4.0 member; Notion, Google Calendar, Todoist and Forest.

**Pushes on:** what Halftime tells him that WHOOP doesn't; fit with a training + coursework day; laptop-first studying; clutter.

**Devices in a test:** iphone 390×844 and laptop 1440×900

## Reviews
| Date | What | Verdict | Scores | Overall | P's | One fix |
|---|---|---|---|---|---|---|
| 2026-11-15 | ICP testing 1 (build 9b4zaiimv): full journey, 2 days, iPhone + laptop | I'D QUIT | Clarity 6 · Trust 5 · Timing 4 · Useful 3 · Control 6 · Feel 6 · Come back 2 | 4 | week 0.15 · recommend 0.15 · consent 0.55 | stop-for-tonight call from tomorrow's first calendar event |
| 2026-11-15 | [[25-journal/2026-11-15-icp-three-problems]] Three-problem reframe: free wearable view + device-use tracking + sleep-to-device link (concept, no screens) | MEH | 6 · 5 · n/a · 4 · 5 · n/a · 3 | 5 (+1) | 0.25 · 0.15 · 0.45 | Put morning training into the sleep→focus link, with n shown |
| 2026-12-07 | Mac app, 4 simulated days as a new user (sign-up → 50/10 + distractions → deadline night → delete); repo 7aee38b, test copy | MEH | Clarity 6 · Trust 4 · Timing 5 · Useful 4 · Control 7 · Feel 6 · Come back 3 | 5 (0) | week 0.25 · recommend 0.10 · consent 0.70 | one "usual sleep" number everywhere + calendar-aware stop |

## Open asks
1. A stop-for-tonight call from tomorrow's first calendar event ("Practice at 6:00. Stop by 10:45 for 7 h").
2. Use the morning workout in afternoon suggestions, and name it in See why.
3. One account across phone and laptop; the phone shows last night and tonight's plan.
4. WHOOP sync without unpairing my phone.
5. Don't call short sleep "your usual"; show the talk-to-someone path on real data.
6. Fix "WHOOP 5.0" for a 4.0 (setup).
7. "Share with the team" off until I consent.

Marked at the three-problem reframe review (2026-11-15). ✅ fixed · ◐ partly fixed · ⬜ not fixed · ❔ can't tell · 🆕 new.

- ⬜ not fixed: stop-for-tonight from tomorrow's calendar; WHOOP sync without unpairing my phone
- ⬜ worse: morning workout missing from suggestions; 'share with the team' risk (team comparison + Screen Time)
- ❔ can't tell: one account across phone and laptop; short sleep as 'your usual'; WHOOP 5.0 label
- 🆕 new: a 50/10 timer or opt out of 25/5; CSV export of my data

Marked at the Mac 4-day test (2026-12-07, simulated; report: Claude artifact "Ethan's Halftime days", frames in .icp-tests/2026-12-07-mac-days-ethan/).

- ✅ fixed: WHOOP sync without unpairing the phone; "WHOOP 5.0" label; sharing off until consent (but a public username is still forced)
- ◐ partly: stop for tonight (button + 11:33 pm card, no calendar or bedtime, only after Extend); 50/10 timer (exists; wall-clock cycle)
- ⬜ not fixed: morning workout; one account across phone and laptop; CSV export
- ⬜ worse: short sleep called "usual" (7 h floor vs his own usual on the same screen)
- 🆕 new: notify at the planned end with the window hidden; plan % that ignores extensions and interruptions; no forced username or locked tabs for non-sharers; a download link instead of curl | bash

Fixes after the Mac 4-day test (2026-12-06, Heramb, in code; not yet re-tested by Ethan): one "usual sleep" (his own) with "under 7 h" where the floor applies; a notice at the planned end; plan % against the starting plan, shown only with 3+ days a side; username, Community and Board only for sharers; Delete signs out; an install link on the landing page (still `curl | bash`). Third batch (2026-12-07, Heramb, in code; not re-tested): an overrun break counts as break; one "studied today"; the meter says what a break can't lower; why the threshold moved; a late-night "Time to stop for tonight?" with a bedtime from his own wake time and usual sleep (no calendar yet); a short-night + tired hint at setup; "you took X of Y" under How sure; What's collected returns to Settings; "Pick for me (random)"; the Mac guide matches the app. Open for the team: the 50/10 timer on study minutes (L6/L7), the morning workout from WHOOP (new data), dropping mouse paths and a retention date, a signed download.

## Related
- [[03-users/personas/icp-personas|The ICP panel]] · `ICP testing/` (round reports)
