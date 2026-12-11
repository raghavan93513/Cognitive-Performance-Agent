#!/usr/bin/env node
// Checks for site/assets/compare.js: the input-extremes table on /how and in /admin → Evaluation (2026-12-10).
// Every number in that table must come from the real formula (break.js v2) and planner (plan.js), so these checks
// recompute a few by hand and check the directions the page claims.   node tools/qa/compare-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const win = {}; const ctx = vm.createContext({ window: win });
for (const f of ["break.js", "plan.js", "compare.js"]) vm.runInContext(readFileSync(fileURLToPath(new URL(`../../site/assets/${f}`, import.meta.url)), "utf8"), ctx);
const B = win.HalftimeBreak, C = win.HalftimeCompare;
let fails = 0;
const ok = (name, cond, info = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` ${info}`}`); };
const R = Object.fromEntries(C.table().map((r) => [r.id, r]));

ok("eight examples", Object.keys(R).length === 8, Object.keys(R).join(","));
ok("every example with a break also has a break length", Object.values(R).every((r) => r.first === null || r.len > 0));
ok("no break before minute 15 (the v2 floor)", Object.values(R).every((r) => r.first === null || r.first >= 15), JSON.stringify(Object.values(R).map((r) => r.first)));
ok("rested (8 h, 1/5): timer alone, minute 60", R.rested.first === 60, R.rested.first);
ok("nothing known: timer alone, minute 60", R.unknown.first === 60, R.unknown.first);
ok("6 h + tiredness 2 breaks before 8 h + tiredness 1", R.short.first < R.rested.first, `${R.short.first} vs ${R.rested.first}`);
ok("4 h 30 + very tired breaks before 6 h + 2", R.wrecked.first < R.short.first, `${R.wrecked.first} vs ${R.short.first}`);
ok("a streak of short nights breaks before one short night", R.streak.first < R.short.first, `${R.streak.first} vs ${R.short.first}`);
ok("long sleep doesn't bank time (no later than rested)", R.long.first <= R.rested.first, `${R.long.first}`);
ok("a long day breaks earlier than rested", R.longday.first < R.rested.first, `${R.longday.first}`);
ok("late at night breaks earlier than rested", R.late.first < R.rested.first, `${R.late.first}`);
ok("very short sleep gets a longer break, for sleep", R.wrecked.len > R.rested.len && R.wrecked.lenBy === "sleep", `${R.wrecked.len} ${R.wrecked.lenBy}`);

// the numbers are the formula's, not typed in: recompute one by hand
const x = C.SCENARIOS.find((s) => s.id === "short");
const inp = B.v2.inputs({ nights: C.nightsOf(x), key: C.KEY, rating: x.rating, nowMs: new Date(2026, 11, 10, 14, 0).getTime(), todayActiveMin: 0 });
ok("short example = v2.fireMin on the same inputs", Math.round(B.v2.fireMin(inp, B.T0)) === R.short.first, `${B.v2.fireMin(inp, B.T0)} vs ${R.short.first}`);

// the threshold moves the break the way the page says
const lo = C.custom({ lastSleep: 360, rating: 2, T: 0.30 }), mid = C.custom({ lastSleep: 360, rating: 2, T: 0.40 }), hi = C.custom({ lastSleep: 360, rating: 2, T: 0.55 });
ok("a higher threshold means a later break", lo.first < mid.first && mid.first < hi.first, `${lo.first} ${mid.first} ${hi.first}`);
ok("custom() with the short example's inputs gives the same minute", C.custom({ lastSleep: x.lastSleep, priorSleep: x.priorSleep, rating: x.rating, start: x.start, wake: x.wake, earlier: x.earlier || 0 }).first === R.short.first);
ok("more tiredness never makes the break later", [1, 2, 3, 4, 5].map((r) => C.custom({ lastSleep: 420, rating: r }).first).every((m, i, a) => i === 0 || m <= a[i - 1]));
ok("less sleep never makes the break later", [540, 480, 420, 360, 300, 240].map((s) => C.custom({ lastSleep: s, priorSleep: s, rating: 3 }).first).every((m, i, a) => i === 0 || m <= a[i - 1]));
ok("the planner's pick is in words for every example", Object.values(R).every((r) => typeof C.words(r) === "string" && C.words(r).length > 0));

console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);
