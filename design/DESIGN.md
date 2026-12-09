# Design decisions

Looks the team has picked, beside [PRODUCT.md](PRODUCT.md). Each one says who decided and where the colours live.

## Dark mode in Halftime for Mac: "Lamp off" (2026-12-08)

**Decided by:** Heramb (Mac app lane). **Team:** to confirm. **Record:** ADR-009
(`Wiki/Cognitive Perf Agent Wiki/20-decisions/adr-009-mac-dark-mode.md`). **Mockups:** `design/mockups/mac-dark-mode/`.

- **Scene:** a library or a dorm at night, on a Mac that's already in dark mode. The window shouldn't be the brightest
  thing on the screen.
- **First look:** the app matches the Mac. A one-click light/dark button at the right of the title strip changes it,
  and the pick is kept. View ▸ Appearance ▸ Match Mac goes back to following the Mac.
- **Scope:** inside the Mac app only (`html.mac-app[data-theme="dark"]` in `site/v2.html`). Browsers and phones are
  unchanged.

| Role | Light | Dark |
|---|---|---|
| Page (`--paper`) | #F4F3EF | #121211 (warm near-black) |
| Cards (`--card`) | #FFFFFF | #1C1C1A |
| The suggestion card (`.scard`) | #000 (`--night`) | #262521, lifted a step, with a #3B3A35 hairline |
| Text (`--ink` / `--muted`) | #141414 / #64625C | #F1F0EC / #9A978F |
| Accent (`--mint-ink`) | #0F5E46 | #8ED6BC |
| "Now" tick (`--now`) | #B42318 | #F07A6A |

Rules that carry over:
- **The suggestion card stays the strongest thing on screen.** In dark it's lifted lighter, not inverted to paper.
- **Night stays the darkest.** `--night` stays #000, under the lifted card.
- **Every new colour in `/v2` needs a dark value.** The dark set is the last block of styles in `site/v2.html`.
- **Switching is instant, with no animation.** It's a frequent action.
