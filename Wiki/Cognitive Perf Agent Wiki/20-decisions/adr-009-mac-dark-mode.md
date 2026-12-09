---
title: "ADR-009 — Dark mode in Halftime for Mac (\"Lamp off\"), with a light/dark button"
category: 20-decisions
tags: [decision, design, mac]
status: accepted
decided_on: 2026-12-08
deciders: [Heramb Chaudhari]
sources: ["design/mockups/mac-dark-mode/index.html", "design/mockups/mac-dark-mode/BRIEF.md", "site/v2.html", "mac/Sources/Halftime/MainWindow.swift", "mac/Sources/Halftime/Config.swift"]
summary: "The Mac app follows the Mac's light or dark mode, with a one-click light/dark button in the title strip and View ▸ Appearance. Dark is \"Lamp off\": warm near-black, the card lifted a step."
base_confidence: 0.7
lifecycle: draft
lifecycle_changed: 2026-12-08
tier: supporting
created: 2026-12-08T23:45:00Z
updated: 2026-12-09T18:45:00Z
---

# ADR-009 — Dark mode in Halftime for Mac ("Lamp off"), with a light/dark button

**Decided by:** Heramb (the Mac app is his lane: "Halftime is the Mac app only", 2026-12-01) · **Team:** told, to confirm.

## Context
- **Locked to light.** Halftime for Mac always drew its window light (`window.appearance = .aqua`). At night, on a Mac
  in dark mode, it was the brightest thing on the screen.
- **A mark that vanished.** While a break was suggested, the menu-bar mark (a black pill with a mint dot) almost
  disappeared on a dark menu bar.
- **No earlier decision.** Nothing recorded on dark mode. `design/PRODUCT.md` says light or dark should be
  chosen for the scene (a library at night vs a bright café), not by habit.
- **The mockups.** On 2026-12-08 Heramb looked at three directions drawn on a Mac in dark mode
  (`design/mockups/mac-dark-mode/`).

## Options considered

| Option | For | Against |
|---|---|---|
| **A · Lamp off**: the whole window goes dark, warm near-black, the card lifted a step lighter | Fixes the brightest-thing-at-night problem; reuses `/admin`'s dark colours; the card still leads | The card loses today's black-on-paper contrast; "lifted" is quieter |
| B · The card keeps the light on: dark page, paper card | Keeps the card the opposite of the room in both modes | At 1 am the brightest thing on screen is the rest nudge |
| C · Paper stays: light window by choice, only the mark fixed | Smallest change (Mac app only) | A bright window on a dark desktop; people who chose dark mode notice |

## Decision
- **Direction A, "Lamp off",** inside the Mac app only (`html.mac-app`). Plain browsers and phones are unchanged.
- **First look:** match the Mac. If macOS is in dark mode, the app opens dark.
- **The button:** one click switches light ↔ dark. It sits at the right end of the window's title strip, on every
  tab. The person's pick is kept on that Mac.
- **The way back:** View ▸ Appearance ▸ Match Mac / Light / Dark.
- **The menu-bar mark:** the full-colour logo gets a light rim, so it reads on a dark menu bar.

## How it works
- The app sets the window's appearance: Match Mac, Light or Dark. It is saved in the UserDefaults key `Appearance`.
- WebKit passes the window's appearance to the page as `prefers-color-scheme`.
- The app's bridge copies that into `data-theme` before the first paint, so `/v2`'s dark colours apply with no light
  flash. The first-run and offline pages use the media query directly.
- The button only asks the app to switch (message `appearance`, `light` or `dark`).
- Older apps don't offer `halftimeMac.appearance`, so they show no button and stay light. That means the site can be
  deployed before or after the new app.

## Consequences
- `/v2` now has a dark set of colours to keep in step: new colours need a dark value. It lives at the end of
  `site/v2.html`'s styles.
- **Nothing changes in what's collected or in the consent text.** The look is stored only on the Mac.
- The Mac self-test checks the button, the switch, that the pick is kept, and that the page can't set anything but
  light or dark.

## Checked and shipped (2026-12-09)
- `tools/qa/dark-parity.sh` proves light and dark differ only in colour. It crawls every reachable screen in both looks with the app's real bridge (147 states, 1,056 clicks, 108 flips of the button), checks contrast and focus rings in dark, pixel-compares browsers and phones with `main`, and runs the Mac self-test light and dark.
- It found one bug: cards on a sheet vanished in dark (1.04:1). Dark sheets now lift them a step.
- At Heramb's request the dimmed session behind the break card now steps back by colour (`--muted`) instead of opacity, which put its text below AA in both looks.
- Pushed to `main`, a new Mac download built (build 2612091324) and the site deployed (Heramb, 2026-12-09). Installed apps are offered the update; until then they stay light.

## Amended 2026-12-09: "Midnight" (Heramb)
- Heramb found "Lamp off" too grey ("It's no color"). Three directions were mocked up on real screens (`design/mockups/mac-dark-mode-colour/`): A Midnight, B Lamplight, C Night garden. The recommendation was B. **Heramb picked A.**
- Dark is now a night-sky navy room (`--paper:#0E1320`, `--card:#161D2D`, `--line:#253049`, `--muted:#97A1B6`). Last nights on Week are moonlight blue (`#A9B8E8`) and the minutes to your first break on Today are mint. Mint, coral and periwinkle keep their meanings.
- **Then, the same day, near-black (Heramb: "make the dark mode colour towards black. dark blue looks bad").** The room is neutral near-black (`--paper:#101011`, `--card:#1B1B1C`, `--line:#2A2A2C`, `--muted:#9B9BA0`; `#0B0B0C` was too black for the dimmed backdrop behind sheets to show). The mint minutes and moonlight sleep bars from Midnight stay.
- The Mac window's background and its offline and first-run pages use the same near-black. That part needs a new Mac download; the page colours arrive with a site deploy. Pushed to `main` and the site deployed (Heramb, 2026-12-09); the window part waits for the next Mac download.

## Revisit when
- The team prefers B or C after using A at night.
- People can't find the button.
- Halftime comes back to phones or browsers. Then decide whether they follow the device's dark mode too.
