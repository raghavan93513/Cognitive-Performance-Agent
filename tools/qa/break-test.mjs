#!/usr/bin/env node
// Unit checks for site/assets/break.js (break-v0): normalization, the worked example in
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
near("HRV 1 SD-ish below usual gives H ≈ 0.49", hz.H, 0.49, 0.03);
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

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
