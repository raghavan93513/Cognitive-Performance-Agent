// /api/admin: the server behind /admin.
//   POST ?op=login    {user, pass}         sets the HttpOnly session cookie (checked in the database: bcrypt, and 8 wrong
//                                          tries from one IP in 15 minutes lock that IP out)
//   POST ?op=logout                        ends the session
//   POST ?op=password {old, new}           changes the password (12+ characters) and signs out other sessions
//   POST ?op=data     {view, args}         one dashboard view: halftime_admin_data (and halftime_admin_study) in tools/site/supabase.sql
//                                          evaluation and eda (2026-12-10): halftime_admin_eval. Until that function is in the
//                                          database the answer is {missing: true} (after checking the session), so the tab says so
//   POST ?op=issue    {id, status, note}   marks an issue open, fixed or ignored (halftime_admin_issue_set)
//   POST ?op=find     {email}              the coded person id for a login (worked out here, not stored or looked up)
// Issues, people, person and journey come from halftime_admin_insight; names and emails from halftime_admin_profiles.
// Every request must carry the X-Admin header (a cross-site form can't set it), and the cookie is SameSite=Strict.
import { rpc, configured, clientIp, readJson } from "./_db.js";
import { personFor } from "./_person.js";
const INSIGHT = new Set(["issues", "issue", "people", "person", "journey"]);
const EVAL = new Set(["evaluation", "eda"]);

const COOKIE = "ht_admin";
const VIEWS = new Set(["me", "profiles", "study", "requests", "pulse", "funnel", "screens", "tour", "taps", "heat", "visitors", "visitor", "devices", "health", "export"]);
const tokenOf = (req) => { const m = /(?:^|;\s*)ht_admin=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || ""); return m ? m[1] : null; };
const cookie = (value, maxAge) => {
  const secure = process.env.ADMIN_INSECURE_COOKIE === "1" ? "" : " Secure;"; // local http testing only
  return `${COOKIE}=${value}; Path=/api/admin; HttpOnly;${secure} SameSite=Strict; Max-Age=${maxAge}`;
};
const send = (res, status, body, cookieValue) => {
  res.setHeader("Cache-Control", "no-store");
  if (cookieValue !== undefined) res.setHeader("Set-Cookie", cookieValue);
  return res.status(status).json(body);
};

export default async function handler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { error: "method" }); }
  if (req.headers["x-admin"] !== "1") return send(res, 403, { error: "forbidden" });
  if (!configured()) return send(res, 503, { error: "setup", message: "The analytics database isn't connected yet." });
  const op = new URL(req.url, "http://x").searchParams.get("op");
  const body = (await readJson(req, 20000)) || {};
  try {
    if (op === "login") {
      const r = await rpc("halftime_admin_login", { p_user: String(body.user || "").slice(0, 64), p_pass: String(body.pass || "").slice(0, 200), p_ip: clientIp(req) });
      if (!r || !r.ok) return send(res, r && r.error === "locked" ? 429 : 401, { error: (r && r.error) || "wrong" });
      return send(res, 200, { ok: true, user: r.user }, cookie(r.token, 7 * 24 * 3600));
    }
    if (op === "logout") {
      const t = tokenOf(req);
      // the cookie is cleared even if the database call fails, so signing out always signs this browser out
      let ok = true;
      if (t) { try { await rpc("halftime_admin_logout", { p_token: t }); } catch (e) { ok = false; console.error("admin logout:", e && e.message); } }
      return send(res, 200, { ok }, cookie("", 0));
    }
    const t = tokenOf(req);
    if (!t) return send(res, 401, { error: "auth" });
    if (op === "password") {
      const r = await rpc("halftime_admin_password", { p_token: t, p_old: String(body.old || "").slice(0, 200), p_new: String(body.new || "").slice(0, 200) });
      return send(res, r && r.ok ? 200 : r && r.error === "auth" ? 401 : 400, r || { error: "server" });
    }
    if (op === "issue") {
      const id = Number(body.id);
      if (!Number.isSafeInteger(id) || id < 1) return send(res, 400, { error: "id" });
      const r = await rpc("halftime_admin_issue_set", { p_token: t, p_id: id, p_status: String(body.status || ""), p_note: body.note == null ? null : String(body.note).slice(0, 500) });
      if (r && r.error === "auth") return send(res, 401, { error: "auth" }, cookie("", 0));
      return send(res, r && r.ok ? 200 : 400, r || { error: "server" });
    }
    if (op === "find") {
      // check the session first, so the endpoint can't be used to turn emails into codes without signing in
      const me = await rpc("halftime_admin_data", { p_token: t, p_view: "me", p_args: {} });
      if (!me || me.error === "auth") return send(res, 401, { error: "auth" }, cookie("", 0));
      const id = personFor(String(body.email || "").slice(0, 200));
      return send(res, id ? 200 : 400, id ? { ok: true, id } : { error: "email" });
    }
    if (op === "data") {
      const view = String(body.view || "");
      if (INSIGHT.has(view)) {
        const args = body.args && typeof body.args === "object" && !Array.isArray(body.args) ? body.args : {};
        const r = await rpc("halftime_admin_insight", { p_token: t, p_view: view, p_args: args }, { timeout: 25000 });
        if (r && r.error === "auth") return send(res, 401, { error: "auth" }, cookie("", 0));
        return send(res, 200, r);
      }
      if (EVAL.has(view)) {
        const args = body.args && typeof body.args === "object" && !Array.isArray(body.args) ? body.args : {};
        let r;
        try { r = await rpc("halftime_admin_eval", { p_token: t, p_view: view, p_args: args }, { timeout: 25000 }); }
        catch (e) {
          if (!/PGRST202|: 404 /.test(String(e && e.message))) throw e;
          // the function isn't in the database yet: say so, but only to a signed-in admin
          const me = await rpc("halftime_admin_data", { p_token: t, p_view: "me", p_args: {} });
          if (!me || me.error === "auth") return send(res, 401, { error: "auth" }, cookie("", 0));
          return send(res, 200, { missing: true });
        }
        if (r && r.error === "auth") return send(res, 401, { error: "auth" }, cookie("", 0));
        return send(res, 200, r);
      }
      if (!VIEWS.has(view)) return send(res, 400, { error: "unknown view" });
      const args = body.args && typeof body.args === "object" && !Array.isArray(body.args) ? body.args : {};
      // "study" (real sessions, the two arms) has its own function: halftime_admin_study
      const r = view === "study" ? await rpc("halftime_admin_study", { p_token: t, p_args: args }, { timeout: 25000 })
        : view === "requests" ? await rpc("halftime_admin_requests", { p_token: t, p_args: args })
        : view === "profiles" ? await rpc("halftime_admin_profiles", { p_token: t }) // names and emails (C6)
        : await rpc("halftime_admin_data", { p_token: t, p_view: view, p_args: args }, { timeout: 25000 });
      if (r && r.error === "auth") return send(res, 401, { error: "auth" }, cookie("", 0));
      return send(res, 200, r);
    }
    return send(res, 400, { error: "unknown op" });
  } catch (e) {
    console.error("[admin]", String(e).slice(0, 300));
    return send(res, 500, { error: "server" });
  }
}
