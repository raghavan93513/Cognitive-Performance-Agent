// /api/fitbit: a person's own Fitbit, through Halftime's Google sign-in (see _oauth.js). Stores nothing.
//   GET  ?op=start        sends the person to Google to allow read-only sleep and heart data, then back to /api/fitbit-callback
//   GET  ?op=status       { configured, connected }
//   GET  ?op=nights       { connected, device, lastSync, nights: [{date, sleepMin, bed, wake, rhr, hrv}] } for the last 28 days
//   POST ?op=disconnect   revokes Halftime's access at Google and clears the cookie
//   GET  /api/fitbit-callback (rewritten to ?op=callback)   Google's return, handled in _fitbit-callback.js
import { reportServerError } from "./_person.js";
import callback from "./_fitbit-callback.js";
import { configured, origin, authUrl, cookie, tokenCookie, readToken, access, revoke, seal, STATE_COOKIE, readUser } from "./_oauth.js";
import { nightsFor } from "./_gh.js";
import crypto from "node:crypto";

const go = (res, url) => { res.statusCode = 302; res.setHeader("Location", url); res.end(); };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const u = new URL(req.url, "http://x"), op = u.searchParams.get("op");
  if (op === "callback" || u.pathname === "/api/fitbit-callback") return callback(req, res);
  if (req.method === "GET" && op === "start") {
    if (!configured() || !origin(req)) return go(res, "/v2?fitbit=off");
    if (!readUser(req)) return go(res, "/v2?signin=needed"); // invite-only: sign in first
    const state = crypto.randomBytes(18).toString("base64url");
    res.setHeader("Set-Cookie", cookie(req, STATE_COOKIE, seal({ s: state, exp: Date.now() + 10 * 60000 }), 600));
    return go(res, authUrl(req, state));
  }
  if (req.method === "GET" && op === "status") return res.status(200).json({ ok: true, configured: configured(), connected: !!(configured() && readToken(req)) });
  if (req.method === "GET" && op === "nights") {
    if (!configured()) return res.status(200).json({ ok: true, connected: false, reason: "off" });
    try {
      if (!readUser(req)) return res.status(200).json({ ok: true, connected: false, reason: "signed_out" });
      const token = await access(req, res);
      if (!token) return res.status(200).json({ ok: true, connected: false, reason: "not_connected" });
      const r = await nightsFor(token);
      return res.status(200).json({ ok: true, connected: true, fetchedAt: new Date().toISOString(), ...r });
    } catch (err) {
      // never log tokens or readings: only the kind of failure
      console.error("fitbit nights failed", String(err && err.message).slice(0, 80));
      const gone = err && (err.code === "invalid_grant" || err.status === 400 || err.status === 401);
      if (gone) res.setHeader("Set-Cookie", tokenCookie(req, null));
      else await reportServerError(req, "fitbit nights", err, { status: err && err.status }); // an expired sign-in is normal; anything else is a problem // expired or revoked: ask to connect again
      return res.status(200).json({ ok: true, connected: false, reason: gone ? "reconnect" : err && err.status === 403 ? "scope_denied" : "unavailable" });
    }
  }
  if (req.method === "POST" && op === "disconnect") {
    const t = readToken(req);
    if (t && t.rt) await revoke(t.rt);
    res.setHeader("Set-Cookie", tokenCookie(req, null));
    return res.status(200).json({ ok: true, connected: false });
  }
  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ ok: false });
}
