// /api/native: sign-in for Halftime for Mac through the system's sign-in sheet (see _native.js). Stores nothing.
//   GET  ?op=start&kind=login&vh=…            the sheet starts here: to Google's account chooser, as /api/me?op=start
//   GET  ?op=start&kind=fitbit|whoop&vh=…&t=… the sheet starts here to connect a tracker; t is a ticket (below)
//   POST ?op=ticket  {vh}                       from inside the app, signed in: a 2-minute ticket naming the tester
//   GET  ?op=finish&kind=…&code=…&v=…          inside the app: checks the code against the secret, sets the cookie, back to /v2
import crypto from "node:crypto";
import { configured, origin, cookie, seal, loginUrl, authUrl, readUser, userCookie, tokenCookie as fbCookie, STATE_COOKIE } from "./_oauth.js";
import { configured as whoopConfigured, authUrl as whoopAuthUrl, tokenCookie as whCookie, WHOOP_STATE } from "./_whoop.js";
import { KINDS, validVh, ticket, readTicket, openCode } from "./_native.js";

const go = (res, url) => { res.statusCode = 302; res.setHeader("Location", url); res.end(); };
const PARAM = { login: "signin", fitbit: "fitbit", whoop: "whoop" };
const OK = { login: "ok", fitbit: "connected", whoop: "connected" };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const q = new URL(req.url, "http://x").searchParams, op = q.get("op"), kind = q.get("kind");

  if (req.method === "GET" && op === "start") {
    const vh = q.get("vh");
    if (!KINDS.includes(kind) || !validVh(vh)) return go(res, "/v2?signin=error");
    const on = kind === "whoop" ? whoopConfigured() : configured();
    if (!on || !origin(req)) return go(res, `/v2?${PARAM[kind]}=off`);
    if (kind === "login") {
      const state = crypto.randomBytes(18).toString("base64url");
      res.setHeader("Set-Cookie", cookie(req, STATE_COOKIE, seal({ s: state, kind: "login", native: 1, vh, exp: Date.now() + 10 * 60000 }), 600));
      return go(res, loginUrl(req, state));
    }
    const user = readTicket(q.get("t"), vh); // the sheet has no Halftime cookie: the ticket says who's connecting
    if (!user) return go(res, `/v2?${PARAM[kind]}=signed_out`);
    if (kind === "fitbit") {
      const state = crypto.randomBytes(18).toString("base64url");
      res.setHeader("Set-Cookie", cookie(req, STATE_COOKIE, seal({ s: state, native: 1, vh, user, exp: Date.now() + 10 * 60000 }), 600));
      return go(res, authUrl(req, state));
    }
    const state = crypto.randomBytes(6).toString("base64url"); // WHOOP wants exactly 8 characters
    res.setHeader("Set-Cookie", cookie(req, WHOOP_STATE, seal({ s: state, native: 1, vh, user, exp: Date.now() + 10 * 60000 }), 600));
    return go(res, whoopAuthUrl(req, state));
  }

  if (req.method === "POST" && op === "ticket") {
    // only from Halftime's own page (a cross-site form can't send this header)
    const o = req.headers.origin;
    if (req.headers["x-halftime-native"] !== "1" || (o && o !== origin(req))) return res.status(403).json({ ok: false });
    const u = readUser(req);
    if (!u) return res.status(200).json({ ok: false, reason: "signed_out" });
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
    const vh = body && body.vh;
    if (!validVh(vh)) return res.status(400).json({ ok: false });
    return res.status(200).json({ ok: true, ticket: ticket(u, vh) });
  }

  if (req.method === "GET" && op === "finish") {
    if (!KINDS.includes(kind)) return go(res, "/v2?signin=error");
    const x = openCode(q.get("code"), q.get("v"), kind);
    if (!x) return go(res, `/v2?${PARAM[kind]}=error`);
    if (kind === "login" && x.user && x.user.email) res.setHeader("Set-Cookie", userCookie(req, x.user));
    else if (kind === "fitbit" && x.fb && x.fb.rt) res.setHeader("Set-Cookie", fbCookie(req, x.fb));
    else if (kind === "whoop" && x.wh && x.wh.rt) res.setHeader("Set-Cookie", whCookie(req, x.wh));
    else return go(res, `/v2?${PARAM[kind]}=error`);
    return go(res, `/v2?${PARAM[kind]}=${OK[kind]}`);
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ ok: false });
}
