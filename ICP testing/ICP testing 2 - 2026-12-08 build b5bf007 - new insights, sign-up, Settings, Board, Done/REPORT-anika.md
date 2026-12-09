> **Synthetic persona, not a real user.** Written by the ICP_3 persona agent from the screens of this round (2026-12-08).
> Saved verbatim by the session that ran the round (the persona's own tools were read-only). Never quote it as a real person.

**ICP_3 · Anika Sharma:** Most of the arithmetic on screen now checks out: I reproduced the break card's 0.25, the Week's 79%/91% and every line of a player's points. But "Everything that's collected" still isn't everything, "Kept only on this computer" still has a server in the middle, and the join page now says "on a Mac". I'm on a ThinkPad running Linux.

> Synthetic persona, not a real user. ICP testing 2, build `b5bf007`, 2026-12-08. Fiction; never quote as a real person.

| | |
|---|---|
| Verdict | MEH (if I had a Mac) · I'D QUIT (my Linux ThinkPad, today) |
| Overall | 5/10 |
| 5-second read | A closed-test study-break app behind a Google sign-in (L01). "Tells you when to take a study break, and why" is clear. |
| Where I'd quit | X1, at "Who can join · Anyone interested, on a Mac". If I got past that, at X2 step 4: "If Google says 'Google hasn't verified this app', click Continue." I won't click through that warning to hand over sleep, heart rate and HRV. |
| P(still running in a week) | 0.10 on my ThinkPad (only the browser, and the join page says Mac). 0.35 if I had a Mac. |
| P(I'd recommend it) | 0.15, to a Mac-using classmate with a Fitbit who reads See why and doesn't mind a 2 h session being cut at 38 min |
| P(I'd consent to the data it asks for) | 0.45. Yes to the tracker readings staying local. I'd refuse "Agree and join", because it bundles "rough mouse paths" and IP into one switch (X3), and I'd refuse classes on the leaderboard (L32). |
| If it vanished tomorrow I'd be | not disappointed |
| What I'd use instead | The Fitbit app for sleep, and my own "no new bug after 11:30" rule, which I break about half the time `[my story]` |

**Since last time** (ledger open asks, marked at the Mac 7-day week on 2026-12-01):
- **One source of truth for every number** ◐. The Week averages reproduce: (80+80+78)/3 = 79.3 → "79%". Mac Today's "38" matches the card: 0.25 ÷ 0.60 × 90 = 37.5. So do M03's "in about 36 min of study" at 1 min in, and its "Break meter 3%" (1/37.5 = 2.7%). Two things still don't. (a) Today's "Sleep debt: about 1 h 35 min of shortfall across the last 3 nights" (L03/P02): from L09 (6h07, 5h38, 7h36 against 7h02) I get 55+84 = 2 h 19 with shortfalls only, or 2 h 19 − 34 = 1 h 45 net. Neither is 1 h 35. (b) M21 says "5 minutes away counts as a break… the break score starts again when you're back". But M04, right after "You were away 11 min… counted it as a break", still shows "Break meter 6%". M05, after M07's 7-min screen lock, says "that break was short, so Halftime still counts 38 min of load". M17 finally explains it ("10% of it is last night's sleep, your tiredness and the day so far: a break doesn't lower that part"), so M21's "starts again" is the line that's wrong.
- **Stop for tonight after 11 pm** ❔. It's promised in X2 ("Late in the evening it asks 'Time to stop for tonight?'"), but no frame shows it. M13 offers "3 h" with no clock-aware line.
- **Week row: late session → that night's sleep** ⬜. X5: "It splits those days by the night before". That's still night → next day, never my 1 am session → that night.
- **Hit rate under "How sure"; what "adjusted by your last sessions" means, with n** ◐. The mechanism is now explained: M01 "moved from 60 to 38 min (breaks you took early make it sooner)", M16 "Not tired yet: Breaks will come a little later next time". There's still no n and no hit rate: M05 "Your threshold is 0.25, set by your last sessions."
- **Cut "Keep going."; stop promising "once" while re-asking** ✅. The M05 buttons are "Start break · Not now · See why · Looks wrong". X2 says "asks once more later (15 minutes, or 10 if you said you're busy)", and M16 says "Ask again in 10 minutes".
- **A missing night isn't a rested night** ◐. M01: "No sleep logged for last night, so this is study time alone." Honest copy. But "study time alone" gives the same sleep term as a perfect night, and I can't see a "Fitbit hasn't synced, keeping earlier nights" state.
- **Linux** ⬜ worse. X1: "Anyone interested, on a Mac". X2: "macOS 13 or newer". P01 says "runs on a laptop", and L06 says "Open /v2 without ?demo to study for real", so maybe a browser works. Nothing tells me.
- **Retention / where it goes** ⬜. L26/P30: "How long the team keeps data isn't set yet." There's no server location, and no retention for the Ask-to-join IP (L02).
- **Escalation links** ✅. L36/P40 have CPS "212-854-2878" (24/7), Lerner hours, 988 and 911. The number is right `[source: https://www.health.columbia.edu/content/self-help-and-crisis-resources]`.
- **"Nothing is shared" vs the server passing readings through** ◐. L25 says "Off: nothing leaves this computer". X3 says "Halftime's server passes them from WHOOP or Google to you and keeps nothing". And the AI summary, if I switched it on, still goes to OpenAI with sharing off.
- **Google scope strings** ⬜ worse. There are still no strings, and now X2 tells me to click past "Google hasn't verified this app".
- **Early-read break vs no-break comparison** ⬜. P03 shows "better 4 of 5 times" for Halftime's breaks only. The fixed-timer arm's answers are hidden, although "Pick for me (random)" exists (L31).
- **"Done for tonight" next to Start studying** ❔. M01 is 5 pm, so I can't tell. **Escalation flag logged** ❔.
- **One on-screen line on what the Mac reads** ✅, and better than I asked for (M21). But it adds "the front tab's address" (see I4).

---

## A. Before using it: me

**A1.** Body: a Fitbit Charge, worn mostly at night, and the Fitbit app's sleep screen. I look at total asleep and wake time, not the stages, because I don't trust stages from a wrist `[my story]`. Studying: a `todo.md` in each repo, Google Calendar for classes and TA office hours, a password manager, and no timer of any kind. Pomodoro apps never survived a debugging session `[my story]`. I pay for nothing. I let Fitbit Premium lapse after the trial because the "Sleep Profile" told me nothing my raw nights didn't `[my story]`.

**A2.** My last real day, last Thursday `[my story]`: the ML assignment, a shape mismatch in backprop. I started at 9:30 pm with headphones on and took no breaks. The bug was fixed at 12:50 am, and I was awake until about 2:30 replaying it. The last 90 minutes were mostly re-running the same notebook cell with one print statement changed. What I did about it: a 10 am coffee and a vow I broke on Sunday. Last week's nights from my Fitbit, all `[my story]`:
- Mon: stopped coding 12:15 am, asleep ~1:05, 6 h 10.
- Tue: stopped 11:00 pm, asleep 11:40, 7 h 20. My only good night.
- Wed: stopped 1:30 am, asleep ~2:20, 5 h 30, before a 9 am lecture.
- Thu: stopped 12:50 am, asleep ~2:30, 5 h 05.
- Fri: no coding, asleep 12:30, 7 h 45.
- Sat: problem set until 1:10 am, 6 h 15. Sun: stopped 11:20 pm, 7 h 00.
The pattern I suspect, and can't prove: on nights I stop after midnight I lose more than the extra minutes. That's the link I'd want measured.

**A3.** At 11:40 pm that Thursday `[my story]` I skipped stopping because "one more print statement". It took 70 more minutes. What decided it was sunk cost, not tiredness. I'd have stopped if something had shown me that my post-midnight fixes take three times as long as my pre-11 ones. I believe that, but I have no number for it.

**A4.** It would have to make one call at about 11 pm, from my own past nights with an n: is the next hour likely to pay off, and what will it cost my sleep? And it can't interrupt a debugging stretch to say so. It has to run on Linux. And I have to be able to verify what it records: an open repo, or a local log I can `cat`, not a promise on a settings page.

**A5.** A browser focus extension: I removed it on day 1, the moment I read "read and change all your data on all websites" `[my story]`. A sleep app: I deleted it after two nights when it asked for the microphone "for snore detection" `[my story]`. Both times the permission was the problem, not the features.

## B. Five-second test (L01, P01)

**B1.** A study-break app in a closed test, for students, gated behind Google. It would tell me when to stop, and why. On the iPhone (P01) it's "Halftime runs on a laptop for now", so on my phone it's only a demo.

**B2.** First: the headline "Halftime tells you when to take a study break, and why." Second: the black "Sign in with Google" bar. Third, which is what I actually read: "Halftime gets your name and email from Google, only to check you're in the test. Not your Gmail, contacts or files." Then the two links: "Not in the test yet? Ask to join" and "Or look around a sample week first". The footer is "A class project (BINF 4070). A wellness tool, not medical advice."

**B3.** Gated.

**B4. What I expected vs what I saw.** I expected an OS line and a "where it goes" line, my two standing asks from November. L01 has neither: no "Mac only" and no storage line, only the Google line. On P01 I expected nothing and got an honest "Open this page on your laptop to study with it". That's fine, except "laptop" isn't "Mac", and that distinction only shows up two clicks later in X1.

## C. Landing page (only X1 and L01 were shown, not the full landing)

**C1.** It does: time breaks from study minutes plus sleep, with reasons, on a Mac (X1, X2). It doesn't: run on Linux, run sessions on a phone (P01), or work without a WHOOP or Fitbit ("Halftime needs one to time your breaks", X1).

**C2.** The promise is "when … and why". I believe the "why": M15 prints "30 ÷ 90 = D* 0.333 × 0.60 = 0.200". I doubt the "when". Nothing shows that its timing beats a fixed 50/10 for me. The comparison arms exist in L31 but no result is ever shown.

**C3.** Wanted: "Not your Gmail, contacts or files" (L01) and "A slow start: at first it mostly says 'not enough data yet'" (X1). That's honest. Hesitated: "Anyone interested, on a Mac" and "How long it runs · Not set yet."

**C4.** How long the request form keeps my email and IP. Who reads "Anything else?". Where the server is. Whether there's a Linux path at all.

**C5.** An email saying I'm in. X2 confirms: "usually within a day".

**C6.** No. I'm not on a Mac, and I'd do it from the ThinkPad if I did it at all.

**C7. X1 in reading order.** "We're a student team testing Halftime, and anyone interested can join" reads as open. Then "Joining means: Installing Halftime on your Mac" closes it for me. "Connecting a WHOOP or Fitbit. Halftime needs one" is fine, I have a Charge. "No cost, and you can stop whenever you want" is fine. Then the facts table, "Who can join · Anyone interested, on a Mac", is the line that answers my November ask, and the answer is no.

## D. Sign-up and setup (L01, L02, X1, X2, M21, X3 consent, L37, M13)

**D1.**
- **Sign-in page (L01).** I knew why it asked. Keep.
- **Ask to join (L02).** Email, tracker, "Anything else?" (placeholder "e.g. I study late, mostly orgo"). The IP line ("we also keep the IP address it came from") is honest but has no retention period. Change: add "deleted after N days".
- **Install (X2 step 2).** `curl -fsSL …/install.sh | bash`. I'd download it and read it first. There's no checksum, and nothing says whether the app is signed. "No Xcode, no git, nothing else to install" is a selling point to most people and a warning to me. Change.
- **Installer telemetry (X2).** "The installer tells the team it ran: your macOS version, Apple or Intel chip". Opt-out is `HALFTIME_NO_COUNT=1`. Fine as a disclosure, but it's missing from "Everything that's collected" (X3). Change.
- **First run (M21).** The best screen in the build for me: three rows of exactly what's read ("A number of seconds. Not which keys"; "Only that it happened, and when"; "Only if you pick distraction apps or websites"), and "It reads only while a session is running." Keep.
- **Consent (X3: "Agree and join" / "Keep not sharing").** All or nothing. I can't share sessions without "rough mouse paths". Change: one switch per row.
- **Sleep tracker (L37, X2 step 4).** "reads your sleep, resting heart rate and HRV, nothing else". Then "Tick both boxes (sleep, and heart rate & HRV)" and "click Continue" past Google's unverified-app warning. "Fitbit works only for Google accounts the team has added" (L37). Change. I'd stop here.
- **Distraction apps and websites (X2).** Optional, off by default ("Off until you tick one"; "Firefox isn't covered"). Keep.
- **Session setup (M13).** "Ready when you are": four rows, "More options" folded away, "Leave it out" for sleep. Keep.

**D2.** I'd hesitate at the `curl | bash` line. I'd quit at "Google hasn't verified this app". I'd hesitate again at "Agree and join", because one button covers mouse paths.

**D3.** The setup itself is the right length: M13 is one screen. Getting in is too long: request → wait a day → Terminal → Google → tracker OAuth.

**D4.** I'd refuse rough mouse paths, the leaderboard (it needs sharing; M09 "To join, turn on Share with the team") and calendar classes on the board (L32). I expected Google's exact scopes, a retention period and a server location, and wasn't shown any of them.

**D5.** A Mac break timer. Elapsed active minutes drive it. Sleep, tiredness and hours awake adjust it, and a threshold learns from my taps. That's sharper than the sign-in page's one-liner.

**D6.** I didn't connect anything. "Kept only on this computer" with "the server passes them … and keeps nothing" (X3) means my HRV touches their server, and I can't verify the "keeps nothing" part.

**D7. "Needed" vs what the test account did.** L37 and M08 say the tracker is "Not connected: needed to start a session". X1 says "Halftime needs a WHOOP or a Fitbit to time your breaks". Yet SETUP's test account had "no tracker connected, one typed 7 h night", and M13 shows "Last night's sleep 7 h · You logged it this morning" with a session started. So either typed sleep is enough and the copy scares people off, or the self-test bypasses a gate real users hit. I'd want the truth, because typed sleep is how I'd start: no OAuth until I trust it.

## E. First open

**E1.** Mac Today (M01): "First break after about 38 min of study". I'd tap "How it's worked out", except it isn't a link, it's a paragraph. Sample Today (P02/L03): "46". I'd tap "Sleep debt" to check it, and it doesn't open either.

**E2.** I saw no tour this round. I didn't miss it: M21 did the tour's honest job.

**E3.** Clear: the big number and its one reason. Confusing: "about 1 h 35 min" (see Since last time) and "60 to 38 min" with no n. Missing: any time-of-night awareness.

**E4. M01 line by line.** "No sleep logged for last night, so this is study time alone": honest. "with a threshold set by your last sessions: your usual first break moved from 60 to 38 min (breaks you took early make it sooner)": the first time this team has told me the number learns, and in which direction. "No sleep logged, study time from this Mac": a source line. "Halftime needs 7 more nights of sleep to learn what's usual for you": an n. Then a red "Test speed ×60" (plumbing, not scored). Expected vs seen: I expected "not enough data" to mean no number. Instead it gives 38 *and* says what's missing. That's better.

**E5. P02 vs M01, side by side.** Both say "First break after about". The sample says "Sooner than a usual 60 min, because of: Sleep debt". The Mac says "study time alone". On the phone, "Start studying" exists, but P01 says the phone doesn't run sessions, and X6 says the sample blocks it ("Open /v2 without ?demo to study for real"). On my iPhone the big black button is a dead end.

## F. Each screen

- **L01 sign-in.** Gate plus a privacy line. Eye on the headline, correct. Trust the "Not your Gmail" line. **Keep.**
- **L02/X1 Ask to join.** It works, but "How long it runs · Not set yet" and "on a Mac" make it a no for me. **Change:** retention for the email and IP; say "Linux: no" plainly.
- **X2 install guide.** Thorough. "What it can see" is the most complete list in the product, more complete than X3. **Change:** move its telemetry and URL lines into X3.
- **M21 first run.** Exactly what I asked for in November. **Keep.**
- **P01 phone.** "Halftime runs on a laptop for now." Honest. **Keep.**
- **P02/L03 Today.** "46 min… Sleep debt: about 1 h 35 min". The number and its reason first, which is right. The 1 h 35 doesn't reproduce. **Change:** make it tappable and show the three nights.
- **P03/L04 "Your sessions" patterns.** "afternoon 88%, evening 86%… 8 sessions (4 afternoon, 4 evening)". I reproduced it: afternoon (80+91.1+88.9+92)/4 = 88.0, evening (93.3+80+92+78)/4 = 85.8. Good. But "About the same at every time of day" claims every time of day from two buckets: no session starts after 7:35 pm, so 11 pm doesn't exist here. And "from your sessions on this phone", when P01 says the phone runs no sessions. **Change.**
- **P03 "After Halftime's breaks".** "better 4 of 5 times", n given, matches the 5 Halftime-timing sessions in 14 days (L11). But there's no fixed-timer arm next to it. **Change:** show both arms.
- **P03 Distractions.** "Discord 22 min across 4 sessions. Instagram: 10 min." The L11 rows add up to 10+6+12+1+6 = 35 min, against 32 named. 3 min are unexplained. **Change:** name "other".
- **L07/L08 session page.** "48 of 60 min… 1 break, 10 min… Longest stretch 28 min." 48+10 = 58 = 2:46→3:44. It closes. The footer "What Halftime recorded on this computer" is good. **Keep.**
- **L09 Week.** "Last 7 nights 6h57 on average". I summed 2,917 min / 7 = 416.7 → 6h57. Correct. **Keep.**
- **L10/X5 sleep vs studying.** "Only 8 nights so far, so this could be chance." It's honest, but it's 8 *days*, 3 against 5, with no interval. "Could be chance" isn't calibrated. **Change:** put a number on "chance".
- **L11/P12/L18 session list.** "out of view 5×" isn't defined anywhere and isn't in X3's list. **Change:** define it, and list it.
- **L14–L17 day pages.** "usually 92%… usually 44… the middle of your other 12 study days". 11 of the 12 are visible. The 13th is off-screen in every frame. Both pages' "usually" only work if it's about 27 of 30 min. Plausible, not checkable. "A pattern to notice, not a cause" is right. **Keep;** add "Show all" here too.
- **L19–L22 Board.** 20 sample users, labelled "sample" on every row. **Cut** for me: I won't share to get on it.
- **M10/X7 player sheets.** seas_stacktrace: 5h49+8h17+5h17 = 19h23 over 16 days = 72.7 → "1 h 13 min a day". Breaks 2+6+5 = 13 of 8+10+6 = 24. Points: Mon 7 is floor(32/12)=2, +2, ×1.4 = 5.6. All reproduce. One thing doesn't: premed's "×2.0" at 17 days means the streak bonus is capped, and the footer ("10% a day") never says so. The real problem is privacy: the sheet shows "started 12:40 am" and "Usually studies 7 pm to 2 am", but X3's leaderboard line only lists "study minutes per day … and the points". **Change** before any real player gets a sheet.
- **L25/L26 Settings.** Grouped, calm, "AI summary off" visible on the list. **Keep;** add retention as a row, not as the footer.
- **L27–L29/X3 What's collected.** "In short" is good. "Events carry a coded number for you instead of your email" is honestly pseudonymous, not "anonymised". But it misses the installer ping (X2), front-tab URL polling (M21), "out of view" counts, and start times on the board. **Change.**
- **L30/X4 Where your data lives.** Two columns plus the AI toggle. It leaves out the community chat's two OpenAI calls (they're only in X3), retention and server location. "write your insights" (X4) vs "write the summary" (X3), and "Session insights" are listed as kept locally. **Change.**
- **L31 Break timing.** "Pick for me (random)" is disclosed. **Keep.**
- **L32 More.** "Your classes would also show on the leaderboard." I'd refuse. **Change:** make that a separate opt-in.
- **L33/L34 Share on.** "On: what's listed under What's collected is sent". Clear. **Keep.**
- **L35 Delete.** It lists server, profile, chat, push and local. The best delete copy I've seen from this team. It doesn't cover the Ask-to-join email and IP, OpenAI's copies, or a confirmation receipt. **Change.**
- **L36 Talk to someone.** Real, specific, verified. "Halftime never contacts anyone for you." **Keep.**
- **L37 Sleep tracker.** "needed to start a session". Yet M13's test account started sessions on a typed "7 h" with "no tracker connected" (SETUP). **Change** either the copy or the rule.
- **M01 Mac Today.** "No sleep logged… study time alone". Honest. **Keep.**
- **M03/M04/M17 live session.** "Break meter 3%… At 100% Halftime suggests a break" is the clearest live state they've built. M17's "10% of it is last night's sleep, your tiredness and the day so far: a break doesn't lower that part" is the honest line M21 needs. One oddity: M03 at "0:01" shows "longest 5 min" and "4 min in distractions (Distract 2 min, VideoSite 2 min)", but M07 later says "Counted as study: Distract (2 min)". **Keep;** fix the Distract label.
- **M13 setup.** One screen. **Keep.**
- **M05 card.** "33 active min… still counts 38 min of load". Two minute counts on one card. 38/90 × 0.60 = 0.253 ≥ 0.25, so it checks out. "How sure" is a threshold, not a certainty. **Change.**
- **M15 See why.** "30 ÷ 90 = D* 0.333 × 0.60 = 0.200". I love that it shows the math. "D*", the 90 and the 0.60 aren't explained, and the tiredness term is below the fold `[from stills]`. **Keep;** label the constants.
- **M16 Not now.** "Busy right now" / "Not tired yet". Two honest choices. **Keep.**
- **M07 Done.** "No session data was sent: you're not sharing." A real receipt. But "Away from the Mac 19 min (2 of the breaks)" against 11 + 7 = 18 on the same screen, and "10 min break… Back after under 1 min". **Change:** label the actual length.
- **M08 Mac Settings.** "You chose 'Use it without sharing' on Dec 8, 2026 (consent version 6)". A dated consent record. **Keep.**

## G. The core loop (Mac stills only; I couldn't start a session in the browser: X6)

**G1.** M13: pick a length, sleep is pre-filled, tiredness optional, "Start the timer". It takes under 10 seconds `[from stills]`. The obstacle isn't the setup, it's the OS.

**G2.** It's sensible on paper: 33 active min at a 0.25 threshold. The reason is fully traceable. But "38 min" in a 2 h plan (M13) means three interruptions in a debugging session. I can't judge how the notification lands `[from stills]`.

**G3.** "Not now → Busy right now" during a debug. "Start break" only if I'm re-running the same cell. And since "Not tired yet" moves breaks later (M16), I'd tap that and watch whether the threshold actually moves.

**G4.** The two taps after a break, yes. "A better place to study?" (L08): I'd skip it, because I don't know what it's comparing to.

**G5.** Not better than nothing yet. It's better than a fixed timer only if 38 min is right for me, and no screen says how often it has been.

**G6. The loop moment by moment, with the arithmetic** (test speed ×60, so the clock times are seconds apart; I judged the minute values):
- **M13, setup.** "How long? … 2 h" selected, "7 h · You logged it this morning", tiredness "2". I'd pick 3 h for a debug night `[my story]`. Nothing on this screen knows it might be 11 pm.
- **M03, 1 min in.** "Your break comes at about 5:04 pm, in about 36 min of study." 37.5 − 1 = 36.5 → 36. "Break meter 3%": 1/37.5 = 2.7%. Consistent with M01's 38. The odd part: "longest 5 min" and "4 min in distractions" at 0:01 `[from stills]`.
- **M04, after 11 min away.** "Welcome back. You were away 11 min (no keyboard or trackpad), so Halftime counted it as a break." That's good, because I'd walk off for tea and not want to press anything. But "Break meter 6%" and "in about 35 min" mean the break didn't zero it. That contradicts M21's "starts again", and M04's own footer, "It fills as you study and drops after a break", doesn't explain it.
- **M05, the card at 63 min.** "33 active min since your last break (that break was short, so Halftime still counts 38 min of load) [1]. On its own, that reaches your break threshold." 38/90 = 0.422 × 0.60 = 0.253 ≥ 0.25, so it closes. The "short" break was M07's 7-min screen lock, which M21 says should count as a full break. "How sure: Your threshold is 0.25, set by your last sessions." No n. "WHY IT HELPS: … Zanesco et al. 2025 (meta-analysis, over 10,000 people)". I checked: it's a real individual-participant meta-analysis in *Psychological Bulletin*, 68 reports and more than 10,000 people, finding that mind-wandering rises over a task `[source: https://scholars.uky.edu/en/publications/mind-wandering-increases-in-frequency-over-time-during-task-perfo/]`. The citation holds.
- **M06, the break.** "10:00 · back by 5:05 pm · +5 min · End break · The study clock is paused while you're on a break." Clean. I'd use +5.
- **M15, See why (a second session).** "27 active min… still counts 30 min of load… and you rated your tiredness 3 of 5 [3]." Term 1: "30 ÷ 90 = D* 0.333 × 0.60 = 0.200". So tiredness and the rest must add ≥ 0.05, and that term is below the fold, so I can't finish the sum `[from stills]`. "Kaida et al. 2006 (lab study)" `[unverified]`. The session was set to "2" in M13 and reads "3 of 5" here and "Tiredness: 2 of 5" in M17. Possibly re-rated mid-session ("You can change it during the session"), possibly a mismatch. ❔.
- **M16, Not now.** "Busy right now · Ask again in 10 minutes" / "Not tired yet · Breaks will come a little later next time" / "Skip". This is the moment I'd actually see, mid-debug. "Busy" is the right exit. I'd want "Busy" to also stop the re-ask for the rest of the bug, and it doesn't offer that.
- **M17, after the break.** "Break meter 11%… 10% of it is last night's sleep, your tiredness and the day so far: a break doesn't lower that part." The best explanation in the loop. "Of your plan 50% · 60 of 120 min (+15 added)" agrees with L10's "Minutes added with Extend don't count against the plan". "Studied today 1 h 43 min" = M07's 43 + this session's 60 = 103. It closes. "Saved on this Mac."
- **M07, Done.** "43 of 120 min studied · No session data was sent: you're not sharing." Studied 43 + breaks 19 + distraction 2 = 64 min elapsed. Longest stretch 34 = 63 − 29 (the lock ended at 22+7). The break list doesn't add: "Away from the Mac 19 min (2 of the breaks)" vs 11 + 7 = 18. And the suggested break is headed "10 min break" but says "Back after under 1 min".

## H. The health layer

**H1.** "After shorter nights 79% of plan done… after usual nights 91%" (L10). My Fitbit app can't say that. It's the one thing here my watch can't do.

**H2.** I'd act on "Last night's sleep 6 h 07 min · 55 min less than usual" (P02). The arithmetic is right. I'd ignore the "Sleep debt 1 h 35" until it reproduces, and the 79 vs 91 until n is bigger than 3.

**H3.** No diagnosis. "A pattern to notice, not a cause" (L15) and "not proof of a cause" (P03) are the right tone. Nothing made me anxious.

**H4.** I expected it to tie my late finish to that night's sleep. It only goes night → next day (X5).

**H5.** No. The Week bars are thinner than Fitbit's sleep page, which is good, because they only carry what timing uses.

**H6. What Week and the day pages show me now.** L09: seven bars, "The red tick is your usual night (after 7 nights). An outlined bar is a shorter night: 45 min or more under your usual." The usual is "7h02 · the middle of your nights", with "21 nights you logged". Using the median, not the mean, is the right call for skewed sleep. L14: "The night before 5h38 · A shorter night: 1 h 24 min under your usual 7 h 02 min (the middle of your nights in the 28 days before)": 7h02 − 5h38 = 84 min, correct. L16: "7h17 · A usual night", which is 15 min over, so not shorter, correct. "Edit this night" is on both. What none of them show: a bedtime or a session end time. A day page has "Studying 48 of 60 min planned" and "2:46 pm · Pharm flashcards", but nothing about when I stopped relative to when I slept. My whole question lives in that gap.

**H7. What I'd need to see across days to believe a link.** At least 10 nights where I stopped after midnight and 10 where I stopped before 11. Each night's Fitbit sleep next to that night's last-session end, not the next day's. A difference with an interval, or "chance about X%", not "could be chance". And it has to say what it does with nights the Fitbit missed: dropped and counted, not silently treated as usual.

## I. Trust, privacy, control

**I1.** On the Mac: idle seconds, lock and sleep events, and, only if I pick them, the front app and front-tab URL, polled "every few seconds" (X2) and "never stored or sent" (M21). To the server, only if I share: sessions, answers, mouse paths, IP, profile, leaderboard, chat. Through the server but "keeps nothing": tracker readings (X3). To OpenAI: chat text plus username, always if I post (X3), and the session numbers including "sleep hours", only if I turn the summary on. My red line, heart-rate history to a hosted LLM, isn't crossed by anything shown. The app never says that OpenAI's API keeps abuse-monitoring logs "for up to 30 days" by default (moderations: none) `[source: https://developers.openai.com/api/docs/guides/your-data]`. Who sees it: "The four students on the project team" (X3), plus every user for the board and chat.

**I2.** "Keep not sharing", the tracker connected only if Google's warning goes away, the AI summary off. I wouldn't use chat.

**I3.** Yes. The toggle (L25), Delete (L35), "Not now" (M16) and the consent date (M08) are all one tap from Settings. Uninstalling (X2: "drag it … to the Trash") doesn't say whether local nights and readings go with it.

**I4.** Vague: "Never collected: … browsing history" (X3) next to "asks that browser for the front tab's address every few seconds" (X2). Reading my URL is collecting it, even if only the minutes are kept. Over-promised: "Use it without sharing and nothing is shared from this computer" (L27), when sign-in sends my email, readings pass through the server, and the summary reaches OpenAI if I switch it on. Missing: retention, again. Leaving the US after the study `[my story]`: Delete covers their server and this computer, but not the Ask-to-join IP or OpenAI's copies, and I'm told no date.

## J. Across days

**J1.** I can't tell. This round was one simulated afternoon (SETUP: "more than one simulated day" not covered).

**J2.** On a second day I'd open Week first, to see whether last night shows as "shorter".

**J3.** Day 3: if a Linux path existed. Day 7: a row tying my 1 am stops to that night's Fitbit sleep, with n. Stop: the first 38-min interruption in a debug where "Busy" doesn't move the next ask.

**J4.** On a Mac I don't own, weeknights 9 pm–1 am, 3–4 times a week. On my real ThinkPad, zero. On my iPhone, a 20-second Week check in the morning, if it showed my nights, which it doesn't (P01).

**J5. What across-days evidence this build could show, and doesn't yet.** The sample fortnight is built for it: L11 lists 13 sessions over four weeks, both arms ("Halftime timing" / "fixed timer"), and L10 compares 3 short-night days with 5 usual ones. What I'd want on day 7 is a threshold history: M01 says "moved from 60 to 38 min", but from how many sessions, and did "Not tired yet" ever move it back? Nothing shows that path. On day 14, an arm comparison: the fixed-timer sessions (Sat 28, Fri 27, Thu 26, Mon 23, Sat 21, Thu 19 on P19) against the Halftime-timing ones, on plan-done and on "Spot on" rates. Both sets of numbers exist, and no screen puts them side by side.

## K. Value, retention, willingness

**K1. Sean Ellis:** not disappointed.

**K2.** P(1 week) **0.10**: Linux. P(1 month) **0.03**. P(during exams) **0.05**: exam weeks are exactly when I'd want "stop for tonight", and I haven't seen it work.

**K3.** It would sit next to the Fitbit app and replace nothing. It would try to replace my 11:30 rule, and that rule at least runs on Linux.

**K4.** No. I'd pay $0. It would take a Linux build and an open collector I can read.

**K5. UMUX-Lite:** "Its capabilities meet my requirements" **3/7**. "It is easy to use" **5/7**.

**K6. SUS:** 1 use frequently **2** · 2 unnecessarily complex **2** · 3 easy to use **4** · 4 need technical support **2** (`curl | bash`, the unverified-Google click-through) · 5 well integrated **3** (the Mac reads everything, the phone runs nothing) · 6 too much inconsistency **4** (1 h 35 vs my 1 h 45; "starts again" vs "still counts 38"; "this phone") · 7 learn quickly **4** · 8 cumbersome **2** · 9 confident **3** · 10 needed to learn a lot **2**.
Odd items: (2−1)+(4−1)+(3−1)+(4−1)+(3−1) = 1+3+2+3+2 = 11. Even items: (5−2)+(5−2)+(5−4)+(5−2)+(5−2) = 3+3+1+3+3 = 13. (11+13) × 2.5 = **60.0**.

**K7. NPS:** **3**. I'd show a friend M15's formula and M21's list as examples of honest design. I wouldn't tell her to install it.

## L. Sharing and who it's for

**L1.** Not yet. To a Mac-using labmate: "It tells you when to break and prints the formula. Don't turn on sharing, it includes mouse paths."

**L2.** A Mac user with a Fitbit, studying in 45–60 min afternoon blocks (like the sample: every session 2:14–7:35 pm), who wants a reason before breaking and doesn't mind a 38-minute default.

**L3.** Linux and Windows users (X1). Anyone who debugs in 3-hour stretches and resents interruption. Anyone who won't click through "Google hasn't verified this app". And anyone who'd mind classmates seeing "started 12:40 am" if real sheets look like X7.

**L4.** "A Mac break timer that shortens when you've slept less, and shows its math."

**L5. Who it's built for, judging from its own sample.** The sample user studies "Pharm flashcards", "Orgo problem set" and "Calc practice exam" (P11). Every session is 36–56 minutes in a 45–60 minute plan, all between 2:14 pm and 7:35 pm (L11). Her distraction is Discord or Instagram (P03). That's a pre-med doing recall work in daylight, and the defaults fit her: a 46-minute first break lands inside her plan. The sample *player* closest to me is seas_stacktrace, "Usually studies 7 pm to 2 am", who "took 13 of the 24 breaks Halftime suggested" and only "2/8" last week (X7). She's ignoring the app three times out of four, and the sheet never asks whether that's because the breaks come at the wrong time. That's me in the data, and the product hasn't noticed her.

## M. After the mission reveal

**M1.** The mission says "today only sleep changes the break timing; heart rate and HRV are shown as context." The app says otherwise. M01: "adds up your study time, sleep, hours awake, tiredness and today's studying". M15: tiredness "3 of 5" helps reach the threshold. M05: "Not used: … HRV (no WHOOP or Fitbit connected)" implies HRV is used when connected. One of those is wrong, and for me it decides whether reading HRV (L37) is justified. Where it lives up to the mission: Week's sleep → plan-done comparison with n (L10), and day pages that say "not a cause". Where it doesn't yet: the bridge is one-way and daily. No screen links what I do at the laptop tonight to the body tonight. My scores stand: the mission explains intent, it doesn't change what I saw.

**M2.** Late stop time → that night's sleep onset and duration, which is the direction I live `[my story]`. Second: sleep debt → how long until my re-run-the-same-cell loop starts.

**M3.** On the laptop: session end time, idle-gap pattern in the last 30 min (the M21 signals are enough), and actual vs planned length. Fitbit: sleep onset and duration only. No URLs, no app names, nothing new.

**M4.** Closest: L10/X5 (with n and method "link-v0") and M15's formula. Distractions from the mission: the Board and player sheets (L19–L24, M10), the chat's AI review, "classes today".

**M5.** One line in Week, with n and a chance figure: "On 6 of 9 nights you stopped after midnight, you slept 50 min less than on nights you stopped before 11 (n=9; a gap this size appears by chance ~20% of the time)." Then change the 11 pm card, not the score.

**M6. Mission vs specific screens.**
- "Productivity layer (… on your laptop and phone)": the phone has no productivity layer. P01: "Halftime runs on a laptop for now", while P03 claims "your sessions on this phone". The mission is ahead of the build, and the copy pretends otherwise.
- "Health layer (your sleep and body, from a watch or ring)": sleep, yes (L09, L14). "Body" means HRV and resting HR, read by L37's Fitbit scope and shown on none of the frames I saw. So the "context" the mission promises isn't visible, only collected. If it's context, show it. If it isn't shown, don't read it.
- "When a break would actually help": nothing measures whether a break helped except self-report ("better 4 of 5", P03) and "Break timing · Spot on" (L08), both from one arm. M16's "Not tired yet" is the only outcome signal that feeds back.
- "Still researching which metric": X5's "Method: link-v0" and "It needs 7 logged nights and 5 study days" is the right shape for research. It's the only screen that reads like the mission.

## N. Wrap-up

**N1. Liked:**
1. M21's three-row "What this app reads from your Mac", with "macOS won't ask for Accessibility or Screen Recording".
2. Arithmetic that closes: M05's 38/90 × 0.60 = 0.253 vs 0.25, L10's 79/91, X7's points to the decimal, M17's "1 h 43 min" = 43 + 60.
3. M07's "No session data was sent: you're not sharing" and M08's "consent version 6" date: receipts I can check.

**N2. Disliked:**
1. "Anyone interested, on a Mac" (X1), and still no Linux.
2. "Everything that's collected" (X3) without the installer ping, the front-tab URL polling, "out of view" or board start times.
3. "If Google says 'Google hasn't verified this app', click Continue" (X2).

**N3.** Pointless: the Board for anyone not sharing (M09), and "A better place to study?" (L08). Overdone: three places that each list part of the data (X2, X3, X4), each missing something the others have.

**N4.** Retention and server location. Scope strings. A hit rate. A Linux or browser path. An after-11 pm card I can actually see.

**N5.** MEH on a Mac, I'D QUIT on my ThinkPad, at X1 "on a Mac". On a Mac I'd quit at X2's unverified-app step.

**N6. Scores:** Clarity 8 (=) · Trust 6 (=) · Timing 6 (=) `[from stills]` · Useful 5 (=) · Control 7 (=) · Feel 7 (=) · Come back 4 (−1) · Overall 5 (=).
Trust is flat. It gained the reproducible card, the Week averages and the CPS links. It lost on X3's omissions, the 1 h 35, "this phone" and the mission vs the card. Come back dropped because "on a Mac" and "needed to start a session" now gate entry.

**N7. Fix list (ranked by what it would change for me):**
1. **One complete data map.** Fold the X2 lines (installer ping, front-tab URL every few seconds) and "out of view" into X3/X4. Add retention, server region, both OpenAI uses of chat, and the board's start times. This is what turns my "decline" into "Keep not sharing plus a tracker". You'd know it worked if a tester can answer "where does my front-tab URL go?" from X4 alone.
2. **Fitbit without the unverified-app click-through,** with the exact scope strings on L37. That's the step I'd quit at. You'd know from Fitbit connect completion.
3. **A hit rate and n under "How sure"**: "threshold 0.25 from 9 sessions; 6 of 9 suggested breaks rated 'spot on'". Without it, "60 to 38 min" is a black box. You'd know from "Looks wrong" taps going down.
4. **Make "Sleep debt" tappable, showing the three nights and the sum.** Either make a ≥5-minute away break reset the load, as M21 says, or rewrite M21 to match M17.
5. **A browser or Linux path, or "Linux: no" on X1/L01.**

**Cut:** "classes today" on the leaderboard (L32, X7).

**If you fix only one thing:** number 1, a single complete "where it goes" map: every signal, where it goes, for how long, including the URL polling and both OpenAI uses.

**N8. Questions for the team:**
- When I'm not sharing, does the AI summary request pass through your server, and is my IP logged there?
- Do auto-detected "Away from the Mac" breaks count as "breaks you took early" that move the threshold?
- Will real players' sheets show "started 12:40 am" and "Usually studies 7 pm to 2 am"?
- Which is current: the mission ("only sleep") or the card (tiredness, hours awake, HRV)?
- Does the web app at /v2 run a real session on Linux Chrome?
- Is "Distract" a distraction app or not? M03 lists it under distractions; M07 says "Counted as study".

## Moment-by-moment diary (one simulated afternoon, stills only)
- 4:50 pm · ThinkPad · L01 · from a friend's link · read the Google line · 🙂 clear and narrow.
- 4:51 · ThinkPad · L02 · opened Ask to join · IP kept, no "for how long" · 😕.
- 4:53 · ThinkPad · X1 · read "on a Mac" · this is where I'd actually stop · ❌.
- 4:54 · ThinkPad · X2 · read the guide anyway · `curl … | bash`, installer telemetry, front-tab URL "every few seconds" · 😕 thorough, but thorough in the wrong file.
- 4:55 · iPhone · P01 → P02 · sample Today · "46" and "1 h 35" · tried the math, couldn't make 1 h 35 · 😕.
- 4:58 · iPhone · P03 · patterns · reproduced 88/86 · then "sessions on this phone" · 😐.
- 5:00 · iPhone · P09–P12 · Week on the phone · bars readable, tap targets flagged small on Board (P22 "tap target under 24 px") · 😐.
- 5:02 · ThinkPad · L09–L10 · Week · 6h57 and 79/91 reproduce · 🙂.
- 5:05 · ThinkPad · L07–L08 · a session page · 48+10 = 58 min closes · 🙂.
- 5:08 · ThinkPad · L14–L17 · day pages · "usually" works only if a hidden session is ~27 of 30 · 😐.
- 5:12 · ThinkPad · L19–L24, X7 · Board · seas_stacktrace's points add to the decimal · then "started 12:40 am" visible to all · 😕.
- 5:18 · ThinkPad · L27–L30 · What's collected, Where it lives · good "In short", missing retention and URL polling · 😕.
- 5:22 · ThinkPad · L35–L36 · Delete, Talk to someone · specific and real · 😀.
- 5:24 · Mac stills · M21 · the three rows · the screen I've wanted since November · 😀.
- 5:25 · Mac stills · M01 → M13 → M03 · 38, then "in about 36 min", "3%" · all consistent · 🙂 `[from stills]`.
- 5:26 · Mac stills · M04 → M05 · "counted it as a break" but meter 6%; card "still counts 38" · 😕 `[from stills]`.
- 5:27 · Mac stills · M15 → M16 · the formula, then "Busy right now" · I'd tap Busy · 🙂 `[from stills]`.
- 5:28 · Mac stills · M17 → M07 · M17 explains the floor; Done says nothing was sent; 11+7 ≠ 19 · 🙂 then 😐 `[from stills]`.
- 5:30 · X2 · "click Continue" on Google's warning · I'd close the tab · ❌.

## Score line
`ICP_3 | 2026-12-08 | ICP testing 2 (build b5bf007): sign-up, Settings, session insights, Done, Board player (laptop + iPhone + Mac stills) | MEH (Mac) · I'D QUIT (Linux) | Clarity 8 · Trust 6 · Timing 6 · Useful 5 · Control 7 · Feel 7 · Come back 4 | overall 5 | week 0.10 (Mac 0.35) · recommend 0.15 · consent 0.45 | one-fix: one complete data map: installer ping, front-tab URL polling, 'out of view', board start times, both OpenAI chat uses, retention, server region`

**Open asks for my ledger:** (1) one complete data map, including X2's installer ping and URL polling, "out of view", board start times, chat's two OpenAI calls, retention and server region; (2) Fitbit without "Google hasn't verified this app", with scope strings; (3) a hit rate and n under "How sure", and whether away breaks move the threshold; (4) "Sleep debt" tappable and reproducible, and M21's "starts again" squared with M04's 6% and M17's 10% floor; (5) Linux or a browser path, or say no on X1; (6) a Week row: late stop → that night's sleep, with n and a chance figure; (7) show the fixed-timer arm next to "better 4 of 5"; (8) player sheets show no start times or usual hours until consent says so, and no classes on the board; (9) the mission vs the card: which inputs change the timing; (10) "this phone" copy fixed on P03/P08/P33; (11) Delete covers the Ask-to-join record and says what happens to OpenAI copies; (12) typed sleep vs "needed to start a session": which is true; (13) still open: stop for tonight after 11 pm (❔), retention (⬜), escalation flag logged (❔).