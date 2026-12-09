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
updated: 2026-12-07T07:00:00Z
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
| 2026-12-07 | Mac app re-test, same 4 simulated days on repo 2a3685b (all three fix batches), test copy | MEH | Clarity 7 · Trust 6 · Timing 6 · Useful 5 · Control 8 · Feel 7 · Come back 4 | 6 (+1) | week 0.40 · recommend 0.20 · consent 0.75 | calendar + morning workout in the stop-for-tonight call |
| 2026-12-07 | Mac re-test 2 on repo c8bbebc: sign-up and first run, every reachable button, the same 4 simulated days, test copy | MEH | Clarity 7 · Trust 6 · Timing 6 · Useful 6 · Control 7 · Feel 7 · Come back 4 | 6 (0) | week 0.40 · recommend 0.20 · consent 0.75 | 50/10 gives the full 10 min from the tap and restarts after any break; then the calendar stop |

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

Marked at the Mac re-test (2026-12-07, simulated, repo 2a3685b; report: Claude artifact "Ethan's Halftime days, re-test"). Of 42 findings: 28 ✅ · 11 ◐ · 3 ⬜ (L6, L7, D7: team calls) · 0 worse.

- ◐ partly: stop for tonight (bedtime from his wake time, no calendar; the bedtime can already be past); "sleep debt" given as the reason on an above-usual night; threshold reason hidden when it returns to 0.40
- ⬜ not fixed: morning workout; one account across phone and laptop; CSV export; 50/10 on study minutes
- 🆕 new: the guide promises a "did you finish" check-in question the app never asks (from the W1 rewrite); carry-over says "you marked not finished" when he never could; setup's outside-Halftime stepper still 15 min; two plan totals on one Done screen; "1 times"; after Disconnect Today still offers a break estimate

Fixes after the re-test (2026-12-07, Heramb, in code; not re-tested): all seven new findings (N1–N7), and the partly-fixed L1, L10, L12, L13, U2. Still open for the team: L6/L7, D7, calendar stop, P5 data, signed download.

Marked at Mac re-test 2 (2026-12-07, simulated, repo c8bbebc; report: Claude artifact "Ethan's Halftime days, re-test 2"). Of 20 fixes since re-test 1: 17 ✅ · 3 ◐ (N6, L1, U2). Of 9 older: 4 ◐ · 5 ⬜ · 0 worse.

- ◐ partly: N6 the planned-end card's third reason doesn't match See why's row 3; L1 "usual" still three numbers (Today/Week 6 h 15, Done insight 6 h 17 / 6 h 23 from `L.usual().mid`); U2 the timeline legend still says "Distraction apps"; calendar stop; typed sleep offered without a tracker; focus stretch counts YouTube minutes in "longest"
- ⬜ not fixed: L6/L7 50/10 on the wall clock (team call); D7 morning workout; L2 "try planning closer to the 19 minutes" after a call; P1b two descriptions of Delete my data
- 🆕 new: N8 (major) a late tap on the 50/10 card clips the break to the clock's slot (90 s); N9 (major) no way to study with notifications off while Today says you can (Raghavan's rule, team call); N10 Back from Username, Share, Sleep tracker and Delete lands on Today; N11 Agree and join turns sharing on before a username exists, "left column" in a one-column window; N12 stale "check it off at the end" / "marked finished" copy; N13 the sample week in the Mac app has no exit and says the browser can't notify; N14 "3 days" vs "at least 2" for the comparison; N15 request form preselects "Neither yet", blank email says "doesn't look right"; N16 "Spot on" says breaks will change; N17 small targets (first-run link 16 px, 988/911, source links, length chips, slider); N18 a sweep of nits

Fixes after re-test 2 (2026-12-07, Heramb, in code; not re-tested): N8 the fixed timer's break is the full length from the tap; N10 Back from Username, Share, Sleep tracker and Delete returns to Settings; N11 "Agree and join" asks for the username first and sharing starts only once it's saved ("left column" gone); N12 stale "check it off" / "marked finished" copy removed (also from the Week comparison sentence); N13 the sample week has a "Leave the sample" link and no longer talks about this browser's notifications or a sharing choice; N14 one rule (3 days a side) in How it's worked out; N15 the request form has no preselected tracker and says "Add the Google email" when blank; N16 "Spot on" says the timing stays as it is; N17 44 px slider, length chips, inline 988/911/source links, and a renamed first-run link ("Signed in to Halftime on this Mac before? Continue"); N18 "Hide why", "waiting since", menu bar "Break meter X%", no stray separator, no Start Studying after Delete, one Reconnect button, a minutes field for "My own length" in Settings, the tracker step marks the connected tracker, apps step "Skip"; N6 the planned-end card has no numbered chip for the planned end; L1 the Done insight uses the same own usual night as Today and Week; L2 time away of 15+ min is named instead of "plan closer to X minutes"; U2 timeline legend "Distractions"; P1b one description of Delete my data. Still open: N9 notifications required to start (Raghavan's rule, team call); L6/L7 50/10 restart after any break; D7; calendar stop; P5 data; signed download.

## Related
- [[03-users/personas/icp-personas|The ICP panel]] · `ICP testing/` (round reports)
