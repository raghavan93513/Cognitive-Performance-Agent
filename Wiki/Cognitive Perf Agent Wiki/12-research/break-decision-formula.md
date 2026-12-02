---
title: "Break decision formula: metrics, weights, threshold and evidence (break-v1)"
category: 12-research
tags: [research, physiology, wearables, design-doc, students]
sources: ["https://doi.org/10.1037/bul0000424", "https://doi.org/10.1016/j.cogbrainres.2005.04.011", "https://doi.org/10.1093/sleep/26.2.117", "https://doi.org/10.1037/a0018883", "https://doi.org/10.1196/annals.1417.002", "https://pubmed.ncbi.nlm.nih.gov/11330205/", "https://doi.org/10.1073/pnas.1516947113", "https://doi.org/10.3389/fnins.2019.00710", "https://doi.org/10.1371/journal.pone.0238670", "https://doi.org/10.1007/s40279-013-0071-8", "https://doi.org/10.1016/j.clinph.2006.03.011", "https://doi.org/10.1371/journal.pone.0272460", "https://doi.org/10.1016/j.cognition.2010.12.007"]
summary: "break-v1: the Mac's active minutes linked to WHOOP/Fitbit sleep pressure. B = 0.60·D* + 0.15·F + 0.15·L + 0.10·H, where sleep debt or hours awake speed up the study clock; 'Consider a break' when B ≥ T (starts at 0.40, adapts)."
base_confidence: 0.6
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: core
created: 2026-11-30T12:00:00Z
updated: 2026-12-01T18:00:00Z
relationships:
  - target: "[[12-research/productivity-metrics-2026-11-23]]"
    type: supersedes
  - target: "[[12-research/science-and-tech-evidence]]"
    type: related_to
  - target: "[[05-data/variable-map]]"
    type: related_to
---

# Break decision formula (break-v1)

**What it does:** during a study session on the Mac, it decides between **Continue studying** and **Consider a break**. The Halftime Mac app measures the session; WHOOP or Fitbit measures sleep pressure. The two are linked: **the same minutes of study count for more when you're short on sleep or have been awake a long time.**

**Replaces break-v0 (2026-11-30)**, which added sleep debt as a separate term and used the plain timer. v1 keeps the same threshold T, the same learning rule and the same feedback loop. It is a proof of concept, and every weight and threshold below is an **initial design choice**, to be checked in the team pilot.

**Not used, on purpose:** phone data, out-of-view time, app or website names, keystrokes, the calendar, and WHOOP's or Fitbit's own scores (Recovery, Strain, Readiness, Sleep Performance).

---

## 1. Metrics

Every input is converted to a **0–1 scale, where 0 = no sign of fatigue and 1 = a strong sign**.

| Symbol | Metric | Source | Changes during a session? |
|---|---|---|---|
| t → D* | Active study minutes since the last break | **Halftime Mac app** (idle time and screen lock) | Yes, every minute |
| L | Studied today | **Mac app** (all of today's active minutes) | Yes |
| S | Sleep debt over the last 3 nights | **WHOOP or Fitbit** (time asleep), or typed | No |
| W | Hours awake | **WHOOP or Fitbit** (wake time) | Yes, slowly |
| H | Overnight HRV below your usual | **WHOOP or Fitbit** (RMSSD) | No |
| F | How tired you say you are (optional) | One tap, 1–5 | When re-rated |

**Missing data:** a missing input counts as 0, and the card says which inputs weren't used. Less data never brings a break earlier.

### 1.1 Active study minutes, t (from the Mac)
- **Raw value:** minutes on Halftime's timer while the Mac is in use. A pause of **under 5 minutes still counts** as study (reading, thinking).
- **A break** starts when the Mac has had no keyboard or mouse input for 5+ minutes, the screen is locked, or the lid is closed. Pressing Break also starts one. When input comes back, the break ends with its length `b`.
- **After a break:** `t ← t × (1 − min(1, b ÷ 15))`. A 5-minute break winds 60 minutes back to 40; 15 minutes or more is a full reset.
- **What the Mac app reads:** only seconds since the last input, screen lock and sleep. No keys, apps, websites or screen.

### 1.2 Sleep pressure, P = max(S, W) (from WHOOP or Fitbit)
- **Sleep debt S:** `debt = usual − mean(last 3 nights' sleep)`, in minutes. `usual` = the median of up to 14 nights before those 3, or 420 min (7 h) until 5 such nights exist. `S = clip(debt ÷ 120, 0, 1)`.
- **Hours awake W:** `hours = now − today's wake time`, which keeps growing through the session. `W = clip((hours − 14) ÷ 6, 0, 1)`: 0 until 14 hours awake, 1 at 20 hours. Without a wake time, W is left out, not guessed.
- **P** is the larger of the two. Either a short night or a long day raises it.

### 1.3 The linked metric: study load, D* (Mac × wearable)
- `D* = clip( t ÷ (90 × (1 − 0.33·P)), 0, 1 )`
- With no sleep pressure, D* reaches 1 at 90 active minutes. With full pressure (P = 1), at about 60.

### 1.4 Studied today, L (from the Mac)
- `L = clip((active minutes earlier today + t − 120) ÷ 240, 0, 1)`: 0 for the first 2 hours of the day's studying, 1 after 6.

### 1.5 Overnight HRV drop, H (from WHOOP or Fitbit)
- Last night's `ln(RMSSD)` against the same tracker's last 28 nights: `z = (x − mean) ÷ SD`, after at least 14 nights. `H = clip(−z ÷ 2, 0, 1)`.
- Only overnight HRV is used: HRV measured during studying rises with fatigue (Matuz 2021), so it would point the wrong way.
- Halftime is general (no student/athlete question), so H counts for everyone and keeps the smallest weight.

### 1.6 How tired you say you are, F (optional)
- "How tired is your mind right now?" 1–5, at the start or any time. `F = (r − 1) ÷ 4`. Not a validated scale (see 3.5).

---

## 2. Final break decision formula

### 2.1 The equation

```
B = 0.60·D* + 0.15·F + 0.15·L + 0.10·H        (B is between 0 and 1)

If B ≥ T  →  "Consider a break"        If B < T  →  "Continue studying"
T starts at 0.40 and adapts per student within [0.25, 0.60] (2.4).
```

B is checked every minute once the session has run 10 minutes. "Not now" hides the card for 15 minutes. **Code computes B; an LLM may only phrase the card's sentence, using the numbers code gives it.**

How it behaves (T = 0.40):

| Situation | First break around |
|---|---|
| Rested, first session of the day, nothing else | **60 active min** |
| 2 h of sleep debt, or 20 h awake | **~40 min** |
| Rested, 4 h already studied today | **~45 min** |
| Short night + tired tap + low HRV + long day | **10–30 min** |

### 2.2 Why these weights
- **Study load D*, 0.60:** the only term built from the session itself, with strong evidence (3.1, 3.3), measured exactly by the Mac. It must be at least the highest T (0.60), so time alone can always trigger a break.
- **Sleep debt and hours awake have no weight of their own:** the evidence (3.3) says sleep pressure *strengthens* the time-on-task effect, so they act through D* instead of being added on.
- **Studied today L, 0.15:** fatigue builds across a day (3.4), measured exactly by the Mac.
- **Tiredness F, 0.15:** moderate evidence that self-ratings track lapses, but they miss chronic sleep loss (3.5), and it's optional.
- **HRV H, 0.10:** the weakest, indirect evidence (3.6).
- **Replaceable:** once the pilot has enough labelled moments (breaks taken and how focus changed), refit with a logistic regression.

### 2.3 Why T starts at 0.40
With nothing else to go on, a break comes at **60 active minutes**, close to the only real-world evidence on study and break timing (Sievertsen 2016, 3.4). The range [0.25, 0.60] keeps that no-data break between 37.5 and 90 minutes.

### 2.4 How T changes over time (between sessions, never during)
- **"Not now"** on a suggestion: too early for this student → **T + 0.02**.
- **A break the student took themselves** (Pause, or 5+ minutes away on the Mac) after minute 10 but before B reached T: too late → **T − 0.02**.
- **A suggested break taken:** about right → no change.
- T stays in [0.25, 0.60], and the student can reset it to 0.40.

### 2.5 Worked example
Maya slept about **1 hour less than usual** over the last 3 nights (S = 0.50). She **woke at 7:00**, her HRV last night was **1 SD below** her usual (H = 0.50), and she rated tiredness **3 of 5** (F = 0.50). T = 0.40.

**2 pm, first session of the day** (7.5 h awake, so W = 0 and P = 0.50; the clock runs at 90 × (1 − 0.165) = 75 min; L = 0):

| Active minute | D* | B = 0.60·D* + 0.075 + 0 + 0.05 | Decision |
|---|---|---|---|
| 20 | 0.266 | 0.285 | Continue |
| 30 | 0.399 | 0.365 | Continue |
| 35 | 0.466 | **0.404** | **Consider a break** (at about 34 min) |

**10 pm, after 3 hours of studying earlier** (15.5 h awake, W ≈ 0.24, so P stays 0.50; L grows from 0.25):

| Active minute | D* | L | B | Decision |
|---|---|---|---|---|
| 20 | 0.266 | 0.333 | 0.335 | Continue |
| 25 | 0.333 | 0.354 | 0.378 | Continue |
| 30 | 0.399 | 0.375 | **0.421** | **Consider a break** (at about 28 min) |

The card then says why, with its sources: *"30 minutes in. You've slept about an hour less than usual, you're well into a long study day, and your HRV was below your usual."*

**Replayed on real data:** Heramb's 20 most recent WHOOP nights give a first break at 42–60 min (average 55) for a 2 pm first session, and 35–50 min (average 45) at 9 pm after 3 hours of study. v0 gave 39–60 min regardless of the time of day or the day's load.

### The feedback loop (kept separate from B)
Answers collected after a suggestion; they never enter B.
1. "Did you take the break?" The Mac answers this itself: was it really left idle or locked after "Start break"?
2. When you're back (the first input after the break): "Compared with before, your focus is…" Better / Same / Worse.
3. "How tired is your mind now?" 1–5, which also becomes the new F.

These drive T's steps (2.4), show whether the formula helps, and later become the labels for refitting the weights.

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

### 3.3 Hours awake, and sleep pressure speeding up time on task (W, P)

**Lim & Dinges (2008).** Sleep deprivation and vigilant attention. *Annals of the New York Academy of Sciences* 1129:305–322. [DOI](https://doi.org/10.1196/annals.1417.002)
- **Findings:** a review of twenty years of attention testing under sleep loss. Four findings stand out: responses slow; long lapses and false responses increase; **sleep deprivation enhances the time-on-task effect within each test bout**; and over long wakefulness the body clock and sleep pressure interact.
- **Limitations:** mostly total sleep deprivation and a short reaction-time test, not a night or two of partial loss and real studying.

**Doran, Van Dongen & Dinges (2001).** Sustained attention performance during sleep deprivation: evidence of state instability. *Archives Italiennes de Biologie* 139(3):253–267. [PubMed](https://pubmed.ncbi.nlm.nih.gov/11330205/)
- **Findings:** 13 people kept awake for 88 hours, against 15 who got a 2-hour nap every 12 hours. In the sleep-deprived group, performance became increasingly variable **as a function of time on task after 18 hours of wakefulness**.
- **Limitations:** small, extreme (88 hours awake), and a lab vigilance test.

Van Dongen et al. (2003), in 3.2, also supports hours awake: across all four of its sleep conditions, lapses rose almost linearly with time awake beyond about 15.8 hours.

**Supports:** that the same minutes of study cost more under sleep pressure (P multiplies the study clock, rather than just adding), and that hours awake matter as well as last night's sleep. **Does not support:** the size of the effect (the 0.33 factor), the 14-hour start and 20-hour full point for W, or using the larger of S and W. These are our design choices for the pilot to check.

### 3.4 Studied today (L)

**Sievertsen, Gino & Piovesan (2016).** Cognitive fatigue influences students' performance on standardized tests. *PNAS* 113(10):2621–2624. [DOI](https://doi.org/10.1073/pnas.1516947113)
- **Findings:** national data from Danish schools. For every hour later in the day a test was taken, scores fell by 0.9% of an SD; a 20–30 minute break raised them by 1.7% of an SD.
- **Limitations:** schoolchildren, standardized tests, small effects, and the hour of the day mixes study load with other things.

Boksem et al. (2005), in 3.1, shows fatigue building over 3 hours of continuous work.

**Supports:** that fatigue builds over a day of mental work, not only within one sitting, and that breaks offset it. **Does not support:** the 2-hour start, the 6-hour full point or the 0.15 weight.

### 3.5 Self-rated fatigue

**Kaida et al. (2006).** Validation of the Karolinska sleepiness scale against performance and EEG variables. *Clinical Neurophysiology* 117(7):1574–1581. [DOI](https://doi.org/10.1016/j.clinph.2006.03.011)
- **Findings:** 16 adults, 8 sessions a day for 3 days. Higher sleepiness ratings went with slower reactions, more lapses and more drowsy EEG. The mean correlation with lapses was r = 0.56.
- **Limitations:** 16 women aged 33–43. The scale is a 9-point *sleepiness* scale, not our 1–5 *mental fatigue* item. Our item is unvalidated.

**Van Dongen et al. (2003)**, the same paper as in 3.2, is the counter-evidence. Under chronic sleep restriction, sleepiness ratings levelled off while performance kept getting worse.

**Supports:** a quick self-rating carries real information about current alertness. **Does not support:** using it alone, or trusting it after several short nights. That is why it shares weight with measured sleep. It also does not validate our 1–5 wording.

### 3.6 Overnight HRV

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

### 3.7 Breaks from the Mac: idle time and screen lock (used only to detect breaks and wind the clock back, not as a fatigue metric)

**Albulescu et al. (2022).** "Give me a break!" A systematic review and meta-analysis on the efficacy of micro-breaks for increasing well-being and performance. *PLoS One* 17(8):e0272460. [DOI](https://doi.org/10.1371/journal.pone.0272460)
- **Findings:** breaks of 10 minutes or less reduced fatigue (d = 0.35) and raised vigour (d = 0.36). The pooled performance gain was small and not significant (d = 0.16).
- **Limitations:** mixed tasks and settings. Few cognitive-task studies; for those, the performance effect was about zero.

**Ariga & Lleras (2011).** Brief and rare mental "breaks" keep you focused. *Cognition* 118(3):439–443. [DOI](https://doi.org/10.1016/j.cognition.2010.12.007)
- **Findings:** in a vigilance task, people who briefly switched to another goal now and then showed no performance decline. Those who didn't switch declined steeply.
- **Limitations:** a lab vigilance task; the "breaks" were seconds-long task switches, not time away.

**Supports:** a short time away counts as a real break, and longer breaks restore more (so 5+ minutes away starts a break, and the break winds `t` back by its length ÷ 15). Brief pauses inside a session are not a problem in themselves (so short idle shouldn't be scored as fatigue). **Does not support:** the exact 5-minute rule, the 15-minute full reset, or any idle-based fatigue score. Neither paper measured input idleness.

---

*Related:* [[12-research/productivity-metrics-2026-11-23|Previous version (productivity metrics)]] · [[12-research/science-and-tech-evidence|Science and tech evidence]] · [[05-data/variable-map|Variable map]] · [[24-synthesis/open-decisions|Open decisions]]
