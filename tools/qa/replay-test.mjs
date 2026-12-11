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

// the slider's ends and Next/Back marks (code review, 2026-12-11)
const odd = { ...e, endAt: t0 + 45.3 * MIN, brk: [{ at: 12.4, len: 5.2, from: "own" }], dis: [], cueLog: [], snaps: undefined, minutes: 40 };
ok("the slider's last position is the end, rounded up", R.end(odd) === 46 && R.at(odd, R.end(odd), V2).state === "ended" && R.at(odd, R.end(odd), V2).studied === 40);
ok("a mark shows its event: a break at 12.4 is on from minute 13", R.marks(odd).includes(13) && !R.marks(odd).includes(12) && R.at(odd, 13, V2).state === "break" && R.at(odd, 18, V2).state === "study");
ok("every mark shows the event it stops at", [e, odd].every((x) => R.marks(x).every((mk) => R.events(x).filter((v) => Math.ceil(v.m - 1e-9) === mk).every((v) => R.at(x, mk, V2).events.includes ? R.at(x, mk, V2).events.some((w) => w.text === v.text) : false))));
// older sessions: no snapshots, so no meter (not guessed); everything else still replays
const old = { ...e, snaps: undefined };
const o = R.at(old, 20, V2);
ok("a session from before snapshots has no meter", o.meter === null && o.due === null && o.studied === 20);
const pomo = { ...e, arm: "pomodoro", bf: undefined, snaps: undefined, cueLog: [{ at: 25, k: "pomo", r: "take" }] };
ok("a fixed-timer session has no meter", R.at(pomo, 30, V2).meter === null);
ok("a fixed-timer break is described as the timer's", R.at(pomo, 30, V2).events.some((x) => /^The fixed timer called a break: you took it$/.test(x.text)));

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


// damaged, old or odd saved sessions (seeded random): nothing throws, every number is a real number, nothing reads
// "undefined" or "NaN", study minutes never go down as the slider moves on
{
const B = win.HalftimeBreak;
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const weird = [undefined, null, NaN, Infinity, -Infinity, -5, 0, "12", "abc", {}, [], true];
const num = (lo, hi) => (rnd() < 0.08 ? pick(weird) : lo + rnd() * (hi - lo));
let fz = 0, runs = 0; const errs = new Map();
const bad = (why, e, m) => { fz++; const k = why; if (!errs.has(k)) errs.set(k, JSON.stringify({ m, e }).slice(0, 500)); };
function entry() {
  const t0 = Date.UTC(2026, 11, 1, 18), len = rnd() < 0.05 ? pick(weird) : rnd() * 300;
  const sp = rnd() < 0.1 ? pick([60, 600, undefined, 0, null]) : 1;
  const n = Math.floor(rnd() * 8), brk = [], dis = [], cue = [];
  for (let i = 0; i < n; i++) brk.push(rnd() < 0.05 ? pick(weird) : { at: num(-10, 320), len: num(-2, 60), from: pick(["suggest", "own", "away", "pause", "pomo", undefined, "x"]), ...(rnd() < 0.3 ? { plan: pick([10, 15, 20, "x"]) } : {}), ...(rnd() < 0.2 ? { over: num(0, 10) } : {}) });
  for (let i = 0; i < Math.floor(rnd() * 5); i++) dis.push(rnd() < 0.05 ? pick(weird) : { at: num(-5, 320), len: num(-1, 30), ...(rnd() < 0.8 ? { app: pick(["Discord", "<img src=x onerror=alert(1)>", "", 42, undefined]) } : {}) });
  for (let i = 0; i < Math.floor(rnd() * 6); i++) cue.push(rnd() < 0.05 ? pick(weird) : { at: num(0, 320), k: pick(["consider", "keep", "stop", "pomo", "eye", undefined]), r: pick(["take", "keep", "snooze", "wrong", "missed", "away", "seen", undefined, "zzz"]), ...(rnd() < 0.3 ? { d: pick(["busy", "not_tired", "manual", undefined]) } : {}) });
  const e = { id: "f" + runs, arm: pick(["halftime", "pomodoro", undefined]), startAt: rnd() < 0.05 ? pick(weird) : t0, endAt: rnd() < 0.1 ? pick(weird) : t0 + (typeof len === "number" ? len : 0) * 60000 / (typeof sp === "number" && sp > 0 ? sp : 1), speed: sp, minutes: rnd() < 0.1 ? pick(weird) : Math.round(rnd() * 200),
    brk: rnd() < 0.05 ? pick(weird) : brk, dis: rnd() < 0.05 ? pick(weird) : dis, cueLog: rnd() < 0.05 ? pick(weird) : cue };
  if (rnd() < 0.6) { e.bf = rnd() < 0.1 ? pick(weird) : { v: pick([V2.version, "break-v2", "break-v1", "break-v0", undefined]), T: num(0.2, 0.7) };
    const inp = V2.inputs({ nights: [], key: "2026-12-01", rating: pick([1, 3, 5, null]), nowMs: t0, todayActiveMin: rnd() * 200 });
    e.snaps = rnd() < 0.1 ? pick(weird) : Array.from({ length: Math.floor(rnd() * 4) }, (_, i) => rnd() < 0.05 ? pick(weird) : { m: num(0, 200), from: num(0, 100), t0: num(0, 30), T: num(0.2, 0.7), inp: rnd() < 0.05 ? pick(weird) : { S: inp.S, F: inp.F, H: inp.H, wakeMin: inp.wakeMin, nowMs: inp.nowMs, A0: inp.A0 } }); }
  return e;
}
const STATES = new Set(["study", "break", "away", "pause", "distract", "ended"]);
for (let k = 0; k < 1500; k++) {
  const e = entry(); runs++;
  let T; try { T = R.total(e); } catch (x) { bad("total throws: " + x.message, e); continue; }
  if (!Number.isFinite(T) || T < 0) bad("total not a finite >=0 number: " + T, e);
  try { const mk = R.marks(e); if (!Array.isArray(mk) || mk.some((x) => !Number.isFinite(x))) bad("marks has non-finite", e, mk); } catch (x) { bad("marks throws: " + x.message, e); }
  let prev = -1;
  for (const m of [pick(weird), -3, 0, 1, 17.4, 45, 90, 200, 400, T]) {
    let a; try { a = R.at(e, m, pick([V2, null, undefined, B, B.v1])); } catch (x) { bad("at throws: " + x.message, e, m); continue; }
    for (const f of ["m", "total", "studied", "breaks", "breakMin", "awayMin", "distractMin", "longest"]) if (!Number.isFinite(a[f]) || a[f] < 0) bad(`field ${f} bad: ${a[f]}`, e, m);
    if (!STATES.has(a.state)) bad("state bad: " + a.state, e, m);
    if (a.meter != null && !(Number.isFinite(a.meter) && a.meter >= 0 && a.meter <= 100)) bad("meter bad: " + a.meter, e, m);
    if (a.due != null && !(Number.isFinite(a.due) && a.due >= 0)) bad("due bad: " + a.due, e, m);
    if (!Array.isArray(a.events) || a.events.some((x) => typeof x.text !== "string" || !Number.isFinite(x.m))) bad("events bad", e, m);
    if (a.events.some((x) => /undefined|NaN|\[object/.test(x.text))) bad("event text shows undefined/NaN: " + a.events.find((x) => /undefined|NaN|\[object/.test(x.text)).text, e, m);
  }
  // studied never goes down as the minute moves on
  try { let p = 0; for (let m = 0; m <= Math.min(T, 400); m += 3) { const s = R.at(e, m, null).studied; if (s < p) { bad("studied goes down", e, m); break; } p = s; } } catch (x) {}
}
ok(`${runs} random and damaged sessions replay without an error or a NaN`, fz === 0, [...errs.keys()].slice(0, 3).join(" · "));
}
console.log(fails ? `${fails} failed` : "all replay checks passed");
process.exit(fails ? 1 : 0);
