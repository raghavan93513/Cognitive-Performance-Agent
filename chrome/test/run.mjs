// End to end: the extension loaded unpacked in a throwaway Chrome for Testing profile, the real native relay
// (chrome/build/halftime-chrome-host), and a stand-in for Halftime for Mac (a Unix-socket server in this script).
// Only local synthetic pages; never the live site, never the student's own Chrome. Everything is deleted afterwards.
//
//   chrome/build.sh && node chrome/test/run.mjs [--headed]      (CHROME_BIN=… to pick the browser)
//
// Branded Google Chrome 137+ ignores --load-extension, so this uses Chrome for Testing (the copy puppeteer keeps in
// ~/.cache/puppeteer/chrome/). The test build is the real extension with: "1 minute" = 1 second, two synthetic sites
// (social.localhost → Social, video.localhost → Video) granted up front (a script can't click Chrome's "allow" prompt).
// work.localhost is a site that isn't picked.
import { createServer } from "node:http";
import { createServer as netServer } from "node:net";
import { spawn, execFile } from "node:child_process";
import { readFile, cp, writeFile, mkdtemp, rm, mkdir, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const HERE = dirname(fileURLToPath(import.meta.url));
const EXT_SRC = join(HERE, "../extension"), HOST_BIN = join(HERE, "../build/halftime-chrome-host");
const EXPECTED_ID = "hgenhjkhjkkoenmjmggocollkdbdlond";
const HEADED = process.argv.includes("--headed");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!existsSync(HOST_BIN)) throw new Error("Run chrome/build.sh first");

function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const base = join(process.env.HOME, ".cache/puppeteer/chrome");
  if (existsSync(base)) for (const v of readdirSync(base).sort().reverse()) for (const a of ["chrome-mac-arm64", "chrome-mac-x64"]) {
    const p = join(base, v, a, "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
    if (existsSync(p)) return p;
  }
  throw new Error("Set CHROME_BIN to a Chrome for Testing or Chromium binary");
}

// ---- local synthetic pages
const page = (t) => `<!doctype html><meta charset=utf-8><title>${t}</title><h1>${t}</h1><p>Synthetic test page.</p>`;
const web = createServer((req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(page(host === "social.localhost" ? "Picked Social site" : host === "video.localhost" ? "Picked Video site" : "A site that is not picked"));
});
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const PORT = web.address().port;

// ---- temp folder: test build of the extension, profile with the native host manifest, socket
const work = await mkdtemp(join(tmpdir(), "ht-e2e-"));
const EXT = join(work, "ext"), PROFILE = join(work, "profile"), SOCK = join(work, "c.sock");
await cp(EXT_SRC, EXT, { recursive: true });
const man = JSON.parse(await readFile(join(EXT, "manifest.json"), "utf8"));
man.optional_host_permissions.push("*://*.social.localhost/*", "*://*.video.localhost/*");
man.host_permissions = ["*://*.social.localhost/*", "*://*.video.localhost/*", "*://*.custom.localhost/*"]; // custom = "your own site"
await writeFile(join(EXT, "manifest.json"), JSON.stringify(man, null, 2));
await writeFile(join(EXT, "sites.js"), (await readFile(join(EXT, "sites.js"), "utf8")).replace("export const SITES = [",
  'export const SITES = [\n  { label: "Test social", cat: "social", domains: ["social.localhost"] },\n  { label: "Test video", cat: "video", domains: ["video.localhost"] },'));
await writeFile(join(EXT, "tally.js"), (await readFile(join(EXT, "tally.js"), "utf8")).replace("export const UNIT_MS = 60000;", "export const UNIT_MS = 1000;"));
// Chrome's idle state is the whole Mac's: with "5 min" shrunk to seconds, a person not touching this computer would make
// every check flaky. The test build answers "active" unless a check sets self.__fakeIdle (same call where() makes).
await writeFile(join(EXT, "background.js"), 'chrome.idle.queryState = async () => self.__fakeIdle || "active";\n' + (await readFile(join(EXT, "background.js"), "utf8"))
  // test-only trace of every observation (session storage, not the local storage the privacy checks read)
  .replace("  T.observe(s, now, await where(s));\n  await chrome.storage.local.set({ session: s });",
    "  const w__ = await where(s); T.observe(s, now, w__);\n  { const d = (await chrome.storage.session.get('dbg')).dbg || []; d.push([now % 100000, w__.bucket]); await chrome.storage.session.set({ dbg: d.slice(-60) }); }\n  await chrome.storage.local.set({ session: s });"));
// Chrome reads user-level native hosts from <user-data-dir>/NativeMessagingHosts; a wrapper points the relay at our socket
await mkdir(join(PROFILE, "NativeMessagingHosts"), { recursive: true });
const wrapper = join(work, "host.sh");
await writeFile(wrapper, `#!/bin/sh\nHALFTIME_CHROME_SOCK='${SOCK}' exec '${HOST_BIN}' "$@"\n`); await chmod(wrapper, 0o755);
await writeFile(join(PROFILE, "NativeMessagingHosts", "study.halftime.chrome.json"), JSON.stringify({
  name: "study.halftime.chrome", description: "Halftime for Mac (test)", path: wrapper, type: "stdio", allowed_origins: [`chrome-extension://${EXPECTED_ID}/`] }));

// ---- stand-in for Halftime for Mac
let conn = null, hellos = [], connects = 0, rid = 0; const waiting = new Map();
const appServer = netServer((c) => {
  conn = c; connects++; let buf = "";
  c.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.type === "hello") hellos.push(m); else if (m.type === "reply" && waiting.has(m.rid)) { waiting.get(m.rid)(m); waiting.delete(m.rid); }
  } });
  c.on("close", () => { if (conn === c) conn = null; });
});
await new Promise((r) => appServer.listen(SOCK, r));
const until = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (f()) return true; await sleep(50); } return false; };
async function ask(o) {
  assert.ok(await until(() => conn), "relay not connected to the app");
  const r = "q" + ++rid; const p = new Promise((res, rej) => { waiting.set(r, res); setTimeout(() => rej(new Error("no reply to " + o.type)), 5000); });
  conn.write(JSON.stringify({ ...o, rid: r }) + "\n");
  const { type: _t, rid: _r, ...rest } = await p; return rest;
}

// ---- Chrome + a minimal CDP client
const CDP_PORT = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(findChrome(), [...(HEADED ? [] : ["--headless=new"]), `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${PROFILE}`,
  `--load-extension=${EXT}`, `--disable-extensions-except=${EXT}`, "--no-first-run", "--no-default-browser-check", "--window-size=1200,800", "about:blank"], { stdio: "ignore" });
let ver;
for (let i = 0; i < 100 && !ver; i++) { await sleep(100); ver = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then((r) => r.json()).catch(() => null); }
const APP_PATH = findChrome().replace(/\.app\/.*$/, ".app"), APP_NAME = APP_PATH.split("/").pop().replace(/\.app$/, "");
const openApp = (...a) => new Promise((r) => spawn("open", a, { stdio: "ignore" }).on("exit", r));
if (HEADED && process.platform === "darwin") { await openApp("-a", APP_PATH); await sleep(800); } // the test browser must be the front app
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; pending.set(id, (m) => (m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const attach = async (targetId) => (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
const evalIn = async (sid, expr, gesture = false) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: gesture }, sid);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const waitReady = async (sid) => { for (let i = 0; i < 40; i++) { const r = await send("Runtime.evaluate", { expression: "document.readyState === 'complete' && !!document.body && document.body.innerText.length > 0", returnByValue: true }, sid).catch(() => null); if (r && r.result && r.result.value) return sleep(200); await sleep(100); } };
const open = async (url) => { const { targetId } = await send("Target.createTarget", { url }); const sid = await attach(targetId); await send("Runtime.enable", {}, sid); await waitReady(sid); return { targetId, sid }; };
const front = async (t) => { await send("Target.activateTarget", { targetId: t.targetId }); await send("Page.bringToFront", {}, t.sid); };
const swTarget = async () => { for (let i = 0; i < 80; i++) { const { targetInfos } = await send("Target.getTargets"); const t = targetInfos.find((x) => x.type === "service_worker" && x.url === `chrome-extension://${EXPECTED_ID}/background.js`); if (t) return t; await sleep(100); } throw new Error("no extension service worker"); };
// A worker that was just (re)started can briefly evaluate in a context without its globals: retry that case only.
const swEval = async (expr) => {
  for (let i = 0; ; i++) {
    const t = await swTarget(); const sid = await attach(t.targetId);
    try { return await evalIn(sid, expr); }
    catch (e) { if (i < 20 && /is not defined/.test(e.message)) { await sleep(150); continue; } throw e; }
    finally { await send("Target.detachFromTarget", { sessionId: sid }).catch(() => {}); }
  }
};

const results = []; const check = (name, fn) => Promise.resolve().then(fn).then(() => { results.push(["PASS", name]); console.log("PASS", name); }, (e) => { results.push(["FAIL", name, e.message]); console.log("FAIL", name, "-", e.message); });
const between = (v, lo, hi, label) => assert.ok(v >= lo && v <= hi, `${label} ${v} not in ${lo}–${hi}`);
const SEVEN = ["away", "chat", "other", "outside", "paused", "social", "video"];

try {
  await check(`loads unpacked with the fixed ID ${EXPECTED_ID}`, async () => assert.ok(await swTarget()));
  await check("no network code anywhere in the extension", async () => {
    for (const f of ["background.js", "tally.js", "options.js", "popup.js", "sites.js"]) assert.doesNotMatch(await readFile(join(EXT_SRC, f), "utf8"), /\bfetch\(|XMLHttpRequest|new WebSocket|sendBeacon|EventSource|importScripts/, f);
  });
  await check("install-time permissions: storage, idle, alarms, nativeMessaging; no tabs, history or all-sites", async () => {
    const p = await swEval("chrome.permissions.getAll()");
    assert.deepEqual(p.permissions.sort(), ["alarms", "idle", "nativeMessaging", "storage"]);
    assert.deepEqual(p.origins.sort(), ["*://*.custom.localhost/*", "*://*.social.localhost/*", "*://*.video.localhost/*"]); // test build only; the real build starts with none
  });
  await check("Chrome starts the relay and it reaches the app: hello names the launching browser, ready:false before any pick", async () => {
    assert.ok(await until(() => hellos.length > 0), "no hello");
    // v5: the relay names the browser that launched it, found from its real parent process (no override here)
    assert.deepEqual(hellos.at(-1), { type: "hello", v: 5, ready: false, browser: "com.google.chrome.for.testing" });
    assert.deepEqual(await ask({ type: "hello" }), { ok: true, v: 5, ready: false, browser: "com.google.chrome.for.testing" });
  });

  const opt = await open(`chrome-extension://${EXPECTED_ID}/options.html`);
  await check("picking sites on the options page (grouped by category) tells the app ready:true", async () => {
    const heads = await evalIn(opt.sid, "[...document.querySelectorAll('h2.cat')].map(h => h.textContent)");
    assert.deepEqual(heads, ["Social", "Video", "Chat"]);
    await evalIn(opt.sid, `document.querySelector('[data-label="Test social"]').click()`, true); await sleep(400);
    await evalIn(opt.sid, `document.querySelector('[data-label="Test video"]').click()`, true); await sleep(400);
    assert.deepEqual((await swEval("chrome.storage.local.get('picks').then(o => o.picks)")).sort(), ["social.localhost", "video.localhost"]);
    assert.ok(await until(() => hellos.at(-1).ready === true), "app never heard ready:true");
  });
  await send("Target.closeTarget", { targetId: opt.targetId });

  const social = await open(`http://social.localhost:${PORT}/`), video = await open(`http://video.localhost:${PORT}/`), workTab = await open(`http://work.localhost:${PORT}/`);
  await check("Chrome hides an unpicked tab's address and title from the extension; picked tabs show theirs", async () => {
    await front(workTab); await sleep(300);
    const w = await swEval("chrome.windows.getLastFocused().then(w => chrome.tabs.query({active: true, windowId: w.id})).then(([t]) => ({url: t.url, title: t.title}))");
    assert.equal(w.url, undefined); assert.equal(w.title, undefined);
    await front(social); await sleep(300);
    const s = await swEval("chrome.windows.getLastFocused().then(w => chrome.tabs.query({active: true, windowId: w.id})).then(([t]) => t.url)");
    assert.match(s, /social\.localhost/);
  });

  // A session (1 min = 1 s): Social 3 s, unpicked 2 s, Video 2 s (service worker killed half-way), Social 1 s
  // → about social 4, other 2, video 2
  const ID = "sess-" + Date.now();
  await front(workTab); await sleep(200);
  await check("start", async () => assert.deepEqual(await ask({ type: "start", id: ID, maxMin: 60 }), { ok: true, ready: true }));
  await front(social); await sleep(3000);
  await check("peek mid-session: running totals in whole seconds, the seven buckets and switch counts only", async () => {
    const r = await ask({ type: "peek", id: ID });
    assert.equal(r.running, true); assert.deepEqual(Object.keys(r.sec).sort(), SEVEN);
    assert.deepEqual(r.switches, { social: 1, video: 0, chat: 0 });
    assert.ok(r.sec.social > 0, "social " + r.sec.social);
  });
  await front(workTab); await sleep(2000);
  await front(video); await sleep(1000);
  const before = connects;
  const sw = await swTarget(); await send("Target.closeTarget", { targetId: sw.targetId }).catch(() => {}); // Chrome may stop the worker; simulate it
  await sleep(1000);
  await front(social); // a tab switch wakes the worker, which reconnects the relay
  await check("after the service worker is stopped, it comes back and the relay reconnects to the app", async () => {
    assert.ok(await until(() => connects > before && conn), "no reconnect");
  });
  await sleep(1000);
  let endR;
  await check("end returns whole minutes per bucket, nothing else: social ≈ 4, other ≈ 2, video ≈ 2", async () => {
    endR = await ask({ type: "end", id: ID });
    assert.equal(endR.ok, true); assert.deepEqual(Object.keys(endR).sort(), ["min", "ok", "switches"]); assert.deepEqual(Object.keys(endR.min).sort(), SEVEN);
    assert.deepEqual(endR.switches, { social: 2, video: 1, chat: 0 }); // Social, Video, back to Social
    between(endR.min.social, 3, 5, "social"); between(endR.min.other, 1, 3, "other"); between(endR.min.video, 1, 3, "video");
    assert.equal(endR.min.chat, 0); assert.equal(endR.min.away, 0);
    if (!HEADED) assert.equal(endR.min.outside, 0);
    console.log("   end:", JSON.stringify(endR.min));
  });
  await check("asking again gives the same totals; another id gets nothing", async () => {
    assert.deepEqual(await ask({ type: "end", id: ID }), endR);
    assert.deepEqual(await ask({ type: "end", id: "not-this-session-1" }), { ok: false });
  });
  await check("requests with extra keys are refused by the extension too", async () => {
    // the relay drops these before they reach Chrome; this calls the extension's own check directly
    assert.deepEqual(await swEval(`halftimeHandle({ type: "end", id: "${ID}", url: "https://x" })`), { ok: false });
    assert.deepEqual(await swEval(`halftimeHandle({ type: "peek", id: "${ID}", site: "instagram.com" })`), { ok: false });
    assert.equal((await swEval(`halftimeHandle({ type: "end", id: "${ID}" })`)).ok, true); // the same request without the extra key works
  });
  await check("stored on this Mac: picks + last {id, seven totals, switches, minutes per picked site}; no URLs, titles or unpicked hosts", async () => {
    const all = await swEval("chrome.storage.local.get(null)");
    console.log("   stored:", JSON.stringify(all));
    assert.deepEqual(Object.keys(all).sort(), ["last", "picks"]);
    assert.deepEqual(Object.keys(all.last).sort(), [...SEVEN, "id", "sites", "switches"].sort());
    assert.doesNotMatch(JSON.stringify(all), /http|Picked|work\.localhost|title/);
  });

  await check("discard keeps nothing of that session (the previous session's result stays)", async () => {
    const id2 = "sess-d-" + Date.now();
    await ask({ type: "start", id: id2 }); await sleep(800);
    assert.deepEqual(await ask({ type: "discard", id: id2 }), { ok: true });
    const all = await swEval("chrome.storage.local.get(null)");
    assert.deepEqual(Object.keys(all).sort(), ["last", "picks"]);
    assert.equal(all.last.id, ID); // the earlier session, not the discarded one
    assert.deepEqual(await ask({ type: "end", id: id2 }), { ok: false }); // nothing kept for the discarded id
    assert.deepEqual(await ask({ type: "discard", id: ID }), { ok: true }); // discarding the earlier one removes it too
    assert.deepEqual(Object.keys(await swEval("chrome.storage.local.get(null)")), ["picks"]);
  });

  await check("idle in the real extension: Social back-dated to away; Video keeps counting (Chrome made to report idle)", async () => {
    // test build: 1 min = 1 s, so "5 min idle" = 5 s. Chrome's idle state can't be faked from outside, so this swaps
    // the worker's chrome.idle.queryState for one that answers "idle" — the same call where() makes.
    const idS = "sess-i-" + Date.now();
    await front(social); await ask({ type: "start", id: idS }); await sleep(7000);   // 7 s on Social, "input" until now
    await swEval(`(self.__fakeIdle = "idle", true)`);
    const a = (await ask({ type: "peek", id: idS })).sec;                              // idle noticed: last 5 s → away
    await front(video); await sleep(3000);                                             // still idle, now on Video
    const b = (await ask({ type: "peek", id: idS })).sec;
    await swEval(`(self.__fakeIdle = null, true)`);
    const r = (await ask({ type: "end", id: idS })).min;
    console.log("   idle peek 1 (test seconds×60):", JSON.stringify(a), "| peek 2:", JSON.stringify(b), "| end:", JSON.stringify(r));
    between(a.social, 60, 420, "social before idle (time before the last 5 test-min; depends on how fast the harness runs)"); between(a.away, 240, 360, "back-dated away (≈5 test-min)");
    assert.ok(b.video >= 120, "video kept counting while idle: " + b.video);
    between(r.social, 1, 7, "social"); between(r.away, 4, 6, "away"); between(r.video, 2, 4, "video");
  });

  await check("popup shows this session's categories, per-site minutes as only-you, and the link state", async () => {
    const id3 = "sess-p-" + Date.now();
    await ask({ type: "start", id: id3 }); await front(video); await sleep(2200);
    const pop = await open(`chrome-extension://${EXPECTED_ID}/popup.html`); await sleep(500);
    const txt = await evalIn(pop.sid, "document.body.innerText");
    console.log("   popup:", txt.replace(/\n+/g, " | "));
    assert.match(txt, /This session so far/); assert.match(txt, /Social/); assert.match(txt, /Video/); assert.match(txt, /Chat/);
    assert.match(txt, /Test video\s+\d+ min/); assert.match(txt, /Only you see the per-site minutes/); assert.match(txt, /Linked to Halftime for Mac/);
    await send("Target.closeTarget", { targetId: pop.targetId });
    await ask({ type: "discard", id: id3 });
  });

  // ---------- step 2 features
  await check("Pause: its own 'paused' bucket, wins over idle, Resume counts again; Halftime sees only the total", async () => {
    const idP = "sess-pz-" + Date.now();
    await front(social); await ask({ type: "start", id: idP }); await sleep(1500);   // ~1.5 Social
    let st = await swEval(`halftimePopup({ type: "pause" })`);
    assert.ok(st.pausedUntil > Date.now(), "pausedUntil");
    await sleep(1000);
    await swEval(`(self.__fakeIdle = "idle", true)`); // idle while paused
    await sleep(1500);
    await swEval(`(self.__fakeIdle = null, true)`);
    const pk = await ask({ type: "peek", id: idP });
    st = await swEval(`halftimePopup({ type: "resume" })`);
    assert.equal(st.pausedUntil, null);
    await sleep(1500);                                                                // ~1.5 Social again
    const r = await ask({ type: "end", id: idP });
    console.log("   pause peek:", JSON.stringify(pk.sec), "| end:", JSON.stringify(r.min), JSON.stringify(r.switches));
    between(r.min.paused, 2, 3, "paused"); between(r.min.social, 2, 4, "social"); assert.equal(r.min.away, 0);
    assert.ok(pk.sec.paused >= 120, "peek shows paused while paused");
    assert.deepEqual(r.switches, { social: 1, video: 0, chat: 0 }); // pausing and resuming on the same site isn't a new switch
  });

  await check("For class this session (popup): a ticked site counts as other tabs, only until the session ends", async () => {
    const idC = "sess-fc-" + Date.now();
    await front(workTab); await ask({ type: "start", id: idC });
    const pop = await open(`chrome-extension://${EXPECTED_ID}/popup.html`); await sleep(400);
    assert.match(await evalIn(pop.sid, "document.body.innerText"), /For class this session/);
    await evalIn(pop.sid, `document.querySelector('input[data-label="Test video"]').click()`, true); await sleep(400);
    assert.equal(await evalIn(pop.sid, `document.querySelector('input[data-label="Test video"]').checked`), true);
    await send("Target.closeTarget", { targetId: pop.targetId });
    await front(video); await sleep(2000);                                            // for class: other, not Video
    await front(social); await sleep(1000);                                           // Social still counts
    const r = await ask({ type: "end", id: idC });
    console.log("   for-class end:", JSON.stringify(r.min), JSON.stringify(r.switches));
    assert.equal(r.min.video, 0); assert.equal(r.switches.video, 0); between(r.min.other, 2, 3, "other"); between(r.min.social, 1, 2, "social");
    // the next session starts clean: Video counts again
    const idN = "sess-fn-" + Date.now();
    await ask({ type: "start", id: idN }); await front(video); await sleep(1500);
    const r2 = await ask({ type: "end", id: idN });
    assert.ok(r2.min.video >= 1, "video counts again next session: " + JSON.stringify(r2.min));
  });

  await check("Pause button in the popup shows 'Paused until …' and flips to Resume", async () => {
    const idB = "sess-pb-" + Date.now();
    await ask({ type: "start", id: idB });
    const pop = await open(`chrome-extension://${EXPECTED_ID}/popup.html`); await sleep(400);
    await evalIn(pop.sid, `document.getElementById('pause').click()`, true); await sleep(400);
    const txt = await evalIn(pop.sid, "document.body.innerText");
    assert.match(txt, /Paused until .*not measured/); assert.match(txt, /Resume counting/);
    await evalIn(pop.sid, `document.getElementById('pause').click()`, true); await sleep(300);
    assert.match(await evalIn(pop.sid, "document.body.innerText"), /Pause 30 min/);
    await send("Target.closeTarget", { targetId: pop.targetId });
    await ask({ type: "discard", id: idB });
  });

  await check("Add your own site: typed on the options page with a category, counted in that category; junk refused", async () => {
    const o = await open(`chrome-extension://${EXPECTED_ID}/options.html`);
    const typeIn = async (v, cat) => { await evalIn(o.sid, `document.getElementById('ownSite').value = ${JSON.stringify(v)}; document.getElementById('ownCat').value = ${JSON.stringify(cat)}; document.querySelector('#own button').click()`, true); await sleep(500); return evalIn(o.sid, "document.getElementById('msg').textContent"); };
    assert.match(await typeIn("not a site", "chat"), /doesn't look like a website/);
    assert.match(await typeIn("youtube.com", "chat"), /already in the list/);
    assert.match(await typeIn("https://www.custom.localhost/some/path", "chat"), /custom\.localhost added as Chat/);
    const stored = await swEval("chrome.storage.local.get(['picks','custom'])");
    assert.deepEqual(stored.custom, [{ domain: "custom.localhost", cat: "chat" }]); // no path, no scheme
    assert.ok(stored.picks.includes("custom.localhost"));
    assert.match(await evalIn(o.sid, "document.getElementById('sites').innerText"), /custom\.localhost ×/);
    await send("Target.closeTarget", { targetId: o.targetId });
    const custom = await open(`http://custom.localhost:${PORT}/`);
    const idO = "sess-own-" + Date.now();
    await ask({ type: "start", id: idO }); await front(custom); await sleep(2000);
    const r = await ask({ type: "end", id: idO });
    console.log("   own-site end:", JSON.stringify(r.min), JSON.stringify(r.switches));
    between(r.min.chat, 1, 3, "chat"); assert.equal(r.switches.chat, 1);
    assert.doesNotMatch(JSON.stringify(r), /custom/);
    await send("Target.closeTarget", { targetId: custom.targetId });
  });

  // headed on a Mac only: another app in front must count as "outside Chrome", matching macOS's own record of the front app
  if (HEADED && process.platform === "darwin") {
    const frontApp = () => new Promise((r) => execFile("lsappinfo", ["front"], (_e, o) => execFile("lsappinfo", ["info", "-only", "name", String(o).trim()], (_e2, o2) => r((String(o2 || "").match(/"([^"]*)"/) || [])[1] || ""))));
    const samples = []; let on = true;
    (async () => { while (on) { samples.push([Date.now(), await frontApp()]); await sleep(150); } })();
    await openApp("-a", APP_PATH); await sleep(800);
    const idF = "sess-fo-" + Date.now();
    await front(social); await ask({ type: "start", id: idF }); await sleep(2000);
    await openApp("-a", "Finder"); await sleep(3000);
    const seen = await swEval("chrome.windows.getLastFocused().then(w => w.focused)");
    await openApp("-a", APP_PATH); await sleep(600); await front(social); await sleep(2000);
    const r = await ask({ type: "end", id: idF }); on = false;
    const trace = await swEval("chrome.storage.session.get('dbg').then(o => o.dbg)");
    console.log("   trace (ms mod 100 s, bucket):", JSON.stringify(trace.slice(-12)));
    console.log("   macOS samples:", JSON.stringify(samples.slice(-70).filter((x, i, a) => i === 0 || x[1] !== a[i - 1][1]).map((x) => [x[0] % 100000, x[1]])));
    let outMs = 0; const s0 = samples.findIndex((x) => x[0] >= Date.now() - 9000);
    for (let i = Math.max(1, s0); i < samples.length; i++) if (samples[i - 1][1] !== APP_NAME) outMs += samples[i][0] - samples[i - 1][0];
    await check(`another app in front counts as outside Chrome, matching macOS (Finder in front → focused: ${seen}; got ${JSON.stringify(r.min)}; macOS: not the test browser for ${(outMs / 1000).toFixed(1)} s; apps seen ${[...new Set(samples.map((x) => x[1]))].join(", ")})`, () => {
      assert.equal(seen, false);
      assert.ok(Math.abs(r.min.outside - outMs / 1000) <= 1.5, "outside vs macOS");
      between(r.min.social, 3, 5, "social");
    });
  }

  await check("review fixes: a retried start keeps the count; discarding one session keeps the previous session's result", async () => {
    const idR = "sess-rs-" + Date.now();
    await front(social); await ask({ type: "start", id: idR }); await sleep(2000);
    assert.deepEqual(await ask({ type: "start", id: idR }), { ok: true, ready: true }); // the app retried after a timeout
    await sleep(1000);
    const r = await ask({ type: "end", id: idR });
    between(r.min.social, 2, 4, "social kept across the retried start");
    const idD = "sess-rd-" + Date.now();
    await ask({ type: "start", id: idD }); await sleep(500); await ask({ type: "discard", id: idD });
    assert.deepEqual(await ask({ type: "end", id: idR }), r); // the earlier session's result is still there
  });

  await check("review fix: a long silence (the Mac asleep) counts as away, not as the site that was in front", async () => {
    const idZ = "sess-zz-" + Date.now();
    await front(social); await ask({ type: "start", id: idZ }); await sleep(1500);
    // pretend the last observation was 10 real minutes ago and nothing woke the worker since (lid closed)
    await swEval(`chrome.storage.local.get("session").then(({ session: s }) => { s.since -= 600000; s.startAt -= 600000; return chrome.storage.local.set({ session: s }); })`);
    const r = await ask({ type: "end", id: idZ });
    console.log("   after a 10-min silence:", JSON.stringify(r.min));
    assert.ok(r.min.away >= 500, "away " + r.min.away); assert.ok(r.min.social <= 62, "social " + r.min.social); // ≤ 1 real min + the real 1.5 s
  });

  await check("Forget my picks and counts clears storage", async () => {
    const o2 = await open(`chrome-extension://${EXPECTED_ID}/options.html`);
    await evalIn(o2.sid, "document.getElementById('forget').click()", true); await sleep(500);
    assert.deepEqual(await swEval("chrome.storage.local.get(null)"), {});
  });
} finally {
  ws.close(); chrome.kill(); web.close(); appServer.close();
  await sleep(500); await rm(work, { recursive: true, force: true });
}
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - failed}/${results.length} passed${HEADED ? " (headed)" : " (headless)"}`);
process.exit(failed ? 1 : 0);
