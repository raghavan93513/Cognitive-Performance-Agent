// /api/fitbit-callback (served by fitbit.js through a rewrite in vercel.json, so it isn't a Vercel function of its own:
// the Hobby plan allows 12 per deployment). The URL is unchanged, so Google's redirect URI needs no edit.
// Where Google sends someone back, for two things (the state cookie says which):
//   kind "login"   "Sign in with Google" for /v2 (invite-only): keeps name and email in the person's sealed cookie
//   otherwise      "Connect Fitbit": swaps the one-time code for tokens, kept only in the person's sealed cookie
// Both return to /v2. One redirect URI serves both, so the Google client needs no extra addresses.
// From Halftime for Mac (state.native, see _native.js): no cookies here; back to the app's sign-in sheet with a code.
import { reportServerError } from "./_person.js";
import { nativeBack } from "./_native.js";
import { configured, origin, cookies, cookie, unseal, exchange, tokenCookie, SCOPES, STATE_COOKIE, claims, allowed, userCookie, readUser } from "./_oauth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const st = unseal(cookies(req)[STATE_COOKIE]);
  const back = (param, result, setCookies = [], payload = null) => {
    if (st && st.native) return nativeBack(res, param === "signin" ? "login" : "fitbit", result, st.vh, payload, [cookie(req, STATE_COOKIE, "", 0)]);
    res.statusCode = 302;
    res.setHeader("Set-Cookie", [cookie(req, STATE_COOKIE, "", 0), ...setCookies]);
    res.setHeader("Location", `/v2?${param}=${result}`);
    res.end();
  };
  const q = new URL(req.url, "http://x").searchParams;
  const param = st && st.kind === "login" ? "signin" : "fitbit";
  if (req.method !== "GET" || !configured() || !origin(req)) return back(param, "off");
  if (q.get("error")) return back(param, q.get("error") === "access_denied" ? "denied" : "error");
  if (!st || !q.get("state") || st.s !== q.get("state") || !q.get("code")) return back(param, "error");
  try {
    const j = await exchange(req, q.get("code"));
    if (st.kind === "login") {
      const c = claims(j.id_token);
      if (!c || !c.email || c.email_verified === false) return back("signin", "error");
      if (!allowed(c.email)) return back("signin", "not_invited");
      const u = { sub: c.sub, email: c.email, name: c.name || c.given_name || "", picture: c.picture || "", at: Date.now() };
      return back("signin", "ok", [userCookie(req, u)], { user: u });
    }
    if (!readUser(req) && !(st.native && st.user)) return back("fitbit", "signed_out"); // only a signed-in tester can connect a tracker
    const granted = String(j.scope || "").split(/\s+/);
    if (!j.refresh_token) return back("fitbit", "error");
    if (!granted.includes(SCOPES[0])) return back("fitbit", "no_sleep"); // sleep is the one Halftime can't work without
    const t = { rt: j.refresh_token, at: j.access_token, atUntil: Date.now() + (j.expires_in - 60) * 1000, since: Date.now(), hrv: granted.includes(SCOPES[1]) };
    return back("fitbit", "connected", [tokenCookie(req, t)], { fb: t });
  } catch (err) {
    console.error("google callback failed", String(err && err.message).slice(0, 80));
    await reportServerError(req, "google callback", err);
    return back(param, "error");
  }
}
