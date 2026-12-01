// Halftime's own WHOOP sign-in (developer-dashboard.whoop.com, app "Halftime", Sandbox: up to 10 members), added 2026-11-30.
// Read-only scopes: read:sleep, read:recovery (HRV, resting HR), read:cycles (day strain, average and max HR),
// read:workout (workout strain and HR), plus "offline" for a refresh token. Data reaches WHOOP's servers only while
// the person's WHOOP membership is active; a band without one has nothing here (the Bluetooth route covers that).
// Same storage rule as Fitbit (_oauth.js): the person's tokens live only in their own sealed HttpOnly cookie.
// Env vars (never in the repo): WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET, and FITBIT_COOKIE_KEY (shared cookie seal key).
import { origin, cookie, seal, unseal, cookies, forceRefresh } from "./_oauth.js";

export const SCOPES = ["offline", "read:sleep", "read:recovery", "read:cycles", "read:workout"];
export const CALLBACK = "/api/whoop-callback";
export const TOKEN_COOKIE = "ht_wh", STATE_COOKIE = "ht_wh_state";
const AUTH = "https://api.prod.whoop.com/oauth/oauth2/auth", TOKEN = "https://api.prod.whoop.com/oauth/oauth2/token";
const API = "https://api.prod.whoop.com/developer";
const TOKEN_DAYS = 60;

export const configured = () => Boolean(process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET && process.env.FITBIT_COOKIE_KEY);
export const tokenCookie = (req, t) => cookie(req, TOKEN_COOKIE, t ? seal({ ...t, exp: Date.now() + TOKEN_DAYS * 864e5 }) : "", TOKEN_DAYS * 86400);
export const readToken = (req) => unseal(cookies(req)[TOKEN_COOKIE]);
export { STATE_COOKIE as WHOOP_STATE };

export function authUrl(req, state) {
  const q = new URLSearchParams({ client_id: process.env.WHOOP_CLIENT_ID, redirect_uri: origin(req) + CALLBACK, response_type: "code", scope: SCOPES.join(" "), state });
  return AUTH + "?" + q;
}
async function tokenCall(params) {
  const res = await fetch(TOKEN, {
    method: "POST", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.WHOOP_CLIENT_ID, client_secret: process.env.WHOOP_CLIENT_SECRET, ...params }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error("token " + res.status + " " + String(j.error || "")); e.status = res.status; e.code = j.error; throw e; }
  return j;
}
export const exchange = (req, code) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: origin(req) + CALLBACK });
// WHOOP rotates refresh tokens: the new one replaces the old one, so the cookie is rewritten on every refresh
export const refresh = (rt) => tokenCall({ grant_type: "refresh_token", refresh_token: rt, scope: "offline" });
export async function revoke(at) {
  try { await fetch(API + "/v2/user/access", { method: "DELETE", signal: AbortSignal.timeout(10000), headers: { Authorization: "Bearer " + at } }); } catch {}
}
export async function access(req, res) {
  const t = readToken(req); if (!t || !t.rt) return null;
  if (t.at && t.atUntil > Date.now() + 60000 && !forceRefresh(req)) return t.at;
  const j = await refresh(t.rt);
  res.setHeader("Set-Cookie", tokenCookie(req, { rt: j.refresh_token || t.rt, at: j.access_token, atUntil: Date.now() + (j.expires_in - 60) * 1000, since: t.since }));
  return j.access_token;
}

// one collection, newest first, from `start` on (the API's page limit is 25)
async function list(token, path, startIso, maxPages = 6) {
  const out = []; let next = "";
  for (let i = 0; i < maxPages; i++) {
    const q = new URLSearchParams({ limit: "25", start: startIso }); if (next) q.set("nextToken", next);
    const res = await fetch(`${API}${path}?${q}`, { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) { const e = new Error(`${path} ${res.status}`); e.status = res.status; throw e; }
    const j = await res.json(); out.push(...(j.records || []));
    if (!j.next_token || j.next_token === next) break; next = j.next_token;
  }
  return out;
}

/* ---------- WHOOP's shapes → ours (pure functions) ---------- */
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const offMin = (tz) => { const m = /^([+-])(\d\d):?(\d\d)$/.exec(String(tz || "")); return m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0; };
// a UTC time + the person's offset → their own date and minute of day
export const local = (iso, tz) => { const t = new Date(Date.parse(iso) + offMin(tz) * 60000); return { date: t.toISOString().slice(0, 10), min: t.getUTCHours() * 60 + t.getUTCMinutes() }; };
const pad = (n) => String(n).padStart(2, "0");
const clock = (min) => { const h = Math.floor(min / 60) % 24, m = Math.round(min % 60); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`; };

// sleeps (main sleep only, scored) + recoveries joined by sleep_id → one row per night, keyed by the date you woke up
export function nightsFrom(sleeps, recoveries) {
  const rec = new Map(recoveries.filter((r) => r && r.sleep_id && r.score_state === "SCORED" && r.score).map((r) => [r.sleep_id, r.score]));
  const by = new Map();
  for (const s of sleeps) {
    if (!s || s.nap || s.score_state !== "SCORED" || !s.score || !s.score.stage_summary || !s.end) continue;
    const st = s.score.stage_summary, asleepMs = (st.total_light_sleep_time_milli || 0) + (st.total_slow_wave_sleep_time_milli || 0) + (st.total_rem_sleep_time_milli || 0);
    const a = local(s.start, s.timezone_offset), b = local(s.end, s.timezone_offset), r = rec.get(s.id) || {};
    const row = {
      date: b.date, sleepMin: Math.round(asleepMs / 60000), inBedMin: Math.round((st.total_in_bed_time_milli || 0) / 60000), bed: clock(a.min), wake: clock(b.min),
      rhr: num(r.resting_heart_rate), hrv: num(r.hrv_rmssd_milli) == null ? null : Math.round(r.hrv_rmssd_milli * 10) / 10,
      recovery: num(r.recovery_score), spo2: num(r.spo2_percentage), skinTemp: num(r.skin_temp_celsius), respRate: num(s.score.respiratory_rate),
      sleepPerf: num(s.score.sleep_performance_percentage), efficiency: num(s.score.sleep_efficiency_percentage),
      rem: Math.round((st.total_rem_sleep_time_milli || 0) / 60000), deep: Math.round((st.total_slow_wave_sleep_time_milli || 0) / 60000), light: Math.round((st.total_light_sleep_time_milli || 0) / 60000),
    };
    const old = by.get(row.date);
    if (!old || row.sleepMin > old.sleepMin) by.set(row.date, row);
  }
  return [...by.values()].sort((x, y) => (x.date < y.date ? -1 : 1));
}
// cycles → one row per WHOOP day: strain and heart rate across the day
export const daysFrom = (cycles) => cycles.filter((c) => c && c.start && c.score_state === "SCORED" && c.score)
  .map((c) => ({ date: local(c.start, c.timezone_offset).date, strain: num(c.score.strain) == null ? null : Math.round(c.score.strain * 10) / 10, avgHr: num(c.score.average_heart_rate), maxHr: num(c.score.max_heart_rate), kj: num(c.score.kilojoule) == null ? null : Math.round(c.score.kilojoule) }))
  .sort((x, y) => (x.date < y.date ? -1 : 1));
// workouts → what, when, how hard (no GPS, no route)
export const workoutsFrom = (ws) => ws.filter((w) => w && w.start && w.score_state === "SCORED" && w.score)
  .map((w) => { const a = local(w.start, w.timezone_offset); return { date: a.date, at: clock(a.min), min: w.end ? Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60000) : null, sport: w.sport_name || null, strain: num(w.score.strain) == null ? null : Math.round(w.score.strain * 10) / 10, avgHr: num(w.score.average_heart_rate), maxHr: num(w.score.max_heart_rate) }; })
  .sort((x, y) => (x.date < y.date ? -1 : 1));

// the last 28 days for one person's access token: nights, days and workouts. No raw records leave this function.
export async function snapshotFor(token) {
  const start = new Date(Date.now() - 28 * 864e5).toISOString();
  const [sleeps, recs, cycles, works] = await Promise.all([
    list(token, "/v2/activity/sleep", start), list(token, "/v2/recovery", start), list(token, "/v2/cycle", start), list(token, "/v2/activity/workout", start),
  ]);
  const nights = nightsFrom(sleeps, recs);
  const synced = [...sleeps, ...recs].map((r) => r.updated_at).filter(Boolean).sort().pop() || null;
  return { device: "WHOOP", lastSync: synced, nights, days: daysFrom(cycles), workouts: workoutsFrom(works),
    counts: { sleep: sleeps.length, recovery: recs.length, cycles: cycles.length, workouts: works.length } };
}
