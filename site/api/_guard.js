// Boundary guardrails (Raghavan, 2026-12-10: "a boundary guardrail, not a simple LLM instruction"). Every AI agent's
// output passes through plain code here before anyone sees it, and the check fails closed: if a check can't run, the
// AI text is dropped and the code-built version is used. The prompts still ask for good behaviour, but nothing relies
// on the model following them.
//   AI summary writer      guardInsight: _insight.js validate (numbers, medical words, off-input topics, links), then the
//                      moderation model on the text itself (toxic or self-harm wording → dropped)
//   AI chat reviewer guardAdminText: the summary and notes for /admin (no links, emails, phone numbers, medical
//                      words, nothing over the length), plus review.js cleanConcerns (real ids, allowed kinds only)
//   Plan Agent         guardPlan: the pick is one of the code-scored plans, within 15 points of the best, after it
//                      looked at them; reasons use only numbers and topics from the tools it called; moderation
//   AI message screener   a classifier; its answer is mapped by code (_moderate.js), and "couldn't check" means refused
import { validate, MEDICAL } from "./_insight.js";
import { moderate } from "./_moderate.js";

const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|org|net|io|ly|co|edu|gg|me)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;

/** The AI summary writer's answer: the validation step, then moderation of the words. { ok, went_well, try_next } or { ok: false, why }. */
export async function guardInsight(out, inputs, { moderateImpl = moderate } = {}) {
  const v = validate(out, inputs);
  if (!v.ok) return v;
  const m = await moderateImpl([...v.went_well, ...v.try_next].join("\n"));
  if (!m.ok) return { ok: false, why: m.why === "unchecked" ? "unmoderated" : "moderation" };
  return v;
}

/** Text an agent writes for the team (/admin): kept only if it passes every check, else "" (code text is used). */
export function guardAdminText(s, max = 300) {
  const t = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  if (!t || t.length > max) return "";
  if (LINK.test(t) || EMAIL.test(t) || PHONE.test(t) || MEDICAL.test(t)) return "";
  return t;
}

// ---------- the Plan Agent (_agent.js): its pick and its reasons
export const PLAN_MARGIN = 15; // the agent may pick a plan up to this many points below the best, never further
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twice: 2 };
// topics a reason may raise only when the agent looked up (and got) the matching data
const PLAN_NEEDS = [
  [/\b(sleep|slept|night|nap|rested)\w*/i, (f, c) => c.includes("get_sleep") && f.sleep.last_night_min != null],
  [/\b(class|classes|meeting|calendar|lecture|next thing|commitment|appointment|free time|free until)\b/i, (f, c) => c.includes("get_calendar") && f.calendar.free_min != null],
  [/\b(tired\w*|fatigue\w*|exhaust\w*|sleepy)\b/i, (f, c) => c.includes("get_today") && f.today.tired_rating != null],
  [/\b(awake)\b/i, (f, c) => c.includes("get_today") && f.today.hours_awake != null],
  [/\b(usually|usual session|last (two|2) weeks|14 days|you took|you skipped)\b/i, (f, c) => c.includes("get_history") && f.history.usual_session_min != null],
  [/\b(heart|hrv|pulse|bpm)\b/i, () => false],
];

/** The numbers a reason may say: those in the tool results the agent actually called, with minutes as hours and clock times split. */
export function planNumbers(facts, called) {
  const ok = new Set([100]); // "of 100"
  const add = (v) => { if (typeof v !== "number") return; ok.add(v); if (v >= 60) { ok.add(Math.round((v / 60) * 10) / 10); ok.add(Math.round((v / 60) * 2) / 2); ok.add(Math.floor(v / 60)); ok.add(v % 60); } };
  const walk = (x) => {
    if (x == null) return;
    if (typeof x === "number") return add(x);
    if (typeof x === "string") { const t = /^(\d\d):(\d\d)$/.exec(x); if (t) { const h = +t[1]; ok.add(h); ok.add(h % 12 || 12); ok.add(+t[2]); } for (const m of x.matchAll(/\d+(?:\.\d+)?/g)) ok.add(Number(m[0])); return; }
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x === "object") Object.values(x).forEach(walk);
  };
  for (const name of called) walk({ get_sleep: facts.sleep, get_today: facts.today, get_calendar: facts.calendar, get_history: facts.history, get_plans: facts.plans }[name]);
  if (called.includes("get_today") && facts.today.tired_rating != null) { ok.add(1); ok.add(5); }
  return ok;
}

/**
 * The boundary guardrail for the Plan Agent. pick: runAgent's answer. Returns { ok: true, plan_id, reasons } or
 * { ok: false, why } (the app then keeps the best-scoring plan and its code-built reasons).
 */
export async function guardPlan(pick, facts, { moderateImpl = moderate } = {}) {
  if (!pick || !pick.ok) return { ok: false, why: (pick && pick.why) || "shape" };
  const called = Array.isArray(pick.called) ? pick.called : [];
  if (!called.includes("get_plans")) return { ok: false, why: "no_plans_seen" };
  const plan = facts.plans.find((p) => p.id === pick.plan_id);
  if (!plan) return { ok: false, why: "unknown_plan" };
  const best = Math.max(...facts.plans.map((p) => p.score));
  if (plan.score < best - PLAN_MARGIN) return { ok: false, why: "below_margin" };
  const reasons = Array.isArray(pick.reasons) ? pick.reasons : [];
  if (!reasons.length || reasons.length > 3) return { ok: false, why: "count" };
  if (reasons.some((r) => typeof r !== "string" || r.trim().length < 8 || r.length > 200)) return { ok: false, why: "length" };
  const nums = planNumbers(facts, called);
  for (const r of reasons) {
    if (MEDICAL.test(r)) return { ok: false, why: "medical" };
    if (LINK.test(r) || EMAIL.test(r)) return { ok: false, why: "link" };
    for (const [re, has] of PLAN_NEEDS) if (re.test(r) && !has(facts, called)) return { ok: false, why: "outside_input" };
    for (const m of r.matchAll(/\d+(?:\.\d+)?/g)) if (!nums.has(Number(m[0]))) return { ok: false, why: "number" };
    for (const m of r.toLowerCase().matchAll(/\b(two|three|four|five|six|seven|eight|nine|ten|twice)\b/g)) if (!nums.has(WORDNUM[m[1]])) return { ok: false, why: "number" };
  }
  const mo = await moderateImpl(reasons.join("\n"));
  if (!mo.ok) return { ok: false, why: mo.why === "unchecked" ? "unmoderated" : "moderation" };
  return { ok: true, plan_id: plan.id, reasons: reasons.map((r) => r.trim()) };
}
