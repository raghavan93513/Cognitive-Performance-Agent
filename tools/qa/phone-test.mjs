// The phone's read-only view and the relay (2026-12-08): how a person's own events become sessions (site/api/_mine.js),
// and the words a relayed notification may carry (site/api/push.js). Synthetic rows only.
//   node tools/qa/phone-test.mjs
import { sessionsFrom } from "../../site/api/_mine.js";
import { TEMPLATES, RELAY } from "../../site/api/push.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const T0 = Date.parse("2026-12-07T15:00:00Z"), iso = (min) => new Date(T0 + min * 60000).toISOString();
const ev = (event, min, extra, value = "") => ({ event, value, at: iso(min), extra });

const rows = [
  // a finished Halftime session with typed sleep, an extension, a suggested break answered, and a check-in
  ev("study_start", 0, { study: "a1", arm: "halftime", n: 3, planned: 60, sleep_h: 6.25, sleep_src: "self", bf_rating: 3, mac: true }, "halftime"),
  ev("study_extend", 50, { study: "a1", planned: 75 }, "15"),
  ev("study_feedback", 40, { study: "a1", focus: "better", after: 2 }, "better"),
  ev("study_end", 80, { study: "a1", arm: "halftime", minutes: 68, break_min: 12, planned: 75, breaks: 1, suggested: 1, taken: 1, ended: "user", distract_min: 4, bf_not_now: 1, bf_busy: 1, bf_not_tired: 0, bf_skip: 0 }, "halftime"),
  ev("study_checkin", 81, { study: "a1", place: "yes", timing: 0.2 }, "halftime"),
  // a fixed-timer session with sleep from a tracker (the number is never sent)
  ev("study_start", 300, { study: "b2", arm: "pomodoro", planned: 50, sleep_h: null, sleep_src: "wearable", work: 25, brk: 5 }, "pomodoro"),
  ev("study_end", 360, { study: "b2", arm: "pomodoro", minutes: 45, planned: 50, breaks: 2, suggested: 2, taken: 2, ended: "user" }, "pomodoro"),
  // discarded, still running, a skipped feedback, junk
  ev("study_start", 400, { study: "c3", arm: "halftime", planned: 30 }), ev("study_end", 401, { study: "c3", minutes: 1, ended: "discard" }),
  ev("study_start", 500, { study: "d4", arm: "halftime", planned: 30 }),
  ev("study_feedback", 41, { study: "a1", focus: "worse" }, "skip"),
  { event: "study_end", at: "not a date", extra: { study: "x" } }, { event: "study_start", at: iso(1), extra: null }, null,
];
const out = sessionsFrom(rows);
ok(out.length === 2, `two finished sessions (got ${out.length})`);
ok(out[0].id === "b2" && out[1].id === "a1", "newest first");
const a = out.find((s) => s.id === "a1"), b = out.find((s) => s.id === "b2");
ok(a.minutes === 68 && a.planned === 75 && a.extended === 15, "minutes, planned with Extend, and the extension");
ok(a.breaks === 1 && a.cues === 1 && a.offers === 1 && a.taken === 1, "breaks, suggested and taken");
ok(a.breakMin === 12, "the rounded break total, for the phone's Breaks line");
ok(a.sleepH === 6.25, "typed sleep comes along");
ok(a.distractMin === 4 && a.watch === true && Array.isArray(a.apps) && a.apps.length === 0, "distraction total only, never names");
ok(a.place === "yes" && a.timing === 0.2, "check-in answers");
ok(a.bf && a.bf.notNow === 1 && a.bf.answers.busy === 1 && a.bf.ratingStart === 3, "Not now answers and the tiredness tap");
ok(a.bf.fb.length === 1 && a.bf.fb[0].focus === "better" && a.bf.fb[0].rating === 2, "focus after the break, skips left out");
ok(a.plan === "" && a.remote === true && a.qa === false && a.brk === undefined, "no plan text, marked remote, no break detail");
ok(a.startAt === T0 && a.endAt === T0 + 80 * 60000, "start and end times");
ok(b.arm === "pomodoro" && b.sleepH == null && b.pomo[0] === 25 && b.pomo[1] === 5, "fixed timer, tracker sleep not sent");
ok(sessionsFrom(null).length === 0 && sessionsFrom([]).length === 0, "nothing in, nothing out");
// the numbers are clamped
const big = sessionsFrom([ev("study_start", 0, { study: "z", planned: 99999 }), ev("study_end", 10, { study: "z", minutes: 99999, breaks: -4, planned: 99999 })])[0];
ok(big.minutes === 720 && big.breaks === 0 && big.planned === 900, "clamped");
// at most 120 sessions
const many = []; for (let i = 0; i < 150; i++) many.push(ev("study_start", i * 100, { study: "s" + i, planned: 30 }), ev("study_end", i * 100 + 30, { study: "s" + i, minutes: 30 }));
ok(sessionsFrom(many).length === 120, "120 at most");

// relayed notifications: the same kinds, fixed words, no readings, and they say the reasons are on the Mac
ok(Object.keys(RELAY).sort().join() === Object.keys(TEMPLATES).sort().join(), "a relay template for every kind");
for (const [k, f] of Object.entries(RELAY)) {
  const t = f(42);
  ok(t.title && t.body && !/sleep|hrv|heart|\d+\s*h\b/i.test(t.title + t.body), `${k}: no readings in the words`);
  ok(/Mac/.test(t.body), `${k}: says it's from the Mac`);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
