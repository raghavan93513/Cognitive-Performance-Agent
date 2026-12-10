// Points and the leaderboard (2026-12-05, Raghavan). Plain code: the database gives each person's study per day
// (Halftime sessions only, from their study_end events), and this works out the points.
//
//   Base       1 point per 12 study minutes, at most 10 a day (2 hours). Study outside Halftime never counts.
//   Break      +2 on a day you took a break Halftime suggested (once a day): healthy studying, not grinding.
//   Streak     a day with 25+ minutes keeps your streak. Each day in a row adds 10% to that day's points, up to
//              double from day 11. Missing a day ends the streak but keeps every point already earned.
//   Week       the leaderboard ranks this week's points (Monday to Sunday, New York time); all-time totals and
//              current streaks are shown too.
export const RULES = { MIN_PER_POINT: 12, DAILY_CAP: 10, BREAK_BONUS: 2, STREAK_MIN: 25, STREAK_STEP: 0.1, STREAK_MAX: 2 };

const dayNum = (key) => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 864e5);
const keyOf = (n) => new Date(n * 864e5).toISOString().slice(0, 10);

/** New York's date (YYYY-MM-DD) and hour (with minutes as a fraction) right now. */
export function nyNow(ms = Date.now()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour + +p.minute / 60 };
}

/** One day's points, given its minutes, whether a suggested break was taken, and the streak length that day. */
export function dayPoints(minutes, taken, streak) {
  const m = Math.max(0, minutes || 0);
  const base = Math.min(RULES.DAILY_CAP, Math.floor(m / RULES.MIN_PER_POINT));
  const bonus = taken > 0 && m >= RULES.STREAK_MIN ? RULES.BREAK_BONUS : 0;
  const mult = m >= RULES.STREAK_MIN ? Math.min(RULES.STREAK_MAX, 1 + RULES.STREAK_STEP * Math.max(0, streak - 1)) : 1;
  return Math.round((base + bonus) * mult * 10) / 10;
}

/** The Monday (YYYY-MM-DD) of the week that `today` is in. */
export function weekStart(today) {
  const n = dayNum(today), dow = (new Date(n * 864e5).getUTCDay() + 6) % 7; // Monday 0
  return keyOf(n - dow);
}

/**
 * rows: [{ person, username, day: "YYYY-MM-DD", minutes, taken }] (one row per person and day), today: "YYYY-MM-DD".
 * Returns people sorted by this week's points: { username, week, total, streak, today, days }.
 * Real people only (Raghavan, 2026-12-10: the made-up sample players are gone): the board shows only their totals,
 * never their days.
 */
export function board(rows, today) {
  const by = new Map();
  for (const r of rows || []) {
    if (!r || !r.person || !r.username || !/^\d{4}-\d{2}-\d{2}$/.test(r.day || "")) continue;
    const p = by.get(r.person) || { username: r.username, days: new Map() };
    const d = p.days.get(r.day) || { minutes: 0, taken: 0 };
    d.minutes += Math.max(0, +r.minutes || 0); d.taken += Math.max(0, +r.taken || 0);
    p.days.set(r.day, d); by.set(r.person, p);
  }
  const monday = dayNum(weekStart(today)), tn = dayNum(today), out = [];
  for (const [person, p] of by) {
    const days = [...p.days.entries()].map(([k, v]) => ({ n: dayNum(k), ...v })).filter((d) => d.n <= tn).sort((a, b) => a.n - b.n);
    let streak = 0, prev = null, total = 0, week = 0, todayPts = 0;
    for (const d of days) {
      const ok = d.minutes >= RULES.STREAK_MIN;
      streak = ok ? (prev != null && d.n === prev + 1 ? streak + 1 : 1) : 0;
      prev = ok ? d.n : null;
      const pts = dayPoints(d.minutes, d.taken, streak);
      total += pts; if (d.n >= monday) week += pts; if (d.n === tn) todayPts = pts;
    }
    // the current streak: counted back from today, or from yesterday if today has no study yet
    const ok = new Set(days.filter((d) => d.minutes >= RULES.STREAK_MIN).map((d) => d.n));
    let n = ok.has(tn) ? tn : tn - 1, current = 0;
    while (ok.has(n)) { current++; n--; }
    const o = { person, username: p.username, week: Math.round(week * 10) / 10, total: Math.round(total * 10) / 10, streak: current, today: todayPts, days: days.filter((d) => d.minutes > 0).length };
    out.push(o);
  }
  return out.sort((a, b) => b.week - a.week || b.total - a.total || a.username.localeCompare(b.username));
}
