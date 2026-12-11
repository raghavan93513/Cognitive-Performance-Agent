/* Halftime: "What changes when the input changes" (2026-12-10, Heramb: for the Dec 11 demo to the professors).
 * Plain code; no language model, and no hand-typed numbers. Every output here is computed on the spot by the same break
 * formula the app runs (break-v2.1, assets/break.js) and the same session planner (assets/plan.js), from a set of
 * labelled example inputs. Change the formula and this table changes with it.
 *
 * An example: { id, label, lastSleep (min), priorSleep (min, the 2 nights before), rating (1–5 or null), start ("HH:MM"),
 *               wake ("HH:MM", last night's wake time), earlier (minutes already studied today), sleepKnown }
 * The example's nights are only these 3, so the usual night is the formula's 7 h stand-in (fewer than 5 older nights).
 * HRV is left out of every example (it needs 7+ nights from one tracker); the table says so.
 * What it reports, at the starting threshold T = 0.40 unless another T is given:
 *   first     the study minute the first "Consider a break?" comes (fireMin; never before minute 15)
 *   len       how long a break it suggests then (10 / 15 / 20 min) and which input set it
 *   P, S, F   sleep pressure at the start, sleep shortfall, tiredness, each 0–1
 *   b30, b60  the break score after 30 and 60 minutes of study with no break
 *   plan      the planner's best plan (length and first break), as the setup screen shows it
 */
(function (root) {
  "use strict";
  const DAY = [2026, 11, 10]; // a fixed study day (Dec 10, 2026), so the table is the same every time it's drawn
  const KEY = "2026-12-10";
  const hhmm = (s) => { const m = /^(\d{1,2}):(\d\d)$/.exec(String(s || "")); return m ? +m[1] * 60 + +m[2] : null; };
  const r2 = (x) => Math.round(x * 100) / 100;

  const SCENARIOS = [
    { id: "rested", label: "8 h sleep, tiredness 1 of 5", lastSleep: 480, priorSleep: 450, rating: 1, start: "14:00", wake: "08:00", earlier: 0 },
    { id: "short", label: "6 h sleep, tiredness 2 of 5", lastSleep: 360, priorSleep: 450, rating: 2, start: "14:00", wake: "08:00", earlier: 0 },
    { id: "wrecked", label: "4 h 30 sleep, tiredness 5 of 5", lastSleep: 270, priorSleep: 450, rating: 5, start: "14:00", wake: "08:00", earlier: 0 },
    { id: "long", label: "9 h 30 sleep, tiredness 1 of 5", lastSleep: 570, priorSleep: 480, rating: 1, start: "14:00", wake: "08:00", earlier: 0 },
    { id: "streak", label: "3 short nights (5 h 30 each), tiredness 3 of 5", lastSleep: 330, priorSleep: 330, rating: 3, start: "14:00", wake: "08:00", earlier: 0 },
    { id: "longday", label: "8 h sleep, tiredness 3 of 5, 4 h studied already today", lastSleep: 480, priorSleep: 450, rating: 3, start: "18:00", wake: "08:00", earlier: 240 },
    { id: "late", label: "7 h sleep, tiredness 3 of 5, starting at 11:30 pm", lastSleep: 420, priorSleep: 450, rating: 3, start: "23:30", wake: "08:00", earlier: 0 },
    { id: "unknown", label: "Nothing known: sleep left out, tiredness not rated", lastSleep: null, priorSleep: null, rating: null, start: "14:00", wake: null, earlier: 0 },
  ];

  /* the nights the formula sees for one example: the last 3 (keyed by the morning you woke up) */
  function nightsOf(x) {
    if (x.lastSleep == null) return [];
    const F = root.HalftimeBreak, wake = hhmm(x.wake);
    return [
      { date: F.addDays(KEY, -2), sleepMin: x.priorSleep != null ? x.priorSleep : x.lastSleep },
      { date: F.addDays(KEY, -1), sleepMin: x.priorSleep != null ? x.priorSleep : x.lastSleep },
      { date: KEY, sleepMin: x.lastSleep, ...(wake != null ? { wakeMin: wake } : {}) },
    ];
  }

  /* one example through the real formula and planner */
  function run(x, opts = {}) {
    const BF = root.HalftimeBreak, F = BF.v2, PL = root.HalftimePlan, T = opts.T != null ? opts.T : BF.T0;
    const start = hhmm(x.start) != null ? hhmm(x.start) : 14 * 60;
    const nowMs = new Date(DAY[0], DAY[1], DAY[2], Math.floor(start / 60), start % 60).getTime();
    const inp = F.inputs({ nights: nightsOf(x), key: KEY, rating: x.rating, nowMs, todayActiveMin: x.earlier || 0 });
    const fire = F.fireMin(inp, T), a0 = F.at(0, inp);
    const len = isFinite(fire) ? F.breakLen(fire, inp) : null;
    let plan = null;
    if (PL) {
      const h = Math.floor(start / 60), sl = inp.sleep || {}, todayMin = Math.round(inp.A0);
      const late = (h >= 23 || h < 5) && ((sl.lastShort || 0) >= 45 || todayMin >= 180 || (x.rating || 0) >= 4);
      const r = PL.plans({ F, inp, T, nowMs, freeMin: null, usualLen: null, todayMin, late });
      plan = r.best ? { kind: r.best.kind, length: r.best.length, first_break: r.best.first_break, break_len: r.best.break_len, score: r.best.score } : null;
    }
    return {
      id: x.id, label: x.label, T,
      first: isFinite(fire) ? Math.round(fire) : null,
      len: len ? len.min : null, lenBy: len ? len.by : null,
      S: inp.S == null ? null : r2(inp.S), F: inp.F == null ? null : r2(inp.F), P: r2(a0.P), W: a0.W == null ? null : r2(a0.W), C: r2(a0.C),
      hoursAwake: a0.hoursAwake == null ? null : Math.round(a0.hoursAwake * 10) / 10,
      L0: r2(a0.L), debt: inp.sleep && inp.sleep.debt != null ? inp.sleep.debt : null,
      b30: r2(F.score(30, inp)), b60: r2(F.score(60, inp)),
      plan,
    };
  }

  const table = (opts) => SCENARIOS.map((x) => run(x, opts));

  /* the example a person builds with the sliders ("Try your own") */
  function custom({ lastSleep = 450, priorSleep = 450, rating = null, start = "14:00", wake = "08:00", earlier = 0, T } = {}) {
    return run({ id: "custom", label: "Your example", lastSleep, priorSleep, rating, start, wake, earlier }, { T });
  }

  const WHY = { time: "time alone", sleep: "short sleep", awake: "a long time awake", late: "the late hour", tired: "how tired you said you are", day: "a long day of study" };
  const words = (r) => !r.plan ? "" : r.plan.kind === "rest" ? "Stop for tonight" : r.plan.kind === "later" ? "Start after your next thing"
    : `${r.plan.length} min${r.plan.first_break != null ? `, break near minute ${r.plan.first_break}` : ", no break"}`;

  root.HalftimeCompare = { SCENARIOS, KEY, run, table, custom, nightsOf, WHY, words };
})(typeof window !== "undefined" ? window : globalThis);
