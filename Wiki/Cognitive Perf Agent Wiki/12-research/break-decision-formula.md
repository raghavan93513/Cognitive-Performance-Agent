---
title: "Break decision formula: metrics, weights, threshold and evidence (POC v0)"
category: 12-research
tags: [research, physiology, wearables, design-doc, students]
sources: ["https://doi.org/10.1037/bul0000424", "https://doi.org/10.1016/j.cogbrainres.2005.04.011", "https://doi.org/10.1093/sleep/26.2.117", "https://doi.org/10.1037/a0018883", "https://doi.org/10.3389/fnins.2019.00710", "https://doi.org/10.1371/journal.pone.0238670", "https://doi.org/10.1007/s40279-013-0071-8", "https://doi.org/10.1016/j.clinph.2006.03.011", "https://doi.org/10.1371/journal.pone.0272460", "https://doi.org/10.1016/j.cognition.2010.12.007", "https://doi.org/10.1073/pnas.1516947113"]
summary: "Real-time break formula B = 0.60·D + 0.15·S + 0.15·F + 0.10·H, each metric normalized to 0–1; 'Consider a break' when B ≥ T (T starts at 0.40 and adapts per person). Evidence per metric, with what it does and doesn't support."
base_confidence: 0.6
lifecycle: draft
lifecycle_changed: 2026-11-30
tier: core
created: 2026-11-30T12:00:00Z
updated: 2026-12-01T12:00:00Z
relationships:
  - target: "[[12-research/productivity-metrics-2026-11-23]]"
    type: supersedes
  - target: "[[12-research/science-and-tech-evidence]]"
    type: related_to
  - target: "[[05-data/variable-map]]"
    type: related_to
---

# Break decision formula (POC v0)

**What it does:** during a study session, it decides between **Continue studying** and **Consider a break**. Last night's data and the student's history set the starting point; the current session moves the score. It is a proof of concept. Every weight and threshold below is an **initial design choice**, to be checked against the feedback loop (end of section 2).

**Removed on purpose:** phone analytics, out-of-view tracking, calendar, app names and URLs. Idle time is used only to tell when a break happened, not as a fatigue signal (see 1.5).

---

## 1. Metrics

Four inputs go into the formula. Each one is converted to a **0–1 scale, where 0 = no sign of fatigue and 1 = a strong sign**, so that minutes, milliseconds and ratings can be added together.

| Symbol | Metric | Source | Changes during the session? | Required? |
|---|---|---|---|---|
| D | Study duration since the last break | The app's timer | Yes, every minute | Yes |
| S | Sleep debt over the last 3 nights | Wearable, or typed by the student | No (fixed for the day) | No, but asked for |
| F | Self-rated mental fatigue | One tap, 1–5 | When the student re-rates | Optional |
| H | Overnight HRV below the student's usual | Wearable only | No (fixed for the day) | Optional |

**Missing data rule:** a missing metric counts as 0 and the card says which inputs were not used (e.g. "No wearable: HRV not used"). So less data never brings a break **earlier**. With no data at all, the formula is a plain timer.

### 1.1 Study duration, D

- **Raw value:** `t` = active study minutes since the session started or since the last break. A break is the student pressing Pause/Break, or (on a laptop) being idle for 5 minutes or more (see 1.5).
- **Normalization:** `D = min(t / 90, 1)`. So 0 min → 0, 45 min → 0.5, 90 min or more → 1.
- **Why 90 minutes as the cap:** it sets the latest point at which the timer alone can trigger a break (see the threshold range in 2.3). It is a design choice. No paper gives an optimal study-block length.

### 1.2 Sleep debt, S

- **Raw value:** `debt = usual − mean(last 3 nights' sleep)`, in minutes.
  - `usual` = the median of up to 14 nights before those 3, so the nights being judged don't count toward their own usual.
  - Until 5 nights exist, `usual` = 420 min (7 h), and the card says "not your own baseline yet".
  - Sleep from a wearable is total sleep. Typed sleep is the student's estimate.
- **Normalization:** `S = clip(debt / 120, 0, 1)`. A surplus counts as 0. A 2-hour average deficit or more counts as 1.
- **Why 3 nights and 120 min:** sleep loss builds up over several nights (Van Dongen 2003), so one night is too noisy. 120 min matches the gap between the 8 h and 6 h conditions in that study, where 6 h a night still caused deficits that kept growing. The 3-night window and the 120-min cap are design choices.

### 1.3 Self-rated mental fatigue, F (optional)

- **Raw value:** `r` = the answer to "How tired is your mind right now?": 1 = not at all, 2 = a little, 3 = moderately, 4 = very, 5 = extremely.
  - It's asked with one tap when the session starts.
  - The student can re-rate at any time, and the latest rating is used.
- **Normalization:** `F = (r − 1) / 4`. So 1 → 0, 3 → 0.5, 5 → 1.
- **Why one item:** it keeps the cost to one tap. A separate "focus" item could be added later. This 1–5 item is **not** a validated scale (see 3.3).

### 1.4 Overnight HRV drop, H (optional, wearable only)

- **Raw value:** last night's RMSSD during sleep, as `x = ln(RMSSD)`.
  - It's compared with the student's own last 28 nights: `z = (x − mean) / SD`.
  - It needs at least 14 nights from the **same device**. Before that, H is "not enough data".
- **Normalization:** `H = clip(−z / 2, 0, 1)`. At or above the usual level counts as 0. 1 SD below counts as 0.5. 2 SD or more below counts as 1.
- **Why only overnight HRV, and only drops:** HRV measured **while studying** goes *up* as mental fatigue builds (Matuz 2021). So daytime HRV would point the wrong way and is not used. Only a drop below the student's own usual level counts.
- **No athlete switch (2026-12-01):** Halftime is general, with no student/athlete question, so H counts the same for everyone. The caveat stands: in heavy training, low HRV can go with good adaptation (Plews 2013). That is one reason H carries the smallest weight.

### 1.5 Idle time: evaluated, used only to detect breaks

- **The problem:** no keyboard or mouse input doesn't mean distraction. A student reading a page or thinking through a problem makes no input. A student who is mind-wandering may still be scrolling.
  - Mind-wandering is the main within-task form of inattention, and it happens inside the head (Zanesco 2025), so input logs can't see it.
  - No validated idle-time threshold for fatigue exists. The keyboard/mouse fatigue detectors we found are early conference papers.
- **The decision:** idle time is **not** a term in the formula. It is used for one thing only: bouts under 5 minutes count as study time, and a bout of **5 minutes or more counts as a break** taken by the student, which resets `t` to 0.
- **Why 5 minutes:** pauses for reading or thinking are usually shorter. Breaks of 10 minutes or less already reduce fatigue (Albulescu 2022). 5 minutes is a design choice.
- **Where it applies:** on a phone there is no idle signal, so the timer and the Pause button are the only way to mark a break.

---

## 2. Final break decision formula

### 2.1 The equation

```
B = 0.60·D + 0.15·S + 0.15·F + 0.10·H        (B is between 0 and 1)

If B ≥ T  →  "Consider a break"
If B < T  →  "Continue studying"

T starts at 0.40 and adapts per student, within [0.25, 0.60] (see 2.4).
```

- **When B is checked:** every minute, once the session has run at least **10 minutes**. A card never appears in the first 10 minutes.
- **After "Not now":** if the student taps it, the card stays hidden for 15 minutes.
- The 10- and 15-minute values are design choices to avoid nagging.

**The code computes B. An LLM may only phrase the sentence on the card, and it must use the numbers code gives it.**

A useful way to read it: S, F and H are fixed for the session, so the break comes due at

```
t* = 90 × (T − 0.15·S − 0.15·F − 0.10·H) / 0.60    minutes   (never before 10)
```

With no other signal, `t* = 60 min`. Each other signal pulls the break earlier:

| Signal | At its maximum (= 1), the break moves earlier by |
|---|---|
| Sleep debt (S) | 22.5 min |
| Fatigue rating (F) | 22.5 min |
| HRV drop (H) | 15 min |

### 2.2 Why these weights

The research supports the **ranking** of the four metrics. It does not give the exact numbers, so the numbers are initial design choices.

| Metric | Evidence that it relates to fatigue or sustained attention | Changes during the session? | How well we measure it | Weight |
|---|---|---|---|---|
| D duration | Strong. A 68-report meta-analysis (10,000+ people) shows mind-wandering rising with time on task; lab studies show errors rising with time on task | Yes | Exact | **0.60** |
| S sleep debt | Strong for attention lapses (g = −0.78); small for reasoning (g = −0.13); people stop noticing chronic debt | No | Good with a wearable, fair when typed | **0.15** |
| F self-rated fatigue | Moderate. A sleepiness scale tracks attention lapses (r = 0.56), but ratings flatten under chronic sleep loss | When re-rated | Biased, optional | **0.15** |
| H HRV drop | Weak and indirect. Lower parasympathetic activity goes with worse cognition across people; there's no validated within-person, next-day study link | No | Device-dependent; athletes are confounded | **0.10** |

The reasoning behind the numbers:

1. **Duration gets the largest weight (0.60)** for three reasons:
   - It is the only term that changes in real time, which is what the decision is about.
   - Its evidence is strong.
   - It has no measurement error.
2. **D's weight must be at least the highest T.** Otherwise the timer alone could never trigger a break once T has adapted upward. With 0.60 and T ≤ 0.60, a student with no other data still gets a suggestion by 90 minutes at the latest.
3. **The remaining 0.40 is split by evidence.**
   - Sleep debt and self-rated fatigue get **0.15 each**. Sleep has the stronger evidence, but it's fixed for the day and its effect on complex work is small. Self-report is current but biased and optional.
   - HRV gets the least, **0.10**, because its evidence is weakest.
4. **These are replaceable.** Once the feedback loop has enough labelled moments, refit the weights with a logistic regression (outcome: was a break wanted or helpful). Until then they stay fixed.

### 2.3 Why T starts at 0.40

T0 = 0.40 means a student with no sleep, HRV or rating data gets a break suggestion after **60 minutes**.

- The closest direct evidence: in a national dataset of Danish school tests, every hour later in the day lowered scores by 0.9% of an SD, and a 20–30 minute break raised them by 1.7% of an SD (Sievertsen 2016). That supports "about an hour, then a break" as a reasonable starting point.
- It does **not** show that 60 minutes is optimal. Those were schoolchildren taking tests, and the effects are small.
- The allowed range [0.25, 0.60] keeps the no-data break between **37.5 and 90 minutes**.

### 2.4 How T changes over time (between sessions, never during)

At the end of each session, the student's T moves in steps of 0.02. Each step moves their no-data break time by 3 minutes.

| What happened | Meaning | Change to T |
|---|---|---|
| The card appeared and the student tapped "Not now" | Too early for this student | T + 0.02 |
| The student took a break on their own (Pause, or 5+ min idle) after minute 10 but before B reached T | Too late for this student | T − 0.02 |
| The card appeared and the student took the break | About right | No change |

T stays within [0.25, 0.60]. The student can reset it to 0.40. This works like a simple up-down staircase: over sessions, T settles near the point where this student usually wants a break.

### 2.5 Worked example

Maya, a student with a wearable, starts a session in the afternoon.

| Input | Raw value | Normalized |
|---|---|---|
| Sleep | Usual 450 min (7 h 30). Last 3 nights 400, 380 and 390 min, mean 390 → debt 60 min | S = 60/120 = **0.50** |
| HRV | ln(RMSSD) 3.70 last night; her 28-night mean is 3.90, SD 0.20 → z = −1.0 | H = 1.0/2 = **0.50** |
| Fatigue rating | 3 ("moderately") at the start | F = (3−1)/4 = **0.50** |
| Threshold | Her T is still the starting value | T = **0.40** |

The fixed part for today = 0.15×0.50 + 0.15×0.50 + 0.10×0.50 = **0.20**.

| Minute | D = t/90 | B = 0.60·D + 0.20 | Decision |
|---|---|---|---|
| 10 | 0.111 | 0.267 | Continue studying |
| 20 | 0.222 | 0.333 | Continue studying |
| 30 | 0.333 | **0.400** | **B ≥ T → Consider a break** |

The card then explains itself: *"30 minutes in. You've slept about an hour less than usual over the last 3 nights, and your HRV was below your usual. Consider a 5–10 minute break."*

**The same student after usual sleep and usual HRV** (S = 0, H = 0, still rated 3): B = 0.60·D + 0.075. The break comes due at **minute 49**. With no rating either, it comes at **minute 60**.

More cases (T = 0.40):

| Case | Break suggested at |
|---|---|
| Timer only, no other data | 60 min |
| Usual sleep, rated 3 | 49 min |
| Usual sleep, rated 4 | 43 min |
| 60 min debt, rated 3, HRV 1 SD low (Maya) | 30 min |
| 120 min debt, rated 4, HRV 2 SD low | 10 min (the floor) |

### The feedback loop (kept separate from B)

**What it is:** answers collected *after* a suggestion. They never enter the real-time calculation of B.

**After each "Consider a break" card:**

1. "Did you take the break?" Yes / No. Answered automatically if the student pressed Break or went idle for 5+ minutes.
2. When they come back: "Compared with before the break, your focus is…" Better / Same / Worse.
3. "How tired is your mind now?" 1–5. This also becomes the new F for the rest of the session.

**What it's used for:**

- The took-it / "Not now" answers drive the T steps in 2.4.
- Focus and fatigue before vs after are used **only** to evaluate whether the formula helps.
- Later, those answers become the labels for refitting the weights.

---

## 3. Research evidence

For each metric, two notes follow the findings:

- **Supports:** what the evidence backs.
- **Does not support:** the exact formula, weight or threshold, which remain our design choices.

### 3.1 Study duration (time on task)

**Zanesco, Denkova & Jha (2025).** Mind-wandering increases in frequency over time during task performance: an individual-participant meta-analytic review. *Psychological Bulletin* 151(2):217–239. [DOI](https://doi.org/10.1037/bul0000424)
- **Findings:** 68 research reports, almost half a million thought probes, more than 10,000 people. Mind-wandering rises steadily the longer people stay on a task. The authors link this to rising boredom and worsening performance over time.
- **Limitations:** mostly lab tasks (vigilance, reading, lectures), not self-chosen studying. It shows a rising trend, not a point at which to stop.

**Boksem, Meijman & Lorist (2005).** Effects of mental fatigue on attention: an ERP study. *Cognitive Brain Research* 25(1):107–116. [DOI](https://doi.org/10.1016/j.cogbrainres.2005.04.011)
- **Findings:** during 3 hours of an attention task without rest, the following all rose with time on task:
  - subjective fatigue;
  - reaction times, misses and false alarms;
  - fatigue-linked EEG power.
- Goal-directed attention declined.
- **Limitations:** small lab sample, one monotonous task, no breaks at all, which is unlike real studying.

**Supports:** fatigue and inattention grow with continuous time on a task, so a duration term belongs in the formula. **Does not support:** the linear shape of D, the 90-minute cap, or the 60-minute default break. For the default, the closest evidence is Sievertsen, Gino & Piovesan (2016), *PNAS* 113(10):2621–2624 ([DOI](https://doi.org/10.1073/pnas.1516947113)):
- Danish school test scores fell 0.9% of an SD per hour later in the day.
- A 20–30 minute break raised them by 1.7% of an SD.
- These are schoolchildren, and the effects are small.

### 3.2 Sleep debt

**Van Dongen, Maislin, Mullington & Dinges (2003).** The cumulative cost of additional wakefulness. *Sleep* 26(2):117–126. [DOI](https://doi.org/10.1093/sleep/26.2.117)
- **Findings:** 48 adults were randomized to 4, 6 or 8 h in bed for 14 nights. Restriction to 4 or 6 h caused cumulative, dose-dependent deficits on every task, up to the level of 2 nights of total deprivation. Sleepiness ratings barely rose after the first days, so people were largely unaware of their deficits.
- **Limitations:** a controlled lab study with fixed time in bed, not free-living students. The outcome was lab tasks (such as the PVT), not studying.

**Lim & Dinges (2010).** A meta-analysis of the impact of short-term sleep deprivation on cognitive variables. *Psychological Bulletin* 136(3):375–389. [DOI](https://doi.org/10.1037/a0018883)
- **Findings:** 70 articles, 147 cognitive tests. The effect was largest on simple attention lapses (g = −0.78) and smallest, and not significant, on reasoning accuracy (g = −0.13).
- **Limitations:** total sleep deprivation under 48 h, not the partial, nightly debt students usually carry.

**Supports:** sleep debt measured over several nights relates to attention lapses; and self-ratings alone miss chronic debt, so measure sleep. **Does not support:** the 3-night window, the 120-minute cap or the 0.15 weight. The effect on complex studying is probably smaller than on simple attention.

### 3.3 Self-rated fatigue

**Kaida et al. (2006).** Validation of the Karolinska sleepiness scale against performance and EEG variables. *Clinical Neurophysiology* 117(7):1574–1581. [DOI](https://doi.org/10.1016/j.clinph.2006.03.011)
- **Findings:** 16 adults, 8 sessions a day for 3 days. Higher sleepiness ratings went with slower reactions, more lapses and more drowsy EEG. The mean correlation with lapses was r = 0.56.
- **Limitations:** 16 women aged 33–43. The scale is a 9-point *sleepiness* scale, not our 1–5 *mental fatigue* item. Our item is unvalidated.

**Van Dongen et al. (2003)**, the same paper as in 3.2, is the counter-evidence. Under chronic sleep restriction, sleepiness ratings levelled off while performance kept getting worse.

**Supports:** a quick self-rating carries real information about current alertness. **Does not support:** using it alone, or trusting it after several short nights. That is why it shares weight with measured sleep. It also does not validate our 1–5 wording.

### 3.4 Overnight HRV

**Forte, Favieri & Casagrande (2019).** Heart rate variability and cognitive function: a systematic review. *Frontiers in Neuroscience* 13:710. [DOI](https://doi.org/10.3389/fnins.2019.00710)
- **Findings:** 20 studies, 19,431 participants without dementia or major illness. Higher sympathetic and lower parasympathetic activity were associated with worse performance across cognitive domains, mostly executive functions.
- **Limitations:**
  - It compares people with each other, not one person day to day.
  - The HRV methods are mixed.
  - Relatively few studies cover each domain.

**Matuz et al. (2021).** Enhanced cardiac vagal tone in mental fatigue: analysis of heart rate variability in time-on-task, recovery, and reactivity. *PLoS One* 16(3):e0238670. [DOI](https://doi.org/10.1371/journal.pone.0238670)
- **Findings:** during about 1.5 hours of a demanding 2-back task, subjective fatigue rose and vagal HRV **increased** compared with watching documentaries.
- **Limitations:** one lab task in young adults. Many HRV indices also changed during passive viewing.

**Supports:** using HRV only as an overnight, within-person "below your usual" flag. Daytime HRV would point the wrong way. **Does not support:** any direct link from last night's HRV to today's studying (no such validation was found), or the 0.10 weight and 2-SD cap. For athletes: Plews et al. (2013), *Sports Medicine* 43(9):773–781 ([DOI](https://doi.org/10.1007/s40279-013-0071-8)), shows HRV falls can go with *positive* training adaptation in elite athletes, and recommends averaging and an individual baseline. Halftime has no athlete switch, so this is why H gets the smallest weight rather than being turned off for some people.

### 3.5 Idle time (used only to detect breaks, not as a fatigue metric)

**Albulescu et al. (2022).** "Give me a break!" A systematic review and meta-analysis on the efficacy of micro-breaks for increasing well-being and performance. *PLoS One* 17(8):e0272460. [DOI](https://doi.org/10.1371/journal.pone.0272460)
- **Findings:** breaks of 10 minutes or less reduced fatigue (d = 0.35) and raised vigour (d = 0.36). The pooled performance gain was small and not significant (d = 0.16).
- **Limitations:** mixed tasks and settings. Few cognitive-task studies; for those, the performance effect was about zero.

**Ariga & Lleras (2011).** Brief and rare mental "breaks" keep you focused. *Cognition* 118(3):439–443. [DOI](https://doi.org/10.1016/j.cognition.2010.12.007)
- **Findings:** in a vigilance task, people who briefly switched to another goal now and then showed no performance decline. Those who didn't switch declined steeply.
- **Limitations:** a lab vigilance task; the "breaks" were seconds-long task switches, not time away.

**Supports:** a short time away counts as a real break (so resetting `t` after 5+ minutes away makes sense). Brief pauses inside a session are not a problem in themselves (so short idle shouldn't be scored as fatigue). **Does not support:** the exact 5-minute rule, or any idle-based fatigue score. Neither paper measured input idleness.

---

*Related:* [[12-research/productivity-metrics-2026-11-23|Previous version (productivity metrics)]] · [[12-research/science-and-tech-evidence|Science and tech evidence]] · [[05-data/variable-map|Variable map]] · [[24-synthesis/open-decisions|Open decisions]]
