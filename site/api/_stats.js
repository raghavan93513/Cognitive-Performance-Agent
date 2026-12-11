// Study stats (2026-12-10, Heramb): the study's numbers for every signed-in tester, not only the team's /admin.
//   GET /api/community?op=stats  { ok, signedOut?, off?, stats }
// Served by api/community.js (a helper file, not its own function: Vercel's plan allows 12 functions, 2026-12-11).
// Totals only. The database function (halftime_public_stats in tools/site/supabase.sql) already leaves out names,
// emails, ids, places, free text and per-person rows, and hides any group with fewer than 3 people. This file checks
// it a second time: it copies only the fields below, as numbers, so a change to the SQL can't leak anything new.
import { rpc } from "./_db.js";
import { readUser } from "./_oauth.js";
import { profilesOn } from "./_profile.js";

const KEY = () => process.env.HALFTIME_DB_KEY || "";
export const K = 3; // the smallest group shown
const TOTALS = ["signed_up", "visitors", "people", "sessions", "minutes", "breaks_taken"];
const ARM = ["people", "sessions", "ended", "avg_min", "median_min", "suggested", "taken", "checkins", "fin_yes", "fin_mostly", "fin_no",
  "place_n", "place_yes", "timing_n", "timing_soon", "timing_spot", "timing_late"];
const ARMS = new Set(["halftime", "pomodoro"]);
const DEVICES = new Set(["phone", "tablet", "desktop", "unknown"]);
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0; };

// the second check: whatever the database sends, only these fields leave, and only as numbers
export function clean(r) {
  const out = {};
  for (const k of TOTALS) out[k] = num(r && r[k]);
  out.arms = (Array.isArray(r && r.arms) ? r.arms : []).filter((a) => a && ARMS.has(a.arm)).map((a) => {
    if (a.hidden || num(a.people) < K) return { arm: a.arm, hidden: true };
    const o = { arm: a.arm };
    for (const k of ARM) o[k] = num(a[k]);
    return o;
  });
  out.days = (Array.isArray(r && r.days) ? r.days : []).slice(-28)
    .filter((d) => Array.isArray(d) && /^\d{4}-\d{2}-\d{2}$/.test(String(d[0])))
    .map((d) => [String(d[0]), num(d[1]), num(d[2])]);
  out.devices = (Array.isArray(r && r.devices) ? r.devices : [])
    .filter((d) => Array.isArray(d) && DEVICES.has(String(d[0])) && num(d[1]) >= K)
    .map((d) => [String(d[0]), num(d[1])]);
  out.sus = r && r.sus && num(r.sus.n) >= K ? { n: num(r.sus.n), avg: num(r.sus.avg) } : null;
  out.since = r && typeof r.since === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.since) ? r.since.slice(0, 10) : null;
  out.k = K;
  return out;
}

let cache = null, cacheAt = 0; // one database call a minute at most, whoever asks
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }
  if (!readUser(req)) return res.status(200).json({ ok: false, signedOut: true });
  if (!profilesOn()) return res.status(200).json({ ok: false, off: true });
  try {
    if (!cache || Date.now() - cacheAt > 60000) {
      const r = await rpc("halftime_public_stats", { p_key: KEY() }, { timeout: 15000 });
      if (!r || r.ok !== true) return res.status(200).json({ ok: false, why: "server" });
      cache = clean(r); cacheAt = Date.now();
    }
    return res.status(200).json({ ok: true, stats: cache });
  } catch (e) {
    console.error("[stats]", String(e).slice(0, 200));
    return res.status(200).json({ ok: false, why: "server" });
  }
}
