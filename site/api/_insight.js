// The AI session summary's rules (C3, 2026-12-01): what may be sent to the language model, and the validation step
// that checks what comes back. Plain code; the model never sets or changes a number (CLAUDE.md rule 3).
//
// Only derived numbers go out: minutes, counts, hours of sleep, the 1–5 taps and fixed answers. Never a name, email,
// Google id, IP address, the "Working on" text, app names or anything a tracker sent beyond these numbers.

const NUM = {
  planned_min: [0, 600], studied_min: [0, 900], breaks: [0, 50], suggested: [0, 20], taken: [0, 20],
  busy: [0, 20], not_tired: [0, 20], skipped: [0, 20], distraction_min: [0, 600], away_min: [0, 600],
  sleep_min: [0, 900], usual_sleep_min: [0, 900], hours_awake: [0, 30], tired_start: [1, 5], tired_end: [1, 5],
  first_break_min: [0, 600], break_len_min: [0, 60], focus_better: [0, 20], focus_same: [0, 20], focus_worse: [0, 20],
  studied_before_min: [0, 900],
};
const ENUM = { finished: ["yes", "mostly", "no"], better_place: ["yes", "no", "unsure"], timing: ["halftime", "fixed"] };

/** Keep only the allowed fields, as rounded numbers or fixed words. Anything else is dropped. */
export function cleanInputs(x) {
  const o = {};
  if (!x || typeof x !== "object") return o;
  for (const [k, [lo, hi]] of Object.entries(NUM)) {
    const v = x[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi) o[k] = k === "hours_awake" ? Math.round(v * 2) / 2 : Math.round(v);
  }
  for (const [k, ok] of Object.entries(ENUM)) if (ok.includes(x[k])) o[k] = x[k];
  return o;
}

export function prompt(inp) {
  return [
    { role: "system", content: [
      "You write a short end-of-session note for a student who used a study-break timer.",
      "Use ONLY the numbers in the JSON. Never invent, estimate, add up or convert numbers; you may repeat a number exactly as given.",
      "First 1 or 2 bullets on what went well, then 1 or 2 bullets with one concrete thing to try next time.",
      "Plain, kind, specific words, at most 25 words a bullet. No medical words, no diagnosis, no health claims, no judging.",
      "If a field is missing, don't mention it. Don't mention heart rate, HRV or anything not in the JSON. Don't say how they felt or why something happened unless the JSON says so.",
      'Answer as JSON: {"went_well": ["..."], "try_next": ["..."]}.',
    ].join(" ") },
    { role: "user", content: JSON.stringify(inp) },
  ];
}

// words a wellness tool must not use (CLAUDE.md rule 4)
export const MEDICAL = /\b(diagnos\w*|disorder\w*|insomnia|depress\w*|anxiety|anxious|adhd|symptom\w*|treat\w*|medic\w*|clinical\w*|patient\w*|disease\w*|illness\w*|prescri\w*|therap\w*|syndrome\w*|cure\w*|deficien\w*|sleep debt|deprivation|burnout|mental health|doctor\w*|condition\w*)\b/i;
// things the summary may only bring up when the matching input was sent
const NEEDS = [
  [/\b(sleep|slept|night|nap)\w*/i, (i) => i.sleep_min != null],
  [/\b(distract\w*|apps?)\b/i, (i) => i.distraction_min != null],
  [/\b(tired\w*|tiredness|fatigue\w*|exhaust\w*)\b/i, (i) => i.tired_start != null || i.tired_end != null || i.not_tired != null],
  [/\bfocus\w* (felt|was|got) (better|worse|the same)/i, (i) => i.focus_better != null || i.focus_same != null || i.focus_worse != null],
  [/\b(awake)\b/i, (i) => i.hours_awake != null],
  [/\b(heart|hrv|pulse|bpm)\b/i, () => false],
];
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twice: 2, once: 1 };

/** The numbers a summary may say: each input, plus minutes said as hours and the percent studied of planned. */
export function allowedNumbers(inp) {
  const ok = new Set();
  for (const v of Object.values(inp)) if (typeof v === "number") { ok.add(v); if (v >= 60) { ok.add(Math.round((v / 60) * 10) / 10); ok.add(Math.round((v / 60) * 2) / 2); ok.add(Math.floor(v / 60)); ok.add(v % 60); } }
  if (inp.planned_min > 0 && inp.studied_min != null) ok.add(Math.round((Math.min(inp.studied_min, inp.planned_min) / inp.planned_min) * 100));
  if (inp.tired_start != null || inp.tired_end != null) { ok.add(1); ok.add(5); } // "3 of 5", "1 to 5"
  return ok;
}

/** The validation step: every number matches the inputs, nothing medical, nothing outside the input. */
export function validate(out, inp) {
  if (!out || typeof out !== "object") return { ok: false, why: "shape" };
  const good = Array.isArray(out.went_well) ? out.went_well : [], next = Array.isArray(out.try_next) ? out.try_next : [];
  const all = [...good, ...next];
  if (!good.length || !next.length || all.length < 2 || all.length > 4) return { ok: false, why: "count" };
  if (all.some((b) => typeof b !== "string" || b.trim().length < 8 || b.length > 220)) return { ok: false, why: "length" };
  const ok = allowedNumbers(inp);
  for (const b of all) {
    if (MEDICAL.test(b)) return { ok: false, why: "medical" };
    for (const [re, has] of NEEDS) if (re.test(b) && !has(inp)) return { ok: false, why: "outside_input" };
    for (const m of b.matchAll(/\d+(?:\.\d+)?/g)) if (!ok.has(Number(m[0]))) return { ok: false, why: "number" };
    for (const m of b.toLowerCase().matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twice|once)\b/g)) if (!ok.has(WORDNUM[m[1]]) && !["one", "once"].includes(m[1])) return { ok: false, why: "number" };
    if (/https?:|www\./i.test(b)) return { ok: false, why: "link" };
  }
  return { ok: true, went_well: good.map((s) => s.trim()), try_next: next.map((s) => s.trim()) };
}
