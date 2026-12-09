# More colour for the Mac app's dark mode (2026-12-09)

Heramb: "The dark mode is getting too boring. It's no color." Today's dark ("Lamp off", ADR-009) is warm grey with mint used only for breaks and studied minutes.

Each direction below is a small CSS file layered on the real app, not a redrawn picture. The screenshots are real `/v2?mac=1&theme=dark` screens at the Mac window size (600×860): Today, Week and Board (sample fortnight, synthetic), Settings, a live session, and the break card. `compare.png` has the four rows: now, A, B, C. Single screens are in `shots/`.

| | A · Midnight | B · Lamplight | C · Night garden |
|---|---|---|---|
| Room | night-sky navy (`#0E1320`) | warm brown-black (`#14110D`) | green-black (`#0D1513`) |
| New colour and its meaning | none; sleep bars turn moonlight blue | **amber = what to do now**: the main button, the tab you're on, the minutes to your break; sleep bars warm sand | **mint leads**: the main button, the tab you're on and the break card turn mint; sleep bars moon-blue |
| Mint still means a break | yes | yes | blurred: "Start studying" is mint too |
| Text contrast (muted on the page, on cards, on the break card) | 7.1 / 6.5 / 6.0 :1 | 6.8 / 6.2 / 5.9 :1 | 7.1 / 6.4 / 5.3 :1 |
| Risk | still quiet; may not fix "boring" | a second accent to keep disciplined | weakens mint's one meaning |

All three keep AA contrast for all text, have no gradients, glows or glass, and change colour only. They apply in the Mac app's dark mode only, so light mode, browsers and phones are untouched.

**Recommendation: B, Lamplight.** It's the one that clearly stops looking grey. It suits the scene (a desk lamp in a dark room at 1 am), and amber earns a job of its own ("this is the next thing to do") without taking mint's ("a break or rest"). A is the safe fallback if B feels too warm. C is the most colourful, but painting "Start studying" mint muddles what mint means.

**Picked: A · Midnight (Heramb, 2026-12-09).** It is now in `site/v2.html`, `mac/Sources/Halftime/Config.swift` and `MainWindow.swift`; the team still has to confirm it. It passed `tools/qa/dark-parity.sh` before it was committed.

**Then (Heramb, same day): "make the dark mode colour towards black. dark blue looks bad."** The navy room was dropped for neutral near-black (`#101011`). Midnight's accent touches stay: the minutes to your break in mint and last nights in moonlight blue.
