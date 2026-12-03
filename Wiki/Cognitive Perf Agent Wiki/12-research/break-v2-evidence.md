---
title: "break-v2 evidence: what matters most for study fatigue, and how much"
category: 12-research
tags: [research, physiology, wearables, students, design-doc]
sources: ["https://doi.org/10.1046/j.1365-2869.2003.00337.x", "https://doi.org/10.1093/sleep/26.2.117", "https://doi.org/10.1016/j.neubiorev.2017.07.010", "https://doi.org/10.1037/a0018883", "https://doi.org/10.1196/annals.1417.002", "https://doi.org/10.1093/sleep/33.8.1013", "https://doi.org/10.1037/bul0000424", "https://doi.org/10.1073/pnas.1516947113", "https://doi.org/10.1080/02643290701754158", "https://doi.org/10.1016/j.clinph.2006.03.011", "https://doi.org/10.3389/fnins.2019.00710", "https://doi.org/10.1371/journal.pone.0238670", "https://pubmed.ncbi.nlm.nih.gov/24334285/", "https://doi.org/10.1007/s40279-013-0071-8", "https://doi.org/10.1371/journal.pone.0272460", "https://pubmed.ncbi.nlm.nih.gov/35963776/", "https://doi.org/10.1186/s41239-018-0096-z", "https://cyberpsychology.eu/article/view/13303/11994", "https://doi.org/10.5665/sleep.4716", "https://doi.org/10.1111/jsr.12371", "https://doi.org/10.1111/j.1365-2869.1992.tb00021.x", "https://doi.org/10.3389/fpubh.2017.00258", "https://doi.org/10.1016/j.cogbrainres.2005.04.011", "https://doi.org/10.1073/pnas.2209123120"]
summary: "Literature review behind break-v2 (updated 2026-12-03): Two-Process Model (S, W, C), recency-weighted cumulative sleep debt with a 7 h AASM/SRS floor, time-on-task decrement, subjective fatigue limits, overnight HRV with SWC deadzone and dispersion floor, and break-length moderation."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-12-03
tier: core
created: 2026-12-01T22:00:00Z
updated: 2026-12-03T12:15:00Z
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
| E1 | Sleep restriction harms next-day cognition, most of all sustained attention; complex reasoning least | Lowe, Safati & Hall 2017 | Meta-analysis, 61 studies, 71 populations | Overall g = −0.383; sustained attention g = −0.409; executive functioning g = −0.324; long-term memory g = −0.192 | High |
| E2 | Short-term total deprivation: big effect on simple attention lapses, small on reasoning | Lim & Dinges 2010 | Meta-analysis, 70 articles, 147 tests | Simple attention lapses g = −0.776 (Table 2: −0.762); working memory accuracy g = −0.555; complex attention accuracy g = −0.479; reasoning accuracy g = −0.125 (n.s.) | High |
| E3 | Deficits grow with dose: 3 h in bed is far worse than 5 h, 5 h worse than 7 h; 9 h no loss | Belenky et al. 2003 | RCT, n = 66, 7 nights at 3/5/7/9 h + 3 recovery nights at 8 h | 3 h declined steadily; 5 h and 7 h stabilized below baseline with incomplete recovery over 3 nights; 9 h showed no deficit | High |
| E4 | Chronic 4–6 h nights add up to deficits as large as 1–2 nights of total deprivation; people don't feel it | Van Dongen et al. 2003 | RCT, n = 48, 14 nights at 4/6/8 h vs 3 nights 0 h | Critical wake period ξ = 15.84 ± 0.73 h; lapses rose near-linearly with cumulative excess wakefulness while SSS ratings plateaued | High |
| E5 | One long recovery night does not undo several short ones | Banks et al. 2010 | RCT, N = 159, 5 nights at 4 h then one night of 0–10 h | Recovery improves with dose, but even 10 h TIB (mean 8.96 h TST) failed to restore PVT lapses, KSS, and POMS fatigue to baseline | High |
| E6 | Sleep loss makes the time-on-task decline steeper | Lim & Dinges 2008 | Review | Qualitative + lab time-on-task / sleep-loss interaction | Medium |
| E7 | Mind-wandering rises linearly with time on task; continuous visual work degrades ERP/EEG attention | Zanesco et al. 2025; Boksem et al. 2005 | IPD meta-analysis (68 reports, ~500k probes, >10,000 people); lab ERP (n = 17, 3 h continuous) | ~40% mean mind-wandering rising over time; 3 h continuous work increased RT, misses, false alarms, theta/lower-alpha EEG & attenuated N1/N2b | High |
| E8 | Fatigue builds across a day of mental work; a break offsets it | Sievertsen et al. 2016 | Natural experiment, 2,034,964 tests, 570,376 Danish students (2,105 schools) | −0.9% SD per later hour; +1.7% SD after a 20–30 min break | Medium |
| E9 | Time of day changes attention, executive function and memory; state instability escalates past ~16–18 h awake | Schmidt et al. 2007; Doran et al. 2001 | Review; lab TSD (n = 13 vs 15) | Biological night impairs vigilance; variability escalates past ~18 h awake | Medium |
| E10 | Self-rated sleepiness tracks lapses within a person… | Kaida et al. 2006 | Within-person lab, n = 16 women, 8/day × 3 days | r = 0.56 with PVT lapses | Medium |
| E11 | …but levels off under chronic restriction while performance keeps falling | Van Dongen et al. 2003 | RCT, n = 48 | SSS ratings flatten after a few days despite rising PVT lapses | High |
| E12 | Higher HRV goes with better executive function, **between** people | Forte et al. 2019 | Systematic review, 20 studies, N = 19,431 | Positive between-person associations (no pooled r) | Low for our use |
| E13 | HRV during a demanding task **rises** with fatigue (points the wrong way in-session) | Matuz et al. 2021 | Lab, n = 41 (20 2-back vs 21 control) | Vagal lnRMSSD rose linearly over 1.5 h of 2-back work | Medium |
| E14 | A weekly HRV average is valid with ≥ 3 nights of the 7 | Plews et al. 2014 | Athletes, cohort | 3 random days ≈ 7-day rolling mean lnRMSSD | Medium |
| E15 | HRV falls can mean *good* adaptation in athletes; use rolling averages + 0.5×CV SWC | Plews et al. 2013 | Review + athlete series | lnRMSSD CV ≈ 12.3%, SWC = 0.5× individual CV; 7-day rolling mean r = −0.76 vs −0.17 single-day | Medium |
| E16 | No study found linking a person's overnight HRV to their next-day cognitive or study performance | Our search, 2026-12-01 | — | — | (gap) |
| E17 | Micro-breaks (≤ 10 min) lower fatigue and raise vigour; **longer breaks give a larger performance boost**; cognitive work needs > 10 min | Albulescu et al. 2022 | Meta-analysis, 22 samples, N = 2,335 | Vigor d = 0.36, fatigue d = 0.35; overall performance d = 0.16 (p = .116 n.s., cognitive d = −0.09); duration moderator b = 0.07, p = .006, R² = 0.34 | Medium |
| E18 | Media multitasking during study goes with lower grades, test scores and recall | May & Elder 2018 | Review, 38 studies | Consistent negative associations (correlational) | Low–medium |
| E19 | The "media multitaskers are more distractible" effect is weak and shrinks after small-study correction | Wiradhany & Nieuwenstein 2017; Parry & le Roux 2021 | Meta-analyses | Weak, not robust | Medium |
| E20 | 20-20-20 reminders cut eye-strain and dry-eye **symptoms** in 2 weeks; no change in tear film; gains gone one week after stopping | Talens-Estarelles et al. 2023 | Before–after, n = 29, no control group | Symptoms only | Low |
| E21 | Whether the 20 s / 20 ft / 20 min numbers themselves are justified is disputed | Johnson & Rosenfield 2023 (commentary) | Commentary | — | Low |
| E22 | Process S (homeostatic sleep debt) and Process C (circadian night ~23:00–06:00) jointly govern alertness and neurobehavioral performance | Borbély et al. 2016; Dijk et al. 1992 | Synthesis + forced-desynchrony / constant-routine lab | Wake-maintenance opposes Process S up to ~16 h awake; nocturnal trough sharply degrades performance | High |
| E23 | Healthy adults require ≥ 7 h sleep regularly; < 7 h impairs performance and increases errors (and ~66% of first-year students sleep < 7 h on actigraphy) | Watson et al. 2015 (AASM/SRS); Creswell et al. 2023 | Consensus (5,314 articles); Fitbit cohort (n = 634 students) | ≥ 7 h recommended floor; mean student sleep 6 h 37 min (~66% < 7 h, ~19–21% < 6 h) | High |
| E24 | RMSSD is the gold-standard short/overnight vagal index and requires natural-log transformation (`ln(RMSSD)`) for parametric z-scoring | Shaffer & Ginsberg 2017 | Methodological review | Norm 42 ± 15 ms; ln-transform normalizes skewed distributions | High |

Links: E1 [Lowe 2017](https://doi.org/10.1016/j.neubiorev.2017.07.010) · E2 [Lim & Dinges 2010](https://doi.org/10.1037/a0018883) · E3 [Belenky 2003](https://doi.org/10.1046/j.1365-2869.2003.00337.x) · E4 [Van Dongen 2003](https://doi.org/10.1093/sleep/26.2.117) · E5 [Banks 2010](https://doi.org/10.1093/sleep/33.8.1013) · E6 [Lim & Dinges 2008](https://doi.org/10.1196/annals.1417.002) · E7 [Zanesco 2025](https://doi.org/10.1037/bul0000424) & [Boksem 2005](https://doi.org/10.1016/j.cogbrainres.2005.04.011) · E8 [Sievertsen 2016](https://doi.org/10.1073/pnas.1516947113) · E9 [Schmidt 2007](https://doi.org/10.1080/02643290701754158) & [Doran 2001](https://pubmed.ncbi.nlm.nih.gov/11330205/) · E10 [Kaida 2006](https://doi.org/10.1016/j.clinph.2006.03.011) · E12 [Forte 2019](https://doi.org/10.3389/fnins.2019.00710) · E13 [Matuz 2021](https://doi.org/10.1371/journal.pone.0238670) · E14 [Plews 2014](https://pubmed.ncbi.nlm.nih.gov/24334285/) · E15 [Plews 2013](https://doi.org/10.1007/s40279-013-0071-8) · E17 [Albulescu 2022](https://doi.org/10.1371/journal.pone.0272460) · E18 [May & Elder 2018](https://doi.org/10.1186/s41239-018-0096-z) · E19 [Parry & le Roux 2021](https://cyberpsychology.eu/article/view/13303/11994) · E20 [Talens-Estarelles 2023](https://pubmed.ncbi.nlm.nih.gov/35963776/) · E22 [Borbély 2016](https://doi.org/10.1111/jsr.12371) & [Dijk 1992](https://doi.org/10.1111/j.1365-2869.1992.tb00021.x) · E23 [Watson 2015](https://doi.org/10.5665/sleep.4716) & [Creswell 2023](https://doi.org/10.1073/pnas.2209123120) · E24 [Shaffer & Ginsberg 2017](https://doi.org/10.3389/fpubh.2017.00258).

**Verification audit (2026-12-03):** Primary abstracts/full texts checked for all E1–E24 stats above (exact `g`, `d`, `b`, `R²`, `r`, sample sizes, and AASM/Two-Process parameters confirmed).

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

### 2.3 Last night, multi-night accumulation, and healthy floor
- Lapses rise after the very first short night (E3, E4), several consecutive short nights accumulate near-linearly (E4), one 10 h recovery night only partially restores performance after chronic restriction (E5), and chronic restriction below 7 h carries ongoing deficits even if it feels normal (E4, E23).
- **Healthy floor:** `usual = max(420, ownMedian)` once ≥ 5 baseline nights exist (7 h AASM/SRS floor, E23), so a chronic 5.5 h sleeper (~20% of college students per Creswell et al. 2023) is never assigned zero sleep debt, while natural > 7 h sleepers keep their higher baseline.
- **Accumulation + partial recovery:** `debt = lastShort + max(0, 0.45 × priorShort − 0.50 × lastSurplus)` over the 3-night window (`[d−2, d−1, d0]`). One terrible night (e.g., 2 h → 300 min short) hits `S = 1.0`, three 5 h nights accumulate (`120 + 0.45×240 = 228` min, `S = 0.76`) rather than matching a single 5 h night (`S = 0.40`), and one 9 h recovery night after two 4 h nights yields partial rather than full relief (`S = 0.34`, consistent with E5).

### 2.4 How many HRV baseline nights & dispersion floor
- For athletes, 3 valid readings a week give the same weekly mean as 7 (E14), and `ln(RMSSD)` requires rolling baselines with a smallest worthwhile change threshold of `0.5 × CV` (typical CV ~12.3%, E15, E24).
- **7 nights** in the last 28 is defensible for a baseline mean; because small-sample SD at `n = 7` can blow up trivial day-to-day jitter, sample SD is floored at `0.08` (~8% CV) and `H = clip((-z - 0.5) / 1.5, 0, 1)` applies a `0.5 SD` deadzone (SWC) and saturates at `−2.0 SD`.

### 2.5 Break length & micro-break reset
- Micro-breaks of ≤ 10 min reduce fatigue (`d = 0.35`) and raise vigor (`d = 0.36`), while longer breaks produce larger performance boosts (`b = 0.07, p = .006`) and cognitive work often requires > 10 min (E17); 20–30 min breaks offset test fatigue in the field (E8).
- **Length rises with composite load:** `q = clip(0.90·P + 0.45·F + 0.48·L, 0, 1)` maps `< 1/3 → 10 min`, `[1/3, 2/3) → 15 min`, `≥ 2/3 → 20 min`, preventing a rested student with only one moderate input from getting an unnecessary 20-min break.
- **Micro-break reset:** `afterBreak(t, breakMin) = max(0, t × (1 − clip(breakMin ÷ 10)))`, so taking Halftime's recommended 10-min break cleanly resets the session clock instead of leaving 33% fatigue on the counter.

### 2.6 The 20-20-20 rule
- One uncontrolled 2-week study of 29 people found fewer eye-strain **symptoms**; no change in tear film, and the gain faded a week after stopping (E20). The numbers themselves are disputed (E21).
- **Copy:** "A quick eye rest: look at something far away for about 20 seconds. Some people find it eases tired eyes." Don't promise it prevents damage, myopia or dry eye.

---

## 3. What this means for break-v2

| Input | v1 | v2 (2026-12-03 revision) | Why (rows above) |
|---|---|---|---|
| Sleep shortfall scale | ÷ 120 min (2 h = max) | ÷ 300 min (5 h = max), `usual ≥ 420` min | E3, E4, E23 |
| Which nights | Mean of last 3 | Recency-weighted accumulation (`lastShort + max(0, 0.45·priorShort − 0.50·lastSurplus)`) | E3–E5 |
| Sleep pressure `P` | `max(S, W)` (implicit) | Two-Process `1 − (1−S)(1−W)(1−0.35C)` | E1, E2, E9, E22 |
| Sleep pressure on clock (`PK`) | 0.33 | 0.40 | E6; sleep loss steepens time-on-task decay |
| Study clock `D*` | 0.60 | 0.60, minimum stretch floor `15` min | E7; must stay ≥ highest T (`0.60`) |
| Tiredness `F` | 0.15 | 0.10 | E10, E11 |
| Day's load `L` | 0.15 | 0.10 | E8 (small) |
| HRV `H` | 0.10 after 14 nights | 0.05 after 7 nights (`sd ≥ 0.08`, `clip((−z−0.5)÷1.5)`) | E12–E16, E24 |
| Distraction | not measured | minutes don't count as study; no term | E18, E19 |
| Break length & reset | always 10; 15-min reset | 10 / 15 / 20 by composite `q`; 10-min reset | E8, E17 |

Weights: 0.60 + 0.15 + 0.10 + 0.10 + 0.05 = 1.00. The full card, the simulation and the floors and caps are in [[04-agent-engine/alg-01-break-v2]].

**Future work:** once the pilot has labelled moments, refit the weights (regularised logistic regression), and test whether a time-of-day term earns its place.

---

*Related:* [[12-research/break-decision-formula|break-v1 formula and evidence]] · [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]] · [[12-research/science-and-tech-evidence|Science and tech evidence]] · [[12-research/12-research|Research hub]]
