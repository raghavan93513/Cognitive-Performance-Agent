// Who an analytics event belongs to, without keeping the email (2026-12-01).
// The consent screen promises that Halftime's server doesn't keep anyone's name or email. So events carry a coded id
// for the Google login instead: an HMAC of the email with a server secret, "p_" + 20 hex. The same login gets the same
// code on the Mac app and in a browser, so one person's devices line up; the code can't be turned back into an email.
// The admin page can still find someone: an admin types the email, the server works out the code, nothing is stored.
// Key: ANALYTICS_PERSON_KEY, else FITBIT_COOKIE_KEY (rotating it starts everyone on new codes).
import crypto from "node:crypto";
import { readUser } from "./_oauth.js";
import { rpc, configured, clientIp } from "./_db.js";

const KEY = () => process.env.ANALYTICS_PERSON_KEY || process.env.FITBIT_COOKIE_KEY || "";
export function personFor(email) {
  const e = String(email || "").trim().toLowerCase();
  if (!e || !KEY()) return null;
  return "p_" + crypto.createHmac("sha256", KEY()).update("halftime-person:" + e).digest("hex").slice(0, 20);
}
// the signed-in person's code, from Halftime's own sealed sign-in cookie (so a browser can't claim to be someone else)
export function personOf(req) {
  try { const u = readUser(req); return u ? personFor(u.email) : null; } catch { return null; }
}

// A server-side failure becomes a "server_error" event, so it shows up in the admin page's Issues next to what the
// person was doing. Never the message body of a request, tokens or readings: only where it failed and the error text.
// Never throws and never delays the answer for long: a failed report is only logged.
export async function reportServerError(req, where, err, extra) {
  try {
    if (!configured()) return;
    const msg = String((err && err.message) || err || "error").replace(/[A-Za-z0-9_\-]{32,}/g, "…").slice(0, 200);
    const path = (() => { try { return new URL(req.url, "http://x").pathname; } catch { return ""; } })();
    const row = { visitor: "server", session: "srv-" + crypto.randomUUID(), seq: 1, t: new Date().toISOString(), event: "server_error",
      page: path.slice(0, 80), target: String(where).slice(0, 160), value: msg, client: "server", extra: extra && typeof extra === "object" ? extra : null };
    const ip = clientIp(req);
    await rpc("halftime_ingest", { p: { rows: [row], ip, person: personOf(req), test: /^(127\.|::1$|::ffff:127\.)/.test(ip) } }, { timeout: 4000 });
  } catch (e) { console.error("report failed", String(e).slice(0, 120)); }
}
