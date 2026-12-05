/* Halftime: the break decision formula ("break-v0", 2026-11-30). Plain code; no language model.
 * Spec and evidence: Wiki/Cognitive Perf Agent Wiki/12-research/break-decision-formula.md (after Raghavan's feedback).
 *
 *   B = 0.60·D + 0.15·S + 0.15·F + 0.10·H        every input on 0–1 (0 = no sign of fatigue, 1 = a strong one)
 *   D  study minutes since the session started or the last break, / 90, capped at 1
 *   S  sleep debt: usual − mean of the last 3 nights, / 120 min, clipped to 0–1
 *   F  "How tired is your mind right now?" 1–5 → (r − 1) / 4            optional
 *   H  last night's ln(RMSSD) below your own 28-night usual: (−z − 1) / 2, clipped   optional, a band synced here
 *      (2026-12-01: within 1 SD of your usual is your usual: a 1 ms dip is noise, not a reason. Anika's week)
 *   B ≥ T → "Consider a break". T starts at 0.40 and moves ±0.02 per session within [0.25, 0.60].
 * A missing input counts as 0, so less data never brings a break earlier; with nothing at all it is a 60-minute timer.
 * S, F and H don't change while the timer runs, so the minute B reaches T can be worked out in advance (fireMin):
 * that is what lets a notification be queued for a locked phone. A new rating moves it.
 * Every weight, cap and the threshold are initial design choices, to be checked against the feedback loop.
 * Not here: idle time (a web page can't see the rest of the computer; a break is the Break button), and the
 * athlete switch for H (no athlete question yet).
 */
(function (root) {
  "use strict";
  const VERSION = "break-v0";
  const W = { D: 0.60, S: 0.15, F: 0.15, H: 0.10 };
  const TREF = 90, T0 = 0.40, TMIN = 0.25, TMAX = 0.60, STEP = 0.02, FLOOR = 10, NOT_NOW = 15, BREAK_MIN = 10;
  const DEBT_CAP = 120, WINDOW = 3, USUAL_MAX = 14, USUAL_NEED = 5, USUAL_FALLBACK = 420, HRV_LOOKBACK = 28, HRV_NEED = 14;

  const clip = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
  const r2 = (x) => Math.round(x * 100) / 100;
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const pad = (n) => String(n).padStart(2, "0");
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (key, n) => { const [y, m, d] = key.split("-").map(Number); return dateKey(new Date(y, m - 1, d + n)); };
  const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

  /* S. A night is keyed by the date you woke up (as in link.js). The last 3 nights are today's key and the two before;
   * the usual is the median of up to 14 nights before those 3 (so the nights being judged don't judge themselves).
   * Until 5 such nights exist, the usual is 7 h and says so. */
  function sleep(nights, key) {
    const from = addDays(key, -(WINDOW - 1));
    const recent = nights.filter((n) => n.sleepMin != null && n.date >= from && n.date <= key);
    if (!recent.length) return { S: null, why: "no_sleep" };
    const prior = nights.filter((n) => n.sleepMin != null && n.date < from).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, USUAL_MAX);
    const own = prior.length >= USUAL_NEED, usual = own ? median(prior.map((n) => n.sleepMin)) : USUAL_FALLBACK;
    const avg = mean(recent.map((n) => n.sleepMin)), debt = usual - avg;
    return { S: clip(debt / DEBT_CAP), debt: Math.round(debt), avg: Math.round(avg), nights: recent.length, usual: Math.round(usual), ownUsual: own, usualNights: prior.length };
  }

  /* H. Only last night against the same tracker's own nights, in ln(RMSSD), once there are 14 in the 28 days before. */
  function hrv(nights, key, need = HRV_NEED) {
    const night = nights.find((n) => n.date === key && n.hrv > 0);
    if (!night) return { H: null, why: "no_hrv" };
    const from = addDays(key, -HRV_LOOKBACK);
    const prior = nights.filter((n) => n.hrv > 0 && n.date < key && n.date >= from && (n.src || "") === (night.src || "")).map((n) => Math.log(n.hrv));
    if (prior.length < need) return { H: null, why: "learning", have: prior.length, need };
    const mu = mean(prior), sd = Math.sqrt(prior.reduce((a, x) => a + (x - mu) ** 2, 0) / (prior.length - 1));
    if (!(sd > 0)) return { H: null, why: "flat" };
    const z = (Math.log(night.hrv) - mu) / sd;
    return { H: clip((-z - 1) / 2), z: r2(z), hrv: night.hrv, usualHrv: Math.round(Math.exp(mu)), src: night.src || "" };
  }

  const fatigue = (rating) => (rating >= 1 && rating <= 5 ? { F: (rating - 1) / 4, rating } : { F: null, why: "not_rated" });

  /* All the inputs for a session that starts on study day `key`. */
  function inputs({ nights = [], key, rating = null }) {
    const s = sleep(nights, key), h = hrv(nights, key), f = fatigue(rating);
    return { v: VERSION, S: s.S, F: f.F, H: h.H, sleep: s, hrv: h, fatigue: f };
  }
  const fixed = (inp) => W.S * (inp.S || 0) + W.F * (inp.F || 0) + W.H * (inp.H || 0);
  const D = (studyMin) => clip(studyMin / TREF);
  /* B after `studyMin` minutes of study since the last break */
  const score = (studyMin, inp) => W.D * D(studyMin) + fixed(inp);
  /* the study minute at which B reaches T (never before FLOOR) */
  const fireMin = (inp, T = T0) => Math.max(FLOOR, (TREF * (T - fixed(inp))) / W.D);
  /* each term of B, for the "See why" rows */
  function parts(studyMin, inp) {
    const row = (k, value) => ({ k, w: W[k], value: value == null ? null : r3(value), adds: value == null ? 0 : r3(W[k] * value) });
    return [row("D", D(studyMin)), row("S", inp.S), row("F", inp.F), row("H", inp.H)];
  }
  /* between sessions only: "Not now" means too early (T up), a break taken before B reached T means too late (T down) */
  const adapt = (T, { dismissed = false, selfEarly = false } = {}) => r2(clip((T == null ? T0 : T) + (dismissed ? STEP : 0) - (selfEarly ? STEP : 0), TMIN, TMAX));

  /* ---------- break-v1 (2026-12-01, approved by Heramb): the Mac's laptop data linked to the wearable's.
   * Sleep pressure P = max(S, W) speeds up the study clock (Lim & Dinges 2008: sleep loss enhances the time-on-task
   * effect; Van Dongen 2003: lapses climb with time awake past ~16 h). Spec: 12-research/break-decision-formula.md.
   *   t   active minutes since the last break (from the Mac app: a pause under 5 min still counts)
   *   D*  = clip(t ÷ (90 × (1 − 0.33·P)), 0, 1)
   *   L   studied today = clip((active minutes earlier today + t − 120) ÷ 240, 0, 1)
   *   W   hours awake = clip((hours since the night's wake time − 14) ÷ 6, 0, 1), growing as the session goes on
   *   B   = 0.60·D* + 0.15·F + 0.15·L + 0.10·H      → "Consider a break?" when B ≥ T (same T and adapt as v0)
   * A break of b minutes winds t back by min(1, b ÷ 15): 15 minutes or more is a full reset. */
  const V1 = "break-v1";
  const W1 = { D: 0.60, F: 0.15, L: 0.15, H: 0.10 };
  const PK = 0.33, AWAKE0 = 14, AWAKE_SPAN = 6, DAY0 = 120, DAY_SPAN = 240, RECOVER = 15, DAY_START = 300;
  const minuteOfDay = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  // hours awake at `ms`, from today's night's wake time (minute of day); null without a wake time
  function hoursAwake(wakeMin, ms) {
    if (wakeMin == null) return null;
    const now = minuteOfDay(ms); let diff = now - wakeMin;
    if (diff < 0) diff = now < DAY_START ? diff + 1440 : 0; // after midnight it's still the same study day
    return diff / 60;
  }
  function inputsV1({ nights = [], key, rating = null, nowMs = Date.now(), todayActiveMin = 0 }) {
    const base = inputs({ nights, key, rating }), night = nights.find((n) => n.date === key && n.wakeMin != null);
    return { ...base, v: V1, wakeMin: night ? night.wakeMin : null, nowMs, A0: Math.max(0, todayActiveMin) };
  }
  // the state t active minutes into this stretch (W and L keep growing as the session goes on)
  function at(t, inp) {
    const ms = inp.nowMs + t * 60000, h = hoursAwake(inp.wakeMin, ms);
    const Wv = h == null ? null : clip((h - AWAKE0) / AWAKE_SPAN);
    const P = Math.max(inp.S || 0, Wv || 0), k = TREF * (1 - PK * P);
    return { W: Wv, hoursAwake: h, P, k, D: clip(t / k), L: clip((inp.A0 + t - DAY0) / DAY_SPAN) };
  }
  const scoreV1 = (t, inp) => { const a = at(t, inp); return W1.D * a.D + W1.F * (inp.F || 0) + W1.L * a.L + W1.H * (inp.H || 0); };
  // the active minute at which B reaches T (never before FLOOR); Infinity if it can't within 12 hours
  function fireMinV1(inp, T = T0) {
    if (scoreV1(FLOOR, inp) >= T) return FLOOR;
    let lo = FLOOR, hi = 720; if (scoreV1(hi, inp) < T) return Infinity;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (scoreV1(mid, inp) >= T) hi = mid; else lo = mid; }
    return hi;
  }
  const afterBreak = (t, breakMin) => Math.max(0, t * (1 - clip(breakMin / RECOVER)));
  function partsV1(t, inp) {
    const a = at(t, inp), row = (k, value) => ({ k, w: W1[k], value: value == null ? null : r3(value), adds: value == null ? 0 : r3(W1[k] * value) });
    return { rows: [row("D", a.D), row("F", inp.F), row("L", a.L), row("H", inp.H)], P: r3(a.P), S: inp.S == null ? null : r3(inp.S), W: a.W == null ? null : r3(a.W), hoursAwake: a.hoursAwake == null ? null : r2(a.hoursAwake), k: r2(a.k) };
  }
  const v1 = { version: V1, W: W1, PK, AWAKE0, AWAKE_SPAN, DAY0, DAY_SPAN, RECOVER, hoursAwake, inputs: inputsV1, at, load: (t, inp) => at(t, inp).D, score: scoreV1, fireMin: fireMinV1, afterBreak, parts: partsV1 };


  /* ---------- break-v2 (2026-12-01, Raghavan's feedback). Evidence: 12-research/break-v2-evidence.md (E1–E21);
   * card and simulation: 04-agent-engine/alg-01-break-v2.md. v1 above is unchanged, so old sessions still explain.
   *   S   sleep shortfall = the larger of last night's and the 3-night mean's, ÷ 300 min (E3–E5: one short night
   *       counts in full, 2 h and 5 h of sleep stay apart; v1 used the 3-night mean ÷ 120)
   *   W   hours awake, as v1.   P = max(S, W)
   *   D*  = clip(t ÷ (90 × (1 − 0.40·P)))     sleep pressure steepens time on task (E6), a bit more than v1's 0.33
   *   L   studied today, as v1, with minutes typed as "studied already today" added (C4)
   *   H   overnight HRV drop, as v1, after 7 baseline nights instead of 14 (E14)
   *   B   = 0.60·D* + 0.15·P + 0.10·F + 0.10·L + 0.05·H
   *       sleep first (E1, E2), time on task (E7), tiredness (E10, E11), the day's load (E8), HRV last (E12–E16)
   * t never includes minutes in apps the person marked as distracting (the Mac app leaves them out; E18, E19).
   * Break length: 10 / 15 / 20 min as the larger of P, F and L passes 1/3 and 2/3 (E8, E17). */
  const V2 = "break-v2";
  const W2 = { D: 0.60, P: 0.15, F: 0.10, L: 0.10, H: 0.05 };
  const PK2 = 0.40, DEBT_CAP2 = 300, HRV_NEED2 = 7, LEN_BANDS = [[2 / 3, 20], [1 / 3, 15], [0, 10]], BUSY_MIN = 10;
  function sleepV2(nights, key) {
    const base = sleep(nights, key);
    if (base.S == null) return base;
    const last = nights.find((n) => n.date === key && n.sleepMin != null);
    const lastShort = last ? Math.max(0, base.usual - last.sleepMin) : 0, meanShort = Math.max(0, base.debt);
    const debt = Math.max(lastShort, meanShort);
    return { ...base, S: clip(debt / DEBT_CAP2), debt: Math.round(debt), lastShort: Math.round(lastShort), meanShort: Math.round(meanShort), last: last ? last.sleepMin : null, from: lastShort > meanShort ? "last" : "mean" };
  }
  function inputsV2({ nights = [], key, rating = null, nowMs = Date.now(), todayActiveMin = 0, priorMin = 0 }) {
    const s = sleepV2(nights, key), h = hrv(nights, key, HRV_NEED2), f = fatigue(rating);
    const night = nights.find((n) => n.date === key && n.wakeMin != null);
    return { v: V2, S: s.S, F: f.F, H: h.H, sleep: s, hrv: h, fatigue: f, wakeMin: night ? night.wakeMin : null, nowMs, A0: Math.max(0, todayActiveMin) + Math.max(0, priorMin), prior: Math.max(0, priorMin) };
  }
  function atV2(t, inp) {
    const ms = inp.nowMs + t * 60000, h = hoursAwake(inp.wakeMin, ms);
    const Wv = h == null ? null : clip((h - AWAKE0) / AWAKE_SPAN);
    const P = Math.max(inp.S || 0, Wv || 0), k = TREF * (1 - PK2 * P);
    return { W: Wv, hoursAwake: h, P, k, D: clip(t / k), L: clip((inp.A0 + t - DAY0) / DAY_SPAN) };
  }
  const scoreV2 = (t, inp) => { const a = atV2(t, inp); return W2.D * a.D + W2.P * a.P + W2.F * (inp.F || 0) + W2.L * a.L + W2.H * (inp.H || 0); };
  function fireMinV2(inp, T = T0) {
    if (scoreV2(FLOOR, inp) >= T) return FLOOR;
    let lo = FLOOR, hi = 720; if (scoreV2(hi, inp) < T) return Infinity;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (scoreV2(mid, inp) >= T) hi = mid; else lo = mid; }
    return hi;
  }
  // how long a break to suggest at active minute t, and which input set it ("time" when none is raised)
  function breakLen(t, inp) {
    const a = atV2(t, inp), fromSleep = (inp.S || 0) >= (a.W || 0);
    const raised = [[fromSleep ? "sleep" : "awake", a.P], ["tired", inp.F || 0], ["day", a.L]].reduce((m, x) => (x[1] > m[1] ? x : m), ["time", 0]);
    const q = raised[1], band = LEN_BANDS.find(([lo]) => q >= lo);
    return { min: band[1], by: band[1] > 10 ? raised[0] : "time", q: r3(q) };
  }
  function partsV2(t, inp) {
    const a = atV2(t, inp), row = (k, value) => ({ k, w: W2[k], value: value == null ? null : r3(value), adds: value == null ? 0 : r3(W2[k] * value) });
    return { rows: [row("D", a.D), row("P", inp.S == null && a.W == null ? null : a.P), row("F", inp.F), row("L", a.L), row("H", inp.H)], P: r3(a.P), S: inp.S == null ? null : r3(inp.S), W: a.W == null ? null : r3(a.W), hoursAwake: a.hoursAwake == null ? null : r2(a.hoursAwake), k: r2(a.k) };
  }
  /* "Not now" follow-up: "busy" asks again in 10 min and leaves T alone; "not_tired" (and no answer, as before) is
   * "too early" and moves T up after the session. */
  const countsAsTooEarly = (answer) => answer !== "busy";
  /* Time away from the Mac (2026-12-05, Raghavan: "option C"). Being away isn't always rest (a call, a snack, thinking
   * on paper), and 5+ minutes away happened 8 times in one of his 45-minute sessions, each one undoing the build-up. So
   * for away stretches the first 5 minutes don't wind the study clock back, then it winds back gradually: 10 min away
   * takes off a third, 20 min is a full reset. Breaks you take (or pauses) are unchanged: 15 minutes is a full reset.
   * Our design choice, not from a study; E17 supports only "longer breaks restore more". */
  const AWAY_GRACE = 5;
  const afterBreakV2 = (t, breakMin, kind) => (kind === "away" ? Math.max(0, t * (1 - clip((breakMin - AWAY_GRACE) / RECOVER))) : afterBreak(t, breakMin));
  const v2 = { version: V2, W: W2, PK: PK2, DEBT_CAP: DEBT_CAP2, HRV_NEED: HRV_NEED2, BUSY_MIN, AWAKE0, AWAKE_SPAN, DAY0, DAY_SPAN, RECOVER, hoursAwake, sleep: sleepV2, inputs: inputsV2, at: atV2, load: (t, inp) => atV2(t, inp).D, score: scoreV2, fireMin: fireMinV2, afterBreak: afterBreakV2, AWAY_GRACE, parts: partsV2, breakLen, countsAsTooEarly };

  root.HalftimeBreak = { version: VERSION, W, TREF, T0, TMIN, TMAX, STEP, FLOOR, NOT_NOW, BREAK_MIN, DEBT_CAP,
    sleep, hrv, fatigue, inputs, fixed, D, score, fireMin, parts, adapt, addDays, v1, v2 };
})(typeof window !== "undefined" ? window : globalThis);
