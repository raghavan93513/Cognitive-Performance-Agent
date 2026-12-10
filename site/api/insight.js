// POST /api/insight {inputs}: the optional AI session summary (C3, 2026-12-01). Off unless the person turns on
// "AI session summary" in Settings, and only when signed in.
//   1. keep only derived numbers (_insight.js cleanInputs): never a name, email, id, IP, notes or app names
//   2. ask OpenAI (OPENAI_API_KEY, in Vercel's environment and a git-ignored local .env only) for 2–4 short bullets
//   3. validation step (_insight.js validate): every number matches the inputs, nothing medical, nothing outside the
//      input. If it fails, or there's no key, no network or a timeout, the answer is { ok: false } and the app shows
//      its own code-built summary instead.
//   4. moderation of the words themselves (_guard.js guardInsight): toxic or self-harm wording, or no answer from the
//      moderation model, also means { ok: false } (fails closed).
// Logs pass or fail and the reason only, never the inputs or the text. Rate limit: 12 an hour per signed-in person.
//
// POST /api/insight?op=plan {facts}: the Plan Agent (_agent.js, 2026-12-10). Off unless "AI study planner" is on in
// Settings, signed in only. The agent calls tools over the derived numbers the app sent (cleanFacts), picks one of the
// plans code scored, and the guardrail (_guard.js guardPlan) checks it. { ok: true, plan_id, reasons, called } or
// { ok: false, error, why }: the app then keeps the best-scoring plan. 30 an hour per person; 20 s for the whole run.
import { readJson } from "./_db.js";
import { readUser } from "./_oauth.js";
import { personFor } from "./_person.js";
import { cleanInputs, prompt } from "./_insight.js";
import { guardInsight } from "./_guard.js";
import { chatBody, agentBody } from "./_openai.js";
import { cleanFacts, runAgent } from "./_agent.js";
import { guardPlan } from "./_guard.js";

const LIMIT = 12, WINDOW = 3600e3, TIMEOUT = 9000;
const hits = new Map(); // per server instance: a light brake, not an exact count across instances
function limited(who, limit = LIMIT) {
  const now = Date.now(), list = (hits.get(who) || []).filter((t) => now - t < WINDOW);
  if (list.length >= limit) { hits.set(who, list); return true; }
  list.push(now); hits.set(who, list);
  if (hits.size > 5000) for (const k of hits.keys()) { hits.delete(k); if (hits.size < 4000) break; }
  return false;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  if (req.headers["x-halftime"] !== "1") return res.status(403).json({ ok: false });
  const u = readUser(req);
  if (!u) return res.status(401).json({ ok: false, error: "signin" });
  const key = process.env.OPENAI_API_KEY || "";
  if (!key) return res.status(200).json({ ok: false, error: "off" });
  const op = new URL(req.url, "http://x").searchParams.get("op") || "";
  if (op === "plan") return plan(req, res, key, "plan:" + (personFor(u.email) || u.email));
  if (limited(personFor(u.email) || u.email)) return res.status(429).json({ ok: false, error: "busy" });

  const b = (await readJson(req, 4000)) || {};
  const inputs = cleanInputs(b.inputs);
  if (inputs.studied_min == null || inputs.planned_min == null) return res.status(400).json({ ok: false, error: "inputs" });

  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), TIMEOUT);
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", signal: ac.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(chatBody(prompt(inputs), { temperature: 0.3, maxTokens: 300 })),
    });
    if (!r.ok) { console.log(JSON.stringify({ insight: "fail", why: `http_${r.status}` })); return res.status(200).json({ ok: false, error: "model" }); }
    const j = await r.json();
    let out = null;
    try { out = JSON.parse(j.choices[0].message.content); } catch { out = null; }
    const v = await guardInsight(out, inputs); // boundary guardrail: validation, then moderation (_guard.js)
    console.log(JSON.stringify({ insight: v.ok ? "pass" : "fail", why: v.ok ? "" : v.why }));
    if (!v.ok) return res.status(200).json({ ok: false, error: "checked", why: v.why });
    return res.status(200).json({ ok: true, went_well: v.went_well, try_next: v.try_next, model: "openai" });
  } catch (e) {
    console.log(JSON.stringify({ insight: "fail", why: e && e.name === "AbortError" ? "timeout" : "network" }));
    return res.status(200).json({ ok: false, error: "network" });
  } finally { clearTimeout(timer); }
}

// the Plan Agent: tools over the facts the app sent, then the guardrail
async function plan(req, res, key, who) {
  if (limited(who, 30)) return res.status(429).json({ ok: false, error: "busy" });
  const b = (await readJson(req, 8000)) || {};
  const facts = cleanFacts(b.facts);
  if (facts.plans.length < 1) return res.status(400).json({ ok: false, error: "inputs" });
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 20000);
  const callModel = async (messages, tools) => {
    const r = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", signal: ac.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(agentBody(messages, tools)) });
    if (!r.ok) throw Object.assign(new Error("model"), { status: r.status });
    const j = await r.json();
    return j.choices && j.choices[0] && j.choices[0].message;
  };
  try {
    const pick = await runAgent(facts, callModel);
    const v = await guardPlan(pick, facts);
    console.log(JSON.stringify({ plan: v.ok ? "pass" : "fail", why: v.ok ? "" : v.why, called: pick.called || [] })); // never the reasons
    if (!v.ok) return res.status(200).json({ ok: false, error: "checked", why: v.why, called: pick.called || [] });
    return res.status(200).json({ ok: true, plan_id: v.plan_id, reasons: v.reasons, called: pick.called, model: "openai" });
  } catch (e) {
    const why = e && e.name === "AbortError" ? "timeout" : e && e.status ? `http_${e.status}` : "network";
    console.log(JSON.stringify({ plan: "fail", why }));
    return res.status(200).json({ ok: false, error: "network", why });
  } finally { clearTimeout(timer); }
}
