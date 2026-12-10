// Boundary guardrails (Raghavan, 2026-12-10: "a boundary guardrail, not a simple LLM instruction"). Every AI agent's
// output passes through plain code here before anyone sees it, and the check fails closed: if a check can't run, the
// AI text is dropped and the code-built version is used. The prompts still ask for good behaviour, but nothing relies
// on the model following them.
//   Insight Agent      guardInsight: _insight.js validate (numbers, medical words, off-input topics, links), then the
//                      moderation model on the text itself (toxic or self-harm wording → dropped)
//   Daily Review Agent guardAdminText: the summary and notes for /admin (no links, emails, phone numbers, medical
//                      words, nothing over the length), plus review.js cleanConcerns (real ids, allowed kinds only)
//   Moderation Agent   a classifier; its answer is mapped by code (_moderate.js), and "couldn't check" means refused
import { validate, MEDICAL } from "./_insight.js";
import { moderate } from "./_moderate.js";

const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|org|net|io|ly|co|edu|gg|me)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;

/** The Insight Agent's answer: the validation step, then moderation of the words. { ok, went_well, try_next } or { ok: false, why }. */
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
