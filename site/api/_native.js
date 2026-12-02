// Sign-in for Halftime for Mac (mac/PLAN.md), added 2026-12-01. Google refuses sign-in inside an app's own web view, so
// the app runs the normal Google / WHOOP flow in the system's sign-in sheet (ASWebAuthenticationSession). That sheet
// has Safari's cookies, not the app's, so the callbacks don't set cookies for a native sign-in: they hand the sheet a
// short sealed code (halftime://done?…), and the app opens /api/native?op=finish&code=…&v=… in its own window, which
// sets the very same sealed cookies there.
//
// The app makes a secret for each sign-in and sends only its SHA-256 (vh) at the start; the code is bound to vh and
// works only with the secret itself, for 2 minutes. Nothing is stored on the server, so a code can't be made strictly
// single-use: the secret binding and the expiry are the protection. Codes and tickets are sealed with the existing
// FITBIT_COOKIE_KEY (AES-256-GCM, _oauth.js), so they can't be read or forged.
import crypto from "node:crypto";
import { seal, unseal } from "./_oauth.js";

export const SCHEME = "halftime://done";
export const KINDS = ["login", "fitbit", "whoop"];
const CODE_MS = 2 * 60000;

export const validVh = (vh) => /^[A-Za-z0-9_-]{43}$/.test(String(vh || ""));
export const hashOf = (secret) => crypto.createHash("sha256").update(String(secret)).digest("base64url");

// A signed-in tester in the app asks for a ticket before connecting a tracker: it names them for the sheet, which
// doesn't have their Halftime cookie. Bound to the same vh, 2 minutes.
export const ticket = (user, vh) => seal({ k: "ticket", user: { sub: user.sub, email: user.email, name: user.name || "", picture: user.picture || "", at: user.at || Date.now() }, vh, exp: Date.now() + CODE_MS });
export function readTicket(t, vh) {
  const x = unseal(t);
  return x && x.k === "ticket" && x.vh === vh && x.user && x.user.email ? x.user : null;
}

// The callbacks' native branch: back to the app with a result, and (on success) a code carrying what the cookie would
// have held. `payload` is { user } for a sign-in, { fb } for Fitbit tokens, { wh } for WHOOP tokens.
export function nativeBack(res, kind, result, vh, payload, clearCookies = []) {
  const q = new URLSearchParams({ kind, result });
  if (payload && validVh(vh)) q.set("code", seal({ k: "code", kind, vh, ...payload, exp: Date.now() + CODE_MS }));
  res.statusCode = 302;
  if (clearCookies.length) res.setHeader("Set-Cookie", clearCookies);
  res.setHeader("Location", `${SCHEME}?${q}`);
  res.end();
}

// op=finish: the code back, checked against the app's secret. Returns the payload or null.
export function openCode(code, secret, kind) {
  const x = unseal(code);
  if (!x || x.k !== "code" || x.kind !== kind || !validVh(x.vh) || !secret) return null;
  const a = Buffer.from(hashOf(secret)), b = Buffer.from(x.vh);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? x : null;
}
