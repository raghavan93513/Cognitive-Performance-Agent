// Pure accounting for one Halftime study session: no browser APIs, so test/tally.test.mjs runs it in Node.
// Every moment of a session falls in exactly one bucket:
//   social / video / chat - the focused Chrome window's front tab is on a site the student picked, in that category
//   other   - a Chrome tab is in front but it isn't a picked site (Canvas, Docs, Gmail…; the extension never learns which)
//   outside - no Chrome window is in front: another app is (Halftime itself, Word, Zoom, Safari…; never learned)
//   away    - the screen is locked, or no keyboard/mouse input for 5 minutes (Video: see observe)
//   paused  - the student paused counting (popup); "not measured", never read as anything else
// It also counts switches: how many times the session moved INTO social, video or chat from any other bucket
// ("pulled away 9 times"). And it keeps minutes per picked domain; those stay on this computer for the student's own
// view in the popup. Halftime only ever gets the bucket totals and the switch counts.

export const UNIT_MS = 60000; // one reported "minute" (the test build sets 1000 so a test runs in seconds)
export const MAX_MIN = 360; // a session that is never ended stops counting after 6 h
export const IDLE_MS = 5 * UNIT_MS; // no input this long = away (Halftime for Mac uses the same 5 minutes)
export const VIDEO_IDLE_CAP_MS = 30 * UNIT_MS; // Video still counts this long after the last input
export const PAUSE_MS = 30 * UNIT_MS; // a pause from the popup lasts this long, then counting resumes by itself
export const CATS = ["social", "video", "chat"];
export const BUCKETS = [...CATS, "other", "outside", "away", "paused"];

// host = a tab's hostname; picks = the domains the student picked. Returns the picked domain it matches, or null.
// "www.instagram.com" matches "instagram.com"; "box.com" doesn't match "x.com". The longest match wins, so a pick of
// "web.whatsapp.com" beats a pick of "whatsapp.com".
export function matchPick(host, picks) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!h) return null;
  return picks.filter((d) => h === d || h.endsWith("." + d)).sort((a, b) => b.length - a.length)[0] || null;
}

const zero = (keys) => Object.fromEntries(keys.map((b) => [b, 0]));

export function start(now, id, maxMin) {
  const m = Math.min(Number(maxMin) > 0 ? Number(maxMin) : MAX_MIN, MAX_MIN);
  return { id, startAt: now, endBy: now + m * 60000, ms: zero(BUCKETS), switches: zero(CATS), sites: {},
    cur: null, since: null, idleAt: null, prev: null, recent: [] };
}

// where = { bucket, site?, idle? } (site only for a category bucket; idle = no keyboard or mouse input for IDLE_MS).
// Call whenever it may have changed; repeats are harmless. Counting stops at endBy whatever happens.
// where.quiet = this change came from the student's own controls (pause, "for class") or a repair, not a move: it never
// counts as a switch. Paused never becomes `prev`, so pausing and resuming on Instagram isn't a new switch either.
//
// Idle (same 5 minutes as Halftime for Mac's own away rule):
//   - Not watching video: the time since the last input counts as away, back-dated to when the input stopped, so a
//     Social tab left open while the student is on their phone or out of the room stops counting as Social.
//   - Video: watching means not touching anything, so Video keeps counting while idle, up to VIDEO_IDLE_CAP_MS after
//     the last input; after that it's away (a video left playing to an empty room).
//   - Paused stays paused whatever the idle state.
export function observe(s, now, where) {
  if (!s) return s;
  if (!s.switches) s.switches = zero(CATS); // a session started by an older version of the extension
  const idle = !!(where && where.idle);
  if (idle && s.idleAt == null) { // idle just noticed: input stopped IDLE_MS ago
    s.idleAt = Math.max(s.startAt, now - IDLE_MS);
    reclaim(s, s.idleAt); // stretches already booked since then (the minute alarm, the app's peeks) move to away
  }
  if (s.cur && s.since != null) {
    let cut = now; // the open stretch is real up to `cut`; anything after it was away
    if (s.idleAt != null && s.cur.bucket !== "away" && s.cur.bucket !== "paused") {
      cut = s.cur.bucket === "video" ? s.idleAt + VIDEO_IDLE_CAP_MS : s.idleAt;
      cut = Math.min(now, Math.max(s.since, cut));
    }
    add(s, s.cur, s.since, cut);
    add(s, { bucket: "away" }, cut, now);
    if (cut < now && cut < s.endBy) s.prev = "away";
  }
  if (!idle) s.idleAt = null;
  if (where && BUCKETS.includes(where.bucket) && now < s.endBy) {
    let bucket = where.bucket;
    if (idle && bucket !== "paused" && !(bucket === "video" && now < s.idleAt + VIDEO_IDLE_CAP_MS)) bucket = "away";
    if (CATS.includes(bucket) && s.prev !== bucket && !where.quiet) s.switches[bucket] += 1;
    if (bucket !== "paused") s.prev = bucket;
    s.cur = { bucket, ...(CATS.includes(bucket) && where.site ? { site: where.site } : {}) };
    s.since = now;
  } else { s.cur = null; s.since = null; }
  return s;
}

function add(s, cur, from, to) {
  const end = Math.min(to, s.endBy), d = Math.max(0, end - from);
  if (!d) return;
  s.ms[cur.bucket] = (s.ms[cur.bucket] || 0) + d;
  if (cur.site) s.sites[cur.site] = (s.sites[cur.site] || 0) + d;
  // keep the last IDLE_MS of booked stretches, so idle (noticed only after IDLE_MS) can take them back
  if (!s.recent) s.recent = [];
  s.recent.push([from, end, cur.bucket, cur.site || null]);
  s.recent = s.recent.filter((r) => r[1] > end - IDLE_MS - UNIT_MS);
}

// Move booked time after `at` to away. Video keeps its time (watching = not touching, up to the Video cap, which is
// longer than IDLE_MS); away and paused are already right. Switch counts are left as they were.
function reclaim(s, at) {
  for (const r of s.recent || []) {
    const [from, to, bucket, site] = r;
    if (to <= at || bucket === "away" || bucket === "paused" || bucket === "video") continue;
    const d = to - Math.max(from, at);
    s.ms[bucket] -= d; s.ms.away = (s.ms.away || 0) + d;
    if (site) s.sites[site] -= d;
    r[1] = Math.max(from, at); // what's left of this stretch is before `at`
  }
}

// Drop the open stretch without counting it (after a browser restart the gap can't be trusted).
export function forgetOpen(s) { if (s) { s.cur = null; s.since = null; } return s; }

const convert = (ms, conv) => Object.fromEntries(BUCKETS.map((b) => [b, conv(ms[b] || 0)]));
const toMin = (ms) => Math.round(ms / UNIT_MS);
// Whole minutes per bucket that add up to the session's rounded length (largest remainder), so the parts never
// disagree with the whole by more than rounding the whole.
function toMinutes(ms) {
  const exact = BUCKETS.map((b) => (ms[b] || 0) / UNIT_MS), out = exact.map(Math.floor);
  let left = Math.round(exact.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; out[i] += 1; left -= 1; }
  return Object.fromEntries(BUCKETS.map((b, i) => [b, out[i]]));
}
const toSec = (ms) => Math.floor(ms / (UNIT_MS / 60));
const switchesOf = (s) => ({ social: s.switches.social, video: s.switches.video, chat: s.switches.chat });

// Counted so far, including the open stretch, without changing the session.
// `share` = whole seconds per bucket and `switches` (what Halftime may peek at mid-session); `sites` = local only.
export function snapshot(s, now) {
  if (!s) return null;
  const c = observe({ ...s, ms: { ...s.ms }, switches: { ...s.switches }, sites: { ...s.sites }, recent: (s.recent || []).map((r) => [...r]) }, now, null);
  return { share: convert(c.ms, toSec), switches: switchesOf(c), ms: c.ms, sites: c.sites };
}

// Close the session. `share` (whole minutes per bucket) and `switches` are everything Halftime may get;
// `local` adds minutes per picked domain for the student's own view on this computer.
export function finish(s, now) {
  observe(s, now, null);
  const share = toMinutes(s.ms), switches = switchesOf(s);
  const sites = {};
  for (const [d, ms] of Object.entries(s.sites)) sites[d] = toMin(ms);
  return { share, switches, local: { ...share, switches, sites } };
}
