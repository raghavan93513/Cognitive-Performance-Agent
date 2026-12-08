// Sample players for the leaderboard (Heramb, 2026-12-07: "make up some random data for the leaderboard … so that when
// we show people they understand how it is used"). Twenty made-up Columbia students with different study habits.
//
// Synthetic, and labelled so (ground rule 6): every row carries sample: true, and /v2 marks each one "sample".
// Leak-proof by construction:
//   - Generated in memory on each request from a fixed seed (persona + day). Nothing is ever written to the database,
//     the analytics tables, the admin page or anyone's points; real people's rows are never changed.
//   - Their ids are "sample:<id>", which can't be a real person's coded id (_person.js makes hex), and their usernames
//     are reserved: /api/community refuses them for real people.
//   - Off with HALFTIME_SAMPLE_BOARD=off (Vercel env), with no code change.
// Calendar (coming soon, off for real people): some sample players have a calendar linked, so the board shows their
// classes that day. Real people never have one yet.

const DAY = 864e5;
const dayNum = (key) => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / DAY);
const keyOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);

// p: chance of studying on each weekday (Mon..Sun); m/sd: minutes on a day they study; brk: chance they take a
// suggested break; h: the hours they usually study (New York time); cls: classes Mon..Fri (calendar players only).
export const PERSONAS = [
  { id: "p01", username: "butler_nightowl", about: "CC junior · economics · studies late at Butler", p: [0.9, 0.9, 0.85, 0.9, 0.5, 0.3, 0.8], m: 110, sd: 30, brk: 0.55, h: [21, 25], cal: true, cls: [3, 2, 3, 2, 1] },
  { id: "p02", username: "premed_pace", about: "CC sophomore · pre-med, orgo this term", p: [0.95, 0.95, 0.95, 0.9, 0.8, 0.6, 0.9], m: 125, sd: 25, brk: 0.8, h: [15, 22], cal: true, cls: [3, 3, 3, 3, 2] },
  { id: "p03", username: "seas_stacktrace", about: "SEAS junior · computer science", p: [0.8, 0.85, 0.8, 0.85, 0.6, 0.5, 0.7], m: 95, sd: 35, brk: 0.4, h: [19, 26], cal: false },
  { id: "p04", username: "dawn_oars", about: "CC senior · rower, 6 am practice", p: [0.8, 0.8, 0.8, 0.8, 0.6, 0.2, 0.5], m: 70, sd: 20, brk: 0.7, h: [14, 20], cal: true, cls: [2, 2, 2, 2, 1] },
  { id: "p05", username: "gs_secondact", about: "GS student · works 20 h a week, studies mornings", p: [0.7, 0.6, 0.7, 0.6, 0.4, 0.8, 0.8], m: 80, sd: 20, brk: 0.75, h: [7, 11], cal: true, cls: [1, 2, 1, 2, 0] },
  { id: "p06", username: "sipa_policywonk", about: "SIPA master's · policy memos", p: [0.75, 0.8, 0.75, 0.8, 0.5, 0.4, 0.6], m: 90, sd: 25, brk: 0.6, h: [13, 19], cal: true, cls: [2, 1, 2, 1, 1] },
  { id: "p07", username: "mailman_biostat", about: "Mailman MPH · biostatistics", p: [0.7, 0.75, 0.7, 0.75, 0.55, 0.3, 0.5], m: 85, sd: 20, brk: 0.65, h: [16, 21], cal: false },
  { id: "p08", username: "law_casebook", about: "Law 1L · reading for cold calls", p: [0.95, 0.95, 0.95, 0.95, 0.7, 0.7, 0.95], m: 120, sd: 20, brk: 0.35, h: [18, 24], cal: true, cls: [3, 3, 3, 3, 2] },
  { id: "p09", username: "cbs_spreadsheets", about: "Business School MBA · recruiting season", p: [0.5, 0.55, 0.5, 0.5, 0.3, 0.3, 0.5], m: 60, sd: 20, brk: 0.5, h: [20, 23], cal: true, cls: [2, 2, 2, 2, 0] },
  { id: "p10", username: "lerner_lyrics", about: "CC sophomore · music, practice-room days", p: [0.6, 0.5, 0.6, 0.5, 0.4, 0.3, 0.6], m: 65, sd: 25, brk: 0.7, h: [16, 21], cal: false },
  { id: "p11", username: "core_contemplator", about: "CC first-year · Lit Hum and CC readings", p: [0.85, 0.8, 0.85, 0.8, 0.5, 0.5, 0.85], m: 90, sd: 30, brk: 0.6, h: [19, 24], cal: true, cls: [3, 2, 3, 2, 2] },
  { id: "p12", username: "appmath_ace", about: "SEAS sophomore · applied math problem sets", p: [0.85, 0.9, 0.85, 0.9, 0.5, 0.4, 0.8], m: 100, sd: 25, brk: 0.55, h: [17, 23], cal: false },
  { id: "p13", username: "journo_deadline", about: "Journalism M.S. · deadline weeks", p: [0.6, 0.7, 0.6, 0.9, 0.9, 0.2, 0.3], m: 75, sd: 35, brk: 0.45, h: [12, 18], cal: true, cls: [1, 2, 1, 2, 1] },
  { id: "p14", username: "physics_psets", about: "CC junior · physics", p: [0.8, 0.8, 0.8, 0.8, 0.5, 0.4, 0.8], m: 105, sd: 30, brk: 0.5, h: [20, 25], cal: false },
  { id: "p15", username: "dataviz_nights", about: "Data Science master's · night owl", p: [0.75, 0.75, 0.75, 0.75, 0.5, 0.6, 0.7], m: 95, sd: 30, brk: 0.45, h: [21, 26], cal: true, cls: [2, 1, 2, 1, 1] },
  { id: "p16", username: "studio_crit", about: "GSAPP M.Arch · studio before crits", p: [0.7, 0.7, 0.7, 0.9, 0.6, 0.6, 0.7], m: 115, sd: 40, brk: 0.3, h: [14, 23], cal: false },
  { id: "p17", username: "fencing_finals", about: "CC sophomore · varsity fencer", p: [0.75, 0.75, 0.75, 0.75, 0.3, 0.2, 0.7], m: 70, sd: 20, brk: 0.75, h: [19, 23], cal: true, cls: [2, 2, 2, 2, 1] },
  { id: "p18", username: "clinicals_notes", about: "Nursing (accelerated BSN) · clinical weeks", p: [0.6, 0.5, 0.6, 0.5, 0.5, 0.7, 0.8], m: 80, sd: 25, brk: 0.7, h: [18, 22], cal: true, cls: [1, 1, 1, 1, 0] },
  { id: "p19", username: "thesis_ink", about: "CC senior · history thesis", p: [0.85, 0.85, 0.85, 0.85, 0.7, 0.5, 0.7], m: 100, sd: 30, brk: 0.65, h: [10, 17], cal: false },
  { id: "p20", username: "ta_officehours", about: "PhD student · TA, grades on weekends", p: [0.6, 0.6, 0.6, 0.6, 0.4, 0.85, 0.85], m: 85, sd: 25, brk: 0.6, h: [9, 15], cal: true, cls: [1, 1, 1, 1, 0] },
];
export const SAMPLE_NAMES = new Set(PERSONAS.map((p) => p.username));
export const sampleOn = () => String(process.env.HALFTIME_SAMPLE_BOARD || "").toLowerCase() !== "off";

// a small seeded generator: the same persona and day always give the same numbers
function rng(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const normal = (r) => { const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

/** New York's date (YYYY-MM-DD) and hour (with minutes as a fraction) right now. */
export function nyNow(ms = Date.now()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour + +p.minute / 60 };
}

/**
 * The sample players' study days, shaped like the database's rows for _points.board():
 * [{ person: "sample:p01", username, day, minutes, taken, sample: true, about, habit, calendar, classes, detail? }], where
 * detail (days with study) is { sessions, offered, took, start: "HH:MM" New York time } for the player view.
 * `days` days back from `today` (New York); today's minutes grow through each player's study hours.
 */
export function sampleRows(today, hour, days = 28) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today || "")) return [];
  const tn = dayNum(today), out = [];
  for (const P of PERSONAS) {
    for (let k = days - 1; k >= 0; k--) {
      const n = tn - k, day = keyOf(n), dow = (new Date(n * DAY).getUTCDay() + 6) % 7; // Monday 0
      const r = rng(`${P.id}:${day}`);
      const classes = P.cal && dow < 5 ? P.cls[dow] : 0;
      if (r() >= P.p[dow]) { if (classes) out.push(row(P, day, 0, 0, classes)); continue; }
      let minutes = Math.round(Math.min(240, Math.max(20, P.m + P.sd * normal(r))));
      // a fifth of days fall short: a call, a bad night, a club meeting
      if (r() < 0.2) minutes = Math.round(minutes * (0.3 + 0.4 * r()));
      if (k === 0) { // today: only what's been studied so far
        const [a, b] = P.h, h = hour < 5 && b > 24 ? hour + 24 : hour;
        const frac = Math.min(1, Math.max(0, (h - a) / Math.max(1, b - a)));
        minutes = Math.round(minutes * frac);
      }
      const taken = minutes >= 25 && r() < P.brk ? 1 : 0;
      // the player view's detail (2026-12-08), drawn after the numbers above so those stay the same: how many sessions,
      // when the first one started (New York time), and breaks Halftime suggested and they took (taken: at least one)
      const sessions = !minutes ? 0 : minutes >= 90 ? (r() < 0.35 ? 3 : 2) : 1;
      const offered = minutes >= 25 ? Math.max(1, Math.round(minutes / 50)) : 0;
      const took = taken ? Math.min(offered, 1 + (offered > 1 && r() < P.brk ? 1 : 0)) : 0;
      const [a, b] = P.h, room = Math.max(0, b - a - minutes / 60 - 0.25 * (sessions - 1));
      let start = a + r() * room;
      if (k === 0) start = Math.min(start, Math.max(a, (hour < 5 && b > 24 ? hour + 24 : hour) - minutes / 60));
      out.push(row(P, day, minutes, taken, classes, minutes ? { sessions, offered, took, start: hhmm(start) } : null));
    }
  }
  return out;
}
// their usual study hours in words, for the player view on the board (2026-12-08); how often they took the break is
// counted from their days instead, so the two never disagree
const clock = (h) => { h = ((h % 24) + 24) % 24; return h === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "am" : "pm"}`; };
export const habitOf = (P) => `Usually studies ${clock(P.h[0])} to ${clock(P.h[1])}`;
const hhmm = (h) => { const m = Math.round((h * 60) / 5) * 5, hh = Math.floor(m / 60) % 24; return `${String(hh).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const row = (P, day, minutes, taken, classes, detail = null) => ({ person: `sample:${P.id}`, username: P.username, day, minutes, taken, sample: true, about: P.about, habit: habitOf(P), calendar: !!P.cal, classes, ...(detail ? { detail } : {}) });
