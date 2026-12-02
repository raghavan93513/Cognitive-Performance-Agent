---
title: "How to measure 'productivity' in Halftime: metrics, formula, evaluation (2026-11-23)"
category: 12-research
tags: [research, evaluation, metrics, sleep, device-use]
sources: ["https://doi.org/10.1038/s41539-019-0055-z", "https://doi.org/10.1038/s41598-017-03171-4", "https://doi.org/10.1093/sleep/26.2.117", "https://doi.org/10.1037/a0018883", "https://doi.org/10.1016/j.actaastro.2011.07.015", "https://doi.org/10.1371/journal.pone.0272460", "Biwer et al. 2023, Br J Educ Psychol", "Smits et al. 2025, Behavioral Sciences", "Kates et al. 2018, Computers & Education", "Parry et al. 2021, Nature Human Behaviour", "Mark et al. 2008, CHI", site/assets/v2.js]
summary: "Answer to Prof. Eugene's two critiques (not practical; evaluation unclear). Don't derive a 'productivity' score: use two inputs (sleep, the session itself), one primary outcome (did you finish what you planned), one measured secondary (minutes out of view), an optional PVT-B anchor, a within-person comparison, and an evaluation in four parts. A one-week team test cannot show a sleep effect (power 14–38%); say so."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-11-30
tier: core
created: 2026-11-23T12:00:00Z
updated: 2026-11-30T12:00:00Z
relationships:
  - target: "[[12-research/evaluation-plan]]"
    type: related_to
  - target: "[[24-synthesis/declutter-brief-2026-11-15]]"
    type: related_to
  - target: "[[24-synthesis/open-decisions]]"
    type: related_to
---

# How to measure "productivity" in Halftime

> **Superseded (2026-11-30)** by [[12-research/break-decision-formula|the break decision formula]], after Raghavan's feedback: the formula now decides break vs continue in real time, without phone or out-of-view tracking.

**Asked by:** Raghavan (team chat, 2026-11-21), after Prof. Eugene said (1) the project isn't practical: too many sources, and "productivity" is hard to derive; (2) the evaluation isn't clear. **For:** Raghavan, Alexa and Yulee to critique. Everything below is a **proposal**; the team decides.

## The answer in five lines

1. **Don't compute "productivity".** No validated formula turns sleep, heart data and screen time into one productivity number, and the course's "must not have" list punishes overclaiming. Measure *study output per session* directly.
2. **Two inputs only:** last night's sleep (wearable or typed) and the study session itself. Heart rate, HRV, calendar, laptop extension and Shortcuts drop out of the formula (HR/HRV can stay as context on screen).
3. **One primary outcome:** "Did you finish what you planned?" (Yes / Mostly / No). **One measured secondary:** minutes out of view during the session. **Optional objective anchor:** a 3-minute reaction test (PVT-B).
4. **One comparison, within each person:** outcome after short-sleep days vs usual days, with counts and a confidence interval. No combined score.
5. **Evaluation in four parts** (below). The one-week team test can show the system works and is usable; it **cannot** show that sleep affects studying, and we should say so up front.

All of the inputs and outcomes are already recorded by `/v2` (`site/assets/v2.js`: `finished`, `pull`, minutes kept, out-of-view count and minutes; the screen is kept awake during a session), so the formula needs almost no new code.

## What the evidence says (checked papers only)

| Finding | Source | What it means for us |
|---|---|---|
| Sleep measured by wearables explained ~25% of the variance in college grades; **the single night before a test did not predict the test**, the week and month before did | Okano et al. 2019, *npj Sci Learn* ([DOI](https://doi.org/10.1038/s41539-019-0055-z)) | Use **sleep over the last 3 nights vs your usual**, not just last night |
| Irregular sleep timing correlated with lower GPA (r = 0.37, 61 undergraduates, 30 days) | Phillips et al. 2017, *Sci Rep* ([DOI](https://doi.org/10.1038/s41598-017-03171-4)) | Regularity is a second exposure if we want one later |
| 6 h a night for 14 days caused deficits equal to up to 2 nights of total deprivation, **and people didn't feel it** | Van Dongen et al. 2003, *Sleep* ([DOI](https://doi.org/10.1093/sleep/26.2.117)) | Sleep debt is cumulative; self-rated sleepiness is a poor proxy, so measure sleep |
| Sleep loss hurts simple attention most (lapses g = −0.78); reasoning least (g = −0.13, n.s.) | Lim & Dinges 2010, *Psychol Bull* ([DOI](https://doi.org/10.1037/a0018883)) | Effects on real studying are probably **smaller** than lab attention effects |
| The 3-minute PVT-B tracks the 10-minute PVT; effect size 0.76 for 5 nights of 4 h, with lapses at > 355 ms | Basner, Mollicone & Dinges 2011, *Acta Astronaut* ([DOI](https://doi.org/10.1016/j.actaastro.2011.07.015)) | PVT-B is the best 3-minute objective anchor. It measures alertness, not studying |
| Phone use vs academic performance: r = −0.16 across studies | Kates et al. 2018, *Computers & Education* | Device use matters, but the effect is small |
| Self-reported media use correlates only moderately with logged use | Parry et al. 2021, *Nature Human Behaviour* | Measure out-of-view time; keep the "phone pull" tap as a secondary self-report |
| Interrupted people finish as fast but with more stress | Mark et al. 2008, CHI | Distraction minutes ≠ lost output; keep them as separate measures |
| Micro-breaks reduce fatigue (d = 0.35) but don't significantly improve performance (d = 0.16, p = .12) | Albulescu et al. 2022, *PLoS One* ([DOI](https://doi.org/10.1371/journal.pone.0272460)) | Don't promise that Halftime's breaks raise output |
| Pomodoro vs self-regulated breaks: mood differences, **no difference in task completion** (two studies, 87 and 94 students) | Biwer et al. 2023, *Br J Educ Psychol*; Smits et al. 2025, *Behav Sci* | Both used **task completion** as the outcome, so ours is standard. And the 25/5 vs Halftime arm is unlikely to show an output difference in our sample |

## The formula (proposal)

For person *i* on study day *d*:

- **Exposure, sleep debt:** `debt3 = usual − mean(sleep over the last 3 nights)`, in minutes. `usual` = median of that person's previous nights (up to 14); until 5 nights exist, use 7 h and label it "not yours yet". A day counts as **short** when `debt3 ≥ 45 min` (the threshold `/v2` already uses for single nights).
- **Primary outcome, goal completion:** `G = 1 / 0.5 / 0` for Yes / Mostly / No, averaged over the day's sessions.
- **Secondary outcome, out-of-view share:** `V = minutes out of view ÷ minutes on the timer`. On a phone with the screen kept awake, this is time spent in another app or locking the phone.
- **Optional anchor:** PVT-B lapses (reaction time > 355 ms) in a 3-minute test at the start of the first session of the day, after 2–3 practice runs (practice effects are large).
- **The link (what the user sees):** `ΔG = mean G on short days − mean G on usual days`, shown with both counts, e.g. "After 3 short-sleep days you finished 1 of 3 plans; after 5 usual days, 4 of 5. 8 days, could be chance." Computed by code; an LLM may only phrase it, and every number is checked.
- **Across people (writeup only):** a mixed model `G ~ debt3 + V + (1 | person)`; report the slope with a 95% CI and n.

What it leaves out on purpose: no single productivity score, no HRV in the formula (the course labs never verified HRV, and low HRV in athletes can mean good training), no app names, no URLs.

## Evaluation (answers critique 2)

| Question | How | Pass mark (set before testing) |
|---|---|---|
| 1. Does the math work? | Seeded synthetic data ([[20-decisions/adr-001-reuse-wearlab-simulators-for-synthetic-data\|ADR-001]]): a world with a planted effect and a null world. Run the link on both | Finds the planted effect; says "could be chance" or nothing in the null world in ≥ 95% of runs |
| 2. Is it doable? | Team week, then classmates: share of days with sleep logged, share of sessions with a check-in, dropouts | ≥ 80% of days logged, ≥ 70% of sessions checked in |
| 3. Is it usable? | SUS after 3 sessions (already built) plus a 5-minute interview | SUS ≥ 68 (the usual average) |
| 4. Does sleep predict output? | The within-person comparison above | **Reported, not passed or failed.** Exploratory, with its CI |

**Why question 4 can't be a pass/fail this term.** A quick simulation (daily G spread 0.15, 35% short days, 2,000 runs) gives the chance of detecting a real drop in completion:

| People × days | 5-point drop | 10-point drop |
|---|---|---|
| 4 × 7 (the team week) | 14% | 38% |
| 4 × 14 | 22% | 63% |
| 10 × 14 | 43% | 95% |
| 20 × 14 | 73% | ~100% |

So the honest claim for Dec 11 is: "the system runs end to end, people used it, the math is validated on synthetic data, and here is what our small pilot shows, with its uncertainty."

## What this makes practical (answers critique 1)

- **Sources drop from five-plus to two:** sleep + the session. The laptop extension, Shortcuts, calendar and HRV stop being needed for the result.
- **No wearable required:** typed sleep works for everyone; a WHOOP or Fitbit only fills it in.
- **Fewer research questions:** proposal to drop the random 25/5 arm from the evaluation (or keep it as a footnote). Two studies found no task-completion difference between Pomodoro and self-paced breaks, and testing two questions at once is part of why the evaluation looks unclear.

## For the team to decide

1. Primary outcome: goal completion (proposed), or kept minutes, or PVT-B?
2. Sleep exposure: 3-night debt (proposed) or last night only?
3. Keep or drop the 25/5 arm?
4. Add PVT-B (3 min, needs the task slot built) or not?
5. Show this page to Prof. Eugene **before** the team week, so his feedback shapes the test rather than the review.

## Related

[[12-research/evaluation-plan|Evaluation plan]] · [[24-synthesis/declutter-brief-2026-11-15|Declutter brief]] · [[05-data/variable-map|Variable map]] · [[12-research/science-and-tech-evidence|Science and tech evidence]] · [[24-synthesis/open-decisions|Open decisions]] #2, #3, #9
