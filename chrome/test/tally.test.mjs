// node chrome/test/tally.test.mjs — the counting rules, with made-up timestamps (no browser).
import assert from "node:assert/strict";
import * as T from "../extension/tally.js";
import { SITES, CATEGORIES, catOf, originsFor } from "../extension/sites.js";
import { readFileSync } from "node:fs";

const M = 60000;
const C = (bucket, site) => ({ bucket, site }), OTHER = { bucket: "other" }, OUT = { bucket: "outside" }, AWAY = { bucket: "away" };
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("ok -", name); };

ok("host matching: exact, subdomains, not look-alikes", () => {
  const p = ["instagram.com", "x.com", "web.whatsapp.com"];
  assert.equal(T.matchPick("www.instagram.com", p), "instagram.com");
  assert.equal(T.matchPick("WWW.Instagram.com.", p), "instagram.com");
  assert.equal(T.matchPick("notinstagram.com", p), null);
  assert.equal(T.matchPick("instagram.com.evil.io", p), null);
  assert.equal(T.matchPick("box.com", p), null); // "x.com" must not match "box.com"
  assert.equal(T.matchPick("whatsapp.com", p), null); // only WhatsApp Web, not the marketing site
  assert.equal(T.matchPick("web.whatsapp.com", p), "web.whatsapp.com");
  assert.equal(T.matchPick(null, p), null);
});

ok("every site has exactly one known category, and the manifest grants match the list", () => {
  const ids = CATEGORIES.map((c) => c.id);
  assert.deepEqual(ids, T.CATS);
  for (const s of SITES) { assert.ok(ids.includes(s.cat), s.label); for (const d of s.domains) assert.equal(catOf(d), s.cat); }
  const man = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url)));
  assert.deepEqual([...man.optional_host_permissions].sort(), [...SITES.flatMap(originsFor), "*://*/*"].sort()); // + one-site-at-a-time "your own site"
  assert.equal(man.host_permissions, undefined); // nothing granted at install
  assert.deepEqual([...man.permissions].sort(), ["alarms", "idle", "nativeMessaging", "storage"]);
  assert.equal(man.incognito, "not_allowed");
  assert.equal(man.content_scripts, undefined);
  assert.equal(man.externally_connectable, undefined);
});

ok("every minute lands in exactly one bucket", () => {
  const s = T.start(0, "abc-12345", 120);
  T.observe(s, 0, OUT);                          // Halftime for Mac in front  0–5
  T.observe(s, 5 * M, C("social", "instagram.com"));  // 5–12
  T.observe(s, 12 * M, OTHER);                   // Docs  12–20
  T.observe(s, 20 * M, AWAY);                    // locked  20–25
  T.observe(s, 25 * M, C("video", "youtube.com"));    // 25–28
  T.observe(s, 26 * M, C("video", "youtube.com"));    // a repeat "still here" changes nothing
  T.observe(s, 28 * M, C("chat", "discord.com"));     // 28–30
  const { share, local } = T.finish(s, 30 * M);
  assert.deepEqual(share, { social: 7, video: 3, chat: 2, other: 8, outside: 5, away: 5, paused: 0 });
  assert.equal(Object.values(share).reduce((a, b) => a + b), 30);
  assert.deepEqual(local.sites, { "instagram.com": 7, "youtube.com": 3, "discord.com": 2 });
});

ok("what Halftime may get has no sites; the local result does", () => {
  const s = T.start(0, "abc-12345", 60); T.observe(s, 0, C("social", "instagram.com"));
  const { share, local } = T.finish(s, 4 * M);
  assert.deepEqual(Object.keys(share).sort(), ["away", "chat", "other", "outside", "paused", "social", "video"]);
  assert.doesNotMatch(JSON.stringify(share), /instagram/);
  assert.deepEqual(local.sites, { "instagram.com": 4 });
});

ok("snapshot: whole seconds per bucket, includes the open stretch, doesn't change the session", () => {
  const s = T.start(0, "abc-12345", 60); T.observe(s, 0, C("social", "reddit.com"));
  const snap = T.snapshot(s, 3 * M + 2500);
  assert.deepEqual(snap.share, { social: 182, video: 0, chat: 0, other: 0, outside: 0, away: 0, paused: 0 });
  assert.doesNotMatch(JSON.stringify(snap.share), /reddit/);
  assert.equal(s.ms.social, 0); assert.equal(s.since, 0);
});

ok("an unknown bucket is never counted", () => {
  const s = T.start(0, "abc-12345", 60); T.observe(s, 0, { bucket: "instagram.com" });
  assert.equal(s.cur, null);
  assert.deepEqual(T.finish(s, 5 * M).share, { social: 0, video: 0, chat: 0, other: 0, outside: 0, away: 0, paused: 0 });
});

ok("never counts past the session's end-by time", () => {
  const s = T.start(0, "abc-12345", 30);
  T.observe(s, 20 * M, C("video", "twitch.tv"));
  assert.equal(T.finish(s, 500 * M).share.video, 10);
});

ok("a dropped open stretch (browser restart) isn't counted", () => {
  const s = T.start(0, "abc-12345", 60); T.observe(s, 0, C("social", "tiktok.com")); T.forgetOpen(s);
  T.observe(s, 30 * M, OTHER);
  assert.deepEqual(T.finish(s, 31 * M).share, { social: 0, video: 0, chat: 0, other: 1, outside: 0, away: 0, paused: 0 });
});

ok("caps sessions at 6 h and ignores bad maxMin", () => {
  assert.equal(T.start(0, "abc-12345", 9999).endBy, 360 * M);
  assert.equal(T.start(0, "abc-12345", "x").endBy, 360 * M);
  assert.equal(T.start(0, "abc-12345", -5).endBy, 360 * M);
});

ok("a session holds no URL, title or page content", () => {
  const s = T.start(0, "abc-12345", 60); T.observe(s, 0, C("social", "instagram.com")); T.observe(s, M, OTHER);
  assert.deepEqual(Object.keys(s).sort(), ["cur", "endBy", "id", "idleAt", "ms", "prev", "recent", "since", "sites", "startAt", "switches"]);
  assert.doesNotMatch(JSON.stringify(s.recent), /http|title/); // the recent stretches hold bucket + picked domain only
  assert.deepEqual(s.cur, { bucket: "other" });
});

const I = (w) => ({ ...w, idle: true });
const Z = { social: 0, video: 0, chat: 0, other: 0, outside: 0, away: 0, paused: 0 };

ok("idle on Social: back-dated to the last input, then away (phone in hand, tab left open)", () => {
  const s = T.start(0, "abc-12345", 120);
  T.observe(s, 0, C("social", "instagram.com"));          // 0–3 real Social
  T.observe(s, 8 * M, I(C("social", "instagram.com")));   // idle reported at 8: input stopped at 3
  T.observe(s, 20 * M, C("social", "instagram.com"));     // back at 20
  const { share, local } = T.finish(s, 22 * M);
  assert.deepEqual(share, { ...Z, social: 5, away: 17, paused: 0 }); // 3 + 2 after returning; 3–20 away
  assert.deepEqual(local.sites, { "instagram.com": 5 });   // the idle time isn't put on the site either
});

ok("idle in another tab or app is away too (same 5-minute rule as Halftime for Mac)", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, OTHER); T.observe(s, 10 * M, I(OTHER));
  assert.deepEqual(T.finish(s, 12 * M).share, { ...Z, other: 5, away: 7, paused: 0 });
  const s2 = T.start(0, "abc-12345", 60);
  T.observe(s2, 0, OUT); T.observe(s2, 6 * M, I(OUT));
  assert.deepEqual(T.finish(s2, 6 * M).share, { ...Z, outside: 1, away: 5, paused: 0 });
});

ok("idle on Video keeps counting as Video (watching = not touching)", () => {
  const s = T.start(0, "abc-12345", 120);
  T.observe(s, 0, C("video", "youtube.com"));
  T.observe(s, 5 * M, I(C("video", "youtube.com")));      // input stopped at 0
  T.observe(s, 20 * M, I(C("video", "youtube.com")));     // still idle, the minute alarm
  T.observe(s, 25 * M, C("video", "youtube.com"));        // touches the mouse at 25
  assert.deepEqual(T.finish(s, 26 * M).share, { ...Z, video: 26 });
});

ok("…but only for 30 minutes after the last input; then it's away (video left playing to an empty room)", () => {
  const s = T.start(0, "abc-12345", 180);
  T.observe(s, 0, C("video", "netflix.com"));
  T.observe(s, 10 * M, I(C("video", "netflix.com")));     // input stopped at 5
  T.observe(s, 50 * M, I(C("video", "netflix.com")));     // alarm at 50: cap passed at 35
  T.observe(s, 60 * M, I(C("video", "netflix.com")));
  const { share, local } = T.finish(s, 70 * M);
  assert.deepEqual(share, { ...Z, video: 35, away: 35, paused: 0 });
  assert.equal(local.sites["netflix.com"], 35);
});

ok("the cap applies even with no check in between (worker asleep), and snapshot agrees with finish", () => {
  const s = T.start(0, "abc-12345", 180);
  T.observe(s, 0, C("video", "youtube.com"));
  T.observe(s, 5 * M, I(C("video", "youtube.com")));      // input stopped at 0
  assert.equal(T.snapshot(s, 90 * M).share.video, 30 * 60); // seconds: 0–30 only
  assert.deepEqual(T.finish(s, 90 * M).share, { ...Z, video: 30, away: 60, paused: 0 });
});

ok("idle switching from Video to Social mid-idle goes straight to away", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("video", "youtube.com"));
  T.observe(s, 5 * M, I(C("video", "youtube.com")));      // input stopped at 0, Video continues
  T.observe(s, 7 * M, I(C("social", "reddit.com")));      // autoplay moved to a Social tab? still idle → away
  assert.deepEqual(T.finish(s, 9 * M).share, { ...Z, video: 7, away: 2, paused: 0 });
});

ok("idle never back-dates before the session started", () => {
  const s = T.start(10 * M, "abc-12345", 60);
  T.observe(s, 10 * M, C("social", "x.com"));
  T.observe(s, 12 * M, I(C("social", "x.com")));          // would back-date to 7, before the start
  assert.deepEqual(T.finish(s, 14 * M).share, { ...Z, away: 4, paused: 0 });
});

ok("a locked screen is away whatever the idle state", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("video", "youtube.com")); T.observe(s, 2 * M, AWAY); T.observe(s, 12 * M, C("video", "youtube.com"));
  assert.deepEqual(T.finish(s, 13 * M).share, { ...Z, video: 3, away: 10, paused: 0 });
});

const P = { bucket: "paused" };

ok("switches: each move INTO a category counts once; staying or repeats don't", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, OTHER);
  T.observe(s, 1 * M, C("social", "instagram.com"));   // 1
  T.observe(s, 2 * M, C("social", "instagram.com"));   // repeat: no
  T.observe(s, 3 * M, C("social", "reddit.com"));      // another Social site, still Social: no
  T.observe(s, 4 * M, OTHER);
  T.observe(s, 5 * M, C("social", "x.com"));           // 2
  T.observe(s, 6 * M, C("video", "youtube.com"));      // video 1
  T.observe(s, 7 * M, C("chat", "discord.com"));       // chat 1
  T.observe(s, 8 * M, C("video", "youtube.com"));      // video 2
  const f = T.finish(s, 9 * M);
  assert.deepEqual(f.switches, { social: 2, video: 2, chat: 1 });
  assert.deepEqual(f.local.switches, f.switches);
  assert.doesNotMatch(JSON.stringify(f.switches), /instagram|youtube/);
});

ok("switches: starting a session on Social counts; coming back to it after away counts again", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("social", "tiktok.com"));          // 1
  T.observe(s, 2 * M, AWAY);
  T.observe(s, 9 * M, C("social", "tiktok.com"));      // 2: back at the laptop, on Social
  assert.deepEqual(T.finish(s, 10 * M).switches, { social: 2, video: 0, chat: 0 });
});

ok("switches: idle Video that stays Video isn't a new switch", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("video", "youtube.com"));
  T.observe(s, 6 * M, I(C("video", "youtube.com")));
  T.observe(s, 10 * M, C("video", "youtube.com"));
  assert.deepEqual(T.finish(s, 11 * M).switches, { social: 0, video: 1, chat: 0 });
});

ok("snapshot carries the switch counts and doesn't change them", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("chat", "discord.com"));
  const snap = T.snapshot(s, 2 * M);
  assert.deepEqual(snap.switches, { social: 0, video: 0, chat: 1 });
  assert.equal(s.switches.chat, 1);
});

ok("paused: its own bucket, never away even when idle, never a switch", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("social", "instagram.com"));       // 0–2 social
  T.observe(s, 2 * M, P);                              // 2–20 paused
  T.observe(s, 10 * M, I(P));                          // idle while paused: still paused, no back-dating
  T.observe(s, 20 * M, OTHER);                         // 20–22
  const f = T.finish(s, 22 * M);
  assert.deepEqual(f.share, { ...Z, social: 2, paused: 18, other: 2 });
  assert.deepEqual(f.switches, { social: 1, video: 0, chat: 0 });
});

ok("a session from the older extension (no switches, no paused) still finishes", () => {
  const s = T.start(0, "abc-12345", 60); delete s.switches; delete s.ms.paused; delete s.prev;
  T.observe(s, 0, C("social", "x.com"));
  const f = T.finish(s, 3 * M);
  assert.deepEqual(f.share, { ...Z, social: 3 });
  assert.deepEqual(f.switches, { social: 1, video: 0, chat: 0 });
});

ok("longest pick wins (web.whatsapp.com over whatsapp.com)", () => {
  assert.equal(T.matchPick("web.whatsapp.com", ["whatsapp.com", "web.whatsapp.com"]), "web.whatsapp.com");
  assert.equal(T.matchPick("www.whatsapp.com", ["whatsapp.com", "web.whatsapp.com"]), "whatsapp.com");
});

ok("your own site: only a bare hostname is kept; junk is refused", async () => {
  const { validDomain } = await import("../extension/sites.js");
  assert.equal(validDomain("Example.com"), "example.com");
  assert.equal(validDomain("https://www.example.com/some/page?q=1#x"), "example.com"); // the path never gets stored
  assert.equal(validDomain("  sub.example.co.uk "), "sub.example.co.uk");
  for (const bad of ["", "example", "192.168.0.1", "example.com:8080", "user:pw@example.com", "ftp://example.com", "exa mple.com", "-bad-.com", "javascript:alert(1)"]) assert.equal(validDomain(bad), null, bad);
});

ok("review fix: pausing and resuming on the same site isn't a new switch", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("social", "instagram.com"));
  T.observe(s, 2 * M, { bucket: "paused", quiet: true });
  T.observe(s, 5 * M, { ...C("social", "instagram.com"), quiet: true });
  T.observe(s, 6 * M, OTHER); T.observe(s, 7 * M, C("social", "instagram.com")); // a real move back does count
  assert.deepEqual(T.finish(s, 8 * M).switches, { social: 2, video: 0, chat: 0 });
});

ok("review fix: a quiet change (un-ticking 'for class') never counts as a switch", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, OTHER);
  T.observe(s, M, { ...C("video", "youtube.com"), quiet: true });
  assert.deepEqual(T.finish(s, 2 * M).switches, { social: 0, video: 0, chat: 0 });
});

ok("review fix: whole minutes always add up to the session's rounded length", () => {
  for (let seed = 1; seed <= 200; seed++) {
    let x = seed * 9301 % 233280; const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280;
    const s = T.start(0, "abc-12345", 360); let t = 0;
    const kinds = [C("social", "x.com"), C("video", "youtube.com"), C("chat", "discord.com"), OTHER, OUT, AWAY, { bucket: "paused" }];
    while (t < 120 * M) { T.observe(s, t, kinds[Math.floor(rnd() * kinds.length)]); t += Math.floor(rnd() * 3 * M) + 1000; }
    const f = T.finish(s, t);
    const sum = Object.values(f.share).reduce((a, b) => a + b, 0);
    assert.equal(sum, Math.round(Math.min(t, s.endBy) / M), "seed " + seed);
  }
});

ok("review fix: a shared suffix (github.io, co.uk…) can't be added as one site", async () => {
  const { validDomain } = await import("../extension/sites.js");
  for (const bad of ["github.io", "co.uk", "vercel.app", "com"]) assert.equal(validDomain(bad), null, bad);
  assert.equal(validDomain("someone.github.io"), "someone.github.io");
});

ok("BUG FIX: idle takes back time already booked by the minute checks (not just the open stretch)", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("social", "instagram.com"));       // last input at 0
  T.observe(s, 1 * M, C("social", "instagram.com"));   // the minute alarm
  T.observe(s, 2 * M, C("social", "instagram.com"));   // the app's peek
  T.observe(s, 3 * M, OTHER);                          // e.g. a notification focused another tab? (no input)
  T.observe(s, 4 * M, C("social", "instagram.com"));
  T.observe(s, 5 * M, I(C("social", "instagram.com"))); // idle noticed: input stopped at 0
  T.observe(s, 9 * M, C("social", "instagram.com"));   // back
  const f = T.finish(s, 10 * M);
  assert.deepEqual(f.share, { ...Z, social: 1, away: 9 }); // was social 5, other 1, away 4 before the fix
  assert.deepEqual(f.local.sites, { "instagram.com": 1 });
});

ok("BUG FIX: booked Video isn't taken back (it keeps counting while idle)", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("social", "reddit.com"));          // 0–2 social, input stops at 2
  T.observe(s, 2 * M, C("video", "youtube.com"));      // autoplay? (still counts as video)
  T.observe(s, 4 * M, C("video", "youtube.com"));
  T.observe(s, 7 * M, I(C("video", "youtube.com")));   // idle since 2
  assert.deepEqual(T.finish(s, 8 * M).share, { ...Z, social: 2, video: 6 });
});

ok("BUG FIX: the recent-stretch list stays small over a long session", () => {
  const s = T.start(0, "abc-12345", 360);
  for (let t = 0; t < 300 * M; t += M / 2) T.observe(s, t, t % M ? OTHER : C("chat", "discord.com"));
  assert.ok(s.recent.length <= 16, "recent " + s.recent.length);
});

ok("BUG FIX: a peek (snapshot) never changes the real session's recent stretches", () => {
  const s = T.start(0, "abc-12345", 60);
  T.observe(s, 0, C("social", "x.com")); T.observe(s, M, C("social", "x.com"));
  const before = JSON.stringify(s);
  T.snapshot(s, 3 * M); T.snapshot(s, 4 * M);
  assert.equal(JSON.stringify(s), before);
});

console.log(`${n} passed`);
