// /api/whoop-callback: where WHOOP sends someone back after "Grant" (or "Deny"). Checks the state, swaps the one-time
// code for tokens, keeps them only in the person's own sealed cookie (see _whoop.js), and returns to /v2.
import { origin, cookies, cookie, unseal, readUser } from "./_oauth.js";
import { configured, exchange, tokenCookie, WHOOP_STATE } from "./_whoop.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const back = (result, extra = []) => {
    res.statusCode = 302;
    res.setHeader("Set-Cookie", [cookie(req, WHOOP_STATE, "", 0), ...extra]);
    res.setHeader("Location", "/v2?whoop=" + result);
    res.end();
  };
  if (req.method !== "GET" || !configured() || !origin(req)) return back("off");
  const q = new URL(req.url, "http://x").searchParams, st = unseal(cookies(req)[WHOOP_STATE]);
  if (q.get("error")) return back(q.get("error") === "access_denied" ? "denied" : "error");
  if (!st || !q.get("state") || st.s !== q.get("state") || !q.get("code")) return back("error");
  try {
    if (!readUser(req)) return back("signed_out"); // only a signed-in tester can connect a tracker
    const j = await exchange(req, q.get("code"));
    if (!j.refresh_token) return back("error"); // "offline" wasn't granted
    const granted = String(j.scope || "").split(/\s+/);
    if (granted.length && j.scope && !granted.includes("read:sleep")) return back("no_sleep");
    return back("connected", [tokenCookie(req, { rt: j.refresh_token, at: j.access_token, atUntil: Date.now() + (j.expires_in - 60) * 1000, since: Date.now() })]);
  } catch (err) {
    console.error("whoop callback failed", String(err && err.message).slice(0, 80));
    return back("error");
  }
}
