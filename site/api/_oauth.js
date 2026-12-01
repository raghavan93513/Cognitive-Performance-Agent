// Halftime's own Google sign-in for Fitbit data (Google Health API), added 2026-11-30.
// Google Cloud project "halftime-study", OAuth client "Halftime web", in Testing mode (only listed test users can connect).
// Two read-only scopes: sleep, and health metrics (heart rate, resting heart rate, HRV). Nothing else.
//
// Nothing is stored on the server. The person's refresh token lives in their own browser, in an HttpOnly cookie that is
// sealed (AES-256-GCM) with FITBIT_COOKIE_KEY, so page scripts can't read it and the server can't be asked to replay
// anyone else's. Env vars (never in the repo, which is public):
//   GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET   the "Halftime web" client
//   FITBIT_COOKIE_KEY                                     any long random string (openssl rand -base64 32)
import crypto from "node:crypto";

export const SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
];
// the only places Google may send someone back to: these match the client's redirect URIs exactly
const HOSTS = { "halftime-study.vercel.app": "https", "127.0.0.1:3007": "http", "localhost:3007": "http" };
export const CALLBACK = "/api/fitbit-callback";
export const TOKEN_COOKIE = "ht_fb", STATE_COOKIE = "ht_fb_state";
const TOKEN_DAYS = 60;

export const configured = () => Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET && process.env.FITBIT_COOKIE_KEY);
export function origin(req) { const h = String(req.headers.host || "").toLowerCase(); return HOSTS[h] ? `${HOSTS[h]}://${h}` : null; }

// ---------- sealed cookies
const key = () => crypto.createHash("sha256").update(String(process.env.FITBIT_COOKIE_KEY)).digest();
export function seal(obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
export function unseal(str) {
  try {
    const b = Buffer.from(String(str || ""), "base64url"); if (b.length < 29) return null;
    const d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
    const obj = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
    return obj && (!obj.exp || obj.exp > Date.now()) ? obj : null;
  } catch { return null; }
}
export function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) { const i = part.indexOf("="); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return out;
}
export function cookie(req, name, value, maxAgeSec) {
  const secure = (origin(req) || "").startsWith("https:") ? "; Secure" : "";
  return `${name}=${value ? encodeURIComponent(value) : ""}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${value ? maxAgeSec : 0}${secure}`;
}
export const tokenCookie = (req, t) => cookie(req, TOKEN_COOKIE, t ? seal({ ...t, exp: Date.now() + TOKEN_DAYS * 864e5 }) : "", TOKEN_DAYS * 86400);
export const readToken = (req) => unseal(cookies(req)[TOKEN_COOKIE]);

// ---------- Google's OAuth endpoints
export function authUrl(req, state) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID, redirect_uri: origin(req) + CALLBACK, response_type: "code",
    scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "false", state,
  });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + q;
}
async function tokenCall(params) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_CLIENT_ID, client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET, ...params }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error("token " + res.status + " " + String(j.error || "")); e.status = res.status; e.code = j.error; throw e; }
  return j;
}
export const exchange = (req, code) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: origin(req) + CALLBACK });
export const refresh = (rt) => tokenCall({ grant_type: "refresh_token", refresh_token: rt });
export async function revoke(token) {
  try { await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) }); } catch {}
}

// QA only: on this laptop (127.0.0.1 / localhost), the header x-halftime-refresh: 1 skips the cached access token, so the
// refresh path can be tested without waiting an hour. Ignored on the live site.
export const forceRefresh = (req) => /^(127\.0\.0\.1|localhost):3007$/.test(String(req.headers.host || "")) && req.headers["x-halftime-refresh"] === "1";

// a live access token for this person: the one in their cookie while it lasts, else a fresh one (and a new cookie)
export async function access(req, res) {
  const t = readToken(req); if (!t || !t.rt) return null;
  if (t.at && t.atUntil > Date.now() + 60000 && !forceRefresh(req)) return t.at;
  const j = await refresh(t.rt);
  res.setHeader("Set-Cookie", tokenCookie(req, { rt: j.refresh_token || t.rt, at: j.access_token, atUntil: Date.now() + (j.expires_in - 60) * 1000, since: t.since }));
  return j.access_token;
}

// ---------- "Sign in with Google": who may use /v2 (added 2026-12-01). Invite-only: while the Google project is in
// Testing mode, Google itself lets only the listed test users through, so the test-user list is the invite list
// (Google Cloud → Google Auth Platform → Audience). ALLOWED_EMAILS (comma-separated), if set, is a second list on top.
// The person's name and email live only in their own sealed cookie; the server keeps nothing.
export const USER_COOKIE = "ht_user";
const LOGIN_SCOPES = ["openid", "email", "profile"];
const USER_DAYS = 30;
export function loginUrl(req, state) {
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_CLIENT_ID, redirect_uri: origin(req) + CALLBACK, response_type: "code", scope: LOGIN_SCOPES.join(" "), prompt: "select_account", state });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + q;
}
// the ID token comes straight from Google's token endpoint over TLS (with our client secret), so its claims are trusted
export function claims(idToken) {
  try { return JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8")); } catch { return null; }
}
export function allowed(email) {
  const list = String(process.env.ALLOWED_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !list.length || list.includes(String(email || "").toLowerCase());
}
export const userCookie = (req, u) => cookie(req, USER_COOKIE, u ? seal({ ...u, exp: Date.now() + USER_DAYS * 864e5 }) : "", USER_DAYS * 86400);
export const readUser = (req) => { const u = unseal(cookies(req)[USER_COOKIE]); return u && u.email ? u : null; };
