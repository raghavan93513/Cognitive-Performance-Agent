#!/usr/bin/env node
// Checks for the past-session replay (site/assets/replay.js): minute by minute, the numbers match what the session
// saved, the meter uses the same formula as the live screen, and older sessions don't get a guessed meter.
//   node tools/qa/replay-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const win = {};
for (const f of ["break.js", "replay.js"]) vm.runInNewContext(readFileSync(fileURLToPath(new URL(`../../site/assets/${f}`, import.meta.url)), "utf8"), { window: win });
const B = win.HalftimeBreak, R = win.HalftimeReplay, V2 = B.v2;
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + extra}`); };
const MIN = 60000, t0 = Date.UTC(2026, 11, 9, 19, 0);

// a made-up 90-minute session: study 0–40, suggested 10-min break 40–50, study 50–90 with Discord 60–65,
// away from the Mac 70–78 (synthetic, for the test only)
const inp = V2.inputs({ nights: [], key: "2026-12-09", rating: 3, nowMs: t0, todayActiveMin: 0 });
const T = 0.4, fire0 = V2.fireMin(inp, T);
const inp2 = { ...inp, nowMs: t0 + 50 * MIN, A0: 40 };
const slim = (i) => ({ S: i.S, F: i.F, H: i.H, wakeMin: i.wakeMin, nowMs: i.nowMs, A0: i.A0 });
const e = {
  id: "x", arm: "halftime", startAt: t0, endAt: t0 + 90 * MIN, speed: 1, minutes: 67, planned: 90,
  brk: [{ at: 40, len: 10, from: "suggest", plan: 10, how: "time" }, { at: 70, len: 8, from: "away" }],
  dis: [{ at: 60, len: 5, app: "Discord" }],
  cueLog: [{ at: 40, k: "consider", r: "take" }],
  bf: { v: V2.version, T, rating: 3 },
  snaps: [{ m: 0, from: 0, t0: 0, T, inp: slim(inp) }, { m: 50, from: 40, t0: 0, T, inp: slim(inp2) }],
};

ok("total is the session's length", R.total(e) === 90);
const a0 = R.at(e, 0, V2);
ok("minute 0: studying, nothing yet", a0.state === "study" && a0.studied === 0 && a0.breaks === 0 && a0.events.length === 0);
const a20 = R.at(e, 20, V2);
ok("minute 20: 20 studied", a20.studied === 20 && a20.state === "study");
ok("minute 20: meter is the live formula", a20.meter === Math.min(100, Math.round((V2.score(20, inp) / T) * 100)), JSON.stringify(a20));
ok("minute 20: due counts down to the formula's break", a20.due === Math.max(0, Math.round(fire0 - 20)));
const a45 = R.at(e, 45, V2);
ok("minute 45: on the suggested break", a45.state === "break" && a45.breaks === 1 && a45.breakMin === 5);
ok("minute 45: studied stays at 40 during the break", a45.studied === 40);
ok("minute 45: meter holds during the break", a45.meter === Math.min(100, Math.round((V2.score(40, inp) / T) * 100)));
ok("minute 45: the suggestion and the break are in the events", a45.events.some((x) => /suggested a break: you took it/.test(x.text)) && a45.events.some((x) => /Break of 10 min, suggested by Halftime/.test(x.text)));
const a55 = R.at(e, 55, V2);
ok("minute 55: back, the meter starts again from the new snapshot", a55.state === "study" && a55.studied === 45 && a55.meter === Math.min(100, Math.round((V2.score(5, inp2) / T) * 100)), JSON.stringify(a55));
const a62 = R.at(e, 62, V2);
ok("minute 62: in Discord, which doesn't count as study", a62.state === "distract" && a62.app === "Discord" && a62.studied === 50 && a62.distractMin === 2);
const a74 = R.at(e, 74, V2);
ok("minute 74: away from the Mac, counted with the breaks as on the session page", a74.state === "away" && a74.breaks === 2 && a74.awayMin === 4 && a74.breakMin === 14);
const end = R.at(e, 90, V2);
ok("the end: studied matches the saved minutes", end.state === "ended" && end.studied === 67, JSON.stringify(end));
ok("the end: 18 min of breaks (8 of them away), 5 in distractions", end.breakMin === 18 && end.awayMin === 8 && end.distractMin === 5 && end.breaks === 2);
ok("longest stretch: 40 min before the break", end.longest === 40, String(end.longest));
ok("past the end is the end", R.at(e, 500, V2).m === 90 && R.at(e, -5, V2).m === 0);
ok("events come in order", end.events.every((x, i, l) => i === 0 || l[i - 1].m <= x.m));
ok("the scrubber snaps to the start, each event and the end", JSON.stringify(R.marks(e)) === JSON.stringify([0, 40, 50, 60, 70, 78, 90]), JSON.stringify(R.marks(e)));

// older sessions: no snapshots, so no meter (not guessed); everything else still replays
const old = { ...e, snaps: undefined };
const o = R.at(old, 20, V2);
ok("a session from before snapshots has no meter", o.meter === null && o.due === null && o.studied === 20);
const pomo = { ...e, arm: "pomodoro", bf: undefined, snaps: undefined, cueLog: [{ at: 25, k: "pomo", r: "take" }] };
ok("a fixed-timer session has no meter", R.at(pomo, 30, V2).meter === null);
ok("a fixed-timer suggestion is described as the timer's", R.at(pomo, 30, V2).events.some((x) => /fixed timer's break/.test(x.text)));

// a test-speed session (speed 60): minutes come from the saved detail, not the wall clock
const fast = { ...e, endAt: t0 + 1.5 * MIN, speed: 60 };
ok("a sped-up session keeps its session minutes", R.total(fast) === 90);
// overlapping distraction and away time is counted once
const ov = { ...e, brk: [{ at: 10, len: 10, from: "away" }], dis: [{ at: 15, len: 10, app: "YouTube" }], snaps: undefined };
ok("overlapping away and distraction time counted once", R.at(ov, 30, V2).studied === 15, String(R.at(ov, 30, V2).studied));
// rounding: the end always reads the saved minutes, and the count never goes past them
const off = { ...e, minutes: 66 };
ok("the end reads the saved minutes even when rounding differs", R.at(off, 90, V2).studied === 66 && R.at(off, 89, V2).studied <= 66);
// the replay never changes the entry
const before = JSON.stringify(e); for (let m = 0; m <= 90; m += 7) R.at(e, m, V2);
ok("replaying changes nothing in the saved session", JSON.stringify(e) === before);

console.log(fails ? `${fails} failed` : "all replay checks passed");
process.exit(fails ? 1 : 0);
