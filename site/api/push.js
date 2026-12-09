// /api/push: delivery of a suggestion to a locked phone (Web Push; on iPhone it needs iOS 16.4+ and the Home Screen app).
//   GET  ?op=config                       { configured, key }: whether the server can send, and the public key to subscribe with
//   POST ?op=subscribe {visitor, sub}     saves this phone's push address (one per visitor)
//   POST ?op=unsubscribe {visitor}        forgets it and cancels anything waiting
//   POST ?op=schedule {visitor, study, jobs: [{kind, at, m}], replace}   queues notifications for a study session
//   POST ?op=cancel {visitor, study, kinds}                            cancels the ones not sent yet
//   POST ?op=link {visitor, relay}       (2026-12-08) signed in, on the phone: this phone's push address gets your Mac
//                                         session's notifications too (relay true), or stops (false)
//   POST ?op=relay {visitor, study, jobs, replace} | {visitor, study, cancel: [kinds] | null}   signed in, from the Mac:
//                                         queue or cancel this session's notifications on your linked phones. The person
//                                         is read from Halftime's sealed sign-in cookie, never from the request body.
//   POST ?op=send {jobs: [{id, token}]}   called by the database's 30-second timer (halftime._push_tick in
//                                         tools/site/supabase.sql) when notifications are due. Each id comes with a
//                                         one-time token the database made, so nobody else can trigger or read a job.
// The words on the lock screen are fixed templates chosen by `kind` (below): a caller can't make this server send
// free text. They never include sleep or any other reading: the reasons stay inside the app.
import { rpc, configured, clientIp, readJson } from "./_db.js";
import { VAPID_PUBLIC, pushConfigured, validEndpoint, sendPush } from "./_webpush.js";
import { readUser } from "./_oauth.js";
import { personFor } from "./_person.js";
import { profilesOn } from "./_profile.js";

const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`);
export const TEMPLATES = {
  suggest_walk: (m) => ({ title: "Short walk now?", body: `${mins(m)} in. Open Halftime to see why.` }),
  suggest_break: (m) => ({ title: "Take a break?", body: `${mins(m)} in. Open Halftime to see why.` }),
  suggest_keep: (m) => ({ title: "Keep going.", body: `${mins(m)} in, and you're close to done. Open Halftime to see why.` }),
  break_over: () => ({ title: "Break's over", body: "Back to it when you're ready." }),
  pomo_break: (m) => ({ title: "Break time", body: `Fixed timer, ${mins(m)} in. Take your break.` }), // lengths vary since 2026-12-01 (25/5, 50/10, your own)
  pomo_work: () => ({ title: "Break's over", body: "Back to it. The timer has started again." }),
};
// the same moments, sent to a phone from a session running on the Mac (2026-12-08): the reasons are on the Mac
export const RELAY = {
  suggest_walk: (m) => ({ title: "Short walk now?", body: `Your Mac session, ${mins(m)} in. The reasons are on your Mac.` }),
  suggest_break: (m) => ({ title: "Take a break?", body: `Your Mac session, ${mins(m)} in. The reasons are on your Mac.` }),
  suggest_keep: (m) => ({ title: "Keep going.", body: `Your Mac session, ${mins(m)} in, and you're close to done.` }),
  break_over: () => ({ title: "Break's over", body: "Back to your Mac when you're ready." }),
  pomo_break: (m) => ({ title: "Break time", body: `Your Mac's fixed timer, ${mins(m)} in. Take your break.` }),
  pomo_work: () => ({ title: "Break's over", body: "Back to your Mac. The timer has started again." }),
};
// Are the push functions installed in the database (tools/site/supabase.sql)? Asked at most once a minute per server
// instance; until they are, the app says notifications aren't switched on instead of failing when someone turns them on.
let ready = { at: 0, ok: false };
async function dbReady() {
  if (Date.now() - ready.at < (ready.ok ? 600000 : 60000)) return ready.ok;
  let ok = false;
  try { const r = await rpc("halftime_push_cancel", { p: { visitor: "config-probe-0000000000", study: "none" } }, { timeout: 5000 }); ok = !!(r && r.ok); } catch { ok = false; }
  ready = { at: Date.now(), ok }; return ok;
}
const isTest = (req, body) => body.test === true || /^(127\.|::1$|::ffff:127\.)/.test(clientIp(req));
const str = (v, n) => String(v == null ? "" : v).slice(0, n);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const op = new URL(req.url, "http://x").searchParams.get("op");
  if (req.method === "GET" && op === "config") return res.status(200).json({ configured: pushConfigured() && configured() && (await dbReady()), key: VAPID_PUBLIC });
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ ok: false }); }
  if (!configured()) return res.status(503).json({ ok: false, error: "setup" });
  const body = (await readJson(req, 60000)) || {};
  try {
    if (op === "subscribe") {
      const s = body.sub || {}, k = s.keys || {};
      if (!body.visitor || !validEndpoint(s.endpoint) || !k.p256dh || !k.auth) return res.status(400).json({ ok: false, error: "bad subscription" });
      const r = await rpc("halftime_push_save", { p: { visitor: str(body.visitor, 64), endpoint: str(s.endpoint, 600), p256dh: str(k.p256dh, 200), auth: str(k.auth, 80), test: isTest(req, body) } });
      return res.status(r && r.ok ? 200 : 400).json(r || { ok: false });
    }
    if (op === "unsubscribe") return res.status(200).json(await rpc("halftime_push_remove", { p_visitor: str(body.visitor, 64) }));
    if (op === "schedule") {
      const jobs = (Array.isArray(body.jobs) ? body.jobs : []).slice(0, 24).filter((j) => j && TEMPLATES[j.kind])
        .map((j) => ({ kind: j.kind, at: str(j.at, 40), m: Math.max(0, Math.min(720, Math.round(+j.m || 0))) }));
      const r = await rpc("halftime_push_schedule", { p: { visitor: str(body.visitor, 64), study: str(body.study, 64), jobs, replace: body.replace !== false, test: isTest(req, body) } });
      return res.status(r && r.ok ? 200 : 400).json({ ...(r || { ok: false }), configured: pushConfigured() });
    }
    if (op === "cancel") {
      const r = await rpc("halftime_push_cancel", { p: { visitor: str(body.visitor, 64), study: str(body.study, 64), kinds: Array.isArray(body.kinds) ? body.kinds.slice(0, 8).map((k) => str(k, 24)) : null } });
      return res.status(200).json(r || { ok: false });
    }
    if (op === "link" || op === "relay") {
      if (req.headers["x-halftime"] !== "1") return res.status(403).json({ ok: false }); // only from Halftime's own pages
      const u = readUser(req);
      if (!u) return res.status(401).json({ ok: false, why: "signin" });
      if (!profilesOn()) return res.status(200).json({ ok: false, off: true });
      const key = process.env.HALFTIME_DB_KEY || "", person = personFor(u.email);
      if (!person) return res.status(200).json({ ok: false, off: true });
      if (op === "link") {
        const r = await rpc("halftime_push_link", { p_key: key, p_visitor: str(body.visitor, 64), p_person: person, p_relay: body.relay === true });
        return res.status(200).json(r || { ok: false });
      }
      const p = { from: str(body.visitor, 64), study: str(body.study, 64), test: isTest(req, body) };
      if ("cancel" in body) p.cancel = Array.isArray(body.cancel) ? body.cancel.slice(0, 8).map((k) => str(k, 24)) : null;
      else { p.jobs = (Array.isArray(body.jobs) ? body.jobs : []).slice(0, 24).filter((j) => j && TEMPLATES[j.kind]).map((j) => ({ kind: j.kind, at: str(j.at, 40), m: Math.max(0, Math.min(720, Math.round(+j.m || 0))) })); p.replace = body.replace !== false; }
      const r = await rpc("halftime_push_relay", { p_key: key, p_person: person, p });
      return res.status(200).json(r || { ok: false });
    }
    if (op === "send") {
      const jobs = (Array.isArray(body.jobs) ? body.jobs : []).slice(0, 100);
      const out = await Promise.all(jobs.map(async (j) => {
        const id = Math.round(+j.id), token = str(j.token, 80);
        const job = await rpc("halftime_push_take", { p_id: id, p_token: token });
        if (!job || !job.ok) return { id, status: -1 };
        const t = (job.relay ? RELAY : TEMPLATES)[job.kind]; if (!t) return { id, status: -2 };
        // a relayed one opens the phone's /v2 (the phone has no session of its own to match)
        const r = await sendPush({ endpoint: job.endpoint, p256dh: job.p256dh, auth: job.auth }, { ...t(job.m || 0), tag: "halftime-" + job.kind.split("_")[0], url: job.relay ? "/v2?from=push&relay=1" : "/app?from=push", study: job.relay ? "" : job.study, kind: job.kind });
        const done = () => rpc("halftime_push_result", { p_id: id, p_token: token, p_status: r.status, p_error: str(r.error, 200) });
        await done().catch(() => done()).catch(() => {}); // recorded, so a notification that went out isn't sent again
        return { id, status: r.status };
      }));
      return res.status(200).json({ ok: true, sent: out });
    }
    return res.status(400).json({ ok: false, error: "unknown op" });
  } catch (e) {
    console.error("[push]", String(e).slice(0, 300));
    return res.status(503).json({ ok: false });
  }
}
