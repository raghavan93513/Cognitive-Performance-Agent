// Plays Halftime for Chrome's extension for mac/laptop-test.sh: spawns the real relay (chrome/build/halftime-chrome-host)
// pointed at the app's socket, and answers the app's requests in the v4 shape. The last peek answer carries a site, to
// check that it never reaches the app.
import { spawn } from "node:child_process";
const [BIN, SOCK] = process.argv.slice(2);
const host = spawn(BIN, [], { env: { ...process.env, HALFTIME_CHROME_SOCK: SOCK }, stdio: ["pipe", "pipe", "inherit"] });
const send = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); host.stdin.write(Buffer.concat([h, b])); };
const T = (o) => ({ social: 0, video: 0, chat: 0, other: 0, outside: 0, away: 0, paused: 0, ...o });
let peeks = 0, meterPeeks = 0, buf = Buffer.alloc(0);
send({ type: "hello", v: 4, ready: true });
host.stdout.on("data", (d) => {
  buf = Buffer.concat([buf, d]);
  while (buf.length >= 4) {
    const n = buf.readUInt32LE(0); if (buf.length < 4 + n) break;
    const m = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n);
    if (m.type === "hello") send({ type: "reply", rid: m.rid, ok: true, v: 4, ready: true });
    else if (m.type === "start") send({ type: "reply", rid: m.rid, ok: true, ready: true });
    else if (m.type === "peek" && m.id.startsWith("22222222")) { meterPeeks++; send({ type: "reply", rid: m.rid, ok: true, running: true, sec: T({ video: 60 * meterPeeks }), switches: { social: 0, video: 1, chat: 0 } }); }
    else if (m.type === "peek") send(++peeks === 1 ? { type: "reply", rid: m.rid, ok: true, running: true, sec: T({ social: 120, other: 30 }), switches: { social: 1, video: 0, chat: 0 } }
                                                   : { type: "reply", rid: m.rid, ok: true, running: true, sec: T({ social: 180 }), switches: { social: 2, video: 0, chat: 0 }, url: "https://example.com" });
    else if (m.type === "end") send({ type: "reply", rid: m.rid, ok: true, min: T({ social: 4, video: 3, other: 2 }), switches: { social: 2, video: 1, chat: 0 } });
    else send({ type: "reply", rid: m.rid, ok: false });
  }
});
setTimeout(() => { host.kill(); process.exit(0); }, 40000);
