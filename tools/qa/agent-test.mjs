#!/usr/bin/env node
// Checks for the Plan Agent (2026-12-10): the plans code builds and scores (site/assets/plan.js), the agent's tool loop
// (site/api/_agent.js, with a scripted fake model), and its boundary guardrail (site/api/_guard.js guardPlan).
// No network.   node tools/qa/agent-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { cleanFacts, runAgent, TOOLS } from "../../site/api/_agent.js";
import { guardPlan, PLAN_MARGIN } from "../../site/api/_guard.js";
const src = (f) => readFileSync(fileURLToPath(new URL(`../../site/assets/${f}`, import.meta.url)), "utf8");
const w = {}; vm.runInNewContext(src("break.js") + src("plan.js"), { window: w });
const F = w.HalftimeBreak.v2, P = w.HalftimePlan;
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + extra}`); };

// ---------- plans, built and scored in code
const key = "2026-12-10", nights = Array.from({ length: 10 }, (_, i) => ({ date: w.HalftimeBreak.addDays(key, i - 10), sleepMin: 450, wakeMin: 450 }));
const at = (h, last = 450, rating = 2, today = 0) => { const now = new Date(2026, 11, 10, Math.floor(h), Math.round((h % 1) * 60)).getTime();
  return { now, inp: F.inputs({ nights: [...nights, { date: key, sleepMin: last, wakeMin: 450 }], key, rating, nowMs: now, todayActiveMin: today }) }; };
const plan = (h, o = {}) => { const a = at(h, o.last, o.rating, o.today); return P.plans({ F, inp: a.inp, T: 0.4, nowMs: a.now, freeMin: o.free ?? null, usualLen: 60, todayMin: o.today || 0, late: !!o.late }); };

const rested = plan(14), short = plan(15, { last: 330, rating: 4, today: 60 });
ok("2–4 plans, best first, ids A–D", rested.plans.length >= 2 && rested.plans.length <= 4 && rested.plans.every((p, i) => p.id === "ABCD"[i]) && rested.plans[0].score === 100);
ok("scores fall from best to worst", rested.plans.every((p, i, a) => !i || p.score <= a[i - 1].score));
ok("the same inputs give the same plans", JSON.stringify(plan(14)) === JSON.stringify(rested));
ok("rested afternoon: not the longest plan (minutes past your usual help less)", rested.best.length < 180, String(rested.best.length));
ok("after a short night, the best plan is no longer than a rested one", short.best.length <= rested.best.length, `${short.best.length} vs ${rested.best.length}`);
ok("after a short night, the first break comes sooner", short.best.first_break != null && (rested.best.first_break == null || short.best.first_break < rested.best.first_break));
const class50 = plan(14, { free: 50 });
ok("50 min free: every plan ends before the next thing, with 5 min to spare", class50.plans.every((p) => p.kind !== "now" || p.length + p.break_min <= 45));
ok("20 min free: start after it", plan(14, { free: 20 }).best.kind === "later");
const late = plan(23.5, { last: 360, rating: 4, today: 240, late: true });
ok("11:30 pm after a long day and a short night: stop for tonight", late.best.kind === "rest", JSON.stringify(late.best));
ok("a break never lands in the last 10 minutes", [rested, short, class50].every((r) => r.plans.every((p) => p.first_break == null || p.length - p.first_break > 10)));
ok("code reasons name the plan's own numbers", P.reason(rested.best, { plan_count: rested.plans.length }).join(" ").includes(String(rested.best.length)));

// ---------- the facts: only derived numbers survive
const facts = cleanFacts({
  sleep: { last_night_min: 330, usual_min: 450, under_usual_min: 120 }, today: { now: "15:00", studied_today_min: 60, hours_awake: 7.5, tired_rating: 4, name: "Maya" },
  calendar: { free_min: 50, source: "typed", title: "Orgo midterm" }, history: { usual_session_min: 60, sessions_14d: 9, breaks_suggested_14d: 8, breaks_taken_14d: 3 },
  plans: [...short.plans.map(({ tired_load, ...p }) => p)], email: "maya@example.com", notes: "Problem set 7",
});
const sent = JSON.stringify(facts);
ok("facts drop names, emails, notes and event titles", !/Maya|example|Orgo|Problem set/.test(sent), sent);
ok("facts keep the plans and numbers", facts.plans.length === short.plans.length && facts.sleep.last_night_min === 330 && facts.calendar.free_min === 50);
ok("a plan with a made-up kind or id is dropped", cleanFacts({ plans: [{ id: "A", kind: "skip school", length: 30, score: 100 }, { id: "Z", kind: "now", length: 30, score: 50 }] }).plans.length === 0);
ok("six tools, choose_plan last", TOOLS.length === 6 && TOOLS[5].function.name === "choose_plan");

// ---------- the agent loop, with a scripted model
const call = (id, name, args = {}) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const script = (...turns) => { let i = 0; const seen = []; const fn = async (messages) => { seen.push(messages.length); return turns[i++] || { content: "done" }; }; fn.seen = seen; return fn; };
const best = facts.plans[0], second = facts.plans[1];
let m = script({ tool_calls: [call("1", "get_sleep"), call("2", "get_plans")] }, { tool_calls: [call("3", "choose_plan", { plan_id: best.id, reasons: [`${best.length} min scores best of the plans.`] })] });
let r = await runAgent(facts, m);
ok("agent: looks things up, then chooses", r.ok && r.plan_id === best.id && r.called.join() === "get_sleep,get_plans", JSON.stringify(r));
ok("agent: tool results go back to the model", m.seen[1] === m.seen[0] + 3);
r = await runAgent(facts, script({ content: "I think plan A." }));
ok("agent: answering without choose_plan is a failure", !r.ok && r.why === "no_choice");
r = await runAgent(facts, script(...Array.from({ length: 8 }, (_, i) => ({ tool_calls: [call(String(i), "get_today")] }))));
ok("agent: stops after 6 turns", !r.ok && r.why === "turns");

// ---------- the guardrail
const fine = async () => ({ ok: true }), toxic = async () => ({ ok: false, why: "toxic" }), down = async () => ({ ok: false, why: "unchecked" });
const pick = (plan_id, reasons, called = ["get_sleep", "get_today", "get_plans"]) => ({ ok: true, plan_id, reasons, called });
const g = (p, mod = fine) => guardPlan(p, facts, { moderateImpl: mod });
ok("guard: a grounded pick passes", (await g(pick(best.id, [`${best.length} min scores ${best.score} of 100.`, "Last night was 330 min, so breaks come sooner."]))).ok);
ok("guard: a plan that doesn't exist", (await g(pick("D", ["Pick D, it is great."]))).why === "unknown_plan");
const low = facts.plans.find((p) => p.score < 100 - PLAN_MARGIN);
if (low) ok("guard: a plan more than 15 points below the best", (await g(pick(low.id, ["This one is fine too."]))).why === "below_margin");
ok("guard: choosing without looking at the plans", (await g(pick(best.id, ["This looks good."], ["get_sleep"]))).why === "no_plans_seen");
ok("guard: an invented number", (await g(pick(best.id, ["You'll focus 37% better with this plan."]))).why === "number");
{ const r = await g(pick(best.id, ["Halftime offered 8 breaks in the past fortnight."], ["get_plans"])), inPlans = JSON.stringify(facts.plans).match(/\b8\b/);
  ok("guard: a number from a tool it didn't call (get_history's 8)", inPlans ? true : r.why === "number", JSON.stringify(r)); }
ok("guard: talking about sleep without looking it up", (await g(pick(best.id, ["Your sleep was short, so go easy."], ["get_plans"]))).why === "outside_input");
ok("guard: talking about a class without free time looked up", (await g(pick(best.id, ["It ends before your class."], ["get_sleep", "get_plans"]))).why === "outside_input");
ok("guard: medical words", (await g(pick(best.id, ["Short sleep like this is a symptom of insomnia."]))).why === "medical");
ok("guard: heart rate is never a reason", (await g(pick(best.id, ["Your heart rate says go easy."]))).why === "outside_input");
ok("guard: a link", (await g(pick(best.id, ["See www.studytips.com for more."]))).why === "link");
ok("guard: too many reasons", (await g(pick(best.id, ["One reason here.", "Two reasons here.", "Three reasons here.", "Four reasons here."]))).why === "count");
ok("guard: toxic wording", (await g(pick(best.id, ["This plan is the best one."]), toxic)).why === "moderation");
ok("guard: moderation down means no AI pick (fails closed)", (await g(pick(best.id, ["This plan is the best one."]), down)).why === "unmoderated");
ok("guard: a second plan within the margin is allowed", second.score >= 100 - PLAN_MARGIN ? (await g(pick(second.id, [`${second.length} min is shorter.`]))).ok : true);

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
