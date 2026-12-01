// /api/me: who is using /v2 (invite-only, "Sign in with Google"; see _oauth.js). Stores nothing.
//   GET              { signedIn, name, email, picture }
//   GET  ?op=start   to Google's account chooser (name and email only), back through /api/fitbit-callback
//   POST ?op=signout clears Halftime's sign-in cookie (not the person's Google session)
import { configured, origin, cookie, seal, loginUrl, readUser, userCookie, STATE_COOKIE } from "./_oauth.js";
import crypto from "node:crypto";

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
  if (req.method === "POST" && op === "signout") { res.setHeader("Set-Cookie", userCookie(req, null)); return res.status(200).json({ ok: true, signedIn: false }); }
  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ ok: false });
}
