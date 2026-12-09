---
title: Design Crit Log
category: 09-design
tags: [frontend, evaluation]
sources: [".claude/skills/crit/SKILL.md"]
summary: "Taste log (what the team picked or rejected) plus one row per /crit: designer vs blind scores, flagged gaps, slop grade, top fix."
base_confidence: 0.5
lifecycle: draft
lifecycle_changed: 2026-11-04
tier: supporting
created: 2026-11-04T23:00:00Z
updated: 2026-12-08T23:45:00Z
---

# Design Crit Log

## Taste log

One row each time the team picks or rejects a design direction. **Team-stated** rows never fade. **Inferred** rows lose weight ×0.95 a week when read and go stale after 12 weeks. When a new brief goes against a strong row, `/uiux`, `/mockup` and `/crit` flag it and ask whether to update the log or treat it as a one-off. They never silently obey or override it.

| Date | What | Picked or rejected | Source |
|---|---|---|---|
| 2026-11-05 | Round 1 suggestion card (three calm, plain directions: white card, serif night mode, timeline) | Rejected | Team-stated (Heramb: "very boring", "very basic"; wants something out of the box, built on what competitors do best) |
| 2026-11-05 | Round 2: bold concepts, each with one signature move (Halftime game clock, morphing Island, Flip for the receipts) | Island picked | Team-stated (Heramb: "dynamic island + the previous B design was good") |
| 2026-11-05 | Round 1 B "Forecast": the session drawn as a line (started, now, a walk slot, the next class) | Picked, to combine with the Island | Team-stated (same message) |
| 2026-11-05 | "How it works" as a scroll experience: A "The thread" (one line becomes the story), B "The halftime board" (split-flap scoreboard), C "12:40 am" (a room at night) | A picked; B and C not chosen | Team-stated (Heramb: "lets do A") |
| 2026-11-06 | Trust sections as experiences: D "The sorter" (scroll) and E "See what it sees" (tap), same cards and words | Mix picked: E for "What it reads", D for the honesty and joining cards | Team-stated (Heramb: "Mix: E then D") |
| 2026-12-08 | Dark mode for Halftime for Mac (`design/mockups/mac-dark-mode/`): A "Lamp off" (all dark, card lifted), B "The card keeps the light on" (dark page, paper card), C "Paper stays" (light by choice) | A picked; B and C rejected | Team-stated (Heramb: "Lamp off looks great"; plus a one-click light/dark button in the title strip). [[20-decisions/adr-009-mac-dark-mode]] |

## Crit log

One row per `/crit`. **Delta** = the designer's score minus the blind reviewer's. A delta over 1 on any criterion is flagged. Two flagged crits in the last five raise a **calibration alarm**: the designer's self-scores aren't trustworthy yet. Rubric: [[09-design/ui-ux-quality-bar|UI and UX quality bar]].

| Date | Subject | Designer overall | Blind overall | Flagged criteria | Slop grade | Top fix |
|---|---|---|---|---|---|---|
| *none yet* | | | | | | |

## Related

- [[09-design/09-design|Design hub]] · [[09-design/steal-library|Steal library]] · [[11-engineering/ai-skills|AI skills toolkit]]
