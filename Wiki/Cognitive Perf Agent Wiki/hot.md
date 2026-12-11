---
title: Hot Cache
updated: 2026-12-11T20:15:00Z
---

# Hot Cache

*A ~500-word semantic snapshot of recent activity. Updated after every major write operation.*

## Recent Activity

- [2026-12-11] **/admin numbers checked, dead tabs gone, all live** (Heramb: "yes, fix them", "check the evaluation tab numbers too, and all other tab numbers too… remove the tabs which are not reqd", "ship it with #25 merged in"). PRs #24, #25 (phone sign-in fix, landing QR), #26 and #27 are merged; main is deployed as halftime-study-dbt15qjx6.
  - **EDA:** each session counts once (4 sessions logged their end twice, so "ended" was above "started"); the steps are a real funnel, 22 opened the app → 6 agreed → 5 started → 5 ended → 5 checked in → 0 did the SUS.
  - **Every tab agrees with the database:** Study 47 Halftime + 9 25/5 = 56 started, 54 ended; Evaluation 47 Halftime sessions from 5 people; Visitors = EDA people.
  - **Removed:** Funnel and Tour (their events stopped Nov 13). "Requests & installs" is now Mac installs.
  - **Pulse:** "Visits" (browser visits, not study sessions), "Signed in", and a median visit (3 min) instead of a 276-min average.
  - **Names, emails and usernames** now show after a fresh admin login too.
  - **Open:** #25's light/dark check (`tools/qa/dark-parity.sh`, and its CI run) fails: 12 button differences in session sheets (break, extend, rating) and screenshot changes on /v2. Production already ran #25 before the merge. Its session should sort intended changes from bugs.

- [2026-12-11] **Sign-in is open to every Google account** (Heramb: "it should open to all"). The Google app is In production; a privacy page is live at /privacy (PR #22) and linked from Google's consent screen and the landing footer. Fitbit connections now show Google's "unverified app" screen (health scopes need Google's review; 100-user lifetime cap); sign-in and WHOOP don't. Team to confirm the privacy page's wording.

- [2026-12-10] **Demo-day state, on main and live** (Heramb: "merge the demo-fixes branch and deploy that too", "apply it"). PR #19 (landing page in the app's current words; a plain-code / Plan Agent / guardrail band; the 25/5 study in the join band) and PR #20 (demo fixes: `/how`, fast-forward, admin Evaluation and EDA) are merged and deployed as halftime-study-4ip1lc82q. **Sign-in is open to anyone in code:** every landing Sign in goes straight to Google, the Request access form and the invite list are gone. Google's OAuth app is still in Testing, so only listed test users get through until Heramb publishes it (Google Auth Platform → Audience → Publish app). `halftime_admin_eval` is applied in Supabase, so /admin → Evaluation and EDA have data. Team to confirm: the landing's learning bar is 7 nights (was 14), and the new AI band.

- [2026-12-09] **On main and live: near-black dark mode, a shorter Today, and the Community row back on Board** (Heramb: "commit, update wiki, push and deploy", "include the community row too"). Dark is a neutral near-black room with colour in the accents; Today is 359 → 258 words with the same findings, sources and "could be chance"; Community chat is one quiet row at the bottom of Board (ADR-007 amended, team to confirm). Checked with `tools/qa/dark-parity.sh`: light and dark the same across 148 screens and 1,057 clicks, Mac self-test 209/209 in both. The Mac window's own near-black (window background, offline and first-run pages) needs a new Mac download. [[20-decisions/adr-009-mac-dark-mode]] [[20-decisions/adr-007-community-leaderboard-support]]
- [2026-12-09] **Dark mode on main and live** (pushed and deployed, Heramb): the site carries ADR-009 dark mode; the new Mac download (build 2612091324) brings it; installed apps are offered the update and stay light until they take it. The dimmed session behind the break card now steps back by colour (`--muted`, AA in both looks) instead of opacity.
- [2026-12-09] **Dark-mode parity check** (`tools/qa/dark-parity.sh`, branch `mac-dark-mode`, local commits): light and dark behave the same across 147 screens and 1,056 clicks, the Mac self-test passes in both, and browsers and phones match main pixel for pixel. One fix: cards on a dark sheet no longer vanish. The dimmed hero behind the break card is below AA contrast in both looks (team call).
- [2026-12-08] **Dark mode for Halftime for Mac, "Lamp off" (branch `mac-dark-mode`, local commit, not pushed; ADR-009).** The app follows the Mac's light or dark mode; a one-click light/dark button sits at the right of the title strip; View ▸ Appearance has Match Mac / Light / Dark. Dark colours apply inside the app only. The menu-bar logo gets a light rim so "Break?" shows on a dark menu bar. Needs a new app build (Heramb's go-ahead) and a site deploy; either order is safe. See [[20-decisions/adr-009-mac-dark-mode]].
- [2026-12-08] **The phone part (branch `phone-viewer`, pushed and deployed 2026-12-09 by Heramb's call; no PR yet).** Heramb picked a read-only phone view and the phone as the break notifier ([[20-decisions/adr-008-phone-read-only-view-and-break-relay]], team to confirm). On an iPhone, `/v2` signs in with Google and shows what the Mac already shared (no new collection); "Get your Mac's breaks on this phone" makes the Mac session's notifications reach the phone. Fits every iPhone, the iPhone Duo and common Android sizes; every button tapped and the relay checked on a local server (two buttons fixed). The 2026-12-08 SQL section ran in Supabase on 2026-12-09. **Waiting:** the team's OK, a PR into `main`, and a check on a real iPhone.

- [2026-12-08] **Simpler sign-up and a calmer Settings (local commit on `main`, not pushed).** Approved by Heramb from `design/signup-settings-proposal.md`. The username is asked after the first session, not before it, and the consent screen opens with a three-line "In short" above the unchanged full list (both Heramb's calls, flagged for the team). "Ask to join" sits behind a link, the first-run screens say "Step 1 of 3", the distraction-apps step moved to a note on Today after the first session, setup folds timing, other study and "Working on" under More options, and Settings is one short page with sub-pages. Every control is kept.

- [2026-12-08] **Session insights (local commit on `main`, not pushed).** Any past session opens its own page (breaks in order, on time or over, distractions by app, tiredness and check-in answers), from Today's new "Your sessions" card or Week ▸ Sessions; a day in Week opens that day (night, studying, distractions, against your usual day, its sessions). The card adds three plain-code patterns over 14 days with session counts and "not enough data yet" under 3. Per-session detail is kept on the device only. Mockup approved by Heramb; flagged for the team.

- [2026-12-06] **Distraction apps, round 2 (branch `distraction-improvements`, PR for Raghavan).** A 30 s grace before a picked app counts; more apps (iPhone Mirroring, Telegram, Signal, Prime Video, Games, News, Roblox); opt-in **websites** read from the front tab on the Mac (Safari and Chrome-family, host compared locally, never kept or sent); "was for studying" on the summary; an opt-in nudge ("back to it, or make it your break?"); Week shows the Mac's 7-day per-app minutes; /admin shows distraction minutes by arm; Delete my data clears the Mac too. See [[20-decisions/adr-005-distraction-apps]]. **Waiting:** the team's OK on websites; Raghavan's review; the `halftime_admin_study` SQL in Supabase after merge.

- [2026-12-05] **Community, leaderboard and support (ADR-007), on main.** Usernames for everyone; a moderated global chat and a points leaderboard for people who share; a Support tab with Columbia CPS (24/7). Alexa's PR #2 merged as `break-v2.1`, with the time-away rule kept. Pause, Extend, typed sleep, live stats and a colour key while studying; a tracker and Mac notifications are now required (ADR-006). **Waiting:** the 2026-12-05 SQL section in Supabase; Heramb to redeploy and rebuild the Mac download.

- [2026-12-03] **Formula audit & revision of `break-v2`** (`site/assets/break.js`, `site/assets/v2.js`, `site/index.html`, `tools/qa/break-test.mjs`, `research/algo/ALG-01-break-v2/`). Fixed 7 defects against peer-reviewed sleep/cognitive/HRV evidence while keeping `v0`/`v1` untouched for historical replay and preserving `SelfTest.swift` invariants:
  - **Chronic sleep floor + cumulative debt:** personal baseline floored at `420` min (7 h AASM/SRS), recency-weighted 3-night accumulation (`lastShort + max(0, 0.45·priorShort − 0.50·lastSurplus)`) with partial recovery.
  - **Two-Process sleep pressure:** `P = 1 − (1−S)(1−W)(1−0.35·C)` with `C` biological night (`23:00–06:00`), compounding sleep debt, wake duration, and circadian low.
  - **HRV calibration + UI alignment:** `sd = max(sdRaw, 0.08)` floor and `H = clip((-z - 0.5)/1.5)` (0.5 SD SWC deadzone), plus synced `See why` arithmetic strings and landing-page demo (`site/index.html` now runs `HalftimeBreak.v2`).
  - **Pacing:** `FLOOR2 = 15` min minimum stretch, `RECOVER2 = 10` min micro-break reset, and composite `breakLen` (`q = clip(0.90·P + 0.45·F + 0.48·L)`).
  - See [[04-agent-engine/alg-01-break-v2]] and [[12-research/break-v2-evidence]].

- [2026-12-01] **Raghavan's feedback round, on branch `raghavan-feedback`** (draft PR into `heramb-setup+context`; not merged, not deployed). The team confirmed the data changes.
  - **break-v2** for new sessions: sleep counts most (the worse of last night and the 3-night mean, up to 5 h short), HRV after 7 nights at the smallest weight, break length 10/15/20, "Busy / Not tired yet" after Not now. v1 unchanged. See [[12-research/break-v2-evidence]] and [[04-agent-engine/alg-01-break-v2]].
  - **Privacy:** no location; a two-column "server vs this device" list; consent v5 (asked again); profiles with name and email only for people who share. See [[20-decisions/adr-002-no-location]], [[20-decisions/adr-004-accounts-in-supabase]].
  - **New:** insights after each session (code-built; an opt-in AI summary checked in code, [[20-decisions/adr-003-ai-session-summary]]), "studied already today", edit past nights in Week, distraction apps on the Mac ([[20-decisions/adr-005-distraction-apps]]), bring-to-front and 20-20-20 reminders, a full Settings page.
  - **Waiting on Raghavan:** run the Supabase migration and key line, add `OPENAI_API_KEY` and `HALFTIME_DB_KEY` in Vercel, then deploy.

- [2026-12-01] **Halftime for Mac, after a 7-day persona week.** Anika (ICP_3, Fitbit) used the real Mac app for 7 simulated days: "meh" on a Mac, 5/10, 19 findings (5 major). See [[03-users/personas/icp-3-anika-sharma]].
  - **All fixed** (commit 9bce97f): fixed-timer breaks reach a hidden window; before a tracker syncs, earlier nights count; "Keep going." adds up and stays quiet; late at night the card is "Time to stop for tonight?"; "since your last break" is real minutes everywhere. Week shows real totals and "% of plan done" (a finished session counts fully); HRV counts only below 1 SD; Not now asks again once.
  - **Removed by Heramb:** Talk to someone (and its 988 line) and the survey offer. The landing card is now about Stop for tonight.
  - **Laptop minutes (team test, OFF by default)** (commits 9bce97f, f3998b3): the Mac app sorts the front app into social / video / chat / other by bundle id, and splits browser tabs through the Halftime for Chrome extension (`chrome/`, protocol v5) in whichever Chromium browser it runs in. Only study time counts; app names show only in the menu bar, never sent. Stored as test data until the team's ADR and consent v5.
  - **Also live today:** Request access (landing + sign-in), install counting (`mac_install`), and the Mac app reporting when notifications are off.

- [2026-11-30/12-01] **Halftime's own tracker sign-ins, live.** `/v2` now offers WHOOP, Fitbit or No tracker.
  - **Fitbit** through Halftime's own Google Cloud project `halftime-study` (Testing mode; test users Heramb and Raghavan; read-only sleep and health-metrics scopes).
  - **WHOOP** through the developer app "Halftime" (Sandbox, 10 members; sleep, recovery, cycles, workouts; needs an active membership).
  - Tokens live only in each person's sealed browser cookie; the server stores nothing. Client values sit in private env files outside the repo and in Vercel (Production).
  - Tested on Heramb's own accounts. WHOOP: 26 nights with HRV and resting HR, and HRV now counts in break-v0. Fitbit: only old nights (Sep 25–Oct 2), since he doesn't wear it.
  - Deployed to https://halftime-study.vercel.app/v2 together with the break formula. **Not committed.**

- [2026-11-30] **The break formula is in `/v2`** (local only: not deployed, not committed). Halftime-timing sessions use break-v0 (`site/assets/break.js`, 36 unit checks) instead of RULE v0.
  - New in the app: an optional 1–5 tiredness tap at setup and during the session, a live break score, a "Consider a break?" card whose See why adds up each term, and "Not now", which asks again 15 minutes later.
  - After a suggested break, two taps (focus vs before, tiredness now) feed the feedback loop. T moves ±0.02 per session.
  - The Pomodoro arm is unchanged. Consent is now v3.
  - Not built: the idle-based break reset (needs the laptop extension) and the athlete switch for HRV.

- [2026-11-30] **Break decision formula (POC v0), after Raghavan's 10-point feedback.** It replaces the Nov 23 productivity-metrics page.
  - The formula now decides **Continue studying / Consider a break** in real time: `B = 0.60·D + 0.15·S + 0.15·F + 0.10·H`, each normalized 0–1. The inputs are duration since the last break (/90 min), 3-night sleep debt (/120 min), an optional 1–5 fatigue tap, and an optional overnight HRV drop vs your usual. A missing input counts as 0.
  - The break triggers at `B ≥ T`. T starts at 0.40, which means a break at 60 min with no other data. It moves ±0.02 per session within [0.25, 0.60], from "Not now" taps and breaks the student takes on their own.
  - Idle time only marks a break (≥ 5 min away); it is not a fatigue term. Phone and out-of-view tracking are dropped.
  - Each metric cites 1–2 papers checked in PubMed, with what they don't support. The feedback loop is kept separate from B.
  - Not committed; the team still has to review it. See [[12-research/break-decision-formula]].

- [2026-11-19] **Pushed to GitHub.** All 19 local commits (Nov 6 to Nov 19) are on `heramb-setup+context` in the team repo, and GitHub matches this computer. `main` is untouched.
  - Before the push, a scan found no keys, passwords, personal emails or credential files in them.
  - The `.obsidian` settings and the ICP testing screenshots stay local on purpose.
  - The commits are, in order: the wiki through Nov 10; server; data layer and `/desktop`; Home Screen app; Night tab; app; landing and setup; admin; analytics; MacBook preview and tools; three wiki commits; ICP testing 1; spikes; the wiki through Nov 15; the `/v2` consent hold and notification routing; the `/v2` app; and the `/v2` wiki.

- [2026-11-16] **The decluttered phone app is built at `/v2`** (Heramb: "start building … phone first"), beside the unchanged live `/app`. **Live since 2026-11-19** at https://halftime-study.vercel.app/v2 (sample: `/v2?demo=week`); committed and pushed 2026-11-19.
  - Four screens and a sheet: Today ("the two halves": last night vs today's kept minutes), Session (the same timer and card, plus Talk to someone), a 2-tap check-in (finished? · phone pull), Week (seven pairs, the link, sessions), and Sources & privacy. 5 taps to a timer.
  - The link is `link-v0`, plain code: kept minutes after shorter vs usual nights, with counts and "could be chance", only after 7 nights and 5 study days.
  - New data (out-of-view time, phone pull, which tracker) is in the consent text (v2) but needs the team before a real tester.
  - Checked in Chrome at three iPhone sizes and in Safari on the iOS Simulator; Safari caught two bugs Chrome missed. See [[25-journal/2026-11-16-v2-phone-app]].

- [2026-11-15] **Everything since Nov 6 is committed locally** on `heramb-setup+context`, in sorted commits by topic. Pushed 2026-11-19. Uncommitted `.obsidian` settings and the ICP testing screenshots stay out on purpose.

- [2026-11-15] **Spikes on measuring device use** (routes from the declutter brief). Neither is in `site/` or tested by a real tester.
  - **Phone:** route B (an iOS Shortcuts "app opened/closed" automation posting to our endpoint) works on paper, with caveats. Route D (a dev-signed Family Controls app) works for a few testers, but needs a paid Apple team and a Mac. A two-phone test by Nov 21 decides. See [[25-journal/2026-11-15-spike-phone-use]].
  - **Laptop:** route C is a 2-permission Chrome/Edge extension. It splits a session into picked sites, other tabs, outside the browser and away, and Halftime gets only the four totals. All checks pass on a Mac; Windows and Edge are untested; about 13–18 h to pilot. See [[25-journal/2026-11-15-spike-laptop-use]].

- [2026-11-15] **Heramb's call: Halftime becomes one product that links last night's body to today's phone and laptop use.**
  - The app was "way too cluttered". The brief cuts the 9-step sign-up, the tour, the Demo tab, the fake pairing and Allow screens, and the sample calendar and week. What's left is 4 screens (Today as "the two halves", Session, Check-in, Week) plus a privacy sheet: 5 taps to a timer, down from ~24.
  - The new metric is a comparison with its night count, not a combined score. Code computes it and an LLM only writes the sentence, which fills the missing-LLM gap.
  - Device use is to be measured, not just asked ("we'll find a way"). A web page can't read Screen Time or laptop apps, so routes A–F (page-hidden time, iOS Shortcuts, a browser extension, a native app…) get spikes with a kill rule.
  - Six ICP testers: 4 MEH, 2 I'D QUIT, 4.5/10. They want the link, with n shown, no app names, and a person to talk to.
  - The team (Raghavan, Alexa, Yulee) and the CSO still decide the cuts, the 25/5 arm, the threshold, consent and escalation.
  - Nothing in `site/` has changed. See [[24-synthesis/declutter-brief-2026-11-15]].

- [2026-11-15] **ICP testing 1 and a bug hunt.**
  - **The framework:** a new reusable one (`ICP testing/`), plus a sixth tester, ICP_6 Ethan Park (MS student and club rower, WHOOP).
  - **The test:** a 2-day full journey on phone and laptop, with made-up nights. Verdict I'D QUIT, 4/10, SUS 52.5. The one fix asked for: "stop for tonight" based on tomorrow's calendar.
  - **The fixes:** the quick bugs, a UI/UX batch and 23 of 26 bugs from a bug hunt were fixed and deployed (the local server no longer writes to the live database). Synthetic testers, not research.

- [2026-11-14] **How Halftime's variables connect, and what a wearable can give us.**
  - Rule v0 reads only sleep, the clock and the session end. HRV, resting HR, usual sleep and app switches never reach it and are never logged, so "does watch data help?" can't be tested yet.
  - Research covered ~60 metrics and five brands, and six citations were checked. Sleep length has the best student evidence. Borrow the brands' rules (personal baselines, waiting periods, named "not enough data" reasons), never their composite scores.
  - See [[05-data/variable-map]], [[12-research/wearable-metrics-and-devices]] and [[25-journal/2026-11-13-connecting-the-sources]] (live Fitbit on one computer, the data layer, `/desktop`).

- [2026-11-14] **A Night tab reads Heramb's WHOOP 4.0 over Bluetooth, with no membership.** Bare minimum by his choice: one sentence, what it changes today, the night on a clock, and sleep, resting HR and HRV against your usual. Sleep feeds the study setup (never logged); readings stay in the browser. A phone can't read the band; showing it there needs a team decision. Live at https://halftime-study.vercel.app/app (Night tab), with a quieter History and Now. Not yet run on a real night; committed 2026-11-15, pushed 2026-11-19. See [[25-journal/2026-11-14-night-tab-whoop]].

- [2026-11-13] **The phone app runs real study sessions.** Live at https://halftime-study.vercel.app/app.
  - The Now tab is your own session: a real timer, one suggestion with reasons and sources, a break countdown, then a 3-question check-in; the SUS after 3 sessions. The sample day moved to the Demo tab.
  - Each session is randomly Halftime's timing or a fixed 25/5 timer; `/admin` → Study compares them.
  - Consent before the first session; "Delete my data" on the You tab; the landing claims were reworded (Heramb).
  - The database part is in (Heramb ran the SQL): notifications are switched on, Delete my data works live. A notification on a physical locked iPhone is still untested. IRB / consent review is still open.

  - **Laptop version:** the same `/app` lays itself out for a laptop (top bar, two columns, the timer in the tab title, keyboard shortcuts, an always-on-top mini timer in Chrome). `/desktop` stays as the every-source-on-one-clock view.
  - **Laptop QA round 2 + MacBook preview:** 9 laptop issues fixed and deployed; `/preview` shows the real app inside a drawn MacBook Air/Pro at true browser-window size (team only). Laptop push now works end to end in a scripted real Chrome (the consent screen used to leave notifications off); not yet re-tried in Heramb's own Chrome.
  See [[25-journal/2026-11-13-real-study-sessions]].

- [2026-11-10] **Written proposal drafted** in a new "Draft" tab of the team's Google Doc (due Nov 11).
  - The team's outline pitched a task manager and left the control group, roles and data source open.
  - The draft keeps the keep-going-or-break pitch. It proposes a Pomodoro control (each person tries both), a study-task outcome, Apple Health or uploaded exports as the Fitbit fallback, first testers on Nov 24, and a roles list.
  - The roles of Raghavan, Alexa and Yulee are guesses to confirm.

  See [[25-journal/2026-11-10-written-proposal-draft]].
- [2026-11-06] **Admin login renamed and a demo script written.**
  - The `/admin` account is now `admin`, with a short password Heramb chose, kept outside the repo. Change it after the handout.
  - The 90-second demo has one main moment, one honesty beat and the QR code at the end. See [[09-design/prototype-demo-script]].

- [2026-11-06] **Analytics now go to Supabase, with an admin page** at https://halftime-study.vercel.app/admin, built like Startup City's.
  - It shows who's on now, the funnel, the tour, a tap heat map on the real screens, and each visitor's timeline.
  - It held up with 50 people at once (0 lost events).
  - A phone QA pass fixed 11 defect groups. The biggest was the no-wearable safety card quoting sleep data.

  See [[25-journal/2026-11-06-demo-app-and-analytics]].

- [2026-11-06] **The demo app has heart data, a dummy calendar, a first-run tour, and a landing comparison chart.** All are live at https://halftime-study.vercel.app/.
  - **Heart data:** sleep, heart rate, resting heart rate and HRV, each against your own usual and shown as context. This is Heramb's decision; the team must confirm it.
  - **Calendar:** a student's day or an athlete's day; the next stop comes from it.
  - **Tour:** runs right after every new setup. A welcome card (the tagline plus your wearable vs study apps vs Halftime) comes first, then 8 spotlight steps on springs.
  - **Analytics:** always on by default, with no pop-up and no setup switch; the You tab can turn it off.
  - **Tested:** 7 devices at once, 0 errors.

  See [[25-journal/2026-11-06-demo-app-and-analytics]].

- [2026-11-06] **The site is now a working demo app**, on sample data, with usage analytics.
  - **The flow:** landing → log in with a name, or create an account → any wearable, or none (sample sleep is shown anyway) → the app, with Now, History, You and Demo tabs.
  - **Analytics:** screens, time, taps, scroll, attention, movement, device, IP address. It goes to the Google Sheet "Halftime prototype analytics", recorded by default with an off switch (the first-visit notice was removed).
  - **Tested:** 7 visitors at once on 7 devices, 0 JS errors.
  - **Not done yet:** the team must deploy the Apps Script and add 2 Vercel env vars before rows reach the sheet.

  See [[25-journal/2026-11-06-demo-app-and-analytics]].
- [2026-11-05] **Every screen stitched into one journey:** https://claude.ai/artifact/YJ7dhaYckaNcexVPUWt3XY.
  - 41 screens, in seven chapters of one student's week: finds it, sets it up, studies with it, isn't sure, gets it wrong, needs a person, owns their data.
  - Each screen opens live in a phone frame.
  - Plus 11 explorations, with the team's picks tagged.
  - **Still missing:** a history view, the laptop app's own screens, and a full first-run consent flow.

  See [[09-design/screen-gallery]].
- [2026-11-05] **The Halftime landing page is live** at https://halftime-study.vercel.app/. It's a demo with sample data, not indexed. See [[09-design/landing-page]].
  - **Words:** rebuilt over 11 rounds from five ICP tests (teach-back ×2, the "Three steps" section with the CMO, moments, hero) and two boardrooms (privacy blanks; leading with late night).
  - **Team picks:**
    - Heramb chose "How it works" direction A, "The thread", played by scroll.
    - Heramb chose the trust sections as "Mix: E then D": a laptop X-ray switch, then scroll-played honesty cards and joining ticks.
  - **Built for every screen:** 13 sizes from a 280 px Fold to desktop. Labels stay at least 12.3 px on screen.
  - **Hosted on Vercel**, with a strict CSP.
  - **Made smooth:**
    - Scroll layouts fell from ~700 to ~104, and paints from 1,047 to 196.
    - In Safari's engine (iOS 26.5 simulator), the page's frame code fell by 61%.
    - A Safari-only pill overflow was fixed.
    - Not checked on a physical iPhone.

  Session: [[25-journal/2026-11-05-landing-build-host-smooth]].
- [2026-11-05] **Suggestion card, round 3: Island + Forecast.** Round 1 (calm cards) was rejected as too plain; from round 2 the team picked the Island, and from round 1 the B Forecast line. The UIUX seat combined them: a Dynamic-Island pill speaks once, the session line shows where a 5-minute walk fits before the next class, and accepting turns the pill into a live countdown. Seven states on three iPhone sizes, all checks pass. Files in `design/mockups/suggestion-card-v3/`. Next: `/icp` and `/crit`, then the CMO locks the words.
- [2026-11-05] **Pre-build study by the CEO, CTO, CMO and CSO, in parallel.** Each wrote a steal file from the steal library plus live research; the synthesis is [[13-team/pre-build-briefing]]. Top unknowns:
  - **IRB:** Columbia's policy exempts only *anonymous*, non-internet course exercises, so ask course staff by Nov 7.
  - **Study task and outcome:** PVT-B is the lead option; decide by Nov 11.
  - **Wearable route:** does Google Health work in Testing mode, and which HRV metric does it return? Spike by Nov 9–11.
  - **Scope:** lean vs production (ADR-002) by Nov 11.
  - **Audience:** students only for Nov 6.

  Corrected Kaur 2020 (the 77% is from a 3-day deployment) and Oura's growth claim.

- [2026-11-05] **The UIUX seat studied every Steal Library product**: about 60 products in 9 parallel studies with about 400 sources. All 12 Steal Cards were corrected and are now `researched`. Headline rules: an easy "keep going" beats persuasion (one sec, PNAS 2023); confidence is a word plus a count; a band of your own range, not a score or gauge (FDA's 2025 letter to WHOOP); consent built as GOV.UK question pages; Live Activities need a native app. See [[09-design/studies/design-studies]].
- [2026-11-05] **Steal library filled.** It has 12 Steal Cards and a study list of about 50 products across wearables, student apps, finance, weather, navigation, games, government and luxury. None has been opened yet; open each before relying on it. See [[09-design/steal-library]].
- [2026-11-05] **The Fitbit Web API was turned off on 2 Nov 2026** (checked on Google's page). Fitbit data now goes through the Google Health API, which has restricted scopes, a 100-user cap while unverified, and ~15-minute sync. Every user must re-consent. This changes watch decision #4. See [[12-research/science-and-tech-evidence]] §0 and §6.
- [2026-11-05] **Five AI advisor seats: CEO, CTO, CMO, CSO (study, consent, safety, claims) and UIUX**, as roles with no personal names, plus `/boardroom`. Each seat has a fictional background in which it lived the problem and worked in the industry. Their knowledge is sourced:
  - [[24-synthesis/market-map]] (markets, who pays, our users in numbers, retention)
  - [[24-synthesis/casebook]] (case studies, good and bad)
  - [[12-research/science-and-tech-evidence]] (breaks reduce fatigue, but evidence they improve demanding cognitive work is null)
  - [[09-design/design-evidence]]

  Protocol and evals: [[13-team/exec-team]], [[13-team/exec-evals]].

- [2026-11-05] **Archived the team's week 8 prototypes**: Raghavan (desktop study-block screen, Canva), Alexa (desktop "Your Performance Right Now" dashboard, Figma) and Yulee (iPhone energy-outlook day ring, Figma). Kept for the record, not as a reference. See [[09-design/team-prototypes-week-8]].
- [2026-11-05] **Target is US college students on iPhones.** Budget-Android assumptions are gone from the personas, rubric, brief and capture tool, which now has iPhone SE, standard and Pro Max sizes plus iOS checks. Added Emil Kowalski's `/mobile-native` and `/apple-design`. Watch decision #4 is updated: Apple Watch means HealthKit, which needs a native iOS app.
- [2026-11-04] **Added an AI skills toolkit** adapted from Startup City: `/decide`, `/plan-review`, `/algo`, `/icp` (five synthetic student and athlete testers), `/review`, `/security`, `/checkpoint`, `/restore` and `/prompt-motion`, plus a root `CLAUDE.md` with ground rules. Then the **design toolkit**: `/uiux` (designer persona), `/mockup`, `/crit` (blind second reviewer), `/teardown`, `tools/qa/device-walk.mjs` (screenshots + automatic UI checks), and a [[09-design/ui-ux-quality-bar|UI/UX quality bar]] with a U1–U8 rubric. Then the **design stack**: Emil Kowalski's motion skills (vendored, MIT), `/polish` (ideas from Impeccable and Taste Skill, nothing installed), a one-page brief at `design/PRODUCT.md`, and [[09-design/design-stack-and-resources|keep/skip verdicts]] on GSAP, anime.js, Magic UI, Smooth UI, Spline, Figma MCP, Mobbin and others. See [[11-engineering/ai-skills]]. Committed 2026-11-04.
- [2026-10-26] **Trimmed the company side.** Removed landing page, marketing, business and traction (not needed now). Competitive landscape kept, moved to [[24-synthesis/competitive-landscape]].
- [2026-10-26] **First decision: ADR-001.** We reuse WearLab's simulators for synthetic data. The plan is in [[05-data/synthetic-data-generator]]: seeded student days with a hidden ground truth, plausible, null and laptop-only worlds, 10 scenarios, and milestones to Dec 11.
- [2026-10-26] **Ingested WearLab** (Heramb's 3D wearables-explainer app) into a new `32-wearlab` folder. It added 8 product and pipeline pages, 6 new concept pages (SpO₂, ECG/AF, step counting, sleep staging, recovery/strain, temperature trends), 5 brand pages, a competitive landscape, and a reuse plan. All WearLab tests pass read-only.

## Active Threads

- **Laptop minutes needs a team decision (ADR) and consent v5** before anyone outside the team turns it on; also an `/admin` column and "Delete my data" coverage. Protocol and status: `chrome/PROTOCOL.md`.
- **Talk to someone was removed (Heramb, 2026-12-01)**, so the app no longer points anyone to a person or 988. The course grades escalation to a human: the team (CSO) should decide what replaces it.
- **`/v2` to the team:** confirm the four screens, the new data and consent v2, and the link thresholds; then point `/app` at `/v2`, try it on a real iPhone, and build its laptop layout. See [[25-journal/2026-11-16-v2-phone-app]].
- **Fix the landing page's false or unconfirmed claims before sharing the link:**
  - "never tells your … school";
  - "Fitbit, Oura or WHOOP" (only Fitbit is confirmed);
  - 7 vs 14 learning nights;
  - the unscoped Late night and After practice modes;
  - the unnamed counselor.

  Then lift `noindex`. Also try the page on a real iPhone. See [[09-design/landing-page]].
- **Team calls from the declutter brief:** the cuts, the 25/5 arm, the threshold, consent and escalation (Raghavan, Alexa, Yulee, plus the CSO). See [[24-synthesis/declutter-brief-2026-11-15]].
- **Device-use spikes:** a two-phone test of route B, and route C on two team laptops, by about Nov 21 (kill rule in each note).
- **One rule and its inputs (#19):** rule v0 (absolute) or personal baselines. Also, whether watch values get logged, which changes the consent text. See [[05-data/variable-map]].
- **Build the synthetic-data generator.** By the proposal's timeline: sleep, steps and HR by Nov 13; laptop and task data plus scenarios by Nov 20; 28 days end to end by Dec 4. See [[05-data/synthetic-data-generator]].
- **Confirm the proposal's open items:** roles, first testers on Nov 24, the Fitbit fallback and the study task. See [[24-synthesis/open-decisions]] #2 and #20–22.
- **Change the `/admin` password** to a long one after the Dec 11 demo (it was shared in a chat on Dec 11).
- **Fix #25's light/dark failures** on /v2 (break, extend and rating sheets), or record which changes were intended.
- **Decide scope.** Lean desktop pilot or production plan. The course readings lean towards the lean choices: Postgres first, SQL retrieval before pgvector. See [[24-synthesis/design-comparison]].
- **Open decisions** are now at 22, including choosing retrieval by measured precision/recall, escalation to a human, and which data goes to a hosted LLM. See [[24-synthesis/open-decisions]].

## Key Takeaways

- **WearLab can be our synthetic-data generator.** Its night, step and PPG simulators run headless; reusing them is about 1–2 days of work and needs Heramb's OK plus a licence. See [[32-wearlab/what-we-reuse]].
- **Wrist HR locks onto step cadence while walking**, so ignore HR when steps > 0. Use personal baselines: a 28-night look-back and a 14-night learning period.
- The project is the BINF 4070 final project. The course grades grounding with visible sources, honest uncertainty, escalation to a human, a non-technical UI, and safety designed in.
- **Watch data is sparse, synced and noisy.** HR arrives roughly every 5 minutes after cloud sync and is worst during motion, so use it as daily context only. The course labs never fetch HRV, so it's unverified.
- **Pipeline corrections from the course:**
  - bucket daily data by the student's local day;
  - use time-based windows with coverage counts, and treat gaps as unknown, not 0;
  - align sources with as-of joins;
  - pick one step source;
  - add database CHECKs and versioned transformations.
- Retrieved text is untrusted: keep allowlisted typed actions and a policy veto (prompt injection).

## Flagged Contradictions

- Clients: Electron-only (Raghavan) vs RN + Next.js + desktop (Alexa).
- Watch API: Google Health vs HealthKit. Target users are US iPhone users (2026-11-05), so Health Connect is out. Apple Watch means HealthKit, which needs a native iOS app. The course loaner Fitbit favours Google Health.
- Evidence agent: personal history (SQL) vs research corpus (pgvector).
- The course's week 7 reading cites "Freedman et al., *Sensors* 2020", but that DOI doesn't resolve. The matching paper looks like Grzesik & Mrozek, ICCS 2020; confirm with course staff.
