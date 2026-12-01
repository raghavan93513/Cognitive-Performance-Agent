---
title: "ICP review: Mac app home screen, five layouts (2026-12-01)"
category: 25-journal
tags: [journal, users, icp]
sources: ["design/mockups/mac-app/home-layouts.html", ".icp-tests/2026-12-01-home-layouts/run-laptop/"]
summary: "Five synthetic testers on five Mac home-screen layouts (Now, A–D), tired and rested: 3 of 5 would quit because they can't install a Mac-only app (Windows, Linux); 2 MEH. Overall mean 4.4. A ranked first by 3 of 5 (Borda: A 21, D 18, C 17, Now 12, B 7); B last for 4. The 'A with plain statuses' idea ranked 1st or 2nd by all five. Top asks: a 'stop for tonight' option on a tired evening (3), the no-watch version (4), plain words ('kept 84 of 102 min' confused all 5)."
base_confidence: 0.3
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: supporting
created: 2026-12-01T05:30:00Z
updated: 2026-12-01T05:30:00Z
---

# ICP review: Mac app home screen, five layouts (2026-12-01)

> [!warning] A rehearsal, never evidence
> Five synthetic personas ([[03-users/personas/icp-personas]]), not real students. Their words never go into the writeup or demo as real users'.

Asked by Heramb: "which one do you think students will like and find useful?" Mode A (review) of `design/mockups/mac-app/home-layouts.html`: five layouts (Now, A Break first big, B Boxes first, C One card, D Checklist), each on a tired evening and a rested morning of one synthetic student, shot at the Mac window's real size (`.icp-tests/2026-12-01-home-layouts/run-laptop/`). Same brief for all five, run in parallel.

## Headline
**3 of 5 would quit before frame 1, because Halftime is Mac-only**: Diego (Windows + iPhone), Anika (Linux), Jordan (shared Windows laptop). **2 MEH** (Maya, Sam). Nobody HOOKED or I'D USE IT. Judged on the layouts alone, the panel prefers **A**.

## Scores
| Persona | Clarity | Trust | Timing | Useful | Control | Feel | Come back | Overall | Δ |
|---|---|---|---|---|---|---|---|---|---|
| ICP_1 Maya | 8 | 7 | 4 | 6 | 5 | 7 | 5 | 6 | +1 |
| ICP_2 Diego | 8 | 6 | n/a | 3 | 5 | 6 | 2 | 3 | −1 |
| ICP_3 Anika | 8 | 5 | 5 | 4 | 5 | 7 | 2 | 4 | = |
| ICP_4 Jordan | 8 | 6 | n/a | 4 | 6 | 3 | 2 | 4 | −1 |
| ICP_5 Sam | 7 | 6 | n/a | 4 | 5 | 6 | 4 | 5 | +1 |
| **Mean** | **7.8** | **6.0** | **4.5** (n=2) | **4.2** ⚠ | **5.2** | **5.8** | **3.0** ⚠ | **4.4** | |

⚠ mean ≤ 5: Timing (stills don't show the break moment), Useful, Come back. Come back is dragged down by Mac-only.

| P | Maya | Diego | Anika | Jordan | Sam | Mean | Spread |
|---|---|---|---|---|---|---|---|
| Still running in a week | 0.35 | 0.05 | 0.05 | 0.05 | 0.30 | 0.16 | 0.05–0.35 |
| Recommend | 0.25 | 0.10 | 0.15 | 0.15 | 0.15 | 0.16 | 0.10–0.25 |
| Consent to the data | 0.65 | 0.60 | 0.50 | 0.65 | 0.65 | 0.61 | 0.50–0.65 |

Consent rose for everyone who had a prior number (Diego 0.30→0.60, Anika 0.30→0.50) because it no longer sees apps, sites or keys.

## Layout ranking
| Persona | 1 | 2 | 3 | 4 | 5 | Sixth idea (A + plain statuses) |
|---|---|---|---|---|---|---|
| Maya | A | C | D | Now | B | 2nd (keep A's "because of" framing, rounded numbers, drop "long day") |
| Diego | A | D | C | Now | B | **1st** (keep the HRV number; "normal" on rested days) |
| Anika | D | Now | B | A | C | 2nd (beats D only with numbers kept, "about", and the source) |
| Jordan | A | C | D | Now | B | **1st, by a hair** (≤ 4 one-line bullets, HRV absent without a watch) |
| Sam | C | A | D | Now | B | 2nd (1st only without the black sleep tile and with HRV explained) |

Borda (5 for 1st): **A 21 · D 18 · C 17 · Now 12 · B 7**. A first for 3, C for 1, D for 1. **B last for 4**. Anika ranks C last.

## Quit map
- Before frame 1 ("an app for your Mac"): Diego, Anika, Jordan.
- Tired evening, the only button is "Start studying": Sam (frame 07). Jordan and Anika name the same gap.
- Day 3–4 of typing sleep by hand, or the first time 5+ minutes on paper count as a break: Maya.

## Where they disagree
- **Big number vs auditable table.** Maya, Diego and Jordan want A's one-second number. Anika calls A's bare "25" false precision (no "about", no source, no n) and wants D's inputs → result. Sam finds D a "report card".
- **Status words.** Diego wants checkable statuses with numbers. Maya and Sam hear "short / long day / low" as verdicts on their body. Jordan: at most 4, plain, no red.
- **The black sleep tile.** Sam: the morning-score dread, on top (cut it). Maya: three body alarms the night before an exam. Diego is fine with numbers.
- The split follows **device and background**, not taste: the three non-Mac users can't install it at all.

## Safety and trust flags (→ /plan-review safety lens)
- **Tired evening, only "Start studying"** (three short nights, 16 h awake, the plan done): Sam, Jordan, Anika. The app nudges a depleted student to keep going; no "stop for tonight".
- **Low HRV shortens the break with no range shown**: Anika calls it overstating a noisy one-night signal. Diego: after a lift day it's his legs, not his brain.
- **Resting heart rate "higher than usual"** is shown and used for nothing; it adds worry (Maya, Anika).
- **Campus counseling still not named** (Sam, 9th ask).

## The hardest truths
- Jordan: "It's a Mac app. I study on a shared Windows laptop, so none of these five screens will ever open for me."
- Sam: "On the tired evening, every one of the five says 'Start studying' and nothing else."
- Anika: "your own data says the sleep effect 'could be chance', yet the headline cuts my break from 60 to 25 min."
- Maya: "My orgo mechanisms and practice problems happen on paper. 'Studied today 3 h' would undercount me."

## Words that confused them
"kept 84 of 102 min" (**all 5**); "of 3 h planned" (4); how to "say you're tired" (4); "short nights lately" vs "5 shorter nights" vs the brief's three (Sam, Anika: the sample's 12-night link counts five); "2 h 18 a night" next to "2 h 23 less" (Maya, Jordan); "7h50" with a small h (Maya, Diego, Sam); HRV (Maya, Jordan, Sam); "usually 60": mine or a default? (Anika).

## Fixes
**If you fix only one thing:**
- Maya: ship A, and don't count paper minutes away from the keyboard as a break.
- Diego: run on his Windows laptop.
- Anika: show how "about 25 min" was worked out (rule or my data, with n) and how often it's been right.
- Jordan: Windows (or browser), with the no-watch home screen shown.
- Sam: "Stop for tonight" as big as "Start studying" on the tired evening.

**Ranked by how many named it:**
1. Show the no-watch / other-tracker version (typed sleep, Apple Watch, Oura, Fitbit, Garmin; HRV absent, not "no data"): 5
2. Plain words: replace "kept N of M min" and "of 3 h planned"; one shortfall number; say where to rate tiredness: 5
3. A non-Mac version (Windows, Linux or a browser): 3
4. A "Stop for tonight / done for tonight / short session then sleep" option next to Start on a tired evening: 3
5. Explain HRV in a few words or move it; cut resting HR from Home: 4
6. Say where 25 comes from ("about", rule vs my data, n): 1 (Anika); Diego asks for the break's length and what to do: 1
7. Don't count paper time as a break (ask on return): 1 (Maya); a "later" option: 2 (Maya, Jordan); a "Training today" line: 1 (Diego); name campus counseling: 1 (Sam)

**Cut:** layout B (4 of 5 last); the big black sleep tile (Sam); C's "This week" tile (Jordan, Anika); resting HR on Home (Maya, Anika).

## Since last time
- Fixed: no app, site or key tracking (all five note it); which timer you got (Sam); install target stated (Maya).
- Worse: platform. Windows (Diego, Jordan) and Linux (Anika) are now ruled out.
- Not fixed: Apple Watch (Maya), Garmin (Diego), training-aware HRV (Diego), counseling named (Sam), AI disclosure on screen (Anika), stop for tonight (Sam).

## The five cards (verbatim)

### ICP_5 · Sam Whitaker
On the tired evening, every one of the five says "Start studying" and nothing else. I've been awake 16 hours and I've done my 3 hours. Why is studying the only button?
Verdict MEH · Overall 5/10 · 5-second read: "A break timer that has opinions about my sleep." · Where I'd quit: 07-C-tired, the layout I like best. Three short nights, 16 h awake, "3 h studied", and the one button is "Start studying". There's no "stop for tonight". · P week 0.30 · recommend 0.15 (maybe to a thesis friend who owns a WHOOP) · consent 0.65 (minutes at my Mac without keys or sites is fine; I'd need to open "Sources & privacy" before I'd say yes) · If it vanished: not disappointed · Instead: the Oura app's morning number (which I dread) and a phone timer.
Since last time: counseling not fixed (9th ask; the home screen has nowhere it could ever show up) · HRV explained: not fixed ("A low HRV last night" is a reason in A, C and D; frames 1 and 5 add "41 ms" and "bpm" in 11.5 px type) · 1 am "stop for tonight?": not fixed, and now it hurts (the tired day is exactly that night, and the answer is "study 25 more minutes") · which timer: fixed · learning window: partly fixed ("this could be chance" is honest) · what the laptop reads: can't tell (in the brief, not on any screen) · sample label: partly fixed (the text still says "your WHOOP" and "your usual").
Run-through: 01 confused (the reason is one long sentence; "You kept 84 of 102 min": kept what?) · 02 ok ("reads like a person") · 03 ok (the big 25 isn't a grade; then the black "5 h" tile hits me like the ring's morning score) · 04 good ("A usual day, so a usual break." Best line in the set) · 05 quit (a giant white-on-black "5 h" first: my morning dread, on top) · 06 meh · 07 ok, then quit (fewest numbers; then "Start studying" is the only way forward) · 08 good · 09 uneasy ("short, short, long day, low for you" stacked up: a report card; "−2 h 18" in typewriter font reads like a debt) · 10 ok.
Brutal truth: the plan is done and it still pushes me on; "From your WHOOP" when my ring is an Oura; words I don't understand: "kept 84 of 102 min", "planned", "say you're tired" (where?), "Sleep lately" (how many nights?), "7 h 50" with a tiny h, HRV, ms, bpm.
Worked: C's headline; "A usual day, so a usual break."; "This could be chance"; D's "long day" is kind, not clinical.
Trust: nothing reads like a diagnosis, but the tired case's only answer is keep studying; it should say "or stop for tonight" and, when short nights keep going, be able to name a person.
Fixes: 1 "Stop for tonight" next to "Start studying", as big · 2 explain HRV in one line or drop it, and show my typed (Oura) version · 3 after about two weeks of short nights, a line naming campus counseling and how to reach it. Cut: the big black sleep tile (Now, A, B). One fix: a "Stop for tonight" button as big as "Start studying" on the tired evening.
Ranking: C · A · D · Now · B. Sixth idea: #2; #1 only if it drops the black tile and explains HRV in half a sentence.

### ICP_4 · Jordan Lee
I liked A for about two seconds. Then I reread the first line of the brief: it's a Mac app. I study on a shared Windows laptop, so none of these five screens will ever open for me.
Verdict I'D QUIT (I can't install it) · Overall 4/10 · 5-second read: A: "study 25 minutes, then break." Now and B: "a sleep report from a watch I don't own." · Where I'd quit: before frame 1, at "an app for your Mac"; on a borrowed Mac, at frame 1's "From your WHOOP" · P week 0.05 · recommend 0.15 · consent 0.65 · not disappointed · Instead: the phone timer, plus my shift schedule in my head.
Since last time: no watch first: not fixed (all 10 frames say "From your WHOOP"; no frame shows the typed version) · Windows: worse (Mac only) · counts only, no app names: fixed; phone-only went the other way · choose the timer on a hyperfocus day: partly ("sooner if tired", no "later, I'm in a groove") · after-a-shift moment: not fixed (the only button is Start studying) · no streaks: fixed, but "of 3 h planned" is a quota in disguise.
Run-through (1440×900, not my 1366×768): 01 😕 paragraph I'd skip; "kept 84 of 102 min": kept what? · 02 🙂 · 03 😀 a giant 25 read in one second; bullets scannable; the "say you're tired" line is missing · 04 😀 "A usual day, so a usual break." · 05 ❌ watch numbers first; the button may fall below a shorter screen · 06 😐 · 07 🙂 "2 h 23 less": 2 h 23 what? "This week" duplicates the Week tab · 08 🙂 · 09 😕 report card; "−2 h 18 a night" reads like a debt · 10 😐 the answer is the fourth thing I read.
Brutal truth: Mac only (asked for Windows in four reviews); every frame is the watch version (how does it know "16 hours awake" without a watch?); on the tired evening my real question is "should I stop and sleep?" and no layout offers that.
Worked: A's big number; "12 nights, so this could be chance"; no streaks; "Sooner if you say you're tired".
Trust: "2 h 18" next to "2 h 23" looks like two different numbers; "of 3 h planned" would feel like a grade; HRV lines are 11.5 px and unexplained.
Fixes: 1 Windows build (or browser) · 2 show the typed-sleep / no-watch home screen (HRV disappears, not "no data") · 3 a second option next to Start on a tired evening: "Short session, then sleep" or "Stop for tonight". Cut: "of 3 h planned" and C's "This week" box. One fix: let it run on Windows.
Ranking: A · C · D · Now · B. Sixth idea: #1 by a hair, if ≤ 4 bullets, one line each, plain words, no red, HRV simply missing without a watch.

### ICP_2 · Diego Ramírez
The A screen is the clearest thing you've shown me. I still can't install it, because I don't own a Mac.
Verdict I'D QUIT (no Mac) · Overall 3/10 (−1) · 5-second read: A, C: "take a break in 25 minutes." B: "a sleep tracker", until I scrolled to the answer. · Where I'd quit: before frame 1 (old Windows laptop, I study on my iPhone on the bus); with a Mac, the first lift day when "a low HRV last night" cuts my session · P week 0.05 · recommend 0.10 · consent 0.60 (up from 0.30: no apps, sites or keys) · not disappointed · Instead: my Garmin's sleep screen plus a phone timer.
Since last time: Garmin: partly (typing works; no Garmin, no team-watch warning) · training-aware: not fixed · who sees my data: can't tell · Screen Time / Instagram tracking: fixed · cut the 5-min walk at study hall: can't tell · phone study not counted: implied, not said · link split by practice / lift / off: not fixed ("could be chance" is honest).
Run-through: 01 😐 right answer, 3-line sentence I won't read after a double session · 02 🙂 · 03 😀 big 25, "usually 60", four bullets, one second · 04 🙂 "7h50" reads as one blob · 05 😕 · 06 😴 · 07 🙂 HRV number gone; "This week" empty · 08 🙂 · 09 🙂 the status column is what I'd check against my Garmin; answer pushed down · 10 😐 "Awake 1 h" plus blanks reads unfinished.
Brutal truth: Mac only, none of my studying counts; "a low HRV last night" after a lift day is my legs, not my brain; 25 minutes, then what? No frame says how long the break is or what to do.
Worked: A's big number with "usually 60"; "Sooner if you say you're tired"; "could be chance"; never seeing my apps or keys.
Don't get: "kept 84 of 102 min"; "of 3 h planned"; "1 session" for 3 h; how to say I'm tired; Mac minutes only?; the typed-sleep version.
Fixes: 1 run on Windows · 2 a training line that explains low HRV on lift days · 3 say what the break is under the number. Cut: layout B. One fix: make it run on the laptop I own.
Ranking: A · D · C · Now · B. Sixth idea: #1, with the HRV number kept ("41, usually 60") and "normal" on rested days; plus a "Training today" bullet.

### ICP_1 · Maya Okafor
A is the one I'd actually open before the library. But every sleep box says "From your WHOOP", and I wear an Apple Watch.
Verdict MEH (A alone is close to I'D USE IT) · Overall 6/10 · 5-second read: "A Mac timer that tells me when to take my break, and why." Under 5 s on A and C; about 10 on B. · Where I'd quit: on an exam-eve night, the first time 5+ minutes drawing a mechanism on paper counts as a break; before that, I'd stop typing sleep around day 3–4 · P week 0.35 · recommend 0.25 · consent 0.65 · somewhat disappointed · Instead: nothing; an energy drink at hour 3.
Since last time: Apple Watch: not fixed · Anki / PDF switching as distraction: fixed · phone face-down: partly · snooze until I finish: can't tell · what I install: fixed · opt out of short breaks in exam week: not fixed (25 min is my old Pomodoro bell; no "later") · Stored / Kept / Delete: can't tell · exam awareness: can't tell · nights behind each number: partly ("could be chance").
Run-through: 01 🙂 then one long sentence, then 5 h, HRV and resting HR: three body alarms the night before an exam · 02 🙂 calm · 03 😀 "exactly the sentence I asked for" · 04 🙂 · 05 😕 bad numbers first; I'd spiral before the answer · 06 😐 · 07 🙂 calmest tired screen; never says "usually 60" · 08 🙂 · 09 😕 report card · 10 😐 "Awake 1 h" took a second.
Brutal truth: the 5-minute keyboard rule doesn't fit studying on paper; "From your WHOOP" (I'd be typing, and on a tired night I won't); "2 h 18 a night" and "2 h 23 less" look like a typo.
Worked: no readiness percentage; A's "because of:" list; "could be chance"; runs on the screen I'm already looking at.
Trust: resting HR "higher than usual" adds worry and doesn't change my break. Don't understand: HRV; "of 3 h planned"; "kept 84 of 102 min"; how to say I'm tired; the grey "h" in "7h50".
Fixes: 1 don't count paper time as a break (ask "were you on paper?" on return) · 2 Apple Watch sleep, or one-tap typing pre-filled · 3 one shortfall number per screen; HRV in five words or off Home. Cut: resting HR and "kept 84 of 102 min" on Home. One fix: ship A, and don't count paper minutes as a break.
Ranking: A · C · D · Now · B. Sixth idea: 2nd; keep A's "because of" framing with rounded numbers, drop "long day".

### ICP_3 · Anika Sharma
The cleanest home screen you've shown me, and the first time the collection promise is narrow enough that I'd believe it. But it's Mac-only, and my laptop is a ThinkPad running Linux.
Verdict I'D QUIT (Linux; layouts alone MEH) · Overall 4/10 · 5-second read: "Break timer that shortens itself when I slept badly" · Where I'd quit: before frame 1 · P week 0.05 (0.20 on a Mac) · recommend 0.15 · consent 0.50 (minutes and sleep length yes; HRV and resting HR refused until it says whether hosted AI sees them) · not disappointed · Instead: the Fitbit app's sleep screen and a 50-min timer.
Since last time: app switches counted: fixed (new worry: is thinking time a break? does the trackpad count?) · what's recorded and where: partly (only in the brief) · AI disclosure: not fixed · Linux: worse · n and chance check: fixed in Now only · confidence on the number: not fixed (A drops "about").
Run-through: 01 good (answer, reasons, evidence; the last line is the most honest sentence yet) · 02 good · 03 confused (a 96 px "25" with no "about" looks more precise than it is) · 04 neutral · 05/06 neutral (my Fitbit app with the answer pushed down) · 07/08 neutral (source and evidence gone) · 09/10 good (inputs, values, statuses, then the result; I can audit it).
Brutal truth: "could be chance", yet the headline cuts 60 to 25 with no word on where 25 comes from; the tired evening offers only "Start studying" ("done for tonight" is my 11 pm decision); the source is missing from A, C and D (I have a Fitbit).
Don't understand: "kept 84 of 102 min"; "of 3 h planned"; "short nights lately" (5 or 3?); "usually 60" (mine or a default?); how to say I'm tired; what a "stretch" is.
Worked: no-apps/no-keys; n=12 with "could be chance"; the Sample data label; no diagnosis language; the arithmetic checks out.
Trust: one night's low HRV shortening the break with no range overstates a noisy signal; resting HR shown and used for nothing.
Fixes: 1 say where 25 comes from under the number (rule or my data, n, how often right) · 2 one line under Start: what it counts, and what AI sees · 3 "Done for tonight" next to Start on a tired evening. Cut: resting HR and C's "This week" tile. One fix: show how "about 25 min" was worked out.
Ranking: D · Now · B · A · C (C is the one I'd ignore). Sixth idea: 2nd; beats D only with numbers kept, "about", and the source shown.

## Related
- [[03-users/personas/icp-personas]] · the five ledgers in that folder
- `design/mockups/mac-app/home-layouts.html` · `mac/PLAN.md`
