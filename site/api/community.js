// /api/community (2026-12-05, Raghavan's system design): usernames, the community chat and the leaderboard.
// Signed in only (Halftime's sealed Google cookie); every database call is checked with the server key (HALFTIME_DB_KEY,
// see _profile.js), so the website's public key can't read or write any of it.
//   GET  ?op=me                   { username }                      your username, if you chose one
//   POST ?op=username {username}  { ok } | { ok:false, why }        3–20 of a–z, 0–9, _; unique; checked by AI moderation
//   GET  ?op=chat                 { messages: [{ id, username, body, at }] }   the newest 150, oldest first
//   POST ?op=chat {text}          { ok } | { ok:false, why, wait? } one message an hour; checked by AI moderation first
//   GET  ?op=stats                the study's totals for every signed-in tester (_stats.js)
//   GET  ?op=board                { rows: [...], you, rules }       this week's points (_points.js), study in Halftime only;
//                                 you.recent: your own minutes and breaks per day, last 14 days (for the phone view).
//                                 Real people only (2026-12-10: the sample players are gone); it needs a sign-in, and
//                                 signed out (or with no team database) it's empty.
// The chat never sends notifications and never expires; "Delete my data" removes your own messages and username.
import { rpc, readJson } from "./_db.js";
import { readUser } from "./_oauth.js";
import { personFor } from "./_person.js";
import { profilesOn } from "./_profile.js";
import { moderate } from "./_moderate.js";
import { board, RULES, nyNow } from "./_points.js";
import stats from "./_stats.js";

const KEY = () => process.env.HALFTIME_DB_KEY || "";
const NAME = /^[a-z0-9_]{3,20}$/;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const op = new URL(req.url, "http://x").searchParams.get("op") || "";
  if (op === "stats") return stats(req, res); // the study's totals (_stats.js): its own sign-in and method checks
  if (req.method === "POST" && req.headers["x-halftime"] !== "1") return res.status(403).json({ ok: false });
  const u = readUser(req);
  // signed out (or no team database) the board answers, empty, so the page can say why
  if (req.method === "GET" && op === "board" && (!u || !profilesOn())) return sendBoard(res, [], null, !u);
  if (!u) return res.status(401).json({ ok: false, why: "signin" });
  if (!profilesOn()) return res.status(200).json({ ok: false, off: true, why: "off" }); // no team database here (a local run)
  const person = personFor(u.email);
  try {
    if (req.method === "GET" && op === "me") {
      const r = await rpc("halftime_member_get", { p_key: KEY(), p_person: person }, { timeout: 5000 });
      return res.status(200).json({ ok: true, username: (r && r.username) || "" });
    }
    if (req.method === "POST" && op === "username") {
      const b = (await readJson(req, 2000)) || {};
      const name = String(b.username || "").trim().toLowerCase();
      if (!NAME.test(name)) return res.status(400).json({ ok: false, why: "format" });
      const m = await moderate(name.replace(/_/g, " "));
      if (!m.ok) return res.status(200).json({ ok: false, why: m.why === "unchecked" ? "unchecked" : "not_allowed" });
      const r = await rpc("halftime_member_set", { p_key: KEY(), p_person: person, p_username: name }, { timeout: 5000 });
      return res.status(200).json(r && r.ok ? { ok: true, username: name } : { ok: false, why: (r && r.error) || "server" });
    }
    if (req.method === "GET" && op === "chat") {
      const r = await rpc("halftime_chat_list", { p_key: KEY(), p_limit: 150 }, { timeout: 8000 });
      return res.status(200).json({ ok: true, messages: (r && r.messages) || [] });
    }
    if (req.method === "POST" && op === "chat") {
      const b = (await readJson(req, 4000)) || {};
      const text = String(b.text || "").replace(/\s+/g, " ").trim();
      if (text.length < 1 || text.length > 500) return res.status(400).json({ ok: false, why: "length" });
      // the hour limit first, so a refused message costs no AI call
      const w = await rpc("halftime_chat_wait", { p_key: KEY(), p_person: person }, { timeout: 5000 });
      if (w && w.wait > 0) return res.status(200).json({ ok: false, why: "wait", wait: w.wait });
      if (w && w.error) return res.status(200).json({ ok: false, why: w.error });
      const m = await moderate(text);
      console.log(JSON.stringify({ chat: m.ok ? "pass" : m.why })); // never the text
      if (!m.ok) return res.status(200).json({ ok: false, why: m.why });
      const r = await rpc("halftime_chat_post", { p_key: KEY(), p_person: person, p_body: text }, { timeout: 5000 });
      return res.status(200).json(r && r.ok ? { ok: true } : { ok: false, why: (r && r.error) || "server", wait: r && r.wait });
    }
    if (req.method === "GET" && op === "board") {
      // a database hiccup still shows the board (empty, marked partial), never an error page
      const r = await rpc("halftime_board_days", { p_key: KEY() }, { timeout: 15000 }).catch(() => null);
      const real = ((r && r.rows) || []).filter((x) => x && !String(x.person || "").startsWith("sample:")).map(({ person: p, username, day, minutes, taken }) => ({ person: p, username, day, minutes, taken }));
      return sendBoard(res, real, person, false, !r);
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false });
  } catch (e) {
    console.error("[community]", op, String(e).slice(0, 200));
    return res.status(503).json({ ok: false, why: "server" });
  }
}

// The board: real rows only (their person, username, day, minutes and taken). `person` never leaves the server.
// you.recent (2026-12-11, Heramb's phone report): your OWN study minutes and breaks taken per day, the last 14 days,
// from the same rows (nobody else's days), so a phone, which runs no sessions, can show what the server has for you.
export function sendBoard(res, real, person, signedOut, partial = false) {
  const now = nyNow(), today = now.day;
  const rows = board(real, today);
  const you = person ? rows.findIndex((x) => x.person === person) : -1;
  const strip = ({ person: p, ...x }) => x;
  const from = new Date(Date.parse(today + "T00:00:00Z") - 13 * 864e5).toISOString().slice(0, 10);
  const recent = person ? real.filter((r) => r.person === person && r.day >= from && r.day <= today)
    .map((r) => ({ day: r.day, minutes: Math.round(+r.minutes || 0), taken: +r.taken || 0 })).sort((a, b) => (a.day < b.day ? 1 : -1)) : [];
  return res.status(200).json({ ok: true, rules: RULES, today, signedOut: !!signedOut, partial: !!partial,
    rows: rows.slice(0, 50).map((x, i) => ({ rank: i + 1, ...strip(x), you: !!person && x.person === person })),
    you: you >= 0 ? { rank: you + 1, ...strip(rows[you]), recent } : null });
}
