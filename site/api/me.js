// /api/me: who is using /v2 ("Sign in with Google", open to anyone; see _oauth.js).
//   GET              { signedIn, name, email, picture, settings? } (settings: from their profile row, if they have one)
//   POST ?op=settings {consent, settings}  makes or updates the profile row in Supabase (C6, _profile.js): name, email,
//                    created date, consent and the opt-in settings. /v2 calls it only for people who agreed to share.
//   POST ?op=unshare  deletes the profile row (sharing turned off)
//   GET  ?op=start   to Google's account chooser (name and email only), back through /api/fitbit-callback
//   POST ?op=signout clears Halftime's sign-in cookie (not the person's Google session)
//   POST ?op=request {email, tracker, tracker_email, note, source} "Request access": someone asks to join the test.
//                    Stored with halftime_request (tools/site/supabase.sql); the team reads them in /admin → Requests.
//   GET  ?op=sessions { ok, sessions, at } | { ok:false, off|why }: the phone's read-only view (2026-12-08). Your own
//                    finished sessions of the last 35 days, rebuilt from the events your Mac already sent (_mine.js).
//                    Signed in only, and only your own coded id; the database call needs the server key.
import { configured, origin, cookie, seal, loginUrl, readUser, userCookie, STATE_COOKIE } from "./_oauth.js";
import crypto from "node:crypto";
import { rpc, configured as dbConfigured, clientIp, readJson } from "./_db.js";
import { saveProfile, getProfile, deleteProfile, profilesOn } from "./_profile.js";
import { personFor } from "./_person.js";
import { sessionsFrom } from "./_mine.js";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const op = new URL(req.url, "http://x").searchParams.get("op");
  if (req.method === "GET" && op === "start") {
    if (!configured() || !origin(req)) { res.statusCode = 302; res.setHeader("Location", "/v2?signin=off"); return res.end(); }
    const state = crypto.randomBytes(18).toString("base64url");
    res.setHeader("Set-Cookie", cookie(req, STATE_COOKIE, seal({ s: state, kind: "login", exp: Date.now() + 10 * 60000 }), 600));
    res.statusCode = 302; res.setHeader("Location", loginUrl(req, state)); return res.end();
  }
  if (req.method === "GET" && !op) {
    const u = readUser(req);
    let prof = null;
    if (u && profilesOn()) prof = await getProfile(u); // read only: the row is made by op=settings, for people who share
    return res.status(200).json({ ok: true, configured: configured(), signedIn: !!u, accounts: profilesOn(),
      ...(u ? { name: u.name || "", email: u.email, picture: u.picture || "" } : {}), ...(prof ? { settings: prof.settings || {}, since: prof.created } : {}) });
  }
  if (req.method === "GET" && op === "sessions") {
    const u = readUser(req);
    if (!u) return res.status(401).json({ ok: false, why: "signin" });
    if (!profilesOn()) return res.status(200).json({ ok: false, off: true }); // no team database here (a local run)
    const person = personFor(u.email);
    if (!person) return res.status(200).json({ ok: false, off: true });
    try {
      const r = await rpc("halftime_my_events", { p_key: process.env.HALFTIME_DB_KEY || "", p_person: person }, { timeout: 8000 });
      if (!r || !r.ok) return res.status(503).json({ ok: false, why: (r && r.error) || "server" });
      return res.status(200).json({ ok: true, sessions: sessionsFrom(r.rows), at: Date.now() });
    } catch (e) {
      console.error("sessions failed", String(e).slice(0, 120)); // never the email
      return res.status(503).json({ ok: false, why: "server" });
    }
  }
  if (req.method === "POST" && op === "settings") {
    if (req.headers["x-halftime"] !== "1") return res.status(403).json({ ok: false });
    const u = readUser(req);
    if (!u) return res.status(401).json({ ok: false, error: "signin" });
    const b = (await readJson(req, 4000)) || {};
    if (!b.consent || b.consent.choice !== "agree") return res.status(400).json({ ok: false, error: "consent" }); // no profile without sharing
    const r = await saveProfile(u, { consent: b.consent, settings: b.settings });
    return res.status(200).json({ ok: !!r.ok, stored: !!r.ok });
  }
  if (req.method === "POST" && op === "unshare") {
    if (req.headers["x-halftime"] !== "1") return res.status(403).json({ ok: false });
    const u = readUser(req);
    if (!u) return res.status(401).json({ ok: false, error: "signin" });
    const r = await deleteProfile(u);
    return res.status(200).json({ ok: !!r.ok });
  }
  if (req.method === "POST" && op === "request") {
    // only from Halftime's own pages: a cross-site form can't set this header (and the site's CSP allows no forms)
    if (req.headers["x-halftime"] !== "1") return res.status(403).json({ ok: false });
    const b = (await readJson(req, 8000)) || {};
    if (b.website) return res.status(200).json({ ok: true }); // a field people never see: only a bot fills it
    const email = String(b.email || "").trim().toLowerCase().slice(0, 200);
    if (!EMAIL.test(email)) return res.status(400).json({ ok: false, error: "email" });
    const p = { email, tracker: ["whoop", "fitbit", "none"].includes(b.tracker) ? b.tracker : "none",
      tracker_email: String(b.tracker_email || "").trim().slice(0, 200), note: String(b.note || "").slice(0, 500),
      source: ["landing", "signin", "app"].includes(b.source) ? b.source : "", ip: clientIp(req) };
    if (!dbConfigured()) { console.log(JSON.stringify({ request: p.tracker, source: p.source })); return res.status(202).json({ ok: true, stored: false }); }
    try {
      const r = await rpc("halftime_request", { p });
      if (!r || !r.ok) return res.status(r && r.error === "busy" ? 429 : 400).json({ ok: false, error: (r && r.error) || "server" });
      return res.status(200).json({ ok: true });
    } catch (err) {
      console.error("request failed", String(err).slice(0, 120)); // never the email
      return res.status(503).json({ ok: false, error: "server" });
    }
  }
  if (req.method === "POST" && op === "signout") { res.setHeader("Set-Cookie", userCookie(req, null)); return res.status(200).json({ ok: true, signedIn: false }); }
  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ ok: false });
}
