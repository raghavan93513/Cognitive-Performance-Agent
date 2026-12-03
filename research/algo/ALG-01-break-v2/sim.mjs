#!/usr/bin/env node
// ALG-01 break-v2: v1 vs v2 on fixed scenarios, plus a seeded synthetic fortnight. Synthetic data only; no network.
//   node research/algo/ALG-01-break-v2/sim.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const win = {}; vm.runInNewContext(readFileSync(fileURLToPath(new URL("../../../site/assets/break.js", import.meta.url)), "utf8"), { window: win });
const B = win.HalftimeBreak, V1 = B.v1, V2 = B.v2, T = 0.40, today = "2026-12-01";

// usual sleep 7 h, woke at 7:00; `recent` are the last nights, oldest first, ending last night
const nights = (recent, hrv, baseSleep = 420) => {
  const all = [...Array(14).fill(baseSleep), ...recent];
  return all.map((m, i) => ({ date: B.addDays(today, i - all.length + 1), sleepMin: m, wakeMin: 420, ...(hrv ? { hrv: hrv(i, all.length), src: "sim" } : {}) }));
};
const at = (h) => new Date(2026, 11, 1, h, 0).getTime();
const fire = (V, n, { h = 14, prior = 0, rating = null } = {}) => {
  const inp = V.inputs({ nights: n, key: today, rating, nowMs: at(h), todayActiveMin: prior });
  const m = V.fireMin(inp, T);
  return { m: isFinite(m) ? Math.round(m) : "—", len: V.breakLen ? V.breakLen(m, inp).min : 10 };
};
const hrvLow = (i, len) => (i === len - 1 ? 40 : i % 2 ? 62 : 58); // last night well below a steady ~60 ms
const hrvFlat = (i, len) => (i === len - 1 ? 60 : i % 2 ? 62 : 58); // last night at the usual

const scen = [
  ["Rested (7 h, usual 7 h)", nights([420, 420, 420])],
  ["5 h last night", nights([420, 420, 300])],
  ["5 h three nights running", nights([300, 300, 300])],
  ["Chronic 5.5 h sleeper (usual 5.5 h)", nights([330, 330, 330], null, 330)],
  ["2 h last night, normal before", nights([420, 420, 120])],
  ["2 h three nights running", nights([120, 120, 120])],
  ["No data (no tracker, nothing typed)", []],
  ["Rested, HRV normal", nights([420, 420, 420], hrvFlat)],
  ["Rested, HRV well below usual", nights([420, 420, 420], hrvLow)],
];
const cols = [["2 pm, first", {}], ["2 pm, tired 5", { rating: 5 }], ["2 pm, tired 1", { rating: 1 }], ["2 pm, 4 h studied", { prior: 240 }], ["9 pm, 3 h studied", { h: 21, prior: 180 }], ["9 pm, 3 h, tired 5", { h: 21, prior: 180, rating: 5 }]];
console.log("Minutes of active study until the first suggestion (v1 → v2), T = 0.40; v2's break length in brackets\n");
console.log("| Scenario | " + cols.map((c) => c[0]).join(" | ") + " |");
console.log("|---|" + cols.map(() => "---").join("|") + "|");
for (const [name, n] of scen) console.log(`| ${name} | ` + cols.map(([, o]) => { const a = fire(V1, n, o), b = fire(V2, n, o); return `${a.m} → ${b.m} (${b.len})`; }).join(" | ") + " |");

// seeded synthetic fortnight: 200 student-days of varied sleep, ratings and load
let seed = 20261201; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const norm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const rows = [];
for (let d = 0; d < 200; d++) {
  const recent = [0, 1, 2].map(() => Math.max(120, Math.min(540, Math.round(420 + 60 * norm() - (rnd() < 0.12 ? 180 : 0)))));
  const n = nights(recent), o = { h: 10 + Math.floor(rnd() * 13), prior: Math.floor(rnd() * 5) * 60, rating: rnd() < 0.5 ? 1 + Math.floor(rnd() * 5) : null };
  rows.push({ last: recent[2], v1: fire(V1, n, o).m, v2: fire(V2, n, o).m, len: fire(V2, n, o).len });
}
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const grp = (f) => rows.filter(f);
console.log("\nSeeded fortnight (seed 20261201, 200 synthetic student-days): median [10th–90th pct] minutes to first suggestion");
for (const [name, f] of [["last night ≥ 6 h", (r) => r.last >= 360], ["4–6 h", (r) => r.last >= 240 && r.last < 360], ["< 4 h", (r) => r.last < 240]]) {
  const g = grp(f); if (!g.length) continue;
  console.log(`  ${name.padEnd(17)} n=${String(g.length).padStart(3)}  v1 ${q(g.map((r) => r.v1), 0.5)} [${q(g.map((r) => r.v1), 0.1)}–${q(g.map((r) => r.v1), 0.9)}]  v2 ${q(g.map((r) => r.v2), 0.5)} [${q(g.map((r) => r.v2), 0.1)}–${q(g.map((r) => r.v2), 0.9)}]`);
}
const lens = [10, 15, 20].map((m) => `${m} min: ${rows.filter((r) => r.len === m).length}`);
console.log(`  v2 break lengths: ${lens.join(", ")}`);
