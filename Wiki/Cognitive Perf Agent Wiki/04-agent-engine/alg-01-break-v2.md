---
title: "ALG-01 break-v2: when to suggest a break, and for how long"
category: 04-agent-engine
tags: [ml, agents, physiology, students, design-doc]
sources: ["site/assets/break.js", "research/algo/ALG-01-break-v2/sim.mjs", "research/algo/ALG-01-break-v2/output.txt"]
summary: "break-v2 (revised 2026-12-03): Two-Process sleep pressure P = 1−(1−S)(1−W)(1−0.35C), cumulative recency-weighted 3-night sleep debt with a 7 h healthy baseline floor, HRV after 7 nights with 0.08 SD floor and 0.5 SD deadzone, 15-min minimum stretch, 10-min micro-break reset, and composite 10/15/20 break length."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-12-03
tier: core
created: 2026-12-01T22:00:00Z
updated: 2026-12-05T21:00:00Z
relationships:
  - target: "[[12-research/break-v2-evidence]]"
    type: derived_from
  - target: "[[12-research/break-decision-formula]]"
    type: supersedes
---

# ALG-01: break-v2

```
ALG-01 — break-v2  · status: adopted for new sessions · owner: Raghavan + Alexa revision (2026-12-03)
```

**Decision.** During a Halftime-timing study session: *keep going* or *consider a break*, checked every minute after the first 15 active minutes; when it suggests a break, it also suggests **10, 15 or 20 minutes**. The student can pick any other length.

**For whom, where, what they see.** Students and athletes on the Mac app, `/v2`, and the landing-page demo (`site/index.html`). Runs in the browser page (`site/assets/break.js`); plain code, no LLM. The student sees the card, its "See why" rows (each term and what it adds), and the suggested length with its reason.

## The rule

| Term | Formula | Weight | Evidence |
|---|---|---|---|
| D* study clock | `t ÷ (90 × (1 − 0.40·P))`, capped at 1 | 0.60 | E7, E6 |
| P Two-Process sleep pressure | `1 − (1 − S)·(1 − W)·(1 − 0.35·C)`, capped 0–1 | 0.15 | E1–E5, E9, E22 |
| S sleep shortfall | `(lastShort + max(0, 0.45·priorShort − 0.50·lastSurplus)) ÷ 300`, 0–1; `usual = max(420, ownMedian)` | (via P) | E3–E5, E23 |
| W hours awake | `(hours since wake − 14) ÷ 6`, 0–1 | (via P) | E4, E9 |
| C biological night | `0` during `06:00–22:59`; ramp `23:00 → 03:00` to `1.0` (`03:00–04:00`), taper `04:00 → 06:00` | (via P) | E9, E22 |
| F tiredness tap | `(r − 1) ÷ 4` | 0.10 | E10, E11 |
| L studied today | `(earlier today + typed "studied already" + t − 120) ÷ 240`, 0–1 | 0.10 | E8 |
| H overnight HRV | `clip((−z − 0.5) ÷ 1.5, 0, 1)` of `ln(RMSSD)` vs same tracker's 28 nights (≥ 7), `sd = max(sdRaw, 0.08)` | 0.05 | E12–E16, E24 |

`B = 0.60·D* + 0.15·P + 0.10·F + 0.10·L + 0.05·H`. Suggest a break when `B ≥ T` and `t ≥ 15`. E-numbers are rows in [[12-research/break-v2-evidence]].

- **t** is active minutes since the start or the last break. Minutes in apps the student marked as distracting are not counted (Mac app, C7).
- **T** starts at 0.40 and stays in [0.25, 0.60], as in v1. After **Not now**, an optional follow-up: *Busy right now* asks again in 10 min and leaves T alone; *Not tired yet* (or no answer, as before) moves T up by 0.02 after the session. A break the student takes before B reaches T moves T down by 0.02.
- **Break length:** composite load `q = clip(0.90·P + 0.45·F + 0.48·L, 0, 1)`. Below 1/3 → 10 min; from 1/3 → 15 min; from 2/3 → 20 min. The card names the highest weighted driver when > 10 min.
- **Floors and caps:** never before 15 active minutes; S, W, C, P, L, H each capped at 1; a 10-minute micro-break fully resets t (`t × (1 − min(1, breakMin ÷ 10))`).
- **Missing inputs count as 0**, so less data never brings a break earlier. With no data at all during the day (`06:00–22:59`) it is a 60-minute timer, the same as v1; late at night (`23:00–06:00`) the circadian `C` window still shifts the timer down appropriately even without a wearable.
- **Time away from the Mac (2026-12-05, Raghavan):** away stretches rest you less than a break you take. The first 5 minutes away don't wind t back; after that it winds back by (minutes away − 5) ÷ 15, so 10 min takes off a third and 20 min is a full reset. Reason: in one of Raghavan's 45-minute sessions, 8 away stretches each undid the build-up and no break was ever suggested. A design choice, not a study result. ^[inferred]
- **Version:** these maths (Alexa's audit, PR #2, plus the away rule) are labelled `break-v2.1` from 2026-12-05; sessions from Dec 1–5 are labelled `break-v2`.

## Card

- **Inputs:** Mac active time (idle ≥ 5 min or lock = break); WHOOP/Fitbit sleep minutes, wake time and RMSSD, or sleep typed by the student; the 1–5 tap; "studied already today" (typed, today only); distraction minutes from the Mac app.
- **Quality gates:** sleep usual = `max(420, median)` of up to 14 nights before the 3 judged (7 h healthy adult floor per AASM/SRS, E23; 7 h stand-in until 5 exist, labelled); HRV only against the same tracker; HRV needs ≥ 7 nights in 28 and floors sample SD at `0.08` (~8% CV) to avoid unstable small-N z-scores; a night edited by the student is used and marked "edited".
- **v0 rules (cold start):** with zero history, the 7 h stand-in and the fixed weights apply; no labels needed.
- **Baselines:** personal sleep usual (14 nights, floored at 420 min) and HRV (28-night look-back, 7-night learning, `sd ≥ 0.08`).
- **Abstain when:** no inputs beyond the clock: the card says which inputs weren't used and acts as a 60-minute timer (during daytime). "Not enough data" states elsewhere are unchanged.
- **Escalate when:** n/a for the break decision. The existing wellness disclaimer is unchanged.
- **Explain:** "See why" lists each row's value and exact formula (`(-z - 0.5) ÷ 1.5` for HRV, Two-Process `P`, etc.) and what it adds; the optional AI session summary (C3) may *describe* these numbers but never sets or changes them.
- **Upgrade path:** v3 = regularised logistic regression on pilot labels (break taken, focus better/same/worse after), participant-level time-aware splits.
- **Online test:** the pilot's existing Halftime vs fixed-timer arms; compare focus-after ratings and "Not tired yet" rate per version.
- **Metrics:** acceptance (taken / Not now / Busy), focus after, calibration of B against "Not tired yet". Acceptance alone is not evidence it helps.
- **Harms:** earlier breaks after chronic or acute short nights may feel naggy (the Busy answer exists for that); numbers about sleep can make anxious students more anxious (the copy states facts without judging); PPG-based HRV is less accurate on darker skin and during motion, so it keeps the smallest weight and a 0.5 SD deadzone; for athletes an HRV drop can mean good adaptation (E15).
- **Kill switch:** the version is stored per session; switching `fx()` back to v1 in `site/assets/v2.js` reverts new sessions. Owner: Raghavan, with the team.
- **Prior art:** WHOOP Recovery and Oura Readiness combine HRV, resting HR and sleep with undisclosed weights `[unverified]`; we use none of their scores.

## Offline simulation

Script: `research/algo/ALG-01-break-v2/sim.mjs` (no network, synthetic nights only; output saved next to it, identical on two runs). Usual sleep 7 h (except chronic 5.5 h row), woke 7:00, T = 0.40. Cells: v1 → v2 minutes to the first suggestion, v2's break length in brackets.

| Scenario | 2 pm, first | 2 pm, tired 5 | 2 pm, tired 1 | 2 pm, 4 h studied | 9 pm, 3 h studied | 9 pm, 3 h, tired 5 |
|---|---|---|---|---|---|---|
| Rested (7 h, usual 7 h) | 60 → 60 (10) | 38 → 45 (15) | 60 → 60 (10) | 45 → 49 (15) | 48 → 48 (10) | 28 → 35 (20) |
| 5 h last night | 53 → 43 (15) | 33 → 30 (20) | 53 → 43 (15) | 40 → 35 (20) | 45 → 36 (15) | 26 → 25 (20) |
| 5 h three nights running | 40 → 30 (20) | 25 → 19 (20) | 40 → 30 (20) | 31 → 24 (20) | 34 → 26 (20) | 20 → 16 (20) |
| Chronic 5.5 h sleeper (usual 5.5 h) | 60 → 36 (15) | 38 → 25 (20) | 60 → 36 (15) | 45 → 29 (20) | 48 → 31 (20) | 28 → 20 (20) |
| 2 h last night, normal before | 44 → 23 (20) | 27 → 15 (20) | 44 → 23 (20) | 33 → 17 (20) | 37 → 20 (20) | 22 → 15 (20) |
| 2 h three nights running | 40 → 23 (20) | 25 → 15 (20) | 40 → 23 (20) | 31 → 17 (20) | 34 → 20 (20) | 20 → 15 (20) |
| No data | 60 → 60 (10) | 38 → 45 (15) | 60 → 60 (10) | 45 → 49 (15) | 50 → 53 (10) | 29 → 39 (15) |
| Rested, HRV at usual | 60 → 60 (10) | 38 → 45 (15) | 60 → 60 (10) | 45 → 49 (15) | 48 → 48 (10) | 28 → 35 (20) |
| Rested, HRV well below usual | 45 → 53 (10) | 23 → 38 (15) | 45 → 53 (10) | 31 → 42 (10) | 35 → 42 (10) | 15 → 29 (20) |

Seeded fortnight (seed 20261201, 200 synthetic student-days), median [10th–90th percentile] minutes to the first suggestion:

| Last night | n | v1 | v2 |
|---|---|---|---|
| ≥ 6 h | 150 | 45 [32–60] | 45 [33–58] |
| 4–6 h | 35 | 45 [30–54] | 37 [23–44] |
| < 4 h | 15 | 39 [31–40] | 23 [17–24] |

v2 break lengths in that run: 10 min 66, 15 min 84, 20 min 50.

**What changed, in plain words:** 2 h of sleep brings the first break at 23 min vs 43 min after one 5 h night, and 3 consecutive 5 h nights accumulate to 30 min (instead of treating 3 bad nights identically to 1). Chronic short sleepers (< 7 h baseline) are anchored at the 7 h adult floor instead of getting zero sleep debt. Process S, hours awake (`W`), and biological night (`C`) compound smoothly rather than taking `max`, HRV requires `-0.5 SD` before registering (with an `0.08` SD floor), breaks never fire before 15 active minutes, and a 10-minute micro-break resets the stretch clock cleanly.

*Related:* [[04-agent-engine/algorithm-book|Algorithm Book]] · [[12-research/break-v2-evidence|break-v2 evidence]] · [[12-research/break-decision-formula|break-v1]]
