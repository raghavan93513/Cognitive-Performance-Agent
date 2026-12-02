---
title: "break-v2 evidence: what matters most for study fatigue, and how much"
category: 12-research
tags: [research, physiology, wearables, students, design-doc]
sources: ["https://doi.org/10.1046/j.1365-2869.2003.00337.x", "https://doi.org/10.1093/sleep/26.2.117", "https://doi.org/10.1016/j.neubiorev.2017.07.010", "https://doi.org/10.1037/a0018883", "https://doi.org/10.1196/annals.1417.002", "https://pubmed.ncbi.nlm.nih.gov/20815182/", "https://doi.org/10.1037/bul0000424", "https://doi.org/10.1073/pnas.1516947113", "https://doi.org/10.1080/02643290701754158", "https://doi.org/10.1016/j.clinph.2006.03.011", "https://doi.org/10.3389/fnins.2019.00710", "https://doi.org/10.1371/journal.pone.0238670", "https://pubmed.ncbi.nlm.nih.gov/24334285/", "https://doi.org/10.1007/s40279-013-0071-8", "https://doi.org/10.1371/journal.pone.0272460", "https://pubmed.ncbi.nlm.nih.gov/35963776/", "https://doi.org/10.1186/s41239-018-0096-z", "https://cyberpsychology.eu/article/view/13303/11994"]
summary: "Literature review behind break-v2: sleep loss is the strongest input, then time on task; self-rated tiredness is useful but misses chronic debt; overnight HRV is the weakest. Sets the curve, recency, HRV baseline and break length."
base_confidence: 0.6
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: core
created: 2026-12-01T22:00:00Z
updated: 2026-12-01T22:00:00Z
relationships:
  - target: "[[12-research/break-decision-formula]]"
    type: extends
  - target: "[[04-agent-engine/alg-01-break-v2]]"
    type: related_to
---

# break-v2 evidence

**Why this page:** Raghavan's feedback (2026-12-01) said break-v1 makes 2 h and 5 h of sleep look the same, dilutes one terrible night in a 3-night average, waits 14 nights before HRV counts, and always suggests 10 minutes. This page sets what the evidence says about each input, so that [[04-agent-engine/alg-01-break-v2|break-v2]]'s weights come from it rather than from our pilot data (fitting to pilot data is future work).

It builds on [[12-research/break-decision-formula|the break-v1 page]], whose sources are not repeated in full here.

**How to read it.** Confidence is ours: **high** = several controlled studies or a meta-analysis agree; **medium** = one good controlled study or a meta-analysis with caveats; **low** = indirect, correlational or not in students. `^[inferred]` marks our own step from the evidence to a number. Effect sizes are as reported; where we could only read the abstract or a summary, the row says so.

---

## 1. Evidence table

| # | Claim | Source | Type, n | Effect | Conf. |
|---|---|---|---|---|---|
| E1 | Sleep restriction harms next-day cognition, most of all sustained attention; complex reasoning least | Lowe, Safati & Hall 2017 | Meta-analysis, 61 studies, 71 populations | Overall g = −0.38 (abstract) | High |
| E2 | Short-term total deprivation: big effect on simple attention lapses, small on reasoning | Lim & Dinges 2010 | Meta-analysis, 70 articles, 147 tests | Lapses g = −0.78; reasoning accuracy g = −0.13 | High |
| E3 | Deficits grow with dose: 3 h in bed is far worse than 5 h, 5 h worse than 7 h; 9 h no loss | Belenky et al. 2003 | RCT, n = 66, 7 nights at 3/5/7/9 h | 3 h group declined steadily every day; 5 and 7 h dropped then levelled at a lower level | High |
| E4 | Chronic 4–6 h nights add up to deficits as large as 1–2 nights of total deprivation; people don't feel it | Van Dongen et al. 2003 | RCT, n = 48, 14 nights at 4/6/8 h | Lapses rise almost linearly with cumulative excess wakefulness beyond ~15.8 h/day | High |
| E5 | One long recovery night does not undo several short ones | Banks et al. 2010 | RCT, n = 159, 5 nights at 4 h then one night of 0–10 h | Recovery improves with dose, but 10 h didn't restore lapses to baseline | High |
| E6 | Sleep loss makes the time-on-task decline steeper | Lim & Dinges 2008 | Review | Qualitative | Medium |
| E7 | Mind-wandering rises steadily with time on task | Zanesco et al. 2025 | Individual-participant meta-analysis, >10,000 people | Steady rise across the session | High |
| E8 | Fatigue builds across a day of mental work; a break offsets it | Sievertsen et al. 2016 | Natural experiment, Danish national tests | −0.9% SD per hour later; +1.7% SD after a 20–30 min break | Medium |
| E9 | Time of day changes attention, executive function and memory; lapses climb past ~16 h awake | Schmidt et al. 2007; Van Dongen 2003 | Review; RCT | Direction clear, size task-dependent | Medium |
| E10 | Self-rated sleepiness tracks lapses within a person… | Kaida et al. 2006 | Within-person lab, n = 16 | r = 0.56 with lapses | Medium |
| E11 | …but levels off under chronic restriction while performance keeps falling | Van Dongen et al. 2003 | RCT, n = 48 | Ratings flatten after a few days | High |
| E12 | Higher HRV goes with better executive function, **between** people | Forte et al. 2019 | Systematic review, 20 studies, 19,431 people | Associations, no pooled size | Low for our use |
| E13 | HRV during a demanding task **rises** with fatigue (points the wrong way in-session) | Matuz et al. 2021 | Lab, young adults | Vagal HRV up over 1.5 h of 2-back | Medium |
| E14 | A weekly HRV average is valid with ≥ 3 nights of the 7 | Plews et al. 2014 | Athletes, cohort | 3 random days ≈ 7-day mean | Medium |
| E15 | HRV falls can mean *good* adaptation in athletes; use rolling averages and a personal baseline | Plews et al. 2013 | Review | Qualitative | Medium |
| E16 | No study found linking a person's overnight HRV to their next-day cognitive or study performance | Our search, 2026-12-01 | — | — | (gap) |
| E17 | Micro-breaks (≤ 10 min) lower fatigue and raise vigour; **longer breaks give a larger performance boost**; depleting tasks may need > 10 min | Albulescu et al. 2022 | Meta-analysis, 22 samples, n = 2,335 | Fatigue d ≈ 0.35, vigour d ≈ 0.36, performance n.s.; duration a significant moderator | Medium |
| E18 | Media multitasking during study goes with lower grades, test scores and recall | May & Elder 2018 | Review, 38 studies | Consistent negative associations (correlational) | Low–medium |
| E19 | The "media multitaskers are more distractible" effect is weak and shrinks after small-study correction | Wiradhany & Nieuwenstein 2017; Parry & le Roux 2021 | Meta-analyses | Weak, not robust | Medium |
| E20 | 20-20-20 reminders cut eye-strain and dry-eye **symptoms** in 2 weeks; no change in tear film; gains gone one week after stopping | Talens-Estarelles et al. 2023 | Before–after, n = 29, no control group | Symptoms only | Low |
| E21 | Whether the 20 s / 20 ft / 20 min numbers themselves are justified is disputed | Johnson & Rosenfield 2023 (commentary) | Commentary | — | Low |

Links: E1 [Lowe 2017](https://doi.org/10.1016/j.neubiorev.2017.07.010) · E2 [Lim & Dinges 2010](https://doi.org/10.1037/a0018883) · E3 [Belenky 2003](https://doi.org/10.1046/j.1365-2869.2003.00337.x) · E4 [Van Dongen 2003](https://doi.org/10.1093/sleep/26.2.117) · E5 [Banks 2010](https://pubmed.ncbi.nlm.nih.gov/20815182/) · E6 [Lim & Dinges 2008](https://doi.org/10.1196/annals.1417.002) · E7 [Zanesco 2025](https://doi.org/10.1037/bul0000424) · E8 [Sievertsen 2016](https://doi.org/10.1073/pnas.1516947113) · E9 [Schmidt 2007](https://doi.org/10.1080/02643290701754158) · E10 [Kaida 2006](https://doi.org/10.1016/j.clinph.2006.03.011) · E12 [Forte 2019](https://doi.org/10.3389/fnins.2019.00710) · E13 [Matuz 2021](https://doi.org/10.1371/journal.pone.0238670) · E14 [Plews 2014](https://pubmed.ncbi.nlm.nih.gov/24334285/) · E15 [Plews 2013](https://doi.org/10.1007/s40279-013-0071-8) · E17 [Albulescu 2022](https://doi.org/10.1371/journal.pone.0272460) · E18 [May & Elder 2018](https://doi.org/10.1186/s41239-018-0096-z) · E19 [Parry & le Roux 2021](https://cyberpsychology.eu/article/view/13303/11994) · E20 [Talens-Estarelles 2023](https://pubmed.ncbi.nlm.nih.gov/35963776/).

**What we only read in abstract or summary:** E1's g (from a reproduced abstract), E3's per-group lapse pattern (two abstract versions differ on whether lapses rose in the 7 h group), E17's moderator statistics, E21's argument. These are good enough to rank inputs; check the full texts before quoting a number in the writeup.

---

## 2. Answers to the six questions

### 2.1 Relative importance of each input
Ranked by strength and size of evidence:

1. **Sleep loss (acute and accumulated).** Two meta-analyses (E1, E2) and three RCTs (E3–E5). Largest, most consistent effects, on exactly the kind of attention studying needs. **High.**
2. **Time on task without a break.** One very large meta-analysis (E7) plus lab work; sleep loss steepens it (E6). **High.**
3. **Hours awake and time of day.** Clear in the lab (E4, E9); late night overlaps with hours awake. A separate early-afternoon dip exists but is small and varies by chronotype, so we don't add a time-of-day term. ^[inferred] **Medium.**
4. **Self-rated tiredness.** Tracks lapses within a person (E10) but misses chronic debt (E11). Useful as the only *current-state* input, never alone. **Medium.**
5. **Day's study load.** Real but small in the only field evidence (E8). **Medium–low.**
6. **Distraction time.** Correlational links to grades (E18), the basic mechanism is contested (E19). Strong enough to say distraction minutes are *not study*, not strong enough for a fatigue term of its own. ^[inferred] **Low.**
7. **Overnight HRV.** Between-person links only (E12), in-session HRV goes the wrong way (E13), athletes complicate it (E15), and no within-person link to next-day cognition was found (E16). **Low.** So **sleep must outrank HRV**, and HRV keeps the smallest weight.

### 2.2 The sleep curve
- From 9 → 7 h in bed the loss is small; 5 h is clearly worse; 3 h declines every day with no levelling off (E3). Lapses rise roughly linearly with cumulative excess wakefulness (E4).
- So within one night the cost is **roughly linear in the shortfall, steepening only at extreme loss**. ^[inferred] A linear scale that **does not saturate until about 5 h short** (e.g. 7 h usual → 2 h slept) keeps 2 h and 5 h of sleep apart. break-v1's 2 h cap made a 2 h and a 5 h shortfall identical, which E3 contradicts.
- **Cap at 300 min (5 h) of shortfall.** Beyond that, a session suggestion is not the right tool anyway (the existing "stop for tonight" and the wellness disclaimer apply). ^[inferred]

### 2.3 Last night vs the past few nights
- Lapses rise after the very first short night (E3, E4), and several short nights add up (E4); one long night does not fully pay it back (E5).
- So both matter: **debt = the larger of last night's shortfall and the 3-night average shortfall.** One terrible night counts in full; three medium-bad nights also count in full. ^[inferred] A recency-weighted average would still dilute the single terrible night, which E3/E4 don't support.

### 2.4 How many HRV baseline nights
- For athletes, 3 valid readings a week give the same weekly mean as 7 (E14). Rolling 7-day windows are the standard (E15).
- **7 nights** in the last 28 is defensible for a *mean*; the SD from 7 nights is noisy, so cap the z-score's effect (H reaches 1 at 2 SD below, as in v1). ^[inferred] Confidence: medium for the mean, low for the SD.

### 2.5 Break length
- Micro-breaks of ≤ 10 min reduce fatigue; longer breaks give a larger performance boost; depleting work may need more than 10 minutes (E17). A 20–30 min break offset fatigue in the field (E8).
- So **length rises with fatigue**: 10 min when only time has built up, 15 min with moderate sleep pressure or tiredness, 20 min when they're high. The bands are ours; the direction is from E17. ^[inferred]

### 2.6 The 20-20-20 rule
- One uncontrolled 2-week study of 29 people found fewer eye-strain **symptoms**; no change in tear film, and the gain faded a week after stopping (E20). The numbers themselves are disputed (E21).
- **Copy:** "A quick eye rest: look at something far away for about 20 seconds. Some people find it eases tired eyes." Don't promise it prevents damage, myopia or dry eye.

---

## 3. What this means for break-v2

| Input | v1 | v2 | Why (rows above) |
|---|---|---|---|
| Sleep shortfall scale | ÷ 120 min (2 h = max) | ÷ 300 min (5 h = max) | E3, E4 |
| Which nights | Mean of last 3 | Larger of last night and the 3-night mean | E3–E5 |
| Sleep pressure on the study clock (PK) | 0.33 | 0.40 | E6; a bit stronger since sleep ranks first ^[inferred] |
| Sleep pressure as its own term | none | 0.15 | E1, E2: sleep loss lowers performance from the first minute, not only with time ^[inferred] |
| Study clock D* | 0.60 | 0.60 | E7; must stay ≥ the highest T so time alone can trigger |
| Tiredness F | 0.15 | 0.10 | E10, E11 |
| Day's load L | 0.15 | 0.10 | E8 (small) |
| HRV H | 0.10 after 14 nights | 0.05 after 7 nights | E12–E16 |
| Distraction | not measured | minutes don't count as study; no term | E18, E19 |
| Break length | always 10 | 10 / 15 / 20 by fatigue | E8, E17 |

Weights: 0.60 + 0.15 + 0.10 + 0.10 + 0.05 = 1.00. The full card, the simulation and the floors and caps are in [[04-agent-engine/alg-01-break-v2]].

**Future work:** once the pilot has labelled moments, refit the weights (regularised logistic regression), and test whether a time-of-day term earns its place.

---

*Related:* [[12-research/break-decision-formula|break-v1 formula and evidence]] · [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]] · [[12-research/science-and-tech-evidence|Science and tech evidence]] · [[12-research/12-research|Research hub]]
