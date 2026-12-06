/* Halftime: the link between last night and today's studying (method "link-v0", added 2026-11-16 for /v2).
 * Plain code; no language model. It compares, it doesn't score:
 *   a night        sleep minutes for one wake date (typed by the person, or from a WHOOP synced in this browser)
 *   a study day    the sessions that started between 5 am that day and 5 am the next (so 1 am counts as the day before)
 *   kept minutes   minutes on the study timer (breaks left out), shown against the minutes planned
 *   usual          the middle night of the 28 days before, once there are 7 of them
 *   shorter night  45 minutes or more under your usual
 * The comparison shows only when it has enough to rest on (NEED_NIGHTS nights logged, NEED_DAYS study days that
 * follow a night with a usual, and at least 2 days on each side). It always says how many nights it rests on and
 * that it could be chance. Until then it says how far along it is ("Learning you: night 4 of 7").
 * Thresholds are proposals for the team (declutter brief, item 3: "when the link may first show").
 */
(function (root) {
  "use strict";
  const VERSION = "link-v0";
  const NEED_NIGHTS = 7, NEED_DAYS = 5, MIN_SIDE = 2, PCT_SIDE = 3, SHORT_BY = 45, LOOKBACK = 28, DAY_START_H = 5;

  const pad = (n) => String(n).padStart(2, "0");
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (key, n) => { const [y, m, d] = key.split("-").map(Number); return dateKey(new Date(y, m - 1, d + n)); };
  // the study day a moment belongs to: before 5 am it is still the day before
  const dayOf = (ms) => dateKey(new Date(ms - DAY_START_H * 3600000));
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

  /* the usual night before a wake date: the middle of the nights in the 28 days before it, once there are 7 */
  function usual(nights, key) {
    const from = addDays(key, -LOOKBACK);
    const prior = nights.filter((n) => n.sleepMin != null && n.date < key && n.date >= from).map((n) => n.sleepMin);
    return { n: prior.length, need: NEED_NIGHTS, mid: prior.length >= NEED_NIGHTS ? median(prior) : null };
  }

  /* how one night compares with the usual: words a tired student reads at a glance (no colours, no verdicts) */
  function nightWords(sleepMin, u) {
    if (sleepMin == null) return null;
    if (!u || u.mid == null) return { kind: "learning", text: `Learning your usual: night ${Math.min(u ? u.n + 1 : 1, NEED_NIGHTS)} of ${NEED_NIGHTS}.` };
    const d = Math.round(sleepMin - u.mid), a = Math.abs(d);
    const usualTxt = hm(u.mid);
    if (a < 20) return { kind: "usual", diff: d, text: `About your usual (${usualTxt}).` };
    return { kind: d < 0 ? "less" : "more", diff: d, short: d <= -SHORT_BY, text: `${hm(a)} ${d < 0 ? "less" : "more"} than your usual ${usualTxt}.` };
  }
  // non-breaking spaces, so "7 h 02 min" never wraps in the middle
  const hm = (min) => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h}\u00a0h${m ? "\u00a0" + pad(m) + "\u00a0min" : ""}` : `${m}\u00a0min`; };

  /* sessions: [{startAt, minutes, planned, qa}] (minutes = kept, on the timer) · nights: [{date, sleepMin}] */
  function compute({ nights = [], sessions = [], now = Date.now() } = {}) {
    nights = nights.filter((n) => n && n.date && n.sleepMin != null).sort((a, b) => (a.date < b.date ? -1 : 1));
    const real = sessions.filter((s) => s && !s.qa && s.minutes != null && s.planned);
    const byDay = new Map();
    for (const s of real) { const k = dayOf(s.startAt); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(s); }
    const pairs = [];
    for (const n of nights) {
      const day = byDay.get(n.date); if (!day) continue;
      const u = usual(nights, n.date); if (u.mid == null) continue;
      // a day's totals as studied (never capped: 119 of 90 is 119 of 90), and how much of the plan got done: a session
      // marked finished in its check-in counts as all of its plan, otherwise its minutes up to the plan (Anika, 2026-12-01)
      // L2 (Ethan, Mac test): against the plan set at the start; minutes added with Extend don't count against the day
      const plan0 = (s) => Math.max(1, s.planned - (s.extended || 0));
      const planned = day.reduce((a, s) => a + plan0(s), 0), credit = day.reduce((a, s) => a + (s.finished === "yes" ? plan0(s) : Math.min(s.minutes, plan0(s))), 0);
      pairs.push({ date: n.date, sleepMin: n.sleepMin, usualMin: u.mid, short: n.sleepMin <= u.mid - SHORT_BY,
        kept: day.reduce((a, s) => a + s.minutes, 0), planned, done: planned ? Math.round((credit / planned) * 100) : 0,
        finished: day.filter((s) => s.finished === "yes").length, sessions: day.length });
    }
    const shortP = pairs.filter((p) => p.short), usualP = pairs.filter((p) => !p.short);
    // each side is the plain average of its days' "% of plan done", so it can be checked against the rows
    const side = (list) => ({ n: list.length, done: list.length ? Math.round(mean(list.map((p) => p.done))) : null,
      kept: list.length ? Math.round(mean(list.map((p) => p.kept))) : null, planned: list.length ? Math.round(mean(list.map((p) => p.planned))) : null });
    const out = { v: VERSION, nightsN: nights.length, needNights: NEED_NIGHTS, daysN: pairs.length, needDays: NEED_DAYS, sessionsN: real.length,
      pairs, shorter: side(shortP), usualSide: side(usualP), today: dayOf(now) };
    // 2026-12-01 (Heramb, after the first tester day): show the first comparison as soon as there is one study day on
    // each side, marked early, instead of waiting for NEED_DAYS days with MIN_SIDE on each side. Every day also counts
    // on its own (pairs), so a tester sees a result from day one.
    const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    if (nights.length < NEED_NIGHTS) {
      out.state = "learning";
      out.progress = { what: "night", have: nights.length, need: NEED_NIGHTS, text: `Learning you: night ${Math.max(nights.length, 0)} of ${NEED_NIGHTS}.` };
      out.sentence = out.progress.text + " Log your sleep and study, and this comparison shows up here.";
      return out;
    }
    if (shortP.length >= 1 && usualP.length >= 1) {
      out.state = "ready";
      out.early = pairs.length < NEED_DAYS || shortP.length < MIN_SIDE || usualP.length < MIN_SIDE;
      // L2: no big percentages until each side has PCT_SIDE days; one odd day can flip the lesson
      out.hidePct = shortP.length < PCT_SIDE || usualP.length < PCT_SIDE;
      const s = out.shorter, u = out.usualSide;
      if (out.hidePct) {
        out.sentence = `So far: ${pl(shortP.length, "study day")} after a shorter night and ${pl(usualP.length, "day")} after a usual one. The comparison shows once each side has ${PCT_SIDE} days; until then, each day is below on its own.`;
        out.diff = null; return out;
      }
      // plain words (2026-12-01, after five testers asked "kept what?"): minutes studied of the minutes planned, on average
      out.sentence = `After shorter nights you got through about ${s.done}% of what you planned; after usual nights, about ${u.done}%. A session you marked finished counts as all of its plan. ` +
        (out.early ? `Only ${pl(pairs.length, "day")} so far (${shortP.length} after a shorter night, ${usualP.length} after a usual one), so this could easily be chance.` : `Only ${pairs.length} nights so far, so this could be chance.`);
    } else if (pairs.length >= NEED_DAYS) {
      out.state = "one_side";
      out.sentence = shortP.length < 1
        ? `Your ${pairs.length} logged study days followed nights close to your usual, so there's nothing to compare yet. That's good news, not missing data.`
        : `All of your ${pairs.length} logged study days followed a shorter night, so there's no usual night to compare with yet.`;
      return out;
    } else {
      out.state = "learning";
      const missing = !pairs.length ? "any" : shortP.length ? "usual" : "short";
      out.progress = { what: "day", have: pairs.length, need: NEED_DAYS, missing,
        text: !pairs.length ? "Learning you: no study day after a logged night yet." : `Learning you: ${pl(pairs.length, "study day")} so far, all after ${missing === "short" ? "usual" : "shorter"} nights.` };
      out.sentence = out.progress.text + (missing === "any" ? " Study today and your first day shows up here."
        : missing === "short" ? " The comparison shows after your first study day that follows a shorter night (45+ min under your usual). That's good news, not missing data."
        : " The comparison shows after your first study day that follows a usual night.");
      return out;
    }
    const s = out.shorter, u = out.usualSide;
    out.diff = (u.done - s.done) / 100;
    return out;
  }

  const api = { VERSION, NEED_NIGHTS, NEED_DAYS, PCT_SIDE, SHORT_BY, compute, usual, nightWords, dayOf, dateKey, addDays, hm, median };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HalftimeLink = api;
})(typeof window !== "undefined" ? window : globalThis);
