# Halftime for Mac in dark mode: brief (2026-12-08)

Asked for by Heramb: "show me the mockups first", before deciding what dark mode should do in the Mac app.
**Mockup only. Nothing in the app or the site changes.** Every number is **sample data**. Open `index.html`;
`?dir=now|a|b|c&state=today|nowatch|live|card|break|back|first|offline&mb=live|card` jumps to a frame.

## What's true today (read from the code)
- The window is locked to light: `window.appearance = NSAppearance(named: .aqua)` (`mac/Sources/Halftime/MainWindow.swift:69`),
  with `Config.paper` behind the page. `/v2` has one light set of colours plus 18 fixed ones; no dark styles. The
  first-run and offline pages are light HTML inside the Swift code. Only `/admin` has a dark theme.
- The menu bar is native and already follows dark mode, except the alert mark (black pill, mint dot,
  `AppDelegate.swift:610`), which nearly vanishes on a dark menu bar.

## The person and the moment
Maya (ICP_1) or Anika (ICP_3) at 11:58 pm, Mac in dark mode, notes in another window, Halftime behind them. The one
question is unchanged: *what should I do right now, and why?* The largest thing is still "Consider a break?" and its reason.

## Directions
- **As built today**: for comparison.
- **A · Lamp off**: the window follows the Mac. Warm near-black page (`/admin`'s dark values), the card lifted a step
  lighter with a hairline, last night's half the darkest thing on screen. Cost M; changes `/v2`.
- **B · The card keeps the light on**: same dark page, the card stays dimmed paper (#E6E4DE) with deep-mint text.
  Cost M; changes `/v2`. Against: the brightest thing at 1 am is the rest nudge.
- **C · Paper stays**: window unchanged on purpose; only the menu-bar mark gets a light rim. Cost S; Mac app only.
- All three fix the mark the same way (a light rim around the black pill).

## Contrarian check
1. Obvious: follow the system, invert everything (A). 2. Inverse: don't follow it; the product has one look (C).
3. Wrong genre: a reading app at night lowers contrast and warms the ground, rather than going pure black (A's warm
   #121211, off-white ink). 4. Illogical: keep the one card bright in a dark room (B).

## Precedents (from knowledge only, `[described]`; no Mobbin raid: free tier)
- Apple's dark appearance: elevated surfaces get lighter, not darker (A's lifted card).
- Reading apps' night themes: warm, off-white text, not pure white on pure black (A/B ground and ink).
- Writing tools with one fixed look in both modes (C's argument).
- Night navigation in map apps: the scene sets the mode, the one next action stays the brightest thing (B's argument).

## Process notes (honest about what was skipped)
- One review file with a direction switcher instead of one file per direction, so the three can be compared on one Mac.
- Shot at laptop size only (Mac surfaces): `.crits/2026-12-08-mac-dark-{now,a,b,c}/`. The tool's one ✗ is white on
  macOS's blue menu highlight (3.65:1), which is the system's own drawing, not ours.
- Not checked: real macOS rendering (these are HTML drawings), WebKit inside the app, VoiceOver, how it feels at night.
- No steal cards or wiki log line yet: this checkout is on the `phone-viewer` branch, which this session leaves alone.
