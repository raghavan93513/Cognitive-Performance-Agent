#!/usr/bin/env node
// Checks for the evidence finder (site/assets/evidence.js): every finding traces back to a checked row and link on the
// evidence page, and "your history" says only what the numbers say.   node tools/qa/evidence-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const win = {}; vm.runInNewContext(read("../../site/assets/evidence.js"), { window: win });
const E = win.HalftimeEvidence, page = read("../../Wiki/Cognitive Perf Agent Wiki/12-research/break-v2-evidence.md");
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + extra}`); };

for (const [reason, f] of Object.entries(E.FINDINGS)) {
  ok(`${reason}: its link is on the evidence page`, page.includes(f.link), f.link);
  ok(`${reason}: its evidence rows exist`, f.e.split(/,\s*/).every((e) => page.includes(`| ${e} |`)), f.e);
  ok(`${reason}: short, with a source and strength`, f.text.length <= 160 && f.source.length > 5 && ["strong", "medium", "weak"].includes(f.strength));
}
ok("an unknown reason gives nothing (never made up)", E.finding("vibes") === null);
ok("every reason the card can name has a finding", ["sleep", "awake", "late", "tired", "day", "time", "hrv", "length"].every((r) => E.finding(r)));

const sess = (focus, day = Date.UTC(2026, 11, 3, 15)) => ({ startAt: day, bf: { fb: [{ focus }] } });
ok("history: nothing with fewer than 2 answers", E.history([sess("better")], "time") === null);
const h = E.history([sess("better"), sess("better"), sess("same")], "time");
ok("history: says the real counts", h && /2 of 3 times/.test(h.text) && /better/.test(h.text), h && h.text);
ok("history: test-speed sessions don't count", E.history([{ ...sess("better"), qa: true }, { ...sess("better"), qa: true }], "time") === null);
ok("history: skipped answers don't count", E.history([{ startAt: 1, bf: { fb: [{ focus: "better", skipped: true }, { focus: "better", skipped: true }] } }], "time") === null);
const w = E.history([sess("worse"), sess("worse"), sess("better")], "time");
ok("history: says so when breaks didn't help", w && /worse/.test(w.text) && /Looks wrong/.test(w.text), w && w.text);
const nights = [{ date: "2026-12-03", sleepMin: 300 }, { date: "2026-12-04", sleepMin: 300 }];
const hs = E.history([sess("better", Date.UTC(2026, 11, 3, 15)), sess("better", Date.UTC(2026, 11, 4, 15)), sess("worse", Date.UTC(2026, 11, 1, 15))], "sleep", nights);
ok("history: with a sleep reason, only days after a short night", hs && /2 of 2 times/.test(hs.text) && /under 6 hours/.test(hs.text), hs && hs.text);

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
