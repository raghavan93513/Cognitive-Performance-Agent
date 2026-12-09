// /api/community (2026-12-05, Raghavan's system design): usernames, the community chat and the leaderboard.
// Signed in only (Halftime's sealed Google cookie); every database call is checked with the server key (HALFTIME_DB_KEY,
// see _profile.js), so the website's public key can't read or write any of it.
//   GET  ?op=me                   { username }                      your username, if you chose one
//   POST ?op=username {username}  { ok } | { ok:false, why }        3–20 of a–z, 0–9, _; unique; checked by AI moderation
//   GET  ?op=chat                 { messages: [{ id, username, body, at }] }   the newest 150, oldest first
//   POST ?op=chat {text}          { ok } | { ok:false, why, wait? } one message an hour; checked by AI moderation first
//   GET  ?op=board                { rows: [...], you, rules }       this week's points (_points.js), study in Halftime only.
//                                 Open to everyone (2026-12-07): signed out, or with no team database, it has only the
//                                 sample players (_sample.js, marked sample: true); real usernames need a sign-in.
// The chat never sends notifications and never expires; "Delete my data" removes your own messages and username.
import { rpc, readJson } from "./_db.js";
import { readUser } from "./_oauth.js";
import { personFor } from "./_person.js";
import { profilesOn } from "./_profile.js";
import { moderate } from "./_moderate.js";
import { board, RULES } from "./_points.js";
import { sampleRows, sampleOn, nyNow, SAMPLE_NAMES } from "./_sample.js";

const KEY = () => process.env.HALFTIME_DB_KEY || "";
const NAME = /^[a-z0-9_]{3,20}$/;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const op = new URL(req.url, "http://x").searchParams.get("op") || "";
  if (req.method === "POST" && req.headers["x-halftime"] !== "1") return res.status(403).json({ ok: false });
  const u = readUser(req);
  // the leaderboard is for everyone; signed out (or no team database) it shows the sample players only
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
      if (SAMPLE_NAMES.has(name)) return res.status(200).json({ ok: false, why: "taken" }); // a sample player's name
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
      // a database hiccup still shows the board (sample players only), never an error page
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

// The board: real rows (only their person, username, day, minutes and taken) plus the sample players, ranked together.
// `person` never leaves the server; sample rows say sample: true.
function sendBoard(res, real, person, signedOut, partial = false) {
  const now = nyNow(), today = now.day;
  const rows = board([...real, ...(sampleOn() ? sampleRows(today, now.hour) : [])], today);
  const you = person ? rows.findIndex((x) => x.person === person) : -1;
  const strip = ({ person: p, ...x }) => x;
  return res.status(200).json({ ok: true, rules: RULES, today, signedOut: !!signedOut, partial: !!partial,
    rows: rows.slice(0, 50).map((x, i) => ({ rank: i + 1, ...strip(x), you: !!person && x.person === person })),
    you: you >= 0 ? { rank: you + 1, ...strip(rows[you]) } : null });
}
