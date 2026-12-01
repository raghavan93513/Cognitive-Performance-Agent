// /api/fitbit-callback: where Google sends someone back after "Allow" (or "Cancel"). It checks the state, swaps the
// one-time code for tokens, keeps them only in the person's own sealed cookie (see _oauth.js), and returns to /v2.
import { configured, origin, cookies, cookie, unseal, exchange, tokenCookie, SCOPES, STATE_COOKIE } from "./_oauth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const back = (result, setCookies = []) => {
    res.statusCode = 302;
    res.setHeader("Set-Cookie", [cookie(req, STATE_COOKIE, "", 0), ...setCookies]);
    res.setHeader("Location", "/v2?fitbit=" + result);
    res.end();
  };
  if (req.method !== "GET" || !configured() || !origin(req)) return back("off");
  const q = new URL(req.url, "http://x").searchParams, st = unseal(cookies(req)[STATE_COOKIE]);
  if (q.get("error")) return back(q.get("error") === "access_denied" ? "denied" : "error");
  if (!st || !q.get("state") || st.s !== q.get("state") || !q.get("code")) return back("error");
  try {
    const j = await exchange(req, q.get("code"));
    const granted = String(j.scope || "").split(/\s+/);
    if (!j.refresh_token) return back("error");
    if (!granted.includes(SCOPES[0])) return back("no_sleep"); // sleep is the one Halftime can't work without
    return back("connected", [tokenCookie(req, { rt: j.refresh_token, at: j.access_token, atUntil: Date.now() + (j.expires_in - 60) * 1000, since: Date.now(), hrv: granted.includes(SCOPES[1]) })]);
  } catch (err) {
    console.error("fitbit callback failed", String(err && err.message).slice(0, 80));
    return back("error");
  }
}
