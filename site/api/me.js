// /api/me: who is using /v2 (invite-only, "Sign in with Google"; see _oauth.js). Stores nothing.
//   GET              { signedIn, name, email, picture }
//   GET  ?op=start   to Google's account chooser (name and email only), back through /api/fitbit-callback
//   POST ?op=signout clears Halftime's sign-in cookie (not the person's Google session)
//   POST ?op=request {email, tracker, tracker_email, note, source} "Request access": someone asks to join the test.
//                    Stored with halftime_request (tools/site/supabase.sql); the team reads them in /admin → Requests.
import { configured, origin, cookie, seal, loginUrl, readUser, userCookie, STATE_COOKIE } from "./_oauth.js";
import crypto from "node:crypto";
import { rpc, configured as dbConfigured, clientIp, readJson } from "./_db.js";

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
    return res.status(200).json({ ok: true, configured: configured(), signedIn: !!u, ...(u ? { name: u.name || "", email: u.email, picture: u.picture || "" } : {}) });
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
