// /api/whoop-callback (served by whoop.js through a rewrite in vercel.json, so it isn't a Vercel function of its own:
// the Hobby plan allows 12 per deployment). The URL is unchanged, so WHOOP's redirect URI needs no edit.
// Where WHOOP sends someone back after "Grant" (or "Deny"). Checks the state, swaps the one-time
// code for tokens, keeps them only in the person's own sealed cookie (see _whoop.js), and returns to /v2.
// From Halftime for Mac (state.native, see _native.js): no cookies here; back to the app's sign-in sheet with a code.
import { reportServerError } from "./_person.js";
import { origin, cookies, cookie, unseal, readUser } from "./_oauth.js";
import { nativeBack } from "./_native.js";
import { configured, exchange, tokenCookie, WHOOP_STATE } from "./_whoop.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const st = unseal(cookies(req)[WHOOP_STATE]);
  const back = (result, extra = [], payload = null) => {
    if (st && st.native) return nativeBack(res, "whoop", result, st.vh, payload, [cookie(req, WHOOP_STATE, "", 0)]);
    res.statusCode = 302;
    res.setHeader("Set-Cookie", [cookie(req, WHOOP_STATE, "", 0), ...extra]);
    res.setHeader("Location", "/v2?whoop=" + result);
    res.end();
  };
  if (req.method !== "GET" || !configured() || !origin(req)) return back("off");
  const q = new URL(req.url, "http://x").searchParams;
  if (q.get("error")) return back(q.get("error") === "access_denied" ? "denied" : "error");
  if (!st || !q.get("state") || st.s !== q.get("state") || !q.get("code")) return back("error");
  try {
    if (!readUser(req) && !(st.native && st.user)) return back("signed_out"); // only a signed-in tester can connect a tracker
    const j = await exchange(req, q.get("code"));
    if (!j.refresh_token) return back("error"); // "offline" wasn't granted
    const granted = String(j.scope || "").split(/\s+/);
    if (granted.length && j.scope && !granted.includes("read:sleep")) return back("no_sleep");
    const t = { rt: j.refresh_token, at: j.access_token, atUntil: Date.now() + (j.expires_in - 60) * 1000, since: Date.now() };
    return back("connected", [tokenCookie(req, t)], { wh: t });
  } catch (err) {
    console.error("whoop callback failed", String(err && err.message).slice(0, 80));
    await reportServerError(req, "whoop callback", err);
    return back("error");
  }
}
