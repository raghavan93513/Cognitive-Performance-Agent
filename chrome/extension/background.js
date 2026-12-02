// Halftime for Chrome. Service worker.
// While a Halftime for Mac study session runs, it puts every moment in one bucket (see tally.js): Social, Video or Chat
// (the front tab is on a site the student picked), other tabs, outside Chrome, or away (screen locked).
// Chrome shows it a tab's address only on the picked sites; there it keeps just the hostname to find the category.
// It never reads page content or titles, runs nothing in pages, and makes no network requests.
//
// It talks only to Halftime for Mac, through Chrome's native messaging: Chrome starts the small relay inside
// Halftime.app (host name below), and the relay passes messages to and from the running app. See ../PROTOCOL.md.
// Halftime gets bucket totals and switch counts only: whole seconds while a session runs (peek), whole minutes at the end.
import * as T from "./tally.js";
import { catOf as builtInCat, validDomain } from "./sites.js";

const HOST = "study.halftime.chrome"; // must match the native host manifest's "name"
const V = 5; // 4: seven buckets (adds paused) + switch counts; 5: the relay adds `browser` (its launching browser) to hello
const IDLE_SEC = Math.max(15, Math.round(T.IDLE_MS / 1000)); // chrome.idle's minimum is 15 s
const GAP_MS = 3 * 60000; // real minutes, whatever the test build's UNIT_MS
const get = async (k) => (await chrome.storage.local.get(k))[k];

// One change at a time: Chrome fires tab and window events in bursts and every handler is async.
let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn).catch((e) => { console.warn("halftime", e); }));

// A picked domain's category: the student's own sites first (each with the category they chose), then the built-in list.
async function catOf(domain) {
  const own = ((await get("custom")) || []).find((c) => c.domain === domain);
  return own ? own.cat : builtInCat(domain);
}

// ---------- where is the student right now? { bucket, site?, idle? }
// s = the running session: paused (popup) wins over everything; sites marked "for class" this session count as other.
async function where(s) {
  if (s && s.pausedUntil && Date.now() < s.pausedUntil) return { bucket: "paused" };
  const state = await chrome.idle.queryState(IDLE_SEC);
  if (state === "locked") return { bucket: "away" }; // locked or asleep
  const idle = state === "idle"; // no input for 5 min: tally.js decides what that means (Video keeps counting a while)
  const b = await front(s);
  return idle ? { ...b, idle } : b;
}

async function front(s) {
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win || !win.focused) return { bucket: "outside" }; // another app is in front (private windows land here too)
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  let host = null;
  // tab.url is undefined unless the student granted this site: Chrome hides every other address from the extension
  try { const u = new URL(tab && tab.url); if (u.protocol === "https:" || u.protocol === "http:") host = u.hostname; } catch { /* not a picked site */ }
  const exempt = (s && s.exempt) || [];
  const site = T.matchPick(host, ((await get("picks")) || []).filter((d) => !exempt.includes(d)));
  const cat = site && (await catOf(site));
  return cat ? { bucket: cat, site } : { bucket: "other" };
}

async function close(s, now) {
  const { share, switches, local } = T.finish(s, now);
  await chrome.storage.local.set({ last: { id: s.id, ...local } });
  await chrome.storage.local.remove("session");
  return { min: share, switches };
}

async function refresh() {
  const s = await get("session");
  if (!s) return;
  const now = Date.now();
  if (now >= s.endBy) return void (await close(s, now)); // never ended: close at endBy, keep the result in case it's asked
  // The minute alarm (and the app's minute peek) wake this worker at least once a minute while Chrome runs. A longer
  // silence means the Mac slept or Chrome was closed: keep one minute of the open stretch, count the rest as away.
  if (s.cur && s.since != null && s.cur.bucket !== "away" && now - s.since > GAP_MS) T.observe(s, s.since + 60000, { bucket: "away", quiet: true });
  if (s.pausedUntil && now >= s.pausedUntil) { // a pause ran out: counting resumes from that moment
    const at = s.pausedUntil; s.pausedUntil = null;
    T.observe(s, at, { ...(await where(s)), quiet: true });
  }
  T.observe(s, now, await where(s));
  await chrome.storage.local.set({ session: s });
}

// ---------- requests from Halftime for Mac
const validId = (id) => typeof id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(id);
const ALLOWED_KEYS = { hello: ["type", "rid"], start: ["type", "rid", "id", "maxMin"], peek: ["type", "rid", "id"], end: ["type", "rid", "id"], discard: ["type", "rid", "id"] };
const pickShare = (o) => Object.fromEntries(T.BUCKETS.map((b) => [b, o[b] || 0])); // never the per-site minutes
const pickSwitches = (o) => Object.fromEntries(T.CATS.map((c) => [c, (o.switches && o.switches[c]) || 0]));
const ready = async () => ((await get("picks")) || []).length > 0;

export async function handle(msg) {
  const keys = msg && ALLOWED_KEYS[msg.type];
  if (!keys || Object.keys(msg).some((k) => !keys.includes(k))) return { ok: false };
  if (msg.type === "hello") return { ok: true, v: V, ready: await ready() };
  if (!validId(msg.id)) return { ok: false };
  if (msg.type === "start") {
    const cur = await get("session");
    if (cur && cur.id === msg.id) { await refresh(); return { ok: true, ready: await ready() }; } // a retried start keeps the count
    await chrome.storage.local.set({ session: T.start(Date.now(), msg.id, msg.maxMin) });
    await refresh();
    return { ok: true, ready: await ready() };
  }
  let s = await get("session");
  if (s && s.id === msg.id) {
    await refresh();
    s = await get("session"); // gone if refresh just closed it at endBy
    if (s && msg.type === "peek") { const snap = T.snapshot(s, Date.now()); return { ok: true, running: true, sec: snap.share, switches: snap.switches }; }
    if (msg.type === "discard") { await chrome.storage.local.remove("session"); return { ok: true }; }
    if (s) return { ok: true, ...(await close(s, Date.now())) };
  }
  const last = await get("last");
  if (last && last.id === msg.id) {
    if (msg.type === "discard") { await chrome.storage.local.remove("last"); return { ok: true }; }
    if (msg.type === "peek") return { ok: true, running: false };
    return { ok: true, min: pickShare(last), switches: pickSwitches(last) };
  }
  return { ok: false }; // this extension wasn't counting that session
}

self.halftimeHandle = handle; // lets the end-to-end test call the same check the native port uses

// ---------- the native port to Halftime for Mac
// The relay stays running while the port is open (waiting for the app if it isn't running yet), and an open native
// port keeps this service worker alive. If the relay is missing or exits, reconnect on the next event or alarm.
let port = null;
function connect() {
  if (port) return;
  try { port = chrome.runtime.connectNative(HOST); } catch { port = null; return; }
  port.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;
    const rid = typeof msg.rid === "string" && msg.rid.length <= 64 ? msg.rid : null;
    serial(async () => {
      let out;
      try { out = await handle(msg); } catch (e) { console.warn("halftime", e); out = { ok: false }; } // always answer the app
      try { port && port.postMessage({ type: "reply", rid, ...out }); } catch { /* port went away */ }
    });
  });
  port.onDisconnect.addListener(() => { void chrome.runtime.lastError; port = null; });
  serial(async () => { try { port && port.postMessage({ type: "hello", v: V, ready: await ready() }); } catch { /* gone */ } });
}

// The popup (this extension only): status (running counts, the last session, per-site minutes), pause / resume, and
// "for class this session" per picked site. None of this is sent to Halftime except as the bucket totals.
async function popupMessage(msg) {
  let s = await get("session");
  if (msg.type === "pause" || msg.type === "resume" || msg.type === "exempt") {
    if (!s) return { ok: false };
    await refresh();
    s = await get("session");
    if (!s) return { ok: false };
    if (msg.type === "pause") s.pausedUntil = Date.now() + T.PAUSE_MS;
    if (msg.type === "resume") s.pausedUntil = null;
    if (msg.type === "exempt") {
      const picks = (await get("picks")) || [];
      if (!picks.includes(msg.domain)) return { ok: false };
      const ex = new Set(s.exempt || []);
      if (msg.on) ex.add(msg.domain); else ex.delete(msg.domain);
      s.exempt = [...ex];
    }
    T.observe(s, Date.now(), { ...(await where(s)), quiet: true });
    await chrome.storage.local.set({ session: s });
  }
  if (msg.type !== "status" && msg.type !== "pause" && msg.type !== "resume" && msg.type !== "exempt") return { ok: false };
  await refresh();
  s = await get("session");
  return { ok: true, running: !!s, connected: !!port, now: T.snapshot(s, Date.now()), unitMs: T.UNIT_MS,
    pausedUntil: (s && s.pausedUntil) || null, exempt: (s && s.exempt) || [], last: (await get("last")) || null };
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.type !== "string") return;
  serial(async () => { try { reply(await popupMessage(msg)); } catch (e) { console.warn("halftime", e); reply({ ok: false }); } });
  return true;
});
self.halftimePopup = popupMessage; // for the end-to-end test

// Everything that can change where the student is. Listeners must be registered at the top level.
chrome.idle.setDetectionInterval(IDLE_SEC);
chrome.tabs.onActivated.addListener(() => { connect(); serial(refresh); });
chrome.tabs.onUpdated.addListener((_id, info) => { if (info.url || info.status) serial(refresh); });
chrome.tabs.onRemoved.addListener(() => serial(refresh));
chrome.windows.onFocusChanged.addListener(() => { connect(); serial(refresh); });
chrome.idle.onStateChanged.addListener(() => serial(refresh));
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !(ch.picks || ch.custom)) return;
  serial(refresh);
  serial(async () => { try { port && port.postMessage({ type: "hello", v: V, ready: await ready() }); } catch { /* gone */ } });
});
chrome.alarms.get("reconnect").then((a) => { if (!a) chrome.alarms.create("reconnect", { periodInMinutes: 1 }); }); // keep its schedule across worker restarts
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "reconnect") { connect(); serial(refresh); } });
chrome.runtime.onInstalled.addListener(() => connect());
// After a browser restart the open stretch can't be trusted: drop it rather than count the time Chrome was closed.
chrome.runtime.onStartup.addListener(() => {
  connect();
  serial(async () => { const s = await get("session"); if (s && s.cur) { T.forgetOpen(s); await chrome.storage.local.set({ session: s }); } });
});
connect();
