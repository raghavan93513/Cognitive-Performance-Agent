// node chrome/test/host.test.mjs — the native relay on its own: Chrome's side is this script writing length-prefixed
// JSON to the relay's stdin; the app's side is a fake Unix-socket server in a temp folder. Run chrome/build.sh first.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const HERE = dirname(fileURLToPath(import.meta.url));
const BIN = join(HERE, "../build/halftime-chrome-host");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = await mkdtemp(join(tmpdir(), "ht-host-"));
const SOCK = join(dir, "c.sock");

// fake app
let conn = null, fromHost = [];
const server = createServer((c) => {
  conn = c; let buf = "";
  c.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { fromHost.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
});
const listen = () => new Promise((r) => server.listen(SOCK, r));

// relay, with "Chrome" on stdin/stdout
const BROWSER = "com.example.TestBrowser"; // stands in for the launching browser (the parent process here is node, not a browser)
const host = spawn(BIN, [], { env: { ...process.env, HALFTIME_CHROME_SOCK: SOCK, HALFTIME_RELAY_BROWSER: BROWSER }, stdio: ["pipe", "pipe", "inherit"] });
let toExt = [], obuf = Buffer.alloc(0);
host.stdout.on("data", (d) => { obuf = Buffer.concat([obuf, d]); while (obuf.length >= 4) { const n = obuf.readUInt32LE(0); if (obuf.length < 4 + n) break; toExt.push(JSON.parse(obuf.subarray(4, 4 + n))); obuf = obuf.subarray(4 + n); } });
const ext = (o) => { const b = Buffer.from(typeof o === "string" ? o : JSON.stringify(o)); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); host.stdin.write(Buffer.concat([h, b])); };
const app = (o) => conn.write((typeof o === "string" ? o : JSON.stringify(o)) + "\n");
const until = async (f, ms = 4000) => { for (let t = 0; t < ms; t += 50) { if (f()) return true; await sleep(50); } return false; };

let n = 0, failed = 0;
const ok = async (name, fn) => { try { await fn(); n++; console.log("ok -", name); } catch (e) { failed++; console.log("FAIL -", name, "-", e.message); } };
const T6 = { social: 1, video: 2, chat: 0, other: 3, outside: 4, away: 0, paused: 0 };
const SW = { social: 2, video: 1, chat: 0 };

try {
  await ok("waits for the app, then sends the extension's latest hello when it connects", async () => {
    ext({ type: "hello", v: 3, ready: false });
    ext({ type: "hello", v: 3, ready: true });
    await sleep(300);
    await listen();
    assert.ok(await until(() => fromHost.length >= 1), "no hello reached the app");
    assert.deepEqual(fromHost.at(-1), { type: "hello", v: 3, ready: true, browser: BROWSER });
  });

  await ok("app → extension: the five request types pass", async () => {
    toExt = [];
    app({ type: "hello", rid: "r1" });
    app({ type: "start", rid: "r2", id: "sess-12345678", maxMin: 90 });
    app({ type: "peek", rid: "r3", id: "sess-12345678" });
    app({ type: "end", rid: "r4", id: "sess-12345678" });
    app({ type: "discard", rid: "r5", id: "sess-12345678" });
    assert.ok(await until(() => toExt.length === 5));
    assert.deepEqual(toExt.map((m) => m.type), ["hello", "start", "peek", "end", "discard"]);
  });

  await ok("app → extension: anything else is dropped", async () => {
    toExt = [];
    app({ type: "start", rid: "r6", id: "sess-12345678", url: "https://x" }); // extra key
    app({ type: "peek", rid: "r7", id: "bad id!" });                           // bad id
    app({ type: "eval", rid: "r8" });                                          // unknown type
    app("not json");
    app({ type: "hello", rid: "r9" });                                         // a good one after, to know they were processed
    assert.ok(await until(() => toExt.length >= 1));
    await sleep(200);
    assert.deepEqual(toExt, [{ type: "hello", rid: "r9" }]);
  });

  await ok("extension → app: replies with whole-number totals pass", async () => {
    fromHost = [];
    ext({ type: "reply", rid: "r2", ok: true, ready: true });
    ext({ type: "reply", rid: "r3", ok: true, running: true, sec: T6 });
    ext({ type: "reply", rid: "r4", ok: true, min: T6, switches: SW });
    ext({ type: "reply", rid: null, ok: false });
    assert.ok(await until(() => fromHost.length === 4));
    assert.deepEqual(fromHost[2], { type: "reply", rid: "r4", ok: true, min: T6, switches: SW });
  });

  await ok("extension → app: a site name, an address or a stray key never reaches the app", async () => {
    fromHost = [];
    ext({ type: "reply", rid: "a1", ok: true, min: { ...T6, sites: { "instagram.com": 4 } } }); // extra key in totals
    ext({ type: "reply", rid: "a2", ok: true, min: { ...T6, social: "instagram.com" } });      // string value
    ext({ type: "reply", rid: "a3", ok: true, url: "https://www.instagram.com/someone" });     // extra key
    ext({ type: "reply", rid: "a4", ok: true, min: { ...T6, video: 1.5 } });                    // not whole
    ext({ type: "hello", v: 3, ready: true, site: "youtube.com" });
    ext({ type: "reply", rid: "a5", ok: true, sec: { social: 1 } });                            // missing buckets
    ext({ type: "reply", rid: "a7", ok: true, min: { social: 1, video: 2, chat: 0, other: 3, outside: 4, away: 0 } }); // old 6-bucket shape
    ext({ type: "reply", rid: "a8", ok: true, min: T6, switches: { ...SW, "instagram.com": 3 } });  // a site in switches
    ext({ type: "reply", rid: "a9", ok: true, min: T6, switches: { ...SW, other: 1 } });           // switches only for the 3 categories
    ext("{not json");
    ext({ type: "reply", rid: "a6", ok: true }); // a good one last
    assert.ok(await until(() => fromHost.length >= 1));
    await sleep(200);
    assert.deepEqual(fromHost, [{ type: "reply", rid: "a6", ok: true }]);
    assert.doesNotMatch(JSON.stringify(fromHost), /instagram|youtube|http/);
  });

  await ok("v5: the relay adds the launching browser to the reply to the app's hello, and only to hello", async () => {
    fromHost = [];
    ext({ type: "reply", rid: "h1", ok: true, v: 5, ready: true });           // reply to the app's hello (has v)
    ext({ type: "reply", rid: "h2", ok: true, min: T6, switches: SW });       // an end reply: no browser
    assert.ok(await until(() => fromHost.length === 2));
    assert.deepEqual(fromHost[0], { type: "reply", rid: "h1", ok: true, v: 5, ready: true, browser: BROWSER });
    assert.equal(fromHost[1].browser, undefined);
  });

  await ok("v5: the extension can't supply or fake the browser (a message carrying it is dropped)", async () => {
    fromHost = [];
    ext({ type: "hello", v: 5, ready: true, browser: "com.evil.Spoof" });
    ext({ type: "reply", rid: "h3", ok: true, v: 5, ready: true, browser: "com.evil.Spoof" });
    ext({ type: "reply", rid: "h4", ok: true });
    assert.ok(await until(() => fromHost.length >= 1)); await sleep(200);
    assert.deepEqual(fromHost, [{ type: "reply", rid: "h4", ok: true }]);
  });

  await ok("an oversized message from Chrome is skipped, and the relay keeps going", async () => {
    fromHost = [];
    ext({ type: "reply", rid: "big", ok: true, pad: "x".repeat(10000) });
    ext({ type: "reply", rid: "after", ok: true });
    assert.ok(await until(() => fromHost.length >= 1));
    assert.deepEqual(fromHost, [{ type: "reply", rid: "after", ok: true }]);
  });

  await ok("if the app quits, the relay stays up and reconnects when it comes back", async () => {
    conn.destroy(); await new Promise((r) => server.close(r));
    await sleep(500);
    assert.equal(host.exitCode, null, "relay exited");
    fromHost = []; conn = null;
    await listen();
    assert.ok(await until(() => conn && fromHost.length >= 1, 6000), "no reconnect");
    assert.deepEqual(fromHost[0], { type: "hello", v: 3, ready: true, browser: BROWSER }); // latest hello re-sent
  });

  await ok("exits when Chrome closes the port", async () => {
    host.stdin.end();
    assert.ok(await until(() => host.exitCode !== null));
    assert.equal(host.exitCode, 0);
  });
} finally {
  host.kill(); server.close(); await rm(dir, { recursive: true, force: true });
}
// a separate relay: a bad browser id is left out, never forwarded
await ok("v5: a browser id with anything but reverse-DNS characters is left out", async () => {
  const dir2 = await mkdtemp(join(tmpdir(), "ht-host2-")), sock2 = join(dir2, "c.sock");
  let got = null; const srv = createServer((c) => c.on("data", (d) => { got = JSON.parse(String(d).split("\n")[0]); }));
  await new Promise((r) => srv.listen(sock2, r));
  const h2 = spawn(BIN, [], { env: { ...process.env, HALFTIME_CHROME_SOCK: sock2, HALFTIME_RELAY_BROWSER: "https://evil.example/x y" }, stdio: ["pipe", "ignore", "inherit"] });
  const b = Buffer.from(JSON.stringify({ type: "hello", v: 5, ready: true })), hd = Buffer.alloc(4); hd.writeUInt32LE(b.length); h2.stdin.write(Buffer.concat([hd, b]));
  assert.ok(await until(() => got));
  assert.deepEqual(got, { type: "hello", v: 5, ready: true });
  h2.stdin.end(); srv.close(); await rm(dir2, { recursive: true, force: true });
});
console.log(`${n} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
