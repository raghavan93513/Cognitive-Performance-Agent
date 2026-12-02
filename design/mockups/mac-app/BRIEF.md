# Halftime for Mac: brief (2026-11-30)

Asked for by Heramb: a small native Mac app around `/v2` for a team-only pilot (4 MacBooks), following Peesta for Mac.
Build plan: `mac/PLAN.md`. **Mockup only. Nothing in the app changes yet.** Every number in the mockups is **sample data**.

## The person and the moment
A student mid-study at a MacBook (ICP_1 Maya, ICP_3 Anika), focused, who doesn't want to be interrupted, with Halftime's
window behind their notes. They meet these surfaces at four moments: the first launch, a running session glanced at in
the menu bar, a break suggestion arriving as a notification while they work in another app, and coming back to the
Mac after stepping away.

## Surfaces and their one question
| Surface | One question | Finding (largest thing) | Drawn by |
|---|---|---|---|
| Main window | What should I do right now, and why? | `/v2` as it is: the clock, then "Consider a break?" with its reason | `/v2` (web) in a native window |
| Menu bar | How long have I been going, and is a break coming? | `0:42` beside the mark, and in the menu "Break score 0.36 of 0.40 · about 2:58 pm" | Native (NSStatusItem, NSMenu) |
| Notification | Should I stop now? | "Consider a break?" with the reason in one line, Start break / Not now | Native (UserNotifications) |
| First run | What does this app see on my Mac? | "One thing this app reads from your Mac." | A local page in the app's window, styled like `/v2` |

## States covered
Main window: Today · studying · Consider a break? · back after being away (counted as a break) · on a break.
Menu bar: not studying · studying · break suggested · on a break.
Notification: arriving · Options open (Start break / Not now) · break's over.
First run: what it reads · the system's sign-in prompt · Google's own sheet (left blank: it's Google's page, not ours).

## Look
Fixed by `/v2` (`site/v2.html`): paper ground, ink type, a black card that speaks, and one mint accent that means a
break or rest. The type is Geist and Geist Mono. The pill-with-dot mark (`site/icon-512.png`) is the app icon and the
menu-bar mark. When a break suggestion is waiting, the menu-bar mark turns into the full-colour logo (black pill, mint
dot); the rest of the time it's a monochrome template image, like every other menu-bar item. Native surfaces (menu,
notification, system prompt) look like macOS, not like Halftime: they're the system's, and they should behave like it.

## Process notes (`/mockup`, honest about what was skipped)
- One direction, not 2–3. The look is already picked (`/v2`) and the native parts follow macOS conventions, so the
  open choices are behaviour and words, not style. If the team wants alternatives, the menu-bar title is the place to
  try them (clock only · clock + score · mark only).
- No Mobbin raid: the free tier doesn't allow it here. Precedents used from knowledge only `[described]`: macOS menu-bar
  timers that show the time as the title, focus tools that count idle time as a pause, and the system sign-in sheet
  used by apps that wrap a website.
- Not checked: real macOS rendering (these are HTML drawings of native surfaces), VoiceOver, and how it feels over a day.
