#!/usr/bin/env node
// Checks for site/assets/evaldata.js, behind /admin → Evaluation and EDA (2026-12-10): each person's threshold history
// (logged vs reconstructed vs test), the totals, the seeded SYNTHETIC group, and the SVG charts.
//   node tools/qa/evaldata-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const win = {}; const ctx = vm.createContext({ window: win });
for (const f of ["break.js", "plan.js", "compare.js", "evaldata.js"]) vm.runInContext(readFileSync(fileURLToPath(new URL(`../../site/assets/${f}`, import.meta.url)), "utf8"), ctx);
const B = win.HalftimeBreak, E = win.HalftimeEval;
let fails = 0;
const ok = (name, cond, info = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` ${info}`}`); };

// ---- threshold history
const rows = [
  { who: "p_a", started: "2026-12-03T15:00:00Z", t: 0.40, t_after: 0.42, timing: -0.5, place: "yes" },  // logged
  { who: "p_a", started: "2026-12-01T15:00:00Z", t: 0.40, t_after: 0.40 },                               // older, no answer
  { who: "p_a", started: "2026-12-05T15:00:00Z", t: 0.42, timing: 1 },                                   // no t_after: replayed
  { who: "p_a", started: "2026-12-06T15:00:00Z", t: null, not_now: true },                               // replayed from the last T
  { who: "p_a", started: "2026-12-07T15:00:00Z", t: 0.40, qa: true, timing: -1 },                        // a test: T stays
  { who: "v:b", started: "2026-12-04T15:00:00Z", timing: -1, place: "no" },
];
const P = E.people(rows), a = P.find((p) => p.who === "p_a"), b = P.find((p) => p.who === "v:b");
ok("one entry per person, most sessions first", P.length === 2 && P[0].who === "p_a");
ok("sessions in time order", a.points.map((p) => p.at).join() === ["2026-12-01T15:00:00Z", "2026-12-03T15:00:00Z", "2026-12-05T15:00:00Z", "2026-12-06T15:00:00Z", "2026-12-07T15:00:00Z"].join());
ok("logged with no answer: T stays", a.points[0].kind === "logged" && a.points[0].change === 0 && a.points[0].why === "no answer");
ok("nothing logged and no answer: T stays", E.people([{ who: "z", started: "2026-12-01T00:00:00Z" }])[0].points[0].kind === "none");
ok("logged numbers are used as logged", a.points[1].kind === "logged" && a.points[1].after === 0.42 && /too soon/.test(a.points[1].why));
ok("a timing answer without a logged T is replayed with adaptTiming", a.points[2].kind === "reconstructed" && a.points[2].after === B.adaptTiming(0.42, 1), JSON.stringify(a.points[2]));
ok("Not now without a logged T is replayed from the last T (+0.02)", a.points[3].kind === "reconstructed" && a.points[3].before === a.points[2].after && a.points[3].after === B.adapt(a.points[2].after, { dismissed: true }));
ok("a test session doesn't move T", a.points[4].kind === "test" && a.points[4].after === a.points[4].before);
ok("start and end and the change", a.start === 0.40 && a.end === a.points[4].after && a.delta === Math.round((a.end - a.start) * 100) / 100);
ok("marked as partly reconstructed", a.reconstructed === true);
ok("with nothing logged, a person starts at T0", b.start === B.T0 && b.points[0].after === B.adaptTiming(B.T0, -1));
ok("too soon → later break (T up)", b.points[0].change > 0);
ok("T stops at 0.60 however many “too soon” answers", E.people(Array.from({ length: 30 }, (_, i) => ({ who: "x", started: new Date(Date.UTC(2026, 11, 1) + i * 864e5).toISOString(), timing: -1 })))[0].end === B.TMAX);

const sm = E.summary(rows, P);
ok("summary leaves tests out", sm.sessions === 5);
ok("summary counts timing answers", sm.answered === 3 && sm.timing.soon === 2 && sm.timing.late === 1, JSON.stringify(sm.timing));
ok("summary counts places", sm.place.yes === 1 && sm.place.no === 1);
ok("summary counts moves", sm.moved.later === 3 && sm.moved.earlier === 1, JSON.stringify(sm.moved));

// ---- the synthetic group
const s1 = E.synthetic(), s2 = E.synthetic(), s3 = E.synthetic({ seed: 7 });
ok("synthetic: the same seed gives the same group", JSON.stringify(s1) === JSON.stringify(s2));
ok("synthetic: another seed gives another group", JSON.stringify(s1) !== JSON.stringify(s3));
ok("synthetic: every row is marked synthetic", s1.every((r) => r.synthetic === true) && s1.every((r) => /^Synthetic /.test(r.who)));
ok("synthetic: 6 people × 10 sessions", s1.length === 60 && new Set(s1.map((r) => r.who)).size === 6);
ok("synthetic: T stays in range", s1.every((r) => r.t >= B.TMIN && r.t_after <= B.TMAX));
ok("synthetic: each T after = the real rule applied to the answer", s1.every((r) => r.timing == null ? r.t_after === r.t : r.t_after === B.adaptTiming(r.t, r.timing)));
const SP = E.people(s1);
ok("synthetic: every made-up person ends no further from what they like than where they started",
  SP.every((p) => { const pref = s1.find((r) => r.who === p.who).pref; return Math.abs(E.minuteOf(p.end) - pref) <= Math.abs(60 - pref) + 2; }),
  SP.map((p) => `${p.who}: ${s1.find((r) => r.who === p.who).pref} → ${E.minuteOf(p.end)}`).join("; "));

// ---- charts
const d = E.svg.donut([{ label: "<b>x</b>", n: 2 }, { label: "zero", n: 0 }, { label: "y", n: 1 }]);
ok("donut: labels are escaped", !d.includes("<b>x</b>") && d.includes("&lt;b&gt;x&lt;/b&gt;"));
ok("donut: an empty slice is left out but colours keep their slot", (d.match(/class="mk s1"/g) || []).length === 1 && (d.match(/class="mk s3"/g) || []).length === 1 && !d.includes("zero"));
ok("donut: every slice has a hover tip", (d.match(/data-tip=/g) || []).length === 2);
ok("donut: nothing to show says so", /Nothing in this range/.test(E.svg.donut([{ label: "a", n: 0 }])));
const many = E.svg.donut("abcdefghij".split("").map((c, i) => ({ label: c, n: 10 - i })));
ok("donut: more than 6 categories fold into Other (never a 9th colour)", (many.match(/<path /g) || []).length === 6 && many.includes("Other"));
const c = E.svg.cols([{ label: "Mon", n: 3 }, { label: "Tue", n: 1 }]);
ok("columns: one tip per column, singular unit", (c.match(/data-tip=/g) || []).length === 2 && E.svg.cols([{ label: "a", n: 1 }], { unit: "sessions" }).includes("a: 1 session\""));
ok("columns: all zero says so", /Nothing in this range/.test(E.svg.cols([{ label: "a", n: 0 }])));
const l = E.svg.line([{ id: "a", pts: [{ x: 0, y: 0.4, tip: "start" }, { x: 1, y: 0.42, tip: "s1", hollow: true }] }], { refs: [{ y: 0.4 }] });
ok("line: a dot (and tip) per point, hollow for reconstructed", (l.match(/data-tip=/g) || []).length === 2 && l.includes("dot s1 hollow"));
ok("line: no history says so", /No threshold history/.test(E.svg.line([])));

console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);
