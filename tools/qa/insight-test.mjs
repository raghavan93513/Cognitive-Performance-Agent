#!/usr/bin/env node
// Checks for the end-of-session insights (C3): what may reach the language model (site/api/_insight.js cleanInputs),
// the validation step (validate), and the code-built summary (site/assets/insight.js), which must always pass the
// same validation. No network: the model itself isn't called.   node tools/qa/insight-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { cleanInputs, validate, prompt } from "../../site/api/_insight.js";
const win = {}; vm.runInNewContext(readFileSync(fileURLToPath(new URL("../../site/assets/insight.js", import.meta.url)), "utf8"), { window: win });
const T = win.HalftimeInsight.template;
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + extra}`); };

// only derived numbers get through
const raw = { planned_min: 60, studied_min: 52.4, breaks: 1, taken: 1, suggested: 1, sleep_min: 330, usual_sleep_min: 420, tired_start: 3,
  name: "Maya Okafor", email: "maya@example.com", plan: "Orgo problem set 7", apps: ["Discord"], ip: "1.2.3.4", person: "p_0123456789abcdef0123", finished: "mostly", hrv: 41 };
const c = cleanInputs(raw);
ok("keeps the numbers, rounded", c.studied_min === 52 && c.planned_min === 60 && c.sleep_min === 330);
ok("drops name, email, notes, app names, IP, id and HRV", !["name", "email", "plan", "apps", "ip", "person", "hrv"].some((k) => k in c), JSON.stringify(c));
ok("keeps fixed answers only", c.finished === "mostly" && cleanInputs({ finished: "I gave up" }).finished === undefined);
ok("out-of-range numbers are dropped", cleanInputs({ studied_min: -5, tired_start: 9 }).studied_min === undefined && cleanInputs({ tired_start: 9 }).tired_start === undefined);
const sent = JSON.stringify(prompt(c));
ok("the prompt has no name, email or notes", !/Maya|example\.com|Orgo/.test(sent));

// the validation step
ok("passes: right numbers, plain words", validate({ went_well: ["You studied 52 of your 60 planned minutes."], try_next: ["Take the suggested break when it comes up."] }, c).ok);
ok("fails: a number not in the inputs", validate({ went_well: ["You studied 55 minutes."], try_next: ["Take the break."] }, c).why === "number");
ok("fails: a number written as a word that isn't in the inputs", validate({ went_well: ["You took four breaks today, well done."], try_next: ["Take the suggested break."] }, c).why === "number");
ok("fails: medical words", validate({ went_well: ["You studied 52 minutes despite insomnia."], try_next: ["Rest well tonight."] }, c).why === "medical");
ok("fails: talking about something not sent (HRV)", validate({ went_well: ["Your HRV looked steady today."], try_next: ["Take the suggested break."] }, c).why === "outside_input");
ok("fails: sleep, when no sleep was sent", validate({ went_well: ["You slept well and studied 52 minutes."], try_next: ["Take the suggested break."] }, cleanInputs({ planned_min: 60, studied_min: 52 })).why === "outside_input");
ok("fails: nothing to try", validate({ went_well: ["You studied 52 minutes."], try_next: [] }, c).why === "count");
ok("fails: too many bullets", validate({ went_well: ["a fine bullet one", "a fine bullet two", "a fine bullet three"], try_next: ["fine bullet four", "fine bullet five"] }, c).why === "count");
ok("fails: a link", validate({ went_well: ["You studied 52 minutes, see www.example.com."], try_next: ["Take the suggested break."] }, c).why === "link");
ok("hours said from minutes are fine (330 min = 5.5 h)", validate({ went_well: ["You studied 52 minutes after 5.5 hours of sleep."], try_next: ["Take the suggested break."] }, c).ok);

// the code-built summary: good things first, always passes its own check, across many sessions (seeded)
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(rnd() * a.length)];
let all = true, bad = null;
for (let i = 0; i < 400; i++) {
  const planned = pick([30, 45, 60, 90, 120]);
  const x = cleanInputs({ planned_min: planned, studied_min: Math.round(planned * rnd() * 1.2), breaks: pick([0, 1, 2]), suggested: pick([0, 1]), taken: pick([0, 1]),
    busy: pick([0, 0, 1]), not_tired: pick([0, 1]), skipped: pick([0, 1]), ...(rnd() < 0.5 ? { distraction_min: pick([0, 3, 12]) } : {}),
    ...(rnd() < 0.7 ? { sleep_min: pick([240, 330, 420, 480]), usual_sleep_min: 420 } : {}), ...(rnd() < 0.5 ? { tired_start: pick([1, 3, 5]) } : {}),
    ...(rnd() < 0.3 ? { focus_better: 1, focus_same: 0, focus_worse: 0 } : {}), timing: "halftime" });
  const t = T(x), v = validate(t, x);
  if (!v.ok || !t.went_well.length || !t.try_next.length) { all = false; bad = { x, t, why: v.why }; break; }
}
ok("the code-built summary passes the same check for 400 sessions", all, JSON.stringify(bad));
const t1 = T(c);
ok("what went well comes first, then what to try", t1.went_well.length >= 1 && t1.try_next.length >= 1);
ok("a short night is named with its numbers", t1.try_next.some((b) => /5 h 30 min/.test(b) && /7 h/.test(b)), JSON.stringify(t1));

// The request body follows the model in OPENAI_MODEL (site/api/_openai.js): GPT-5 rejects temperature and max_tokens.
// L13 (Ethan's Mac test, 2026-12-07): the code-built summary says only what happened
const words = (o) => [...o.went_well, ...o.try_next].join(" ");
const fx = T({ planned_min: 120, studied_min: 95, breaks: 2, taken: 2, suggested: 2, timing: "fixed" });
ok("fixed timer: the breaks were the timer's, not Halftime's", /the timer suggested/.test(words(fx)) && !/Halftime suggested/.test(words(fx)), words(fx));
const one = T({ planned_min: 60, studied_min: 50, breaks: 1, taken: 0, suggested: 0 });
ok("a break they took: no claim they needed it", /took a break along the way/.test(words(one)) && !/needed/.test(words(one)), words(one));
const tiredTook = T({ planned_min: 60, studied_min: 55, breaks: 1, taken: 1, suggested: 1, tired_start: 5 });
ok("started tired but took the suggested break: no 'take it sooner'", !/started tired/.test(words(tiredTook)), words(tiredTook));
const tiredNone = T({ planned_min: 60, studied_min: 58, breaks: 0, taken: 0, suggested: 0, tired_start: 5 });
ok("started tired and took no break: one line says so", /started tired and didn't take a break/.test(words(tiredNone)), words(tiredNone));
const L13 = { planned_min: 120, studied_min: 95, breaks: 2, taken: 2, suggested: 2, timing: "fixed" };
ok("the new fixed-timer wording passes the same check as the AI's", validate(T(L13), cleanInputs(L13)).ok, JSON.stringify(validate(T(L13), cleanInputs(L13))));

const { chatBody } = await import("../../site/api/_openai.js");
const msgs = [{ role: "user", content: "x" }], was = process.env.OPENAI_MODEL;
delete process.env.OPENAI_MODEL;
const b0 = chatBody(msgs, { temperature: 0.3, maxTokens: 300 });
ok("default model keeps temperature and max_tokens", b0.model === "gpt-4o-mini" && b0.temperature === 0.3 && b0.max_tokens === 300 && !("max_completion_tokens" in b0));
process.env.OPENAI_MODEL = "gpt-5-nano";
const b5 = chatBody(msgs, { temperature: 0.3, maxTokens: 300 });
ok("gpt-5-nano: no temperature or max_tokens, minimal reasoning, room for output", b5.model === "gpt-5-nano" && !("temperature" in b5) && !("max_tokens" in b5) && b5.reasoning_effort === "minimal" && b5.max_completion_tokens > 300 && b5.response_format.type === "json_object");
if (was === undefined) delete process.env.OPENAI_MODEL; else process.env.OPENAI_MODEL = was;

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
