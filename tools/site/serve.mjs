// Local preview of site/ with the same response headers Vercel will send (read from site/vercel.json),
// so the Content-Security-Policy is tested before deploying. Never serves outside site/.
// /api/* runs the matching site/api/<name>.js handler (Vercel's Node function shape). With no SUPABASE_KEY set,
// /api/collect only logs and /api/admin says it isn't connected (HALFTIME_LOCAL=1 below turns off _db.js's built-in
// live key, so a local run never writes to the team's database unless you set SUPABASE_URL and SUPABASE_KEY yourself); set LOG_EVENTS=path.jsonl to also append each
// received event there for testing. ADMIN_INSECURE_COOKIE=1 lets the admin cookie work over plain http locally.
//   node tools/site/serve.mjs [port]      then open http://127.0.0.1:<port>/
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.HALFTIME_LOCAL = '1'; // site/api/_db.js: no fallback to the live database from this machine
// The AI session summary (/api/insight) reads OPENAI_API_KEY and OPENAI_MODEL from a git-ignored .env at the repo
// root, if there is one. Only those two names are read; HALFTIME_NO_DOTENV=1 (mac/test.sh) keeps tests offline.
if (process.env.HALFTIME_NO_DOTENV !== '1') {
  try {
    const env = await readFile(join(fileURLToPath(import.meta.url), '../../../.env'), 'utf8');
    for (const line of env.split(/\r?\n/)) { const m = /^\s*(OPENAI_API_KEY|OPENAI_MODEL)\s*=\s*"?([^"\r\n]*)"?\s*$/.exec(line); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }
  } catch {}
}
const ROOT = normalize(join(fileURLToPath(import.meta.url), '../../../site'));
const PORT = +(process.argv[2] || 3007);
const cfg = JSON.parse(await readFile(join(ROOT, 'vercel.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const { appendFile } = await import('node:fs/promises');
async function api(name, req, res) {
  const mod = await import(join(ROOT, 'api', name + '.js'));
  let raw = ''; for await (const c of req) raw += c;
  try { req.body = raw ? JSON.parse(raw) : null; } catch { req.body = raw; }
  req.headers['x-forwarded-for'] ||= req.socket.remoteAddress;
  if (process.env.LOG_EVENTS && req.body && Array.isArray(req.body.events)) await appendFile(process.env.LOG_EVENTS, req.body.events.map((e) => JSON.stringify({ ip: req.headers['x-forwarded-for'], ...e })).join('\n') + '\n');
  const out = { status(c) { res.statusCode = c; return out; }, setHeader: (k, v) => res.setHeader(k, v), json(o) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); },
    end: (b) => res.end(b), get statusCode() { return res.statusCode; }, set statusCode(c) { res.statusCode = c; } }; // redirects (/api/fitbit) set statusCode and call end()
  await mod.default(req, out);
}
const toRe = (src) => new RegExp('^' + src.replace(/\(\.\*\)/g, '.*').replace(/\./g, '\\.').replace(/\\\.\*/g, '.*') + '$');
createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  for (const h of cfg.headers || []) if (toRe(h.source).test(path)) for (const { key, value } of h.headers) res.setHeader(key, value);
  // vercel.json rewrites (e.g. /api/fitbit-callback → /api/fitbit?op=callback): the destination's query is added to the request's
  for (const r of cfg.rewrites || []) if (toRe(r.source).test(path)) {
    const d = new URL(r.destination, 'http://x'), u = new URL(req.url, 'http://x');
    d.searchParams.forEach((v, k) => u.searchParams.set(k, v));
    req.url = d.pathname + u.search; path = d.pathname; break;
  }
  if (path.startsWith('/api/')) { try { return await api(path.slice(5).replace(/[^a-z0-9-]/gi, ''), req, res); } catch (e) { console.error(e); res.statusCode = 500; return res.end('api error'); } }
  try {
    let p = normalize(join(ROOT, path)); if (p !== ROOT && !p.startsWith(ROOT + sep)) throw 0;
    if ((await stat(p).catch(() => null))?.isDirectory()) p = join(p, 'index.html');
    else if (!extname(p)) p += '.html'; // cleanUrls
    if (p.endsWith('vercel.json')) throw 0;
    res.setHeader('Content-Type', TYPES[extname(p)] || 'application/octet-stream');
    res.end(await readFile(p));
  } catch { res.statusCode = 404; res.end('not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`site/ on http://127.0.0.1:${PORT}/ with Vercel headers`));
