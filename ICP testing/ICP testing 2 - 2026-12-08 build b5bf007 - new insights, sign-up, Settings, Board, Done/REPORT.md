# ICP testing 2 · 2026-12-08 · build b5bf007 · new insights, sign-up, Settings, Board, Done

> **Synthetic test, not research.** Two made-up personas (ICP_3 Anika Sharma, ICP_6 Ethan Park) judged real screens of
> the app filled with made-up data. Their answers are hypotheses to check with real classmates, never evidence, and may
> not be quoted as a real person's words. Method: `../FRAMEWORK.md`. How it ran and where every screen came from:
> `SETUP.md`. Their full answers (A1–N8, diary, score line): `REPORT-anika.md`, `REPORT-ethan.md`.

| | |
|---|---|
| Personas | **ICP_3 · Anika Sharma**: 24, international MS CS, Fitbit Charge, iPhone + a **Linux** ThinkPad, reads privacy policies, checks every number. **ICP_6 · Ethan Park**: 24, MS Data Science, club rower (6 am practice ×6/week), WHOOP 4.0, iPhone + MacBook Air in Chrome; tested in round 1 and three Mac runs. |
| Build | Local `main` at `b5bf007` ("Simpler sign-up and a calmer Settings"), never deployed, plus a sibling session's uncommitted three-fix patch to `site/assets/v2.js` (since committed as `885a7bb`). |
| Devices | iPhone 390×844 and laptop 1440×900 (`tools/qa/device-walk.mjs`, Chrome), and the Mac app's own window from its self-test snapshots. |
| Tested | The 2026-12-08 work: sign-in with "Ask to join", the Mac first run and shorter session setup; grouped Settings and its eight sub-pages; Today's "Your sessions", a page per session and per day, "Show all"; the Done screen's full summary; Board ▸ a player's three weeks and 21 days. |
| Captured | 41 phone frames (P01–P41), 37 laptop frames (L01–L37), 21 Mac snapshots (M01–M21, from the self-test: 201 of 201 checks passed), 7 pages read in full (X1–X7). Walks: phone 63 + 13 steps, laptop 63 + 13 steps, **0 console errors**. |
| From stills only | Everything signed-in on the Mac (M01–M21): the running session, the break card, See why, Not now, a break, Done, Mac Settings and the Board player. The browser's sample fortnight **blocks starting a session**, so no session was run in a browser. The phone has **no sign-in** in this build (P01), so neither persona could sign up on a phone. |

## Headlines (unsoftened)

**ICP_6 Ethan: MEH · overall 6/10 (=) · NPS 4 (was 3) · Sean Ellis: not disappointed · P(still using in a week) 0.40 · SUS 65 (was 52.5) · UMUX-Lite 4/7 and 6/7.**
- **What moved him:** for the first time it tells him something WHOOP can't. Week's "After shorter nights … 79% of what
  you planned; after usual nights, about 91%" (L10) puts his nights next to his problem sets. He'd screenshot it.
- **Where he'd quit:** not on a screen. On the first problem-set night it lets him study to 12:40 am with practice at 6,
  because nothing reads tomorrow: "Calendar · coming soon … Not switched on yet: nothing is read" (L32).
- **The risk before that:** "WHOOP for up to 10 members" (L37). If he's number 11, the tracker is "needed to start a
  session" (L25).
- **If you fix only one thing (his, unchanged since round 1):** a **stop-for-tonight** call from tomorrow's first
  calendar event: "Practice at 6:00. Stop by 10:45 for 7 h."

**ICP_3 Anika: MEH on a Mac · I'D QUIT on her Linux ThinkPad · overall 5/10 (=) · NPS 3 · Sean Ellis: not disappointed · P(week) 0.10 (0.35 on a Mac) · SUS 60 · UMUX-Lite 3/7 and 5/7.**
- **What moved her:** the arithmetic now closes. She reproduced the card's threshold (38 ÷ 90 × 0.60 = 0.253 ≥ 0.25, M05),
  Week's 79%/91% (L10), the 7-night average (2,917 ÷ 7 = 6 h 57, L09) and a player's points to the decimal (X7).
- **Where she'd quit:** at X1, "Who can join · Anyone interested, on a Mac". On a Mac, at the install guide's "If Google
  says 'Google hasn't verified this app', click Continue" (X2).
- **What keeps Trust flat:** "Everything that's collected" (X3) isn't everything. The installer's ping and the Mac's
  front-tab address check are only in the install guide (X2); "out of view" is defined nowhere on the laptop.
- **If you fix only one thing (hers):** **one complete data map**: every signal, where it goes, for how long, including
  the URL check, the installer ping, both OpenAI uses of chat, retention and server region.

## Scores (the ICP scale, 1–10), against each persona's last ledger row

| Persona | Clarity | Trust | Timing | Useful | Control | Feel | Come back | Overall |
|---|---|---|---|---|---|---|---|---|
| Ethan (round 2) | 7 (=) | **5 (−1)** | 6 (=) [stills] | 6 (=) | 7 (=) | 7 (=) | 4 (=) | **6 (=)** |
| Anika (round 2) | 8 (=) | 6 (=) | 6 (=) [stills] | 5 (=) | 7 (=) | 7 (=) | **4 (−1)** | **5 (=)** |

| | Ethan | Anika |
|---|---|---|
| P(recommend) | 0.20, to a Mac-only friend with a Fitbit who studies in the afternoons | 0.15, to a Mac labmate who reads See why |
| P(consent) | 0.75: yes to the Mac reads and WHOOP; no to Calendar if classes go on the board | 0.45: no to "Agree and join" because one switch covers mouse paths and IP |
| SUS | 65.0 (round 1: 52.5) | 60.0 |
| What they'd use instead | Forest, the WHOOP app, Google Calendar, Todoist | the Fitbit app and her own "no new bug after 11:30" rule |

**Why Trust didn't rise** even though both checked most numbers and they held: each found headline numbers that
didn't match the app's own screens (Today's "1 h 35 min" sleep debt, Week's "5 days" over 4 rows, 32 vs 35
distraction minutes). For a data person, one number that won't reproduce outweighs ten that do.

## What worked (both, specific)
1. **Week's sleep → plan comparison, with n and a hedge** (L10): "After shorter nights 79% · 3 days; after usual nights
   91% · 5 days … Only 8 nights so far, so this could be chance." Ethan: "the best screen of the round". Anika: "the one
   thing my watch can't do." Both closed the shorter-night average by hand.
2. **The Mac first run** (M21): three reads, each with its limit ("A number of seconds. Not which keys"), and "macOS won't
   ask for Accessibility or Screen Recording." Anika: "exactly what I asked for in November."
3. **See why shows its maths** (M15): "30 ÷ 90 = D* 0.333 × 0.60 = 0.200". Both love it; both say it belongs one tap down.
4. **Done's receipts** (M07): "No session data was sent: you're not sharing", and walking away counted as a break with
   no tap ("Away from the Mac, 11 min … Counted as a break"). Ethan: "the Mac doing Forest's job".
5. **Day and session pages** (L07–L08, L14–L17): numbers that close (48 + 10 = 58 min = 2:46 → 3:44), "usually"
   comparisons, and "A pattern to notice, not a cause."
6. **Talk to someone** (L36): Columbia CPS, Lerner, 988, 911, and "Halftime never contacts anyone for you." Anika checked
   the CPS number against Columbia's own page.
7. **Round 1 fixes held** (Ethan): WHOOP through the account, not Bluetooth (L37); "WHOOP 4.0" not 5.0; sharing off until
   consent (L25, M08's dated "consent version 6"); a time-of-day pattern on Today (P03); Extend doesn't count against the
   plan (L10); one "usual" (7 h 02) on every screen; the Demo tab, Home Screen banner and placeholder question gone.

## Cross-persona summary
- **They agree on the strengths.** The bridge between body and study exists now (Week, the day page), the maths is shown
  and mostly closes, and the privacy copy on the Mac is the best in the product. Neither scored lower on Clarity, Control
  or Feel, and Ethan's SUS rose 12.5 points.
- **They agree on the weaknesses.** Three numbers don't reproduce from the screens. The phone runs nothing yet its copy
  says "on this phone" (P03, P12). The mission says "only sleep changes the break timing" while the card lists tiredness,
  hours awake and HRV. The Board is noise for anyone not sharing, and "classes on the leaderboard" (L32) is a no from both.
- **They differ on the blocker.** Ethan's is **what it doesn't read**: tomorrow's calendar and this morning's training.
  Anika's is **getting in at all**: Mac-only, `curl | bash`, an unverified Google screen, and a data map split across three
  pages. Neither blocker is a bug; both are team calls.
- **Who it's for, in both views, as it stands:** a Mac user who already wears a sleep tracker, studies in 45–60 minute
  afternoon blocks, has no timer habit and likes seeing the numbers. Not Linux or Windows users, not someone who debugs in
  3-hour stretches, and (Ethan) probably not an athlete: the sample rower "dawn_oars" reads as someone who "studies less"
  because practice and nights aren't on her rows (L23, X7).

## Findings, ranked by impact, with what kind of fix each is
Checked against the code by the session that ran the round. **Bug** = wrong or contradictory, fix in place.
**Copy** = the number or rule is right but the words mislead. **Design** = Heramb's lane. **Team** = changes what's
collected, scope or claims.

| # | Finding (screens) | Who | Kind | Checked |
|---|---|---|---|---|
| 1 | **No stop-for-tonight from tomorrow.** Calendar is "coming soon … nothing is read" (L32); the guide works out bedtime from wake time only (X2). The app does offer "Stop for tonight" on a tired evening after 11 pm, but no frame showed it, and it doesn't know about a 6 am practice. | Ethan (#1 for the 3rd time), Anika (her "stop after 11 pm" ask) | Team (a calendar read) | ✓ `v2.js:1099` shows "Stop for tonight" only when tired and 23:00–05:00 |
| 2 | **The data map is split across three pages, each missing something.** "Everything that's collected" (X3) says "Never collected: … browsing history" and omits (a) the Mac asking Chrome "for the front tab's address every few seconds" when a website is picked and (b) "The installer tells the team it ran: your macOS version, Apple or Intel chip" (both only in X2). "Out of view" is explained only in the phone copy. Retention: "How long the team keeps data isn't set yet" (L26). No server region. Consent v6 still describes the community chat's two OpenAI calls, though Community left the tab bar on 2026-12-07. | Anika (#1), Ethan (I4) | Team (copy and claims; retention is open) | ✓ X2/X3 text; `v2.js:1354` (`PHONE ?`); `v2.js:85`, `v2.js:305` |
| 3 | **"Sleep debt: about 1 h 35 min of shortfall across the last 3 nights"** (L03/P02) can't be rebuilt from Week's nights (6 h 07, 5 h 38, 7 h 36 vs 7 h 02 → 2 h 19 short). Both tried. The number is right for the model: last night's 55 min **plus 45%** of the earlier nights' 84 min = 93 → "1 h 35". The words say it's a plain sum. | Both | **Copy** ("1 h 35 min, counting last night in full and earlier nights at about half"), or make it tappable with the three nights | ✓ `break.js:175-179` (`PRIOR_W = 0.45`) |
| 4 | **Week shows 7 rows but averages 8 days.** "After usual nights 91% · 5 days" sits over four usual rows; the fifth is cut by `slice(0, 7)`, yet the page says "The two averages above are the averages of these percentages." | Both | **Bug** | ✓ `v2.js:1329` |
| 5 | **Training isn't read.** WHOOP is read for "sleep, HRV, resting heart rate" only (L37); the card's "Not used" list doesn't name training (M05); "Studied already today" counts lectures, not a 90-min erg (L31). Ethan's core question (training vs study fatigue) is unanswered for the 2nd round. | Ethan (#2) | Team (CTO: WHOOP workouts as a candidate input) | ✓ |
| 6 | **Mac only, and a hard way in.** X1: "Anyone interested, on a Mac"; X2: `curl -fsSL … | bash`, an env-var opt-out for the installer ping, and "If Google says 'Google hasn't verified this app', click Continue". L37: "Fitbit works only for Google accounts the team has added, and WHOOP for up to 10 members." | Anika (quit point), Ethan (stall point) | Team (platform scope; OAuth verification; a signed download) | ✓ `v2.js:1487` |
| 7 | **The mission text and the card disagree.** `MISSION.md` (copied from round 1, written 2026-11-14): "today only sleep changes the break timing; heart rate and HRV are shown as context." break-v2.1 (2026-12-05) weighs study load 0.60, sleep pressure 0.15, tiredness 0.10, studied-today 0.10 and **HRV 0.05**. The card (M05, M15) is right; the mission is out of date. | Both (M1) | Team (update the mission wording in the wiki) | ✓ `break.js:137-148` |
| 8 | **Today drops the hedge Week keeps.** Today: "After shorter nights you get through about 79% … after usual nights, 91%" (P03); Week, same data: "Only 8 nights so far, so this could be chance" (L10). Today adds "(early, could be chance)" only in the early state. | Ethan | Copy | ✓ `v2.js:1077` vs `link.js:92` |
| 9 | **"Only 8 nights so far" counts study days**, next to "21 nights you logged" (L10, X5). | Anika | Copy ("8 study days so far") | ✓ `link.js:92` |
| 10 | **The phone runs nothing, but its copy says "this phone".** P01: "Halftime runs on a laptop for now", while P03 says "from your sessions on this phone" and P12 "Nights and sessions are kept on this phone". No sign-in on the phone at all; Ethan's round 1 "one account across phone and laptop" got worse on the phone side. | Both | Copy now; Team for a read-only phone view | ✓ `v2.js:79` |
| 11 | **Player sheets show when people study.** "started 12:40 am", "Usually studies 7 pm to 2 am" (X7, M10), while X3's leaderboard line lists only "study minutes per day … and the points". And "Your classes would also show on the leaderboard" (L32). | Anika (privacy), Ethan (refuses classes) | Team (consent copy must list it, or drop it) | ✓ X3, X7 |
| 12 | **Points copy hides two rules.** The streak bonus is capped at ×2.0 (premed_pace at 17 days shows ×2.0; "10% a day" would give ×2.6). The board says "+2 on a day you take a break"; the sheet says "+2 for taking the suggested break". | Both | Copy | ✓ `v2.js:2255`, `2286`, `2316` (`Math.min(2, …)`) |
| 13 | **"This week" means two things on one sheet**: "This week 30 points" (since Monday) next to "Last 7 days +134 pts" (M10; seas_stacktrace 5.6 vs +32.4, X7). | Ethan | Copy ("This week (since Monday)") | ✓ |
| 14 | **Install guide is stale against b5bf007.** X2 step 4 says it "asks two things", then "Next, Halftime asks which apps pull you away"; the apps step is now a note on Today and the first run is "Step 1 of 3". It says "click Request access"; the link is "Ask to join". It promises a WHOOP-email field that L02 doesn't have. | Ethan, this session | Bug (docs) | ✓ X2 vs L02, M21 |
| 15 | **No hit rate under "How sure".** "Your threshold is 0.25, set by your last sessions" (M05) has no n and no record; "0.25" on the front of the card means nothing without See why. | Anika (#3), Ethan | Design + CSO | ✓ `v2.js:1029` |
| 16 | **A break doesn't "start again" the way M21 says.** M21: "5 minutes away counts as a break … the break score starts again when you're back". But after an 11-min away break M04 still shows "Break meter 6%", and after M07's 7-min lock M05 says "that break was short, so Halftime still counts 38 min of load". M17 has the honest version: "10% of it is last night's sleep, your tiredness and the day so far: a break doesn't lower that part." The model resets study load 50% at 5 min and fully at 10; sleep, tiredness and the day stay. | Anika | Copy (M21: "a 10-minute break resets your study load; 5 minutes, half; sleep and tiredness stay") | ✓ `break.js:144-147` |
| 17 | **Done counts a sub-minute break as "taken"**: "Halftime suggested 1 · you took 1" for "10 min break … Back after under 1 min" (M07). Partly a test-speed (×60) artifact; the rule is worth a look. | Ethan | Design | ◐ |
| 18 | **"Better 4 of 5 times" shows only Halftime's arm** (P03). The fixed-timer arm exists ("Pick for me (random)", L31) but its result is never shown. | Anika | Design + CSO | ✓ |
| 19 | **Share switches on with no consent sheet in the sample** ("Sharing on. Thanks.", P37/L33). Not a bug for real users: the sheet appears when no consent exists; the sample already has one. Both still asked to see "In short" before the switch flips. | Both | Design (optional) | ✓ `v2.js:2552-2553` |
| 20 | Small: "Talk to someone" opened from Settings lands on the Support tab with no "‹ Settings" (P40); "How points work" is a 318×23 tap target on the phone (P22/P23, ✗ under 24 px); "text under 12 px" flagged on L03, L04, L10, L14; distractions named on Today add to 32 min vs 35 on the rows (only the top apps are named; say "and 3 min other"); "Open /v2 without ?demo" is URL talk (L06). Not checked in code: "Distract" listed under distractions at M03 but "Counted as study: Distract (2 min)" on Done (M07); tiredness "2" at setup (M13), "3 of 5" in See why (M15), "2 of 5" after the break (M17), possibly re-rated mid-session. | Both | Design | ✓ walk checks · ❔ last two |

**Not real findings (test artifacts):**
- M01's "No sleep logged … study time alone" and a session started with **no tracker**, while L25 says a tracker is
  "needed to start a session". Both personas read this as a contradiction. It isn't: at real speed the app sends you to
  connect a tracker before a session (`trackerOk()`, `v2.js:2459`, `2470`). The Mac self-test runs at ×60, which skips
  that check. The copy is right.
- "Test speed ×60", "Test Person · tester@example.com", "VideoSite" and "Distract" (self-test plumbing).
- The sample blocking Start studying (by design: the sample saves nothing).
- "10 min break … Back after under 1 min" and the 18 vs 19 min away total (×60 rounding; the sibling's patch, now
  `885a7bb`, makes Done's Breaks total include time away).
- Player sheets growing a minute between captures (L23 "2h44" vs X7 "2h43"): the sample Board is driven by the clock.

## Ledger status: what moved since their last rows
**Ethan** (last: 2026-12-07, MEH, overall 6):
✅ WHOOP via the account, not Bluetooth (L37) · ✅ "WHOOP 4.0" · ✅ sharing off until consent (L25, M08) · ✅ a way out of
the sample · ✅ no tracker preselected on the request form · ✅ a time-of-day pattern on Today (P03) · ✅ why the threshold
moved (M01) · ✅ one usual-sleep number · ✅ Extend doesn't count against the plan · ◐ one account (laptop + Mac yes;
phone has none) · ◐ "usual" on short sleep (can't see his own 6 h usual) · ◐ small targets · ⬜ stop-for-tonight from the
calendar · ⬜ training · ⬜ CSV export · ⬜ retention date · ⬜ a signed download instead of `curl | bash` · ⬜ N11 reversed on
purpose (sharing no longer waits for a username: `design/signup-settings-proposal.md` decision A) · ❔ 50/10 on study
minutes · ❔ N9 notifications required.

**Anika** (last: 2026-12-01, MEH Mac / I'D QUIT Linux, overall 5):
✅ cut "Keep going" and stop re-asking after promising "once" (M05, M16) · ✅ escalation links (L36) · ✅ one on-screen line
on what the Mac reads (M21) · ◐ one source of truth for numbers (most close; sleep debt and Week's day count don't) · ◐ a hit
rate under "How sure" (the mechanism is explained; no n) · ◐ a missing night isn't a rested night (honest copy; no
"Fitbit hasn't synced" state) · ◐ "nothing is shared" vs the server passing readings through · ⬜ Week row tying a late
session to that night's sleep · ⬜ Linux (worse: "on a Mac") · ⬜ retention · ⬜ Google scope strings (worse: "click
Continue") · ⬜ the fixed-timer arm next to "better 4 of 5" · ❔ stop for tonight after 11 pm (exists in code, not in any
frame) · ❔ escalation flag logged.

## What they want it to become (after the mission reveal)
- **Ethan:** (1) a hard-morning row (WHOOP workout length and strain) → 3–5 pm plan %; (2) stop time → that night's sleep
  before 6 am practice; (3) a late-night bucket (after 9 pm) in "When you finish your plan". Told once, on Week, with n:
  "After hard-row mornings (6 of 8), you got through 71% of your afternoon plan; after rest mornings, 90%. Could be chance."
- **Anika:** (1) late stop time → that night's sleep onset and length (the direction she lives); (2) sleep debt → how long
  until her "re-run the same cell" loop starts. Measured from what the Mac already reads (session end, idle gaps in the
  last 30 min, actual vs planned) and Fitbit sleep only: no URLs, no app names, nothing new.
- **Both:** fewer new signals, more honest use of the ones already read; a chance figure, not just "could be chance".

## Suggested next steps (the team decides)
- **Quick fixes in our lane (bugs and copy, an hour or two):** #4 Week's rows match its averages (show all, or average
  the shown rows) · #3 sleep-debt wording · #8 keep the hedge on Today · #9 "study days" · #10 "this phone" on the phone ·
  #12 and #13 points and week labels · #14 refresh the install guide · #16 M21's reset line · #20's back link and tap target.
- **Design calls for Heramb:** #15 a hit rate and n under "How sure" (with the CSO) · #17 what counts as a taken break ·
  #18 show both arms · #19 "In short" before Share flips · hide the Board for people who don't share (both).
- **Team decisions:** #1 a calendar read and the stop-for-tonight rule (3rd round asked) · #2 one complete data map,
  retention and server region, and whether consent v6 should still describe the chat · #5 WHOOP workouts as an input ·
  #6 platform scope (Linux/Windows or say no on X1), Google OAuth verification, a signed download · #7 the mission
  wording · #11 what player sheets may show and classes on the board.
- **Ledgers:** update `03-users/personas/icp-6-ethan-park.md` and `icp-3-anika-sharma.md` with the score lines and open
  asks at the end of each report (not done in this round: out of its allowed paths).
- **Round 3:** a persona with no wearable (ICP_4 Jordan, Windows) once a tracker isn't required, and the first real
  classmates using `FRAMEWORK.md` §4.

## Files in this round
`MISSION.md` · `SETUP.md` · `REPORT-ethan.md` · `REPORT-anika.md` · `walks/` (screen text P01–P41, L01–L37, M01–M21,
X1–X7, and the raw walk logs). The frames (`screens/iphone`, `screens/laptop`, `screens/mac`) stay local: images are
gitignored.
