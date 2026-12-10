/* Halftime: the session planner (2026-12-10, Raghavan: "add an agent", design approved in chat). Plain code; no
 * language model. It builds the plans the Plan Agent may choose from, and scores each one with the break formula
 * (break-v2.1, assets/break.js). The agent (site/api/insight.js ?op=plan) only picks one of these and says why; it
 * never makes up a plan or a score (CLAUDE.md rule 3). With the AI off, or when its answer fails the checks, the
 * best-scoring plan here is the suggestion.
 *
 * A plan: { id, kind: "now" | "later" | "rest", length, first_break, break_len, breaks, break_min, ends_at, score, notes }
 *   now    study `length` minutes from now; Halftime suggests a break around `first_break` (null: none, because it would
 *          land in the last 10 minutes, where the planned end is the break)
 *   later  free time is too short for a session: do the next thing first, then study
 *   rest   late at night after a short night or a long day: stop for tonight
 * How a "now" plan is scored (utility in good study minutes; every weight a first design choice, to be checked):
 *   + Σ worth × (1 − 0.6·B) over its minutes  a tired minute is worth less; worth is 1 up to your usual length,
 *                                              0.4 up to 1.5× it, then 0 (past what you usually keep, minutes help less)
 *   − 0.5 × break minutes                       breaks cost time, but less than they give back
 *   − 60 × tired load                          Σ max(0, B − T) per minute: study past the point the formula says rest
 *   − 1.0 × minutes between 11 pm and 5 am     late study eats tonight's sleep
 *   − 0.5 × minutes of the day past 4 h        a long day (today's study + this one)
 *   − 10 if it ends within 10 min of your next thing (a tight fit); a tie goes to the shorter plan
 *   rest is worth 30 good minutes; later is worth 0.8 × your usual length (it waits).
 * Scores are shown 0–100, the best plan's utility being 100.
 */
(function (root) {
  "use strict";
  const LENS = [30, 45, 60, 90, 120, 180], TIGHT = 10, BUFFER = 5, LATE = 23 * 60, LONG_DAY = 240, REST_U = 30;
  const MIN = 60000;
  const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const pad = (n) => String(n).padStart(2, "0");
  const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

  /* One "now" plan of `len` minutes, simulated minute by minute with the break formula: a break when B reaches T (not
   * in the last 10 minutes), the study clock reset by the break, and the time of day and the day's minutes moving on. */
  // how much a minute is worth by how far into the session it is: full up to your usual length, then less (2026-12-10)
  const worth = (m, usual) => (m <= usual ? 1 : m <= 1.5 * usual ? 0.4 : 0);
  function simulate(F, inp, T, len, usual = 60) {
    let c = 0, studied = 0, clockMin = 0, over = 0, first = null, breakMin = 0, breaks = 0, firstLen = 0, value = 0;
    let fire = F.fireMin(inp, T);
    while (studied < len) {
      if (c >= fire && len - studied > 10) {
        const shifted = { ...inp, nowMs: inp.nowMs + clockMin * MIN, A0: inp.A0 + studied };
        const bl = F.breakLen ? F.breakLen(c, shifted).min : 10;
        if (first == null) { first = Math.round(studied); firstLen = bl; }
        breaks++; breakMin += bl; clockMin += bl; c = 0;
        fire = F.fireMin({ ...inp, nowMs: inp.nowMs + clockMin * MIN, A0: inp.A0 + studied }, T);
        continue;
      }
      c++; studied++; clockMin++;
      const b = F.score(c, { ...inp, nowMs: inp.nowMs + (clockMin - c) * MIN, A0: inp.A0 + studied - c });
      over += Math.max(0, b - T);
      value += worth(studied, usual) * (1 - 0.6 * b); // a tired minute is worth less
    }
    return { first_break: first, break_len: firstLen, breaks, break_min: breakMin, clock_min: clockMin, over: Math.round(over * 100) / 100, value: Math.round(value * 10) / 10 };
  }

  /**
   * ctx: { F (HalftimeBreak.v2), inp (F.inputs at now), T, nowMs, freeMin (minutes until the next thing, or null),
   *        usualLen (null until 3 sessions), todayMin (studied today so far), late (bool) }
   * Returns { plans: [...] (2–4, best first), best }.
   */
  function plans(ctx) {
    const { F, inp, T, nowMs } = ctx, free = ctx.freeMin == null ? null : Math.max(0, Math.round(ctx.freeMin));
    const usual = ctx.usualLen || 60, today = Math.max(0, ctx.todayMin || 0), nowClock = new Date(nowMs).getHours() * 60 + new Date(nowMs).getMinutes();
    const all = [];
    for (const len of LENS) {
      const sim = simulate(F, inp, T, len, usual);
      if (free != null && sim.clock_min > free - BUFFER) continue; // doesn't fit before the next thing
      let past11 = 0; for (let m = 0; m < sim.clock_min; m++) { const cm = (nowClock + m) % 1440; if (cm >= LATE || cm < 300) past11++; } // minutes between 11 pm and 5 am
      const longDay = Math.max(0, today + len - LONG_DAY) - Math.max(0, today - LONG_DAY);
      const tight = free != null && free - sim.clock_min < TIGHT;
      const u = sim.value - 0.5 * sim.break_min - 60 * sim.over - 1.0 * past11 - 0.5 * longDay - (tight ? 10 : 0);
      const notes = [];
      if (len === usual) notes.push("your usual length");
      if (free != null) notes.push(tight ? `fits before your next thing, with ${free - sim.clock_min} min to spare` : "fits before your next thing");
      if (sim.first_break == null) notes.push(len > 20 ? "no break: one would land in the last 10 minutes, so the planned end is the break" : "short enough for no break");
      if (past11 > 0) notes.push("runs past 11 pm");
      if (longDay > 0) notes.push(`makes ${Math.round((today + len) / 60 * 10) / 10} h of study today`);
      all.push({ kind: "now", length: len, ...sim, ends_at: hhmm(nowMs + sim.clock_min * MIN), u, notes });
    }
    const out = [];
    const nowPlans = all.slice().sort((a, b) => b.u - a.u || a.length - b.length); // a tie goes to the shorter plan
    // keep the best, your usual length, and the best shorter one: different enough to be a real choice
    const pick = (p) => { if (p && !out.includes(p)) out.push(p); };
    pick(nowPlans[0]);
    pick(all.find((p) => p.length === usual));
    pick(nowPlans.find((p) => nowPlans[0] && p.length < nowPlans[0].length));
    if (free != null && free < 30 + BUFFER) out.push({ kind: "later", length: usual, first_break: null, break_len: 0, breaks: 0, break_min: 0, clock_min: 0, over: 0, ends_at: null, u: 0.8 * usual,
      notes: [`only ${free} min before your next thing`, "start after it"] });
    if (ctx.late) out.push({ kind: "rest", length: 0, first_break: null, break_len: 0, breaks: 0, break_min: 0, clock_min: 0, over: 0, ends_at: null, u: REST_U, notes: ["late, after a short night or a long day", "stop for tonight"] });
    if (!out.length) return { plans: [], best: null };
    const top = Math.max(...out.map((p) => p.u));
    out.sort((a, b) => b.u - a.u || a.length - b.length);
    const ids = "ABCD";
    const res = out.slice(0, 4).map((p, i) => ({ id: ids[i], kind: p.kind, length: p.length, first_break: p.first_break, break_len: p.break_len, breaks: p.breaks, break_min: p.break_min,
      ends_at: p.ends_at, score: top > 0 ? clip(Math.round((Math.max(0, p.u) / top) * 100), 0, 100) : 0, tired_load: p.over, notes: p.notes }));
    return { plans: res, best: res[0] };
  }

  /* The suggestion in plain words when no AI picks (or its answer fails a check): built from the best plan's numbers. */
  function reason(p, f) {
    if (!p) return [];
    const r = [];
    if (p.kind === "rest") return ["It's late and today has been long or your night was short, so the plans that study now score lower than stopping.", "Tomorrow's session starts fresher."];
    if (p.kind === "later") return [`You have ${f.free_min} min before your next thing, which is too short for a session with a break.`, `Start after it: ${p.length} min, your usual length.`];
    r.push(`${p.length} min scores best of ${f.plan_count} plans (${p.score} of 100).`);
    r.push(p.first_break != null ? `Halftime expects to suggest a ${p.break_len}-minute break around minute ${p.first_break}.` : "No break planned: one would land in the last 10 minutes, so the planned end is your break.");
    if (f.free_min != null) r.push(`It ends at ${p.ends_at}, before your next thing.`);
    else if (f.debt_min > 30) r.push(`Last night was ${f.debt_min} min under your usual, which brings breaks earlier.`);
    return r.slice(0, 3);
  }

  const api = { LENS, plans, reason, simulate, median };
  root.HalftimePlan = api;
})(typeof window !== "undefined" ? window : globalThis);
