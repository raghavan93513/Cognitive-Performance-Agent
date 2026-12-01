/* Halftime: the break decision formula ("break-v0", 2026-11-30). Plain code; no language model.
 * Spec and evidence: Wiki/Cognitive Perf Agent Wiki/12-research/break-decision-formula.md (after Raghavan's feedback).
 *
 *   B = 0.60·D + 0.15·S + 0.15·F + 0.10·H        every input on 0–1 (0 = no sign of fatigue, 1 = a strong one)
 *   D  study minutes since the session started or the last break, / 90, capped at 1
 *   S  sleep debt: usual − mean of the last 3 nights, / 120 min, clipped to 0–1
 *   F  "How tired is your mind right now?" 1–5 → (r − 1) / 4            optional
 *   H  last night's ln(RMSSD) below your own 28-night usual: −z / 2, clipped   optional, a band synced here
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
  function hrv(nights, key) {
    const night = nights.find((n) => n.date === key && n.hrv > 0);
    if (!night) return { H: null, why: "no_hrv" };
    const from = addDays(key, -HRV_LOOKBACK);
    const prior = nights.filter((n) => n.hrv > 0 && n.date < key && n.date >= from && (n.src || "") === (night.src || "")).map((n) => Math.log(n.hrv));
    if (prior.length < HRV_NEED) return { H: null, why: "learning", have: prior.length, need: HRV_NEED };
    const mu = mean(prior), sd = Math.sqrt(prior.reduce((a, x) => a + (x - mu) ** 2, 0) / (prior.length - 1));
    if (!(sd > 0)) return { H: null, why: "flat" };
    const z = (Math.log(night.hrv) - mu) / sd;
    return { H: clip(-z / 2), z: r2(z), hrv: night.hrv, usualHrv: Math.round(Math.exp(mu)), src: night.src || "" };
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

  root.HalftimeBreak = { version: VERSION, W, TREF, T0, TMIN, TMAX, STEP, FLOOR, NOT_NOW, BREAK_MIN, DEBT_CAP,
    sleep, hrv, fatigue, inputs, fixed, D, score, fireMin, parts, adapt, addDays };
})(typeof window !== "undefined" ? window : globalThis);
