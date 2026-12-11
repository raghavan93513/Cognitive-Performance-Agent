#!/usr/bin/env node
// Checks for the study stats every signed-in tester sees (site/api/_stats.js, served as /api/community?op=stats): only totals leave, as numbers, and
// groups under 3 people stay hidden, whatever the database sends. No network, no accounts.   node tools/qa/stats-test.mjs
import handler, { clean, K } from "../../site/api/_stats.js";
import community from "../../site/api/community.js";
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + extra}`); };

// what the database might send, with things that must never get out mixed in
const leaky = {
  ok: true, signed_up: 7, visitors: 65, people: 5, sessions: 54, minutes: 2244, breaks_taken: 4,
  name: "Maya Patel", email: "maya@columbia.edu", visitor: "v_123", person: "p_abc", city: "New York",
  arms: [
    { arm: "halftime", people: 5, sessions: 45, median_min: 41, fin_yes: 5, checkins: 13, name: "Maya", visitor: "v_1", sessions_list: [{ name: "Maya" }] },
    { arm: "pomodoro", people: 2, sessions: 4, median_min: 25, fin_yes: 1, checkins: 1 },
    { arm: "maya@columbia.edu", people: 9, sessions: 9 },
  ],
  days: [["2026-12-09", 9, 518, "Maya"], ["<script>", 1, 1], ["2026-12-10", 7, 276]],
  devices: [["phone", 41], ["desktop", 24], ["tablet", 2], ["New York", 30], ["maya@columbia.edu", 10]],
  sus: { n: 2, avg: 90, answers: [1, 2, 3] },
  sessions_rows: [{ visitor: "v_1", name: "Maya", minutes: 40 }],
  since: "2026-11-06T05:19:21Z",
};
const c = clean(leaky), out = JSON.stringify(c);
ok("the smallest group shown is 3", K === 3 && c.k === 3);
ok("totals come through", c.people === 5 && c.sessions === 54 && c.minutes === 2244 && c.signed_up === 7 && c.breaks_taken === 4);
ok("no name, email, id or place gets out", !/Maya|maya|columbia|v_1|v_123|p_abc|New York|script/.test(out), out);
ok("only the known top-level fields", Object.keys(c).sort().join() === "arms,breaks_taken,days,devices,k,minutes,people,sessions,signed_up,since,sus,visitors", Object.keys(c).join());
ok("a group of 5 is shown", c.arms[0].arm === "halftime" && !c.arms[0].hidden && c.arms[0].median_min === 41);
ok("a group of 2 is hidden, numbers and all", c.arms[1].arm === "pomodoro" && c.arms[1].hidden === true && Object.keys(c.arms[1]).length === 2);
ok("an unknown arm is dropped", c.arms.length === 2);
ok("arm rows carry only numbers", Object.entries(c.arms[0]).every(([k, v]) => k === "arm" || typeof v === "number"));
ok("days keep date, sessions, minutes only", c.days.length === 2 && c.days.every((d) => d.length === 3 && typeof d[1] === "number"));
ok("devices under 3 people are dropped", !c.devices.some((d) => d[0] === "tablet"));
ok("only device kinds, never other text", c.devices.length === 2 && c.devices.every((d) => ["phone", "desktop"].includes(d[0])));
ok("ease-of-use score hidden under 3 answers", c.sus === null);
ok("since is a date only", c.since === "2026-11-06");
ok("an arm the database marks hidden stays hidden", clean({ arms: [{ arm: "halftime", hidden: true, people: 9, sessions: 9 }] }).arms[0].hidden === true);
ok("bad numbers become 0", clean({ people: "lots", sessions: -3, minutes: Infinity }).people === 0 && clean({ sessions: -3 }).sessions === 0);
ok("a missing database answer gives empty totals", (() => { const e = clean(null); return e.people === 0 && e.arms.length === 0 && e.days.length === 0 && e.sus === null; })());

// the endpoint: signed out gets nothing, and only GET
const call = (method, headers = {}) => new Promise((resolve) => {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(b) { resolve({ s: this.s, b, h: this.h }); } };
  handler({ method, headers, url: "/api/stats" }, res);
});
const r1 = await call("GET");
ok("signed out: no stats, just signedOut", r1.s === 200 && r1.b.signedOut === true && !r1.b.stats, JSON.stringify(r1.b));
ok("never cached by the browser", r1.h["Cache-Control"] === "no-store");
const r2 = await call("POST");
ok("only GET", r2.s === 405);
const r3 = await call("GET", { cookie: "ht_admin=" + "a".repeat(64) });
ok("an admin cookie alone doesn't count as signed in", r3.b.signedOut === true);

// served by the community function (Vercel's plan allows 12 functions): ?op=stats reaches the stats handler, signed out
// it answers signedOut (not community's 401), and a POST is still refused
const viaCommunity = (method) => new Promise((resolve) => {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(b) { resolve({ s: this.s, b }); } };
  community({ method, headers: {}, url: "/api/community?op=stats" }, res);
});
const c1 = await viaCommunity("GET"), c2 = await viaCommunity("POST");
ok("/api/community?op=stats is the stats endpoint", c1.s === 200 && c1.b.signedOut === true && c2.s === 405, JSON.stringify([c1, c2]));
console.log(fails ? `${fails} failed` : "all stats checks passed");
process.exit(fails ? 1 : 0);
