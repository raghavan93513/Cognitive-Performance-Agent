#!/usr/bin/env node
// Unit checks for site/assets/break.js (break-v0, v1 and v2): normalization, the worked example in
// 12-research/break-decision-formula.md, missing data, and how T adapts.   node tools/qa/break-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const win = {}; vm.runInNewContext(readFileSync(fileURLToPath(new URL("../../site/assets/break.js", import.meta.url)), "utf8"), { window: win });
const B = win.HalftimeBreak;
let fails = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`); };
const near = (name, got, want, tol = 0.01) => { const ok = Math.abs(got - want) <= tol; if (!ok) fails++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${got}, want ${want}`}`); };
const run = (n, endKey, f) => Array.from({ length: n }, (_, i) => ({ date: B.addDays(endKey, i - n + 1), ...f(i) }));

// weights and the starting point
near("weights add up to 1", B.W.D + B.W.S + B.W.F + B.W.H, 1, 1e-9);
eq("D's weight equals the highest T, so the timer alone can always trigger", B.W.D, B.TMAX);
near("timer only: break at 60 min", B.fireMin({}, B.T0), 60);
near("timer only at T = 0.25: 37.5 min", B.fireMin({}, 0.25), 37.5);
near("timer only at T = 0.60: 90 min", B.fireMin({}, 0.60), 90);

// normalization
eq("fatigue 1 → 0", B.fatigue(1).F, 0); eq("fatigue 3 → 0.5", B.fatigue(3).F, 0.5); eq("fatigue 5 → 1", B.fatigue(5).F, 1);
eq("no rating → null", B.fatigue(null).F, null);
near("D at 45 min is 0.5", B.D(45), 0.5); eq("D is capped at 1", B.D(200), 1);

// sleep: the usual is the median of the nights before the 3 being judged
const today = "2026-11-30";
const usual450 = run(10, B.addDays(today, -3), () => ({ sleepMin: 450 }));
const maya = [...usual450, { date: B.addDays(today, -2), sleepMin: 400 }, { date: B.addDays(today, -1), sleepMin: 380 }, { date: today, sleepMin: 390 }];
const s = B.sleep(maya, today);
eq("Maya: 3-night mean 390", s.avg, 390); eq("Maya: usual 450 (own)", [s.usual, s.ownUsual], [450, true]); eq("Maya: debt 60 → S 0.5", [s.debt, s.S], [60, 0.5]);
eq("a surplus counts as 0", B.sleep([...usual450, { date: today, sleepMin: 520 }], today).S, 0);
eq("debt over 2 h caps at 1", B.sleep([...usual450, { date: today, sleepMin: 300 }], today).S, 1);
const few = B.sleep([{ date: today, sleepMin: 360 }], today);
eq("under 5 earlier nights: 7 h stand-in, labelled", [few.usual, few.ownUsual, few.debt], [420, false, 60]);
eq("no nights in the window: S is missing", B.sleep(usual450, B.addDays(today, 5)).S, null);

// HRV: z of ln(RMSSD) against the same tracker's 28 nights, once there are 14
const base = run(20, B.addDays(today, -1), (i) => ({ hrv: i % 2 ? Math.round(Math.exp(4.1)) : Math.round(Math.exp(3.7)), src: "whoop4" }));
const hz = B.hrv([...base, { date: today, hrv: Math.round(Math.exp(3.7)), src: "whoop4" }], today);
eq("HRV within 1 SD of usual is your usual: H = 0 (a small dip is noise, not a reason)", hz.H, 0);
near("HRV about 2 SD below usual gives H ≈ 0.45", B.hrv([...base, { date: today, hrv: 33, src: "whoop4" }], today).H, 0.45, 0.03);
eq("HRV above usual counts as 0", B.hrv([...base, { date: today, hrv: Math.round(Math.exp(4.3)), src: "whoop4" }], today).H, 0);
eq("13 nights is still learning", B.hrv([...base.slice(-13), { date: today, hrv: 40, src: "whoop4" }], today).why, "learning");
eq("another tracker's nights don't count", B.hrv([...base, { date: today, hrv: 40, src: "typed" }], today).why, "learning");

// the worked example (S = F = H = 0.5, T = 0.40)
const mayaIn = { S: 0.5, F: 0.5, H: 0.5 };
near("fixed part 0.20", B.fixed(mayaIn), 0.20, 1e-9);
near("minute 20: B 0.333, continue", B.score(20, mayaIn), 0.333, 0.001);
near("minute 30: B reaches 0.40", B.score(30, mayaIn), 0.40, 1e-9);
near("Maya's break comes at 30 min", B.fireMin(mayaIn, 0.40), 30);
near("after a usual night, rated 3: 48.75 min", B.fireMin({ F: 0.5 }, 0.40), 48.75);
near("usual night, rated 4: 43 min", B.fireMin({ F: 0.75 }, 0.40), 43.125);
eq("120 min debt, rated 4, HRV 2 SD low: the 10-minute floor", B.fireMin({ S: 1, F: 0.75, H: 1 }, 0.40), 10);
eq("missing inputs add nothing", B.parts(30, { S: null, F: null, H: null }).map((p) => p.adds), [0.2, 0, 0, 0]);

// T adapts between sessions
eq("Not now: T + 0.02", B.adapt(0.40, { dismissed: true }), 0.42);
eq("break before the suggestion: T − 0.02", B.adapt(0.40, { selfEarly: true }), 0.38);
eq("both in one session cancel out", B.adapt(0.40, { dismissed: true, selfEarly: true }), 0.4);
eq("T never goes above 0.60", B.adapt(0.60, { dismissed: true }), 0.6);
eq("T never goes below 0.25", B.adapt(0.25, { selfEarly: true }), 0.25);
eq("no T yet starts from 0.40", B.adapt(null, {}), 0.4);

// ---------- break-v1: the Mac's active minutes linked to the wearable's sleep pressure
const V = B.v1;
const at = (h, m = 0) => new Date(2026, 10, 30, h, m).getTime(); // local time
const night = (wakeMin, extra = {}) => [{ date: "2026-11-30", sleepMin: 420, wakeMin, ...extra }];
near("v1 weights add up to 1", V.W.D + V.W.F + V.W.L + V.W.H, 1, 1e-9);
const rested = V.inputs({ nights: night(420), key: "2026-11-30", nowMs: at(14) });
near("v1 rested at 2 pm (7 h awake), first session: break at 60 min", V.fireMin(rested, 0.40), 60, 0.5);
eq("v1 hours awake at 2 pm after a 7 am wake", V.hoursAwake(420, at(14)), 7);
eq("v1 hours awake at 1 am is 18, still the same study day", V.hoursAwake(420, new Date(2026, 11, 1, 1, 0).getTime()), 18);
eq("v1 before waking after 5 am counts as 0", V.hoursAwake(420, at(6, 30)), 0);
const debt = { ...rested, S: 1 };
near("v1 two hours of sleep debt: break at ~40 min", V.fireMin(debt, 0.40), 40.2, 0.5);
const late = V.inputs({ nights: night(420), key: "2026-11-30", nowMs: new Date(2026, 11, 1, 1, 0).getTime() });
const lf = V.fireMin(late, 0.40);
eq("v1 at 1 am (18 h awake) the break comes earlier than 60 min", lf < 60 && lf > 30, true);
const longDay = V.inputs({ nights: night(420), key: "2026-11-30", nowMs: at(14), todayActiveMin: 240 });
near("v1 4 h already studied today: break at ~45 min", V.fireMin(longDay, 0.40), 44.6, 0.5);
const noWake = V.inputs({ nights: [{ date: "2026-11-30", sleepMin: 420 }], key: "2026-11-30", nowMs: at(23) });
eq("v1 no wake time: W left out, not guessed", V.at(0, noWake).W, null);
near("v1 a 5-minute break winds 60 min back to 40", V.afterBreak(60, 5), 40, 1e-9);
eq("v1 a 15-minute break is a full reset", V.afterBreak(60, 15), 0);
eq("v1 a 30-minute break is still just a full reset", V.afterBreak(60, 30), 0);
eq("v1 the floor: never before 10 min", V.fireMin({ ...debt, F: 1, H: 1 }, 0.25), 10);
const p = V.parts(30, { ...debt, F: 0.5, H: 0.5 });
near("v1 'See why' parts add up to the score", p.rows.reduce((a, r) => a + r.adds, 0), V.score(30, { ...debt, F: 0.5, H: 0.5 }), 0.003);

// ---------- break-v2 (2026-12-01, Raghavan's feedback; 04-agent-engine/alg-01-break-v2.md). v1 above is unchanged.
const W2 = B.v2, K = "2026-12-01";
const at2 = (h) => new Date(2026, 11, 1, h, 0).getTime();
const nightsOf = (recent, extra = () => ({})) => { const all = [...Array(14).fill(420), ...recent]; return all.map((m, i) => ({ date: B.addDays(K, i - all.length + 1), sleepMin: m, wakeMin: 420, ...extra(i, all.length) })); };
const in2 = (n, o = {}) => W2.inputs({ nights: n, key: K, nowMs: at2(o.h || 14), todayActiveMin: o.prior || 0, rating: o.rating == null ? null : o.rating, priorMin: o.typed || 0 });
const f2 = (n, o) => Math.round(W2.fireMin(in2(n, o), 0.40));
near("v2 weights add up to 1", W2.W.D + W2.W.P + W2.W.F + W2.W.L + W2.W.H, 1, 1e-9);
eq("v2 time alone can still trigger at the highest T", W2.W.D >= B.TMAX, true);
eq("v2 sleep outranks HRV, and tiredness", W2.W.P > W2.W.H && W2.W.P > W2.W.F, true);
eq("v2 rested: break at 60 min (same as v1)", f2(nightsOf([420, 420, 420])), 60);
eq("v2 no data: break at 60 min", f2([]), 60);
const two = f2(nightsOf([420, 420, 120])), five = f2(nightsOf([420, 420, 300]));
eq("v2 2 h of sleep and 5 h no longer look the same", two < five - 10, true);
eq("v2 2 h last night after normal nights: ~23 min", two, 23);
eq("v2 one terrible night counts in full (same as three)", two, f2(nightsOf([120, 120, 120])));
eq("v2 5 h last night: ~43 min", five, 43);
eq("v2 sleep shortfall: the larger of last night's and the 3-night mean's", W2.sleep(nightsOf([420, 420, 120]), K).from, "last");
near("v2 S = shortfall ÷ 300 min", W2.sleep(nightsOf([420, 420, 300]), K).S, 0.4, 1e-9);
eq("v2 S is capped at 1", W2.sleep(nightsOf([60, 60, 0]), K).S, 1);
eq("v2 tiredness 5 brings the break sooner than 1", f2(nightsOf([420, 420, 420]), { rating: 5 }) < f2(nightsOf([420, 420, 420]), { rating: 1 }), true);
eq("v2 4 h studied today brings it sooner than 0 h", f2(nightsOf([420, 420, 420]), { prior: 240 }) < f2(nightsOf([420, 420, 420])), true);
eq("v2 typed 'studied already' counts as studied today", f2(nightsOf([420, 420, 420]), { typed: 240 }), f2(nightsOf([420, 420, 420]), { prior: 240 }));
eq("v2 9 pm after 3 h ≤ 2 pm first session", f2(nightsOf([420, 420, 420]), { h: 21, prior: 180 }) <= f2(nightsOf([420, 420, 420])), true);
// HRV after 7 nights (v1 needed 14)
const hv = (n) => (i, len) => (i >= len - n - 1 ? { hrv: i === len - 1 ? 40 : i % 2 ? 62 : 58, src: "sim" } : {});
eq("v2 HRV counts after 7 baseline nights", in2(nightsOf([420, 420, 420], hv(7))).H > 0, true);
eq("v2 HRV still learning at 6", in2(nightsOf([420, 420, 420], hv(6))).hrv.why, "learning");
eq("v1 still needs 14 (unchanged)", B.hrv(nightsOf([420, 420, 420], hv(7)), K).why, "learning");
eq("v2 low HRV moves the break less than in v1", 60 - f2(nightsOf([420, 420, 420], hv(20))) < 60 - Math.round(V.fireMin(V.inputs({ nights: nightsOf([420, 420, 420], hv(20)), key: K, nowMs: at2(14) }), 0.40)), true);
// break length 10 / 15 / 20
eq("v2 rested: a 10-minute break", W2.breakLen(60, in2(nightsOf([420, 420, 420]))).min, 10);
eq("v2 5 h of sleep: 15 minutes, because of sleep", [W2.breakLen(43, in2(nightsOf([420, 420, 300]))).min, W2.breakLen(43, in2(nightsOf([420, 420, 300]))).by], [15, "sleep"]);
eq("v2 2 h of sleep: 20 minutes", W2.breakLen(23, in2(nightsOf([420, 420, 120]))).min, 20);
eq("v2 tired 5: 20 minutes, because tired", W2.breakLen(45, in2(nightsOf([420, 420, 420]), { rating: 5 })).by, "tired");
// Busy / Not tired
eq("v2 'Busy' doesn't move T", W2.countsAsTooEarly("busy"), false);
eq("v2 'Not tired yet' moves T", W2.countsAsTooEarly("not_tired"), true);
eq("v2 a skipped answer behaves as before (moves T)", W2.countsAsTooEarly("skip"), true);
eq("v2 Busy asks again in 10 minutes", W2.BUSY_MIN, 10);
const p2 = W2.parts(30, { ...in2(nightsOf([420, 420, 300]), { rating: 3 }) });
near("v2 'See why' parts add up to the score", p2.rows.reduce((a, r) => a + r.adds, 0), W2.score(30, in2(nightsOf([420, 420, 300]), { rating: 3 })), 0.003);
eq("v2 the floor: never before 10 min", W2.fireMin({ ...in2(nightsOf([0, 0, 0]), { rating: 5, prior: 600 }) }, 0.25), 10);
// time away from the Mac rests less than a break you take (option C, 2026-12-05)
eq("v2 away 5 min: the study clock isn't wound back", W2.afterBreak(40, 5, "away"), 40);
near("v2 away 10 min: a third off", W2.afterBreak(60, 10, "away"), 40, 1e-9);
eq("v2 away 20 min: a full reset", W2.afterBreak(60, 20, "away"), 0);
near("v2 a 5-minute break you take still winds 60 back to 40", W2.afterBreak(60, 5), 40, 1e-9);
eq("v2 a 15-minute break you take is still a full reset", W2.afterBreak(60, 15), 0);
eq("v1 away time is unchanged (5 min winds 60 back to 40)", Math.round(V.afterBreak(60, 5, "away")), 40);
eq("v1 numbers are unchanged (2 h last night: 44 min)", Math.round(V.fireMin(V.inputs({ nights: nightsOf([420, 420, 120]), key: K, nowMs: at2(14) }), 0.40)), 44);

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
