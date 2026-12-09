# Simpler sign-up and a calmer Settings (proposal, 2026-12-08; built the same day)

Asked by Heramb: "make the overall signup process easier … the settings thing is a bit cluttered, let's simplify it so it won't be daunting." Walked on 94fb473 in a local test server (laptop browser at 800 px; the phone shows "runs on a laptop for now"), plus the Mac self-test's screenshots and code.

## 1. What a new person goes through today

| # | Screen | What it asks | Verdict |
|---|---|---|---|
| 1 | Mac first run, "What this app reads" | Sign in with Google | **Essential** (the Mac's own disclosure). Keep. |
| 2 | Google's sign-in sheet | Pick an account | Essential, not ours. |
| 3 | Browser only: sign-in page | Sign in **and** a 4-field "Ask to join" form, open below it | **Hide**: most people who open it are already invited. The form becomes one link, "Not in the test yet? Ask to join", that opens it (opens by itself after a "not invited" sign-in). |
| 4 | Today | "No tracker connected" card + Start studying | Fine. Gains a small "3 steps before your first session" note until they're done. |
| 5 | Consent, "Before your first session" | Agree and join / Use it without sharing | **Essential and explicit.** It's about 2,500 px of lists (3 screens). See team call B. |
| 6 | Username (only if they agreed) | 3–20 characters, checked by AI | **Can move later.** See team call A. |
| 7 | Connect your sleep tracker | WHOOP or Fitbit → their sign-in → back | Essential (Raghavan's rule, 2026-12-05). Keep. |
| 8 | Mac: Turn on notifications | Allow | Essential on the Mac (same rule). Keep. |
| 9 | Mac: Which apps pull you away? | Pick apps + websites, skippable | **Move later**: optional, all off by default. Offered once on Today after the first session, and always in Settings. |
| 10 | New session setup | 6 cards: length, sleep, timing, studied outside Halftime, tired, working on | **Shorten**: length, sleep and tired stay; timing, studied outside Halftime and working on go under "More options" (with a one-line summary of what's set). Same defaults, nothing removed. |

Before a first session on the Mac, for someone who shares: **8 Halftime screens + 2 outside sign-ins → 6 + 2** (7 with the username kept). In a browser: 6 → 5. Every first-run screen gets "Step 1 of 3" so the end is in sight.

## 2. Settings today

Web: 11 sections, about 1,900 px. Mac: about 50 controls, roughly 5,000 px (Account 4 rows · a two-column data list of ~14 lines · Share + full list · Permissions 4 rows · every installed distraction app as a switch · 12 website switches, a paragraph and an add field · 4 switches · a stepper and 5 timing chips · a "coming soon" calendar block · updates · Help 2 rows).

| Row | Verdict |
|---|---|
| Name + email, Username | Merge into one profile row at the top |
| Sign out, Delete my data | Stay on the main page, at the bottom (consent text says "Settings → Delete my data") |
| Two-column "what's sent / kept here" list | Move into Privacy (it's the short form of the consent list) |
| Share with the team (switch), Everything that's collected | **Stay on the main page**, switch default-off as now |
| Notifications, Sleep tracker, Connect/Disconnect tracker | Main page, one "Connections" group |
| Time away from this Mac (static) | Move into Privacy (it's a disclosure, not a control) |
| Distraction apps, websites, browser access, Nudge me | One row, "Distractions · 2 picked" → its own page |
| Bring to front, 20-20-20 | One row, "Reminders" → its own page |
| AI session summary | Privacy page (it sends numbers to OpenAI), default off as now |
| Break timing, Studied already today | One row, "Break timing · Halftime's timing" → its own page with both |
| Calendar (coming soon, both off) | Behind "More" |
| Check for updates (Mac) | Behind "More" (still in the Halftime menu too) |
| Talk to someone, Report a problem | **Stay on the main page**, Help group |

The main page becomes about 12 rows in 5 groups, one screen tall:

```
[Test Person · tester@example.com · username orgo_owl  ›]
SESSIONS     Break timing                  Halftime's timing ›
             Reminders (Mac)               Off ›
             Distractions (Mac)            2 picked ›
CONNECTIONS  Sleep tracker                 WHOOP ›
             Notifications                 On ›
PRIVACY      Share with the team           [ off ]
             Privacy and your data         AI summary off ›
HELP         Talk to someone               ›
             Report a problem              ›
             More                          Calendar, updates ›
             Sign out · Delete my data
```

Every control that exists today stays, on the main page or one tap below it. Deep links (menu bar "What Halftime reads", "Check for updates") open the right sub-page.

## 3. Team calls (need a yes before building; CLAUDE.md: consent and what others see are team decisions)

- **A. Username after the first session, not before it.** Today someone who agrees to share must pick a username before they can study (Raghavan, 2026-12-05; narrowed to sharers in S3). Proposal: ask after the first session ("Want to show up on the Board?"). Until then they're not on the Board or in chat; nothing else changes. Changes what others see → team call.
- **B. Consent screen: a short summary first, the full list one tap down.** Three plain lines (what's sent, what stays here, what's never collected), both buttons equal and visible, and "Read the full list" opening the exact same text, unchanged. Changes how consent is shown → team call. The alternative is to keep the full list open and only add the summary on top.

Safe without a team call (presentation only; same data, same defaults): sign-in page, step counter, apps step moved later, setup "More options", the whole Settings regrouping.

## 4. Decided (Heramb, 2026-12-08) and built

- Safe parts: **yes**, all built.
- A. **Username after the first session.** Sharing no longer waits for a username (this reverses N11 and S3); a note on Today after the first session, and a line on the Board, ask for one. Decided by Heramb; it changes what others see, so it's flagged for the team.
- B. **Summary on top, full list still open.** "In short" (three lines) sits above the unchanged full list; both buttons as before.
- Not built: the "3 steps before your first session" note on Today (the step counter on each screen does the job, and Today already says "No tracker connected").
- Result: first run 8 → 6 Halftime screens on the Mac, 6 → 5 in a browser (for someone who shares); setup 1,259 → 739 px with More options folded; Settings main page 1,923 → 1,124 px in a browser (about 5,000 → 1,300 px on the Mac), 15 rows in 5 groups.
