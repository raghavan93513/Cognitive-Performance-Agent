// Internal testing only: stands in for Halftime for Mac until the app speaks PROTOCOL.md itself.
// It listens on the real socket, runs one study session and prints exactly what Halftime would receive.
//
//   node chrome/dev/fake-app.mjs [minutes=10]
//
// Keys while it runs: p = peek (running seconds), e = end (minutes), d = discard, q = quit.
// Don't run it while a Halftime for Mac build that already listens on the socket is open.
import { createServer } from "node:net";
import { mkdirSync, rmSync, existsSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const DIR = join(homedir(), "Library/Application Support/Halftime");
const SOCK = process.env.HALFTIME_CHROME_SOCK || join(DIR, "chrome.sock");
const MIN = Number(process.argv[2]) || 10;
const ID = randomUUID();
mkdirSync(DIR, { recursive: true }); chmodSync(DIR, 0o700);
if (existsSync(SOCK)) rmSync(SOCK);

let conn = null, rid = 0, started = false;
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);
const send = (o) => conn && conn.write(JSON.stringify({ ...o, rid: "r" + ++rid }) + "\n");
const server = createServer((c) => {
  conn = c; log("relay connected");
  let buf = "";
  c.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    log("received:", JSON.stringify(m));
    if (m.type === "hello" && m.ready && !started) { started = true; send({ type: "start", id: ID, maxMin: MIN }); log(`session ${ID} started (${MIN} min cap). Keys: p peek, e end, d discard, q quit`); }
    if (m.type === "hello" && !m.ready) log("the extension has no picked sites yet: click its toolbar button → Pick sites");
  } });
  c.on("close", () => { if (conn === c) conn = null; log("relay disconnected (Chrome closed, or the extension reloaded)"); });
});
server.listen(SOCK, () => { chmodSync(SOCK, 0o600); log("listening on", SOCK, "- open Chrome with the extension loaded"); });

process.stdin.setRawMode?.(true); process.stdin.resume(); process.stdin.setEncoding("utf8");
process.stdin.on("data", (k) => {
  if (k === "p") send({ type: "peek", id: ID });
  else if (k === "e") send({ type: "end", id: ID });
  else if (k === "d") send({ type: "discard", id: ID });
  else if (k === "q" || k === "\u0003") { server.close(); try { rmSync(SOCK); } catch {} process.exit(0); }
});
