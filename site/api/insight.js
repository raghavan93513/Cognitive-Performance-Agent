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
import { readJson } from "./_db.js";
import { readUser } from "./_oauth.js";
import { personFor } from "./_person.js";
import { cleanInputs, prompt } from "./_insight.js";
import { guardInsight } from "./_guard.js";
import { chatBody } from "./_openai.js";

const LIMIT = 12, WINDOW = 3600e3, TIMEOUT = 9000;
const hits = new Map(); // per server instance: a light brake, not an exact count across instances
function limited(who) {
  const now = Date.now(), list = (hits.get(who) || []).filter((t) => now - t < WINDOW);
  if (list.length >= LIMIT) { hits.set(who, list); return true; }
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
