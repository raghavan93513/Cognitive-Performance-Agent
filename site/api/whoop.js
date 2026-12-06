// /api/whoop: a person's own WHOOP account, through Halftime's WHOOP sign-in (see _whoop.js). Stores nothing.
//   GET  ?op=start        to WHOOP to allow read-only sleep and recovery, back to /api/whoop-callback
//   GET  ?op=status       { configured, connected }
//   GET  ?op=nights       { connected, lastSync, nights: [{date, sleepMin, bed, wake, rhr, hrv}] } for the last 28 days
//   POST ?op=disconnect   revokes Halftime's access at WHOOP and clears the cookie
//   GET  /api/whoop-callback (rewritten to ?op=callback)   WHOOP's return, handled in _whoop-callback.js
import { reportServerError } from "./_person.js";
import callback from "./_whoop-callback.js";
import { origin, cookie, seal, readUser } from "./_oauth.js";
import { configured, authUrl, tokenCookie, readToken, access, revoke, snapshotFor, WHOOP_STATE } from "./_whoop.js";
import crypto from "node:crypto";

const go = (res, url) => { res.statusCode = 302; res.setHeader("Location", url); res.end(); };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const u = new URL(req.url, "http://x"), op = u.searchParams.get("op");
  if (op === "callback" || u.pathname === "/api/whoop-callback") return callback(req, res);
  if (req.method === "GET" && op === "start") {
    if (!configured() || !origin(req)) return go(res, "/v2?whoop=off");
    if (!readUser(req)) return go(res, "/v2?signin=needed"); // invite-only: sign in first
    const state = crypto.randomBytes(6).toString("base64url"); // WHOOP wants exactly 8 characters
    res.setHeader("Set-Cookie", cookie(req, WHOOP_STATE, seal({ s: state, exp: Date.now() + 10 * 60000 }), 600));
    return go(res, authUrl(req, state));
  }
  if (req.method === "GET" && op === "status") return res.status(200).json({ ok: true, configured: configured(), connected: !!(configured() && readToken(req)) });
  if (req.method === "GET" && op === "nights") {
    if (!configured()) return res.status(200).json({ ok: true, connected: false, reason: "off" });
    try {
      if (!readUser(req)) return res.status(200).json({ ok: true, connected: false, reason: "signed_out" });
      const token = await access(req, res);
      if (!token) return res.status(200).json({ ok: true, connected: false, reason: "not_connected" });
      return res.status(200).json({ ok: true, connected: true, fetchedAt: new Date().toISOString(), ...(await snapshotFor(token)) });
    } catch (err) {
      console.error("whoop nights failed", String(err && err.message).slice(0, 80)); // never tokens or readings
      const gone = err && (err.code === "invalid_grant" || err.status === 400 || err.status === 401);
      if (gone) res.setHeader("Set-Cookie", tokenCookie(req, null));
      else await reportServerError(req, "whoop nights", err, { status: err && err.status }); // an expired sign-in is normal; anything else is a problem
      return res.status(200).json({ ok: true, connected: false, reason: gone ? "reconnect" : err && err.status === 403 ? "scope_denied" : "unavailable" });
    }
  }
  if (req.method === "POST" && op === "disconnect") {
    try { const at = await access(req, res); if (at) await revoke(at); } catch {}
    res.setHeader("Set-Cookie", tokenCookie(req, null));
    return res.status(200).json({ ok: true, connected: false });
  }
  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ ok: false });
}
