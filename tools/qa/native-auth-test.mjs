#!/usr/bin/env node
// Checks for Halftime for Mac's sign-in (site/api/native.js, _native.js and the callbacks' native branch), with Google's
// and WHOOP's token endpoints faked. No network, no real accounts, test keys only.   node tools/qa/native-auth-test.mjs
import crypto from "node:crypto";

process.env.GOOGLE_OAUTH_CLIENT_ID = "test-client"; process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-secret";
process.env.FITBIT_COOKIE_KEY = "test-cookie-key-not-a-real-one"; process.env.WHOOP_CLIENT_ID = "test-whoop"; process.env.WHOOP_CLIENT_SECRET = "test-whoop-secret";
delete process.env.ALLOWED_EMAILS;
const api = (f) => new URL(`../../site/api/${f}`, import.meta.url).href;
// The callbacks are served by fitbit.js and whoop.js (vercel.json rewrites /api/*-callback to ?op=callback), so go through those
const native = (await import(api("native.js"))).default, fitbitCb = (await import(api("fitbit.js"))).default, whoopCb = (await import(api("whoop.js"))).default;
const O = await import(api("_oauth.js")), N = await import(api("_native.js"));

let fails = 0;
const ok = (name, cond, detail = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + detail}`); };
const HOST = "127.0.0.1:3007";
function call(handler, { method = "GET", url, cookies = {}, headers = {}, body } = {}) {
  const req = { method, url, body, headers: { host: HOST, cookie: Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "), ...headers } };
  const out = { status: 200, headers: {}, json: null };
  const res = {
    set statusCode(v) { out.status = v; }, get statusCode() { return out.status; },
    setHeader(k, v) { out.headers[k.toLowerCase()] = v; }, end() {},
    status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; },
  };
  return Promise.resolve(handler(req, res)).then(() => out);
}
const setCookies = (out) => [].concat(out.headers["set-cookie"] || []);
const cookieVal = (out, name) => { for (const c of setCookies(out)) { const m = c.match(new RegExp(`^${name}=([^;]*)`)); if (m && m[1]) return decodeURIComponent(m[1]); } return null; };
const secret = crypto.randomBytes(32).toString("base64url"), vh = N.hashOf(secret);
const user = { sub: "s1", email: "tester@example.com", name: "Test Person", picture: "", at: Date.now() };

// fake token endpoints: Google (with an ID token) and WHOOP
const idToken = (c) => "x." + Buffer.from(JSON.stringify(c)).toString("base64url") + ".y";
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("oauth2.googleapis.com/token")) return { ok: true, json: async () => ({ access_token: "g-at", refresh_token: "g-rt", expires_in: 3600, scope: O.SCOPES.join(" "), id_token: idToken({ sub: "s1", email: user.email, email_verified: true, name: user.name }) }) };
  if (u.includes("whoop.com/oauth/oauth2/token")) return { ok: true, json: async () => ({ access_token: "w-at", refresh_token: "w-rt", expires_in: 3600, scope: "offline read:sleep read:recovery" }) };
  throw new Error("unexpected fetch " + u);
};

// ---- start
let r = await call(native, { url: "/api/native?op=start&kind=login&vh=short" });
ok("start: a bad vh is refused", r.status === 302 && r.headers.location === "/v2?signin=error");
r = await call(native, { url: `/api/native?op=start&kind=login&vh=${vh}` });
ok("start login: to Google's chooser", r.status === 302 && r.headers.location.startsWith("https://accounts.google.com/") && r.headers.location.includes("prompt=select_account"));
const loginState = O.unseal(cookieVal(r, O.STATE_COOKIE));
ok("start login: state cookie is native and bound to vh", loginState && loginState.native === 1 && loginState.vh === vh && loginState.kind === "login");
r = await call(native, { url: `/api/native?op=start&kind=fitbit&vh=${vh}` });
ok("start fitbit without a ticket: signed_out", r.headers.location === "/v2?fitbit=signed_out");
r = await call(native, { url: `/api/native?op=start&kind=fitbit&vh=${N.hashOf("other")}&t=${encodeURIComponent(N.ticket(user, vh))}` });
ok("start fitbit with a ticket for another vh: signed_out", r.headers.location === "/v2?fitbit=signed_out");

// ---- ticket
r = await call(native, { method: "POST", url: "/api/native?op=ticket", body: { vh } });
ok("ticket without the header: 403", r.status === 403);
r = await call(native, { method: "POST", url: "/api/native?op=ticket", body: { vh }, headers: { "x-halftime-native": "1", origin: "https://evil.example" } });
ok("ticket from another origin: 403", r.status === 403);
r = await call(native, { method: "POST", url: "/api/native?op=ticket", body: { vh }, headers: { "x-halftime-native": "1" } });
ok("ticket when signed out: signed_out", r.json && r.json.ok === false && r.json.reason === "signed_out");
r = await call(native, { method: "POST", url: "/api/native?op=ticket", body: JSON.stringify({ vh }), headers: { "x-halftime-native": "1", origin: "http://" + HOST }, cookies: { [O.USER_COOKIE]: O.seal({ ...user, exp: Date.now() + 864e5 }) } });
ok("ticket when signed in", r.json && r.json.ok === true && typeof r.json.ticket === "string");
const tk = r.json.ticket;

// ---- Google login callback, native: no cookies set, a code to halftime://
r = await call(fitbitCb, { url: `/api/fitbit-callback?state=${loginState.s}&code=abc`, cookies: { [O.STATE_COOKIE]: cookieVal(await call(native, { url: `/api/native?op=start&kind=login&vh=${vh}` }), O.STATE_COOKIE) } });
ok("login callback (state mismatch, fresh state): back to the app with an error", r.headers.location.startsWith("halftime://done?") && r.headers.location.includes("result=error") && !r.headers.location.includes("code="));
r = await call(fitbitCb, { url: `/api/fitbit-callback?state=${loginState.s}&code=abc`, cookies: { [O.STATE_COOKIE]: O.seal(loginState) } });
const L = new URL(r.headers.location);
ok("login callback native: to halftime://done with a code", L.protocol === "halftime:" && L.searchParams.get("kind") === "login" && L.searchParams.get("result") === "ok" && !!L.searchParams.get("code"));
ok("login callback native: sets no sign-in cookie in the sheet", !cookieVal(r, O.USER_COOKIE));

// ---- finish
const code = L.searchParams.get("code");
r = await call(native, { url: `/api/native?op=finish&kind=login&code=${encodeURIComponent(code)}&v=wrong` });
ok("finish with the wrong secret: error, no cookie", r.headers.location === "/v2?signin=error" && !cookieVal(r, O.USER_COOKIE));
r = await call(native, { url: `/api/native?op=finish&kind=fitbit&code=${encodeURIComponent(code)}&v=${secret}` });
ok("finish a login code as fitbit: error", r.headers.location === "/v2?fitbit=error");
const tampered = code.slice(0, -4) + (code.slice(-4) === "AAAA" ? "BBBB" : "AAAA");
r = await call(native, { url: `/api/native?op=finish&kind=login&code=${encodeURIComponent(tampered)}&v=${secret}` });
ok("finish a tampered code: error", r.headers.location === "/v2?signin=error");
const expired = O.seal({ k: "code", kind: "login", vh, user, exp: Date.now() - 1000 });
r = await call(native, { url: `/api/native?op=finish&kind=login&code=${encodeURIComponent(expired)}&v=${secret}` });
ok("finish an expired code: error", r.headers.location === "/v2?signin=error");
r = await call(native, { url: `/api/native?op=finish&kind=login&code=${encodeURIComponent(code)}&v=${secret}` });
const signed = O.unseal(cookieVal(r, O.USER_COOKIE));
ok("finish login: signed in, back to /v2", r.headers.location === "/v2?signin=ok" && signed && signed.email === user.email);

// ---- Fitbit, native: the ticket names the tester; tokens travel in the code, not as a cookie in the sheet
r = await call(native, { url: `/api/native?op=start&kind=fitbit&vh=${vh}&t=${encodeURIComponent(tk)}` });
ok("start fitbit with a ticket: to Google's consent screen", r.headers.location.startsWith("https://accounts.google.com/") && r.headers.location.includes("googlehealth"));
const fbState = O.unseal(cookieVal(r, O.STATE_COOKIE));
r = await call(fitbitCb, { url: `/api/fitbit-callback?state=${fbState.s}&code=abc`, cookies: { [O.STATE_COOKIE]: O.seal(fbState) } });
const F = new URL(r.headers.location);
ok("fitbit callback native: connected, code, no token cookie", F.searchParams.get("result") === "connected" && !!F.searchParams.get("code") && !cookieVal(r, O.TOKEN_COOKIE));
r = await call(native, { url: `/api/native?op=finish&kind=fitbit&code=${encodeURIComponent(F.searchParams.get("code"))}&v=${secret}` });
const fbTok = O.unseal(cookieVal(r, O.TOKEN_COOKIE));
ok("finish fitbit: token cookie set in the app", r.headers.location === "/v2?fitbit=connected" && fbTok && fbTok.rt === "g-rt");

// ---- WHOOP, native
const W = await import(api("_whoop.js"));
r = await call(native, { url: `/api/native?op=start&kind=whoop&vh=${vh}&t=${encodeURIComponent(tk)}` });
ok("start whoop with a ticket: to WHOOP", r.headers.location.startsWith("https://api.prod.whoop.com/oauth/oauth2/auth"));
const whState = O.unseal(cookieVal(r, W.WHOOP_STATE));
ok("whoop state is 8 characters", whState && whState.s.length === 8);
r = await call(whoopCb, { url: `/api/whoop-callback?state=${whState.s}&code=abc`, cookies: { [W.WHOOP_STATE]: O.seal(whState) } });
const Wh = new URL(r.headers.location);
ok("whoop callback native: connected with a code", Wh.protocol === "halftime:" && Wh.searchParams.get("result") === "connected" && !!Wh.searchParams.get("code"));
r = await call(native, { url: `/api/native?op=finish&kind=whoop&code=${encodeURIComponent(Wh.searchParams.get("code"))}&v=${secret}` });
ok("finish whoop: token cookie set", r.headers.location === "/v2?whoop=connected" && O.unseal(cookieVal(r, W.TOKEN_COOKIE)).rt === "w-rt");
r = await call(whoopCb, { url: `/api/whoop-callback?error=access_denied&state=x`, cookies: { [W.WHOOP_STATE]: O.seal(whState) } });
ok("whoop denied, native: back to the app with denied", r.headers.location === "halftime://done?kind=whoop&result=denied");

// ---- the web branch is unchanged (BROWSER = true, before the app ships)
const webState = { s: "web123", kind: "login", exp: Date.now() + 60000 };
r = await call(fitbitCb, { url: `/api/fitbit-callback?state=web123&code=abc`, cookies: { [O.STATE_COOKIE]: O.seal(webState) } });
ok("web login callback: cookie set, back to /v2", r.headers.location === "/v2?signin=ok" && O.unseal(cookieVal(r, O.USER_COOKIE)).email === user.email);

// ---- the same callbacks as Vercel serves them after the vercel.json rewrite (/api/fitbit?op=callback, /api/whoop?op=callback)
r = await call(fitbitCb, { url: `/api/fitbit?op=callback&state=web123&code=abc`, cookies: { [O.STATE_COOKIE]: O.seal(webState) } });
ok("rewritten fitbit callback: web login still works", r.headers.location === "/v2?signin=ok" && O.unseal(cookieVal(r, O.USER_COOKIE)).email === user.email);
r = await call(whoopCb, { url: `/api/whoop?op=callback&error=access_denied&state=x`, cookies: { [W.WHOOP_STATE]: O.seal({ s: "abcdefgh", exp: Date.now() + 60000 }) } });
ok("rewritten whoop callback: denied goes back to /v2", r.headers.location === "/v2?whoop=denied");
r = await call(fitbitCb, { url: `/api/fitbit?op=status` });
ok("fitbit status still answers", r.status === 200 && r.json && r.json.ok === true);

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
