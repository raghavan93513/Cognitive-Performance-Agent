---
title: "ALG-01 break-v2: when to suggest a break, and for how long"
category: 04-agent-engine
tags: [ml, agents, physiology, students, design-doc]
sources: ["site/assets/break.js", "research/algo/ALG-01-break-v2/sim.mjs", "research/algo/ALG-01-break-v2/output.txt"]
summary: "break-v2: sleep shortfall uses the worse of last night and the 3-night mean up to 5 h, sleep pressure also adds directly, HRV after 7 nights at the smallest weight, break length 10/15/20 by fatigue. Seeded v1-vs-v2 simulation."
base_confidence: 0.55
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: core
created: 2026-12-01T22:00:00Z
updated: 2026-12-05T19:00:00Z
relationships:
  - target: "[[12-research/break-v2-evidence]]"
    type: derived_from
  - target: "[[12-research/break-decision-formula]]"
    type: supersedes
---

# ALG-01: break-v2

```
ALG-01 — break-v2  · status: adopted for new sessions · owner: Raghavan (decided 2026-12-01) · 2026-12-01
```

**Decision.** During a Halftime-timing study session: *keep going* or *consider a break*, checked every minute after the first 10; when it suggests a break, it also suggests **10, 15 or 20 minutes**. The student can pick any other length.

**For whom, where, what they see.** Students and athletes on the Mac app and `/v2`. Runs in the browser page (`site/assets/break.js`); plain code, no LLM. The student sees the card, its "See why" rows (each term and what it adds), and the suggested length with its reason.

## The rule

| Term | Formula | Weight | Evidence |
|---|---|---|---|
| D* study clock | `t ÷ (90 × (1 − 0.40·P))`, capped at 1 | 0.60 | E7, E6 |
| P sleep pressure | `max(S, W)` | 0.15 | E1–E5, E9 |
| S sleep shortfall | `max(usual − last night, usual − mean of last 3) ÷ 300 min`, 0–1 | (via P) | E3–E5 |
| W hours awake | `(hours since wake − 14) ÷ 6`, 0–1 | (via P) | E4, E9 |
| F tiredness tap | `(r − 1) ÷ 4` | 0.10 | E10, E11 |
| L studied today | `(earlier today + typed "studied already" + t − 120) ÷ 240`, 0–1 | 0.10 | E8 |
| H overnight HRV | `−z ÷ 2` of ln(RMSSD) vs the same tracker's last 28 nights, after **7** | 0.05 | E12–E16 |

`B = 0.60·D* + 0.15·P + 0.10·F + 0.10·L + 0.05·H`. Suggest a break when `B ≥ T`. E-numbers are rows in [[12-research/break-v2-evidence]].

- **t** is active minutes since the start or the last break. Minutes in apps the student marked as distracting are not counted (Mac app, C7).
- **T** starts at 0.40 and stays in [0.25, 0.60], as in v1. After **Not now**, an optional follow-up: *Busy right now* asks again in 10 min and leaves T alone; *Not tired yet* (or no answer, as before) moves T up by 0.02 after the session. A break the student takes before B reaches T moves T down by 0.02.
- **Break length:** take the largest of P, F and L at that moment. Below 1/3 → 10 min; from 1/3 → 15 min; from 2/3 → 20 min. The card names what made it longer.
- **Floors and caps:** never before 10 active minutes; S, W, L, H each capped at 1; a 15-minute break (or pause) fully resets t (shorter ones wind it back in proportion, as v1).
- **Time away from the Mac (2026-12-05, Raghavan):** away stretches rest you less than a break you take. The first 5 minutes away don't wind t back; after that it winds back by (minutes away − 5) ÷ 15, so 10 min takes off a third and 20 min is a full reset. Reason: in one of Raghavan's 45-minute sessions, 8 away stretches each undid the build-up and no break was ever suggested. A design choice, not a study result. ^[inferred]
- **Missing inputs count as 0**, so less data never brings a break earlier. With no data at all it is a 60-minute timer, the same as v1.

## Card

- **Inputs:** Mac active time (idle ≥ 5 min or lock = break); WHOOP/Fitbit sleep minutes, wake time and RMSSD, or sleep typed by the student; the 1–5 tap; "studied already today" (typed, today only); distraction minutes from the Mac app.
- **Quality gates:** sleep usual = median of up to 14 nights before the 3 judged (7 h stand-in until 5 exist, labelled); HRV only against the same tracker; HRV needs ≥ 7 nights in 28; a night edited by the student is used and marked "edited".
- **v0 rules (cold start):** with zero history, the 7 h stand-in and the fixed weights apply; no labels needed.
- **Baselines:** personal sleep usual (14 nights) and HRV (28-night look-back, 7-night learning).
- **Abstain when:** no inputs beyond the clock: the card says which inputs weren't used and acts as a 60-minute timer. "Not enough data" states elsewhere are unchanged.
- **Escalate when:** n/a for the break decision. The existing "Talk to someone" route and wellness disclaimer are unchanged.
- **Explain:** "See why" lists each row's value and what it adds; the optional AI session summary (C3) may *describe* these numbers but never sets or changes them.
- **Upgrade path:** v3 = regularised logistic regression on pilot labels (break taken, focus better/same/worse after), participant-level time-aware splits; test whether a time-of-day term earns its place.
- **Online test:** the pilot's existing Halftime vs fixed-timer arms; compare focus-after ratings and "Not tired yet" rate per version.
- **Metrics:** acceptance (taken / Not now / Busy), focus after, calibration of B against "Not tired yet". Acceptance alone is not evidence it helps.
- **Harms:** earlier breaks after very short nights may feel naggy (the Busy answer exists for that); numbers about sleep can make anxious students more anxious (the copy states facts without judging); PPG-based HRV is less accurate on darker skin and during motion, so it keeps the smallest weight; for athletes an HRV drop can mean good adaptation (E15).
- **Kill switch:** the version is stored per session; switching `fx()` back to v1 in `site/assets/v2.js` reverts new sessions. Owner: Raghavan, with the team.
- **Prior art:** WHOOP Recovery and Oura Readiness combine HRV, resting HR and sleep with undisclosed weights `[unverified]`; we use none of their scores.

## Offline simulation

Script: `research/algo/ALG-01-break-v2/sim.mjs` (no network, synthetic nights only; output saved next to it, identical on two runs). Usual sleep 7 h, woke 7:00, T = 0.40. Cells: v1 → v2 minutes to the first suggestion, v2's break length in brackets.

| Scenario | 2 pm, first | 2 pm, tired 5 | 2 pm, tired 1 | 2 pm, 4 h studied | 9 pm, 3 h studied | 9 pm, 3 h, tired 5 |
|---|---|---|---|---|---|---|
| Rested (7 h) | 60 → 60 (10) | 38 → 45 (20) | 60 → 60 (10) | 45 → 49 (20) | 48 → 48 (15) | 28 → 35 (20) |
| 5 h last night | 53 → 43 (15) | 33 → 30 (20) | 53 → 43 (15) | 40 → 35 (15) | 45 → 38 (15) | 26 → 26 (20) |
| 5 h three nights | 40 → 43 (15) | 25 → 30 (20) | 40 → 43 (15) | 31 → 35 (15) | 34 → 38 (15) | 20 → 26 (20) |
| 2 h last night, normal before | 44 → 23 (20) | 27 → 14 (20) | 44 → 23 (20) | 33 → 17 (20) | 37 → 20 (20) | 22 → 11 (20) |
| 2 h three nights | 40 → 23 (20) | 25 → 14 (20) | 40 → 23 (20) | 31 → 17 (20) | 34 → 20 (20) | 20 → 11 (20) |
| No data | 60 → 60 (10) | 38 → 45 (20) | 60 → 60 (10) | 45 → 49 (20) | 50 → 53 (15) | 29 → 39 (20) |
| Rested, HRV at usual | 60 → 60 (10) | 38 → 45 (20) | 60 → 60 (10) | 45 → 49 (20) | 48 → 48 (15) | 28 → 35 (20) |
| Rested, HRV well below usual | 45 → 53 (10) | 23 → 38 (20) | 45 → 53 (10) | 31 → 42 (20) | 35 → 42 (15) | 15 → 29 (20) |

Seeded fortnight (seed 20261201, 200 synthetic student-days), median [10th–90th percentile] minutes to the first suggestion:

| Last night | n | v1 | v2 |
|---|---|---|---|
| ≥ 6 h | 150 | 45 [32–60] | 48 [36–60] |
| 4–6 h | 35 | 45 [30–54] | 40 [28–48] |
| < 4 h | 15 | 39 [31–40] | 24 [21–28] |

v2 break lengths in that run: 10 min 75, 15 min 52, 20 min 73.

**What changed, in plain words:** 2 h of sleep now brings the first break at about 23 minutes instead of 40–44, while 5 h gives about 43, so the two no longer look the same. One terrible night counts in full. Tiredness taps and HRV move the break less than before, because the evidence for them is weaker than for sleep. ^[inferred] Three 5 h nights give the same as one (43 vs v1's 40): v2 takes the worse of last night and the 3-night mean rather than adding them, which E5 would allow but doesn't require.

*Related:* [[04-agent-engine/algorithm-book|Algorithm Book]] · [[12-research/break-v2-evidence|break-v2 evidence]] · [[12-research/break-decision-formula|break-v1]]
