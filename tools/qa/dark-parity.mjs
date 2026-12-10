// Dark-mode parity (2026-12-09): proves Halftime's light and dark looks behave exactly the same, with only colours
// differing (ADR-009, Heramb: "the two modes have exactly the same features, button logic and animations").
//
//   node tools/qa/dark-parity.mjs [--out=dir] [--phases=buttons,visual,pixels] [--quick] [--workers=3] [--base=4e81f21]
//   tools/qa/dark-parity.sh   runs this, then the Mac app's own self-test with the window light and with it dark
//
// How. Headless Chrome, two tabs in lockstep: one light, one dark, each in its own browser context (separate storage).
// Each tab gets the Mac app's real bridge script, read out of mac/Sources/Halftime/MainWindow.swift, so /v2 believes it
// is inside Halftime for Mac; the window's appearance is Chrome's prefers-color-scheme, as WKWebView's is. Messages the
// page posts to the app are captured, and an "appearance" request is answered the way the app does (the scheme flips).
// The clock is pinned (14:30 in New York today) and Google Fonts and the service worker are blocked, so both tabs see
// the same page. Synthetic data only: the labelled sample fortnight (?demo=week), and a stubbed sign-in for a made-up
// "Test Person" (stubbed /api/me and /api/community; nothing reaches a real server or the team's database).
//
// Phase "buttons" (button logic, motion, layout). A crawler starts at Today in both scenarios (the sample fortnight, and
// signed in with ?speed=60 so a session can start), lists every visible control (every [data-s], link, tab, sheet
// button, stepper, switch, the scrim), and from the same starting state clicks each one in both tabs. Per click it
// compares: the view (window.V2.view()), the sheet and its title, the toast, the address and title, the controls now on
// screen with their aria-* states, focus, localStorage and sessionStorage, messages posted to the app, whether the page
// navigated, and document.getAnimations() right after the click (names, durations, delays, easing). Every new state
// found is compared once in full: every element's computed style (all properties except colours, shadows and fills)
// and its box, ::before and ::after included. Text fields get typed into; range inputs get an arrow key. The light/
// dark button is clicked too: flipping a light page must give exactly the dark page, colours included, and back.
// The same states are re-checked at the window's smallest size (460×560), and once with prefers-reduced-motion.
// Phase "visual" (dark only, on every state the crawl found): text contrast against its real, composited background
// (WCAG AA 4.5:1, 3:1 for large text; disabled controls exempt), icons and focus rings at 3:1, and anything that was
// visible in light but vanished in dark (a surface or border that melts into what is behind it). Colours written as
// literals (not tokens) that stay the same on dark surfaces are listed for a human look.
// Phase "pixels": plain /v2?demo=week (a phone or a browser, no Mac app) must be pixel-identical to --base (default
// 4e81f21, main before dark mode) on iphone, iphone-se, laptop and macbook-half, on Today, Week, Board, Settings and a
// day page; and the Mac look in light (?mac=1&theme=light) must match the base's Mac look except the new button.
//
// Output: <out>/report.md, <out>/results.json, and diff images for any pixel difference. Exit code 1 on any failure.
// THIS IS CHROME, NOT WEBKIT: the Mac app's own self-test (mac/test.sh, run by dark-parity.sh in both looks) covers
// WebKit. Default out: .crits/dark-parity-<time>/ (gitignored).
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = normalize(join(fileURLToPath(import.meta.url), '../../..'));
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
if (args.includes('--help')) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0]); process.exit(0); }
const QUICK = args.includes('--quick');
const PHASES = new Set(opt('phases', 'buttons,visual,pixels').split(','));
if (PHASES.has('visual')) PHASES.add('buttons'); // the visual checks run on the states the crawl finds
const OUT = resolve(opt('out', join(REPO, '.crits', 'dark-parity-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'))));
const PORT = +opt('port', 8861), BASE_PORT = PORT + 1, CDP_PORT = PORT + 1000;
const WORKERS = Math.max(1, +opt('workers', 3));
const BASE_REF = opt('base', '4e81f21');
if (!/^[\w./~^-]+$/.test(BASE_REF)) { console.error(`--base: not a git ref: ${BASE_REF}`); process.exit(2); }
const PER_KEY = QUICK ? 1 : +opt('per-key', 2); // controls with the same data-s in one state: probe this many (first, last)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!existsSync(CHROME)) { console.error(`Chrome not found at ${CHROME} (set CHROME_BIN)`); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const t00 = Date.now();
const say = (...a) => console.log(`[${((Date.now() - t00) / 1000).toFixed(0).padStart(4)} s]`, ...a);

// ------------------------------------------------------------ the pinned clock: 14:30 in New York, today
const nyDay = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const nyOff = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName').value; // "GMT-5"
const T0 = Date.parse(`${nyDay}T14:30:00Z`) - (+(nyOff.replace('GMT', '') || 0)) * 3600000;

// ------------------------------------------------------------ the Mac app's bridge, as the app injects it
const swift = readFileSync(join(REPO, 'mac/Sources/Halftime/MainWindow.swift'), 'utf8');
const bm = swift.match(/let bridge = """\n([\s\S]*?)\n\s*"""/);
if (!bm) { console.error('could not find the bridge script in MainWindow.swift'); process.exit(2); }
const BRIDGE = bm[1].replace(/\\\(jsString\([^)]*\)\)/g, '"parity"');
// WebKit runs it with <html> already there; Chrome runs it a moment earlier, so it waits for <html> (still before any
// of the page's own scripts: the parser runs pending observers before it runs a script)
const BRIDGE_RUN = `(function () { var go = function () { ${BRIDGE} };
  if (document.documentElement) go(); else new MutationObserver(function (m, o) { if (document.documentElement) { o.disconnect(); go(); } }).observe(document, { childList: true }); })();`;
if (!/appearance: true/.test(BRIDGE) || !/prefers-color-scheme/.test(BRIDGE)) { console.error('the bridge script no longer looks like the one this test knows'); process.exit(2); }

// ------------------------------------------------------------ servers: this branch, and the base for the pixel check
const kids = [];
const scratch = mkdtempSync(join(tmpdir(), 'dark-parity-'));
function serve(root, port) {
  const env = { ...process.env, HALFTIME_NO_DOTENV: '1' };
  for (const k of ['SUPABASE_URL', 'SUPABASE_KEY', 'OPENAI_API_KEY', 'ALLOWED_EMAILS']) delete env[k];
  const p = spawn(process.execPath, [join(root, 'tools/site/serve.mjs'), String(port)], { env, stdio: 'ignore' });
  kids.push(p); return p;
}
async function up(port) { for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/v2`)).ok) return; } catch {} await sleep(150); } throw new Error(`server on ${port} did not start`); }
serve(REPO, PORT);
if (PHASES.has('pixels')) {
  const base = join(scratch, 'base'); mkdirSync(base);
  execFileSync('tar', ['-x', '-C', base], { input: execFileSync('git', ['-C', REPO, 'archive', BASE_REF, 'site', 'tools'], { maxBuffer: 1 << 30 }) });
  serve(base, BASE_PORT);
}
const ORIGIN = `http://127.0.0.1:${PORT}`, BASE_ORIGIN = `http://127.0.0.1:${BASE_PORT}`;

// ------------------------------------------------------------ Chrome, one connection, many tabs (flat sessions)
const profile = mkdtempSync(join(tmpdir(), 'dark-parity-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--font-render-hinting=none',
  'about:blank'], { stdio: 'ignore', detached: true });
let cleaned = false;
const cleanup = () => {
  if (cleaned) return; cleaned = true;
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch { try { chrome.kill('SIGKILL'); } catch {} }
  for (const k of kids) try { k.kill('SIGKILL'); } catch {}
  for (const d of [profile, scratch]) try { rmSync(d, { recursive: true, force: true }); } catch {}
};
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { cleanup(); process.exit(130); });
process.on('uncaughtException', (e) => { console.error(e); cleanup(); process.exit(2); });
process.on('unhandledRejection', (e) => { console.error(e); cleanup(); process.exit(2); });

let ws = null;
for (let i = 0; i < 80 && !ws; i++) {
  try { const v = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); ws = new WebSocket(v.webSocketDebuggerUrl); } catch { await sleep(250); }
}
if (!ws) throw new Error('Chrome did not start');
if (ws.readyState !== WebSocket.OPEN) await new Promise((r) => ws.addEventListener('open', r));
let seq = 0; const pending = new Map(), bySession = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.sessionId && bySession.has(m.sessionId)) bySession.get(m.sessionId).onEvent(m);
});
const cdp = (method, params = {}, sessionId, ms = 90000) => new Promise((r, rej) => {
  const i = ++seq; const to = setTimeout(() => { pending.delete(i); rej(new Error(`CDP timeout: ${method}`)); }, ms);
  pending.set(i, (m) => { clearTimeout(to); m.error ? rej(new Error(`${method}: ${m.error.message}`)) : r(m.result); });
  ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
});
await Promise.all([up(PORT), PHASES.has('pixels') ? up(BASE_PORT) : null]);

// ------------------------------------------------------------ what runs inside each page (stringified; no imports)
// window.__P: the controls on screen, a state snapshot, the running animations, style fingerprints, contrast numbers.
function pageLib() {
  if (window.__P) return;
  const COLORISH = (p) => /color$/.test(p) || p === 'box-shadow' || p === 'text-shadow' || p === 'fill' || p === 'stroke' || p === 'color-scheme' || p === 'caret-color' || p === 'accent-color';
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const normT = (s) => norm(s).replace(/\b\d{1,2}:\d\d(:\d\d)?( ?[ap]m)?\b/gi, '<time>');
  // stored values: random ids and millisecond times differ run to run, not look to look; ht-seq counts analytics events
  const normV = (k, v) => { if (k === 'ht-seq') return '<n>'; const t = normT(v).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>').replace(/\b1\d{12}(\.\d+)?\b/g, '0'); try { return JSON.parse(t); } catch { return t; } };
  let PROPS = null;
  const props = () => PROPS || (PROPS = Array.from(getComputedStyle(document.documentElement)).filter((p) => !p.startsWith('--')).sort());
  const els = () => [document.documentElement, document.body, ...document.body.querySelectorAll('*')];
  const strip = (v) => v.replace(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b|oklch\([^)]*\)|color\([^)]*\)/g, 'C').replace(/-?\d+\.\d+px/g, (m) => Math.round(parseFloat(m)) + 'px');
  const desc = (el) => {
    if (!el || el.nodeType !== 1) return String(el);
    const bits = []; let a = el;
    for (let i = 0; a && a.nodeType === 1 && i < 4 && a !== document.body; i++, a = a.parentElement) {
      bits.unshift(a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + (typeof a.className === 'string' && a.className ? '.' + a.className.trim().split(/\s+/).join('.') : a.className && a.className.baseVal ? '.' + a.className.baseVal.trim().split(/\s+/).join('.') : '') + (a.dataset && a.dataset.s ? `[s=${a.dataset.s}${a.dataset.v != null ? '=' + a.dataset.v : ''}]` : ''));
      if (a.id) break;
    }
    return bits.join(' > ').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>');
  };
  const styleOf = (el, pseudo, withColor) => {
    const s = getComputedStyle(el, pseudo);
    if (pseudo && (s.content === 'none' || s.content === 'normal')) return null;
    const o = {};
    for (const p of props()) { if (!withColor && COLORISH(p)) continue; let v = s.getPropertyValue(p); if (!withColor) v = strip(v); o[p] = v; } // shorthands (text-decoration) carry a colour too
    return o;
  };
  const boxOf = (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v)).join(','); };
  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };
  const elRecord = (el, withColor) => ({ d: desc(el), t: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120), box: boxOf(el), s: styleOf(el, null, withColor), b: styleOf(el, '::before', withColor), a: styleOf(el, '::after', withColor) });
  const shown = (el) => {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    for (let a = el; a && a.nodeType === 1; a = a.parentElement) { const s = getComputedStyle(a); if (s.display === 'none' || +s.opacity === 0) return false; if (a === el && s.visibility === 'hidden') return false; }
    return getComputedStyle(el).visibility !== 'hidden';
  };
  const CTL = '[data-s], a[href], button, summary, [role=button], [role=switch], [role=checkbox], input:not([type=hidden]), textarea, select, [tabindex]:not([tabindex="-1"])';
  const sheetOn = () => { const s = document.getElementById('sheet'); return !!(s && s.classList.contains('on')); };
  function controlEls() {
    const sh = document.getElementById('sheet'), scrim = document.getElementById('scrim');
    const pool = sheetOn() ? [...sh.querySelectorAll(CTL), scrim] : [...document.querySelectorAll(CTL)];
    const out = [], seen = new Map();
    for (const el of pool) {
      if (!el || !shown(el) || el.closest('[inert]')) continue;
      const host = el.parentElement && el.parentElement.closest('[data-s]');
      if (host && !el.matches('input,textarea,select')) continue; // a part of a [data-s] control, not a control of its own
      if (el.closest('a[href]') && el.closest('a[href]') !== el) continue;
      const base = el.id === 'scrim' ? '#scrim' : el.dataset && el.dataset.s ? 's:' + el.dataset.s + (el.dataset.v != null ? '=' + el.dataset.v : '')
        : el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.getAttribute('type') ? `[${el.getAttribute('type')}]` : '') + ':' + norm(el.getAttribute('aria-label') || el.textContent).replace(/\d/g, '#').slice(0, 32);
      const b2 = base.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>'), n = seen.get(b2) || 0; seen.set(b2, n + 1);
      out.push({ id: n ? `${b2}#${n}` : b2, el });
    }
    return out;
  }
  const kindOf = (el) => {
    if (el.id === 'scrim') return 'click';
    if (el.matches('input[type=range]')) return 'range';
    if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea')) return 'type';
    if (el.matches('a[href]')) { const h = el.getAttribute('href'); if (/^(tel|mailto|sms):/.test(h) || el.target === '_blank') return 'ext'; try { return new URL(h, location.href).origin === location.origin ? 'nav' : 'ext'; } catch { return 'ext'; } }
    return 'click';
  };
  const ARIA = ['aria-pressed', 'aria-expanded', 'aria-checked', 'aria-current', 'aria-hidden', 'aria-disabled', 'aria-selected', 'aria-label', 'aria-haspopup'];
  const ariaOf = (el) => { const o = {}; for (const a of ARIA) if (el.hasAttribute(a)) o[a] = a === 'aria-label' ? normT(el.getAttribute(a)) : el.getAttribute(a); if (el.disabled) o.disabled = true; if (el.closest('details')) o.open = el.closest('details').open; if (el.matches('input,textarea')) o.value = el.value; return o; };
  function controls() { return controlEls().map(({ id, el }) => ({ id, kind: kindOf(el), aria: ariaOf(el), href: el.getAttribute('href') || undefined, text: normT(el.innerText || el.value || el.getAttribute('aria-label') || '').slice(0, 70) })); }
  function snap() {
    const t = document.getElementById('toast'), ls = {}, ss = {};
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = normV(k, localStorage.getItem(k)); } } catch {}
    try { for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); ss[k] = normV(k, sessionStorage.getItem(k)); } } catch {}
    const ae = document.activeElement, sh = document.getElementById('sheet');
    return { view: window.V2 && window.V2.view ? window.V2.view() : null, sheet: sheetOn(), sheetTitle: normT(document.getElementById('sheet-title')?.textContent || ''), sheetHidden: sh ? sh.getAttribute('aria-hidden') : null,
      toast: t && t.classList.contains('on') ? normT(t.textContent) : '', href: location.pathname + location.search, title: normT(document.title), theme: document.documentElement.dataset.theme || '',
      htmlClass: document.documentElement.className, bodyView: document.body.dataset.view || '', locked: document.body.classList.contains('locked'), stick: document.body.classList.contains('has-stick'),
      tabsHidden: !!document.getElementById('tabs')?.hidden, inert: !!document.getElementById('v2')?.inert, scrollY: Math.round(scrollY), controls: controls(),
      focus: ae && ae !== document.body ? desc(ae) : '', ls, ss, mark: !!window.__mark };
  }
  function find(id) {
    let hit = controlEls().find((c) => c.id === id);
    if (!hit && id.endsWith('*')) hit = controlEls().find((c) => c.id.startsWith(id.slice(0, -1)));
    if (!hit) return null;
    const el = hit.el;
    if (el.id === 'scrim') return { x: 8, y: 120, ok: true, kind: 'click' };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 22);
    const top = document.elementFromPoint(x, y);
    return { x, y, ok: !!top && (top === el || el.contains(top)), on: top ? desc(top) : '', kind: kindOf(el), focusable: el.tabIndex >= 0 };
  }
  function anims() {
    return document.getAnimations().map((a) => {
      const e = a.effect, tm = e.getTiming(), kf = e.getKeyframes ? e.getKeyframes() : [];
      const t = e.target ? desc(e.target) + (e.pseudoElement || '') : '';
      return { t, type: a.constructor.name, name: a.animationName || a.transitionProperty || '', dur: tm.duration, delay: tm.delay, easing: tm.easing, kfEasing: (kf[0] && kf[0].easing) || '', iters: tm.iterations, fill: tm.fill };
    }).sort((x, y) => (x.t + x.name < y.t + y.name ? -1 : 1));
  }
  function hashes(withColor) { return els().map((el) => fnv(JSON.stringify(elRecord(el, withColor)))); }
  function detail(idx, withColor) { const all = els(); return idx.map((i) => (all[i] ? elRecord(all[i], withColor) : null)); }
  // ---- colours and contrast
  const rgba = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (top, bot) => [0, 1, 2].map((i) => top[i] * top[3] + bot[i] * (1 - top[3]));
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100; };
  // the colour behind an element: its ancestors' backgrounds, composited from the canvas up (null: a picture is behind)
  function behind(el) {
    const layers = [];
    for (let a = el; a && a.nodeType === 1; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.backgroundImage !== 'none' && a !== el) return null;
      const c = rgba(s.backgroundColor); if (c && c[3] > 0) layers.push(c);
      if (c && c[3] >= 1) break;
    }
    const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
    let base = dark ? [18, 18, 18] : [255, 255, 255];
    for (const l of layers.reverse()) base = over(l, base);
    return base;
  }
  const opacityUp = (el) => { let o = 1; for (let a = el; a && a.nodeType === 1; a = a.parentElement) o *= +getComputedStyle(a).opacity; return o; };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  function metrics() {
    const all = els(), out = [], shOn = sheetOn(), sh = document.getElementById('sheet');
    all.forEach((el, i) => {
      if (i < 2 || !shown(el)) return;
      if (shOn && !sh.contains(el) && el.id !== 'scrim' && !el.closest('#toast')) return; // under the scrim: not judged
      if (!shOn && el.closest('#sheet')) return;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return;
      const m = { i, d: desc(el) };
      const bgEl = behind(el.parentElement || el), dis = !!el.closest('[disabled],[aria-disabled=true],.srow.off'), op = opacityUp(el);
      const mine = rgba(s.backgroundColor);
      if (ownText(el) && !el.closest('.sr')) {
        const fg = rgba(s.color), bg = behind(el);
        if (fg && fg[3] > 0 && bg) {
          const eff = over([fg[0], fg[1], fg[2], fg[3] * op], bg), fs = parseFloat(s.fontSize);
          m.text = { r: ratio(eff, bg), large: fs >= 24 || (fs >= 18.66 && +s.fontWeight >= 700), fg: eff.map(Math.round), bg: bg.map(Math.round), t: norm(el.textContent).slice(0, 40) };
        }
      }
      if (el.tagName.toLowerCase() === 'svg' && !el.closest('[aria-hidden=true]:not(svg)')) { const fg = rgba(s.color), bg = behind(el); if (fg && bg) m.icon = { r: ratio(over([fg[0], fg[1], fg[2], fg[3] * op], bg), bg) }; }
      if (mine && mine[3] > 0.2 && bgEl && r.width * r.height > 60) m.surface = { r: ratio(over(mine, bgEl), bgEl), c: s.backgroundColor };
      const bw = parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth);
      if (bw > 0 && s.borderTopStyle !== 'none' && bgEl) { const bc = rgba(s.borderTopColor) || rgba(s.borderLeftColor); if (bc && bc[3] > 0) m.border = { r: ratio(over(bc, bgEl), bgEl), c: s.borderTopColor }; }
      if (m.text || m.icon || m.surface || m.border) { m.dis = dis; out.push(m); }
    });
    return out;
  }
  function rings() {
    const out = [];
    for (const { id, el } of controlEls()) {
      if (el.id === 'scrim' || el.tabIndex < 0 || el.disabled) continue;
      el.focus({ preventScroll: true });
      if (document.activeElement !== el) { out.push({ id, d: desc(el), focus: false }); continue; }
      const tgt = el.id === 'look' ? el.querySelector('span') : el, s = getComputedStyle(tgt);
      const w = parseFloat(s.outlineWidth), on = s.outlineStyle !== 'none' && w > 0;
      const bg = behind(el.parentElement || el), oc = rgba(s.outlineColor);
      out.push({ id, d: desc(el), focus: true, fv: el.matches(':focus-visible'), ring: on, w, c: s.outlineColor, r: on && oc && bg ? ratio(over(oc, bg), bg) : null });
    }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    return out;
  }
  // colours written as literals in the page's own style sheet (not tokens), and the elements they land on in this state
  function literals() {
    const out = [];
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      const walk = (list, media) => { for (const r of list) {
        if (r.cssRules && !r.selectorText) { walk(r.cssRules, r.conditionText || media); continue; }
        if (!r.selectorText || /data-theme="dark"/.test(r.selectorText)) continue;
        for (let i = 0; i < r.style.length; i++) {
          const p = r.style[i], v = r.style.getPropertyValue(p);
          if (!/(color|background|border|outline|shadow|fill|stroke)/.test(p) || /var\(/.test(v) || !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(v)) continue;
          let n = 0; try { for (const el of document.querySelectorAll(r.selectorText.replace(/::?(before|after|selection|hover|active|focus-visible|focus)\b/g, ''))) if (shown(el) && (!sheetOn() || el.closest('#sheet,#toast'))) n++; } catch {}
          if (n) out.push({ sel: r.selectorText, p, v, n, media: media || '' });
        }
      } };
      walk(rules, '');
    }
    return out;
  }
  window.__P = { snap, controls, find, anims, hashes, detail, metrics, rings, literals };
}
// the clock, pinned for every document (T0 is filled in)
function clockShim(T0) {
  const R = Date, off = T0 - R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }
  D.parse = R.parse; D.UTC = R.UTC;
  window.Date = D;
}
// the app's side of the bridge: the "halftime" message handler (WKScriptMessageHandler), here a CDP binding
function handlerShim() {
  window.webkit = { messageHandlers: { halftime: { postMessage: (m) => { try { window.__parityPost(JSON.stringify(m)); } catch {} } } } };
}
function seedShim(seed) {
  try { localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); } catch {}
}

// ------------------------------------------------------------ a tab
const STUB_ME = { ok: true, configured: true, signedIn: true, accounts: true, name: 'Test Person', email: 'tester@example.com' };
class Tab {
  constructor(sid, name) { this.sid = sid; this.name = name; this.posted = []; this.errors = []; this.waiters = []; this.media = { scheme: 'light', reduce: false }; this.stub = 'sample'; this.app = true; this.scripts = []; this.username = ''; }
  send(m, p, ms) { return cdp(m, p, this.sid, ms); }
  async js(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${this.name}: ${r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text}`);
    return r.result?.value;
  }
  P(call) { return this.js(`window.__P ? window.__P.${call} : null`); }
  onEvent(m) {
    if (m.method === 'Page.loadEventFired') { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
    else if (m.method === 'Runtime.bindingCalled' && m.params.name === '__parityPost') {
      let msg = {}; try { msg = JSON.parse(m.params.payload); } catch {}
      this.posted.push(msg);
      if (msg.type === 'appearance' && this.app && ['light', 'dark', 'system'].includes(msg.to)) this.scheme(msg.to === 'system' ? 'light' : msg.to); // the app: the window's appearance changes, the page follows
    } else if (m.method === 'Runtime.exceptionThrown') this.errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0]);
    else if (m.method === 'Fetch.requestPaused') this.route(m.params).catch(() => {});
  }
  async route({ requestId, request }) {
    const u = new URL(request.url);
    if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname) || u.pathname === '/sw.js') return this.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    if (!u.pathname.startsWith('/api/')) return this.send('Fetch.continueRequest', { requestId });
    const op = u.searchParams.get('op') || '', name = u.pathname.slice(5), post = request.method !== 'GET';
    if (name === 'community' && op === 'board' && !post) return this.send('Fetch.continueRequest', { requestId }); // the real board (empty signed out)
    let body = { ok: true };
    if (this.stub === 'signed') {
      if (name === 'me' && !op) body = STUB_ME;
      else if (name === 'community' && op === 'me') body = { ok: true, username: this.username };
      else if (name === 'community' && op === 'username') { try { this.username = JSON.parse(request.postData || '{}').username || ''; } catch {} body = { ok: true }; }
      else if (name === 'community' && op === 'chat' && !post) body = { ok: true, messages: [
        { username: 'orgo_owl', at: new Date(T0 - 42 * 60000).toISOString(), body: 'Anyone else on problem set 4? Taking a walk first.' },
        { username: this.username || 'parity_tester', at: new Date(T0 - 9 * 60000).toISOString(), body: 'Same. Back in ten.' }] };
      else if (name === 'community' && op === 'chat') body = { ok: false, why: 'toxic' };
      else if (name === 'push' && op === 'config') body = { configured: false };
      else if (name === 'insight') body = { ok: false, why: 'off' };
    } else if (name === 'push' && op === 'config') body = { configured: false };
    return this.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(body)).toString('base64') });
  }
  async scheme(s) { this.media.scheme = s; await this.applyMedia(); }
  async applyMedia() { await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: this.media.scheme }, { name: 'prefers-reduced-motion', value: this.media.reduce ? 'reduce' : 'no-preference' }] }); }
  async size(w, h, dev = {}) {
    await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dev.dpr || 1, mobile: !!dev.ua, screenWidth: w, screenHeight: h });
    await this.send('Emulation.setTouchEmulationEnabled', dev.ua ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    await this.send('Emulation.setUserAgentOverride', dev.ua ? { userAgent: dev.ua, platform: dev.platform } : { userAgent: DESK_UA, platform: 'MacIntel' });
    this.touch = !!dev.ua; this.w = w; this.h = h;
  }
  // what runs before the page's own scripts: the clock, the helpers, and (in "app" mode) the app's handler and bridge
  async prime({ app = true, seed = {}, stub = 'sample' } = {}) {
    for (const id of this.scripts) await this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: id });
    this.scripts = []; this.app = app; this.stub = stub; this.username = '';
    const src = [`(${clockShim})(${T0});`, `(${pageLib})();`, `(${seedShim})(${JSON.stringify(seed)});`, ...(app ? [`(${handlerShim})();`, BRIDGE_RUN] : [])].join('\n');
    this.scripts.push((await this.send('Page.addScriptToEvaluateOnNewDocument', { source: src })).identifier);
  }
  async load(url, settle = 260) {
    this.posted = []; this.username = '';
    const loaded = new Promise((r) => this.waiters.push(r));
    await this.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(20000)]);
    for (let i = 0; i < 60; i++) { if (await this.js('!!(window.V2 && document.getElementById("v2") && document.getElementById("v2").childElementCount)').catch(() => false)) break; await sleep(50); }
    await this.js('window.__mark = 1; true');
    await sleep(settle);
  }
  async mouse(x, y) { await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); }
  async clickAt(x, y) {
    if (this.touch) { await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(40); return this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async key(k) { const code = { Tab: 9, ArrowRight: 39, Enter: 13 }[k] || 0; for (const type of ['keyDown', 'keyUp']) await this.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code }); }
  // do one control: returns what happened right after (the animations) and whether it was really pressable
  async act(id) {
    if (id.startsWith('wait:')) { // wait for something the session's clock brings (the break card), up to 2 minutes
      for (let i = 0; i < 600; i++) { if (await this.js(`!!document.querySelector(${JSON.stringify(id.slice(5))})`).catch(() => false)) return { f: { ok: true }, an: [], postedFrom: this.posted.length }; await sleep(200); }
      return { missing: true };
    }
    const f = await this.P(`find(${JSON.stringify(id)})`);
    if (!f) return { missing: true };
    const posted0 = this.posted.length;
    let an = null;
    if (f.kind === 'type') { await this.clickAt(f.x, f.y); await this.send('Input.insertText', { text: 'parity 1' }); an = await this.P('anims()').catch(() => null); }
    else if (f.kind === 'range') { await this.clickAt(f.x, f.y); await this.key('ArrowRight'); an = await this.P('anims()').catch(() => null); }
    else if (f.kind === 'ext') return { ext: true, f };
    else { await this.clickAt(f.x, f.y); an = await this.P('anims()').catch(() => null); }
    return { f, an, postedFrom: posted0 };
  }
}
let DESK_UA = '';
const contexts = [];
async function newTab(name) {
  const { browserContextId } = await cdp('Target.createBrowserContext', { disposeOnDetach: true });
  contexts.push(browserContextId);
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const t = new Tab(sessionId, name); bySession.set(sessionId, t);
  await t.send('Page.enable'); await t.send('Runtime.enable');
  await t.send('Runtime.addBinding', { name: '__parityPost' });
  await t.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await t.send('Emulation.setTimezoneOverride', { timezoneId: 'America/New_York' });
  await t.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (!DESK_UA) DESK_UA = (await cdp('Browser.getVersion')).userAgent.replace('HeadlessChrome', 'Chrome');
  await t.size(600, 860);
  return t;
}

// ------------------------------------------------------------ results
const R = { started: new Date().toISOString(), base: BASE_REF, t0: new Date(T0).toISOString(), fails: [], warns: [], info: {}, states: [], counts: { probes: 0, states: 0, styleChecks: 0, flips: 0, pixels: 0 } };
const fail = (phase, what, detail) => { R.fails.push({ phase, what, detail }); say(`✗ ${phase}: ${what}`); };
const warn = (phase, what, detail) => R.warns.push({ phase, what, detail });
// deep difference between two plain values, as "path: a ≠ b" lines
// numbers a running session moves between the two tabs' readings (a few ms apart at 60×): equal within 0.01 or 2 %
const nearN = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= Math.max(0.011, 0.02 * Math.abs(a));
// css values: the same words, numbers within 2 (px) of each other
function near(x, y) {
  if (x === y) return true;
  const re = /-?\d+(\.\d+)?/g, nx = String(x).match(re) || [], ny = String(y).match(re) || [];
  return String(x).replace(re, '#') === String(y).replace(re, '#') && nx.length === ny.length && nx.every((v, i) => Math.abs(v - ny[i]) <= 2);
}
// a box that differs only because a live number (clock, timer) has other digits in each tab: same place and height, width within 8 px
const sameBox = (e, f) => { if (near(e.box, f.box)) return true; if (e.t === f.t || !/\d/.test(e.t + f.t)) return false;
  const x = String(e.box).split(',').map(Number), y = String(f.box).split(',').map(Number);
  return x.length === 4 && Math.abs(x[0] - y[0]) <= 8 && Math.abs(x[1] - y[1]) <= 2 && Math.abs(x[3] - y[3]) <= 2 && Math.abs(x[2] - y[2]) <= 8; };
function diff(a, b, path = '', out = []) {
  if (out.length > 30) return out;
  if (a === b || nearN(a, b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length && a.every((x) => x && x.id) && b.every((x) => x && x.id)) {
      const ia = new Set(a.map((x) => x.id)), ib = new Set(b.map((x) => x.id));
      for (const x of ia) if (!ib.has(x)) out.push(`${path}: only in light: ${x}`);
      for (const x of ib) if (!ia.has(x)) out.push(`${path}: only in dark: ${x}`);
      if (out.length) return out;
    }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], path ? `${path}.${k}` : k, out);
    return out;
  }
  let x = JSON.stringify(a) || String(a), y = JSON.stringify(b) || String(b), i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  const at = Math.max(0, i - 40);
  out.push(`${path}: ${at ? '…' : ''}${x.slice(at, at + 120)} ≠ ${at ? '…' : ''}${y.slice(at, at + 120)}`);
  return out;
}
const COLOR_PROP = /color|background|border-.*color|outline-color|box-shadow|fill|stroke|filter/;
// the light/dark button itself is the one control allowed to differ (its label and which icon shows)
function scrubSnap(s) {
  if (!s) return s;
  const c = structuredClone(s);
  c.controls = c.controls.map((x) => (x.id === 's:look' || x.id === '#look' ? { ...x, aria: { ...x.aria, 'aria-pressed': '*', 'aria-label': x.aria['aria-label'] } } : x));
  delete c.theme;
  return c;
}
const normPosted = (list) => list.map((m) => JSON.parse(JSON.stringify(m, (k, v) => (['at', 'studyMin', 'todayMin', 'startAt', 'cueAt', 'breakEndAt'].includes(k) ? '*'
  : typeof v === 'string' ? v.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>') : v))));
// light vs dark style fingerprints for the page as it is now; returns lines describing real differences
async function styleDiff(L, D, withColor, allow = () => false) {
  const [hl, hd] = await Promise.all([L.P(`hashes(${withColor})`), D.P(`hashes(${withColor})`)]);
  if (!hl || !hd) return ['could not read styles'];
  if (hl.length !== hd.length) return [`different number of elements: light ${hl.length}, dark ${hd.length}`];
  const idx = []; hl.forEach((h, i) => { if (h !== hd[i]) idx.push(i); });
  if (!idx.length) return [];
  const [dl, dd] = await Promise.all([L.P(`detail(${JSON.stringify(idx.slice(0, 80))}, ${withColor})`), D.P(`detail(${JSON.stringify(idx.slice(0, 80))}, ${withColor})`)]);
  const lines = [];
  dl.forEach((a, k) => {
    const b = dd[k]; if (!a || !b) return;
    const bits = [];
    if (a.d !== b.d) bits.push(`element: ${a.d} ≠ ${b.d}`);
    if (!sameBox(a, b)) bits.push(`box ${a.box} ≠ ${b.box}`);
    for (const part of ['s', 'b', 'a']) {
      const x = a[part], y = b[part]; if (!x && !y) continue;
      if (!x || !y) { bits.push(`${part === 'b' ? '::before' : part === 'a' ? '::after' : ''} only in ${x ? 'light' : 'dark'}`); continue; }
      for (const p of Object.keys(x)) if (!near(x[p], y[p]) && !allow(a.d, p, part)) bits.push(`${part === 'b' ? '::before ' : part === 'a' ? '::after ' : ''}${p}: ${x[p].slice(0, 70)} ≠ ${y[p].slice(0, 70)}`);
    }
    const real = bits.filter((x) => !(x.startsWith('box') && allow(a.d, 'box', 's')));
    if (real.length) lines.push(`${a.d}: ${real.slice(0, 6).join(' · ')}`);
  });
  return lines;
}
// the moon and sun inside the light/dark button swap; nothing else may differ
const allowLook = (d) => /#look/.test(d) && /svg\.(moon|sun)/.test(d); // shown or display:none: every property may differ

// ------------------------------------------------------------ phase: buttons (the crawl)
const SIGNED = { 'ht2-consent': { choice: 'agree', at: T0 - 86400000, v: 6 }, 'ht2-me': { name: 'Test Person', email: 'tester@example.com', at: T0 }, 'ht2-band': 'none' };
const SCEN = [
  { key: 'sample', url: (o) => `${o}/v2?demo=week`, depth: QUICK ? 2 : 4, max: QUICK ? 14 : 70, stub: 'sample', seed: {} },
  { key: 'signed', url: (o) => `${o}/v2?speed=60`, depth: QUICK ? 3 : 4, max: QUICK ? 14 : 60, stub: 'signed', seed: SIGNED },
  // a session running (start → begin), then deeper: break, pause, extend, end, check-in, done, the questionnaire
  { key: 'session', url: (o) => `${o}/v2?speed=60`, prefix: ['s:start', 's:begin'], depth: QUICK ? 3 : 7, max: QUICK ? 8 : 45, stub: 'signed', seed: SIGNED },
  // the break card itself: a fixed 25/5 timer at 120× (its card comes at 25 study minutes, about 13 s), and Halftime's own
  { key: 'card', url: (o) => `${o}/v2?speed=120`, prefix: ['s:start', 's:setup-more', 's:timer=25', 's:begin', 'wait:[data-s=take]'], depth: QUICK ? 5 : 7, max: QUICK ? 4 : 20, stub: 'signed', seed: SIGNED },
];
const pairs = [];
async function pairUp(n) { while (pairs.length < n) { const i = pairs.length; pairs.push({ L: await newTab(`light${i}`), D: await newTab(`dark${i}`), busy: false }); } }
async function loadPair(p, sc, path, { reduce = false, size = [600, 860] } = {}) {
  const { L, D } = p;
  for (const [t, scheme] of [[L, 'light'], [D, 'dark']]) {
    if (t.primed !== sc.key) { await t.prime({ app: true, seed: sc.seed, stub: sc.stub }); t.primed = sc.key; }
    t.media = { scheme, reduce }; await t.applyMedia();
    if (t.w !== size[0] || t.h !== size[1]) await t.size(size[0], size[1]);
  }
  await Promise.all([L.load(sc.url(ORIGIN)), D.load(sc.url(ORIGIN))]);
  for (const id of path) {
    const [a, b] = await Promise.all([L.act(id), D.act(id)]);
    if (a.missing || b.missing) return { broken: `replay: ${id} ${a.missing ? 'missing in light' : ''} ${b.missing ? 'missing in dark' : ''}` };
    await sleep(340);
  }
  await Promise.all([L.mouse(2, size[1] / 2), D.mouse(2, size[1] / 2)]);
  return {};
}
const sig = (s) => `${s.view}|${s.sheet ? s.sheetTitle : ''}|${s.controls.map((c) => c.id).join(',')}`;
const pathName = (sc, path) => `${sc.key}: ${path.length ? path.join(' → ') : '(start)'}`;
const seen = new Set(), found = {};
const jobs = [];
// a state: compare it in full, then queue a probe for each control
async function exploreState(p, sc, path) {
  const where = pathName(sc, path);
  let r = await loadPair(p, sc, path);
  if (r.broken) { warn('buttons', `could not reach ${where}`, r.broken); return; }
  let [sl, sd] = await Promise.all([p.L.P('snap()'), p.D.P('snap()')]);
  let d = diff(scrubSnap(sl), scrubSnap(sd));
  if (d.length) { await sleep(600); [sl, sd] = await Promise.all([p.L.P('snap()'), p.D.P('snap()')]); d = diff(scrubSnap(sl), scrubSnap(sd)); }
  if (d.length) fail('buttons', `state differs at ${where}`, d);
  const key = `${sc.key}#${sig(sl)}`;
  if (seen.has(key)) return;
  seen.add(key); R.counts.states++; found[sc.key] = (found[sc.key] || 0) + 1;
  const st = { scenario: sc.key, path, view: sl.view, sheet: sl.sheet ? sl.sheetTitle : '', controls: sl.controls.length };
  R.states.push(st);
  say(`state ${R.counts.states}: ${where} (${sl.view}${sl.sheet ? ' · sheet: ' + sl.sheetTitle : ''}, ${sl.controls.length} controls)`);
  // the whole page, every element, every property but colours
  let sdiff = await styleDiff(p.L, p.D, false, allowLook);
  if (sdiff.length) { await sleep(500); sdiff = await styleDiff(p.L, p.D, false, allowLook); }
  R.counts.styleChecks++;
  if (sdiff.length) fail('buttons', `layout or motion styles differ at ${where}`, sdiff);
  if (PHASES.has('visual')) await visualChecks(p, where, st);
  // probes
  // a long list of the same control (21 nights, 20 players): the first PER_KEY and the last; short groups (the tabs): all
  const byKey = new Map();
  for (const c of sl.controls) { const k = c.id.replace(/=.*$/, '').replace(/#\d+$/, ''); (byKey.get(k) || byKey.set(k, []).get(k)).push(c); }
  for (const list of byKey.values()) {
    const pick = list.length <= 5 ? list : [...list.slice(0, PER_KEY), list[list.length - 1]];
    for (const c of pick) jobs.push({ kind: 'probe', sc, path, ctl: c });
  }
}
async function probe(p, sc, path, ctl) {
  const where = `${pathName(sc, path)} ⇒ ${ctl.id}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await loadPair(p, sc, path);
    if (r.broken) { if (attempt === 2) warn('buttons', `could not reach ${where}`, r.broken); continue; }
    if (ctl.id === 's:look') return flipCheck(p, sc, path, where);
    const [sl0, sd0] = await Promise.all([p.L.P('snap()'), p.D.P('snap()')]);
    if (!sl0.controls.some((c) => c.id === ctl.id)) { if (attempt === 2) warn('buttons', `control gone on replay: ${where}`, ''); continue; }
    const [a, b] = await Promise.all([p.L.act(ctl.id), p.D.act(ctl.id)]);
    R.counts.probes++;
    if (a.ext || b.ext) return; // tel:, mailto: and other sites: compared as attributes in the state, not followed
    await sleep(340);
    await Promise.all([p.L.mouse(2, 430), p.D.mouse(2, 430)]);
    const [sl, sd] = await Promise.all([p.L.P('snap()').catch(() => null), p.D.P('snap()').catch(() => null)]);
    const nav = !sl || !sl.mark, navD = !sd || !sd.mark;
    const out = (s, t, x) => ({ snap: s && s.mark ? scrubSnap(s) : { navigated: true, href: s ? s.href : '?' }, anims: x.an, pressable: x.f && x.f.ok, posted: normPosted(t.posted.slice(x.postedFrom || 0)), errors: t.errors.splice(0) });
    const ol = out(sl, p.L, a), od = out(sd, p.D, b);
    const d = diff(ol, od);
    if (d.length && attempt < 2) continue; // timing (a session's clock): try again from scratch
    if (d.length) {
      const motionOnly = d.every((x) => x.startsWith('anims'));
      const colourMotion = motionOnly && d.every((x) => /anims\.\d+\.name: .*(color|background|border|outline|shadow|fill|stroke)/.test(x) || /anims: only in/.test(x));
      (colourMotion ? warn : fail)('buttons', `${motionOnly ? 'animations' : 'outcome'} differ: ${where}`, d);
    }
    if (ol.errors.length || od.errors.length) fail('buttons', `page error after ${where}`, [...ol.errors, ...od.errors]);
    if (a.f && !a.f.ok) warn('buttons', `not pressable where it shows (covered): ${where}`, a.f.on);
    if (!nav && !navD && path.length < sc.depth && sl) {
      const key = `${sc.key}#${sig(sl)}`;
      const queued = jobs.filter((j) => j.kind === 'state' && j.sc === sc).length;
      if (!seen.has(key) && (found[sc.key] || 0) + queued < sc.max) jobs.push({ kind: 'state', sc, path: [...path, ctl.id] });
    }
    return;
  }
}
// the light/dark button: a light page flipped must be the dark page exactly (colours too), and back; nothing else moves
async function flipCheck(p, sc, path, where) {
  R.counts.flips++;
  const settle = async () => { await sleep(900); await Promise.all([p.L, p.D].map((t) => t.js('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true'))); await Promise.all([p.L.mouse(2, 430), p.D.mouse(2, 430)]); };
  // the whole page, colours included, in both tabs at the same moment (a running session moves on: up to 4 tries)
  const same = async () => { let idx = []; for (let k = 0; k < 4; k++) { const [x, y] = await Promise.all([p.L.P('hashes(true)'), p.D.P('hashes(true)')]); idx = []; x.forEach((h, i) => { if (h !== y[i]) idx.push(i); }); if (!idx.length && x.length === y.length) return []; await sleep(250); }
    const pick = JSON.stringify(idx.slice(0, 40)), [dx, dy] = await Promise.all([p.L.P(`detail(${pick}, true)`), p.D.P(`detail(${pick}, true)`)]);
    return dx.map((e, k) => { const f = dy[k]; if (!e || !f) return 'element missing'; const bad = [];
      if (!sameBox(e, f)) bad.push(`box ${e.box} ≠ ${f.box}`);
      for (const part of ['s', 'b', 'a']) { if (!e[part] !== !f[part]) { bad.push(part + ' only on one side'); continue; } for (const q of Object.keys(e[part] || {})) if (!near(e[part][q], f[part][q])) bad.push(`${q}: ${e[part][q].slice(0, 60)} ≠ ${f[part][q].slice(0, 60)}`); }
      return bad.length ? `${e.d}: ${bad.slice(0, 4).join(' · ')}` : null; }).filter(Boolean); };
  const asked = (t, x) => t.posted.slice(x.postedFrom || 0).filter((m) => m.type === 'appearance').map((m) => m.to).join(',');
  const s0 = await p.L.P('snap()');
  // 1. the light tab flips to dark: it must be the dark tab, exactly
  const a = await p.L.act('s:look'); await settle();
  const s1 = await p.L.P('snap()');
  if (s1.theme !== 'dark' || asked(p.L, a) !== 'dark') fail('buttons', `light/dark button: light did not turn dark: ${where}`, [`theme ${s1.theme}, asked the app for "${asked(p.L, a)}"`]);
  const d = diff(scrubSnap(s0), scrubSnap(s1)).filter((x) => !/^(focus|controls\.\d+\.aria\.value|ls\.ht2-session|scrollY)/.test(x));
  if (d.length) fail('buttons', `the light/dark button changed more than the look: ${where}`, d);
  let bad = await same();
  if (bad.length) fail('buttons', `light → dark at runtime is not the page loaded dark: ${where}`, bad);
  // 2. both flip again: the dark tab turns light, the first tab back to light; the two must match again
  const [b, a2] = await Promise.all([p.D.act('s:look'), p.L.act('s:look')]); await settle();
  const [t1, t2] = await Promise.all([p.L.P('snap()'), p.D.P('snap()')]);
  if (t1.theme !== 'light' || t2.theme !== 'light' || asked(p.D, b) !== 'light' || asked(p.L, a2) !== 'light') fail('buttons', `light/dark button: dark did not turn light: ${where}`, [`themes ${t1.theme}/${t2.theme}, asked "${asked(p.L, a2)}"/"${asked(p.D, b)}"`]);
  bad = await same();
  if (bad.length) fail('buttons', `dark → light at runtime is not the light page: ${where}`, bad);
}
async function runJobs() {
  const sl = async (p) => {
    for (;;) {
      const j = jobs.shift();
      if (!j) { if (pairs.some((q) => q.busy)) { await sleep(200); continue; } return; }
      p.busy = true;
      try { if (j.kind === 'state') await exploreState(p, j.sc, j.path); else await probe(p, j.sc, j.path, j.ctl); }
      catch (e) { warn('buttons', `harness error at ${pathName(j.sc, j.path)}${j.ctl ? ' ⇒ ' + j.ctl.id : ''}`, String(e.message || e)); }
      p.busy = false;
    }
  };
  await Promise.all(pairs.map(sl));
}

// ------------------------------------------------------------ phase: visual (dark), run on each state
const ringMemo = new Set();
async function visualChecks(p, where, st) {
  const [ml, md] = await Promise.all([p.L.P('metrics()'), p.D.P('metrics()')]);
  const L = new Map(ml.map((m) => [m.i, m]));
  for (const m of md) {
    const l = L.get(m.i);
    if (m.text && !m.dis) {
      const need = m.text.large ? 3 : 4.5;
      if (m.text.r < need) (l && l.text && l.text.r < need ? warn : fail)('visual', `dark text below AA (${m.text.r}:1, needs ${need}): "${m.text.t}"`, [`${where}`, m.d, `text rgb(${m.text.fg}) on rgb(${m.text.bg})${l && l.text ? ` · light was ${l.text.r}:1` : ''}`]);
    }
    if (m.text && m.text.r < 1.3 && m.dis) fail('visual', `dark text invisible (${m.text.r}:1): "${m.text.t}"`, [where, m.d]);
    if (m.icon && m.icon.r < 3 && !(l && l.icon && l.icon.r < 3)) fail('visual', `dark icon below 3:1 (${m.icon.r}:1)`, [where, m.d]);
    // something that stood out in light and melts into what is behind it in dark
    // (a border that still stands out keeps the edge: then it is only a smaller lift, worth a look)
    if (m.surface && l && l.surface && l.surface.r >= 1.1 && m.surface.r < 1.05) (m.border && m.border.r >= 1.1 ? warn : fail)('visual', `a surface vanishes in dark (${m.surface.r}:1, light ${l.surface.r}:1)`, [where, m.d, m.surface.c]);
    if (m.border && l && l.border && l.border.r >= 1.1 && m.border.r < 1.05) fail('visual', `a border vanishes in dark (${m.border.r}:1, light ${l.border.r}:1)`, [where, m.d, m.border.c]);
  }
  // focus rings, keyboard style: one Tab press first, so focus() counts as keyboard focus
  await Promise.all([p.L.key('Tab'), p.D.key('Tab')]);
  const [rl, rd] = await Promise.all([p.L.P('rings()'), p.D.P('rings()')]);
  const RL = new Map(rl.map((x) => [x.id, x]));
  for (const x of rd) {
    const k = `${x.d}`; if (ringMemo.has(k)) continue; ringMemo.add(k);
    const l = RL.get(x.id);
    if (!x.focus) { if (l && l.focus) fail('visual', `can't be focused in dark but can in light: ${x.id}`, [where]); continue; }
    if (l && (l.ring !== x.ring || l.w !== x.w || l.fv !== x.fv)) fail('visual', `focus ring differs between looks: ${x.id}`, [where, `light ${l.ring ? l.w + 'px' : 'none'}, dark ${x.ring ? x.w + 'px' : 'none'}`]);
    if (x.ring && x.r != null && x.r < 3) fail('visual', `focus ring hard to see in dark (${x.r}:1): ${x.id}`, [where, x.d, x.c]);
    if (!x.ring) warn('visual', `no focus outline (both looks): ${x.id}`, [where, x.d]);
  }
  // literal colours on screen in dark
  const lit = await p.D.P('literals()');
  for (const x of lit) { R.info.literals = R.info.literals || {}; const k = `${x.sel} { ${x.p}: ${x.v} }`; R.info.literals[k] = R.info.literals[k] || where; }
  st.visual = true;
}

// ------------------------------------------------------------ narrow window and reduced motion, on the found states
async function recheck(label, opts) {
  const p = pairs[0], list = R.states.slice(0, QUICK ? 8 : 40);
  say(`${label}: ${list.length} states`);
  for (const st of list) {
    const sc = SCEN.find((s) => s.key === st.scenario);
    const r = await loadPair(p, sc, st.path, opts);
    if (r.broken) { warn('buttons', `${label}: could not reach ${pathName(sc, st.path)}`, r.broken); continue; }
    const [sl, sd] = await Promise.all([p.L.P('snap()'), p.D.P('snap()')]);
    const d = diff(scrubSnap(sl), scrubSnap(sd));
    if (d.length) fail('buttons', `${label}: state differs at ${pathName(sc, st.path)}`, d);
    const sdiff = await styleDiff(p.L, p.D, false, allowLook);
    if (sdiff.length) fail('buttons', `${label}: styles differ at ${pathName(sc, st.path)}`, sdiff);
    R.counts.styleChecks++;
  }
  // and a click or two on each, with animations compared (reduced motion: none should run at all)
  if (opts.reduce) {
    const sc = SCEN[0]; await loadPair(p, sc, []);
    const ctls = (await p.L.P('snap()')).controls.filter((c) => c.kind === 'click').slice(0, QUICK ? 6 : 30);
    for (const c of ctls) {
      await loadPair(p, sc, [], opts);
      const [a, b] = await Promise.all([p.L.act(c.id), p.D.act(c.id)]);
      const run = (x) => (x.an || []).filter((y) => y.dur > 0 || y.delay > 0);
      if (run(a).length || run(b).length) fail('buttons', `reduced motion: something still animates after ${c.id}`, [...run(a).map((y) => 'light ' + y.t + ' ' + y.name + ' ' + y.dur), ...run(b).map((y) => 'dark ' + y.t + ' ' + y.name + ' ' + y.dur)]);
      const d = diff(a.an, b.an); if (d.length) fail('buttons', `reduced motion: animations differ after ${c.id}`, d);
      R.counts.probes++;
    }
  }
}

// ------------------------------------------------------------ phase: pixels (browsers and phones unchanged)
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const DEVICES = { // the same as tools/qa/device-walk.mjs
  iphone: { size: [390, 844], dpr: 3, ua: IOS, platform: 'iPhone' }, 'iphone-se': { size: [375, 667], dpr: 2, ua: IOS, platform: 'iPhone' },
  laptop: { size: [1440, 900], dpr: 1 }, 'macbook-half': { size: [735, 833], dpr: 2 },
  'mac-window': { size: [600, 860], dpr: 2 }, 'mac-window-min': { size: [460, 560], dpr: 2 },
};
async function compareImages(tab, a, b, mask) {
  return tab.js(`(async () => {
    const load = (src) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => j(new Error('bad image')); i.src = src; });
    const [A, B] = await Promise.all([load(${JSON.stringify('data:image/png;base64,' + a)}), load(${JSON.stringify('data:image/png;base64,' + b)})]);
    if (A.width !== B.width || A.height !== B.height) return { size: [A.width, A.height, B.width, B.height] };
    const w = A.width, h = A.height, c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(A, 0, 0); const da = x.getImageData(0, 0, w, h).data; x.clearRect(0, 0, w, h); x.drawImage(B, 0, 0); const img = x.getImageData(0, 0, w, h), db = img.data;
    const m = ${JSON.stringify(mask || null)}; let n = 0, maxD = 0, bb = [w, h, -1, -1];
    for (let i = 0; i < da.length; i += 4) {
      if (da[i] === db[i] && da[i + 1] === db[i + 1] && da[i + 2] === db[i + 2] && da[i + 3] === db[i + 3]) continue;
      const p = i / 4, X = p % w, Y = (p / w) | 0;
      if (m && X >= m[0] && Y >= m[1] && X < m[2] && Y < m[3]) continue;
      n++; bb = [Math.min(bb[0], X), Math.min(bb[1], Y), Math.max(bb[2], X), Math.max(bb[3], Y)];
      maxD = Math.max(maxD, Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      db[i] = 255; db[i + 1] = 0; db[i + 2] = 64; db[i + 3] = 255;
    }
    if (!n) return { n: 0, w, h };
    x.putImageData(img, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    const png = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(blob); });
    return { n, w, h, bb, png, maxD };
  })()`);
}
async function shot(t) {
  const m = await t.send('Page.getLayoutMetrics');
  const cs = m.cssContentSize || m.contentSize;
  const r = await t.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.ceil(cs.height), scale: 1 } });
  return r.data;
}
async function pixels() {
  const A = await newTab('new'), B = await newTab('base'), X = await newTab('compare');
  await X.send('Fetch.disable');
  const SCREENS = [[], ['s:tab=week'], ['s:tab=board'], ['s:privacy'], ['s:tab=week', 's:day-open=*']];
  const runs = [
    ...['iphone', 'iphone-se', 'laptop', 'macbook-half'].map((dev) => ({ dev, a: `${ORIGIN}/v2?demo=week`, b: `${BASE_ORIGIN}/v2?demo=week`, label: 'browser' })),
    ...['mac-window', 'mac-window-min'].map((dev) => ({ dev, a: `${ORIGIN}/v2?mac=1&theme=light&demo=week`, b: `${BASE_ORIGIN}/v2?mac=1&demo=week`, label: 'Mac look, light', mask: true })),
  ];
  for (const t of [A, B]) { await t.prime({ app: false, seed: {}, stub: 'sample' }); t.media = { scheme: 'light', reduce: false }; await t.applyMedia(); }
  for (const run of runs) {
    const dev = DEVICES[run.dev];
    for (const t of [A, B]) await t.size(dev.size[0], dev.size[1], dev);
    for (const path of QUICK ? SCREENS.slice(0, 2) : SCREENS) {
      const name = `${run.label} · ${run.dev} · ${path.length ? path.join(' → ') : 'Today'}`;
      await Promise.all([A.load(run.a, 500), B.load(run.b, 500)]);
      let ok = true;
      for (const id of path) {
        const [a, b] = await Promise.all([A.act(id), B.act(id)]);
        if (a.missing || b.missing) { fail('pixels', `${name}: ${id} not on screen (${a.missing ? 'this branch' : ''}${b.missing ? ' base' : ''})`, []); ok = false; break; }
        await sleep(450);
      }
      if (!ok) continue;
      await sleep(700);
      if (!A.touch) await Promise.all([A.mouse(1, 1), B.mouse(1, 1)]);
      await Promise.all([A.js('scrollTo(0,0); document.activeElement && document.activeElement.blur && document.activeElement.blur(); true'), B.js('scrollTo(0,0); document.activeElement && document.activeElement.blur && document.activeElement.blur(); true')]);
      await sleep(250);
      let mask = null;
      if (run.mask) { const r = await A.js('(() => { const e = document.getElementById("look"); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })()'); if (r) mask = r.map((v, i) => Math.round(v * dev.dpr) + (i < 2 ? -2 : 2)); }
      let [ia, ib] = await Promise.all([shot(A), shot(B)]);
      let res = await compareImages(X, ia, ib, mask);
      if (res.n) { await sleep(800); [ia, ib] = await Promise.all([shot(A), shot(B)]); res = await compareImages(X, ia, ib, mask); } // a raster hiccup, not a change
      R.counts.pixels++;
      if (res.size) fail('pixels', `${name}: page size differs`, [`this branch ${res.size[0]}×${res.size[1]}, base ${res.size[2]}×${res.size[3]}`]);
      else if (res.n) {
        const f = join(OUT, `pixels-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`);
        writeFileSync(f, Buffer.from(res.png, 'base64'));
        // a few faint pixels on a glyph's edge: the software rasterizer's antialiasing, not a change in the page
        (res.n <= 60 && res.maxD <= 80 ? warn : fail)('pixels', `${name}: ${res.n} pixels differ (largest channel change ${res.maxD})`, [`box ${res.bb.join(',')} (device px)`, f.replace(REPO + '/', '')]);
      } else say(`pixels ok: ${name}`);
    }
  }
}

// ------------------------------------------------------------ the ?mac=1&theme= test-server path (the fake app)
async function fakePath() {
  const p = pairs[0];
  for (const [t, th] of [[p.L, 'light'], [p.D, 'dark']]) { await t.prime({ app: false, seed: {}, stub: 'sample' }); t.primed = null; await t.load(`${ORIGIN}/v2?mac=1&theme=${th}&demo=week`); }
  const [a, b] = await Promise.all([p.L.P('snap()'), p.D.P('snap()')]);
  if (a.theme !== 'light' || b.theme !== 'dark' || !/can-look/.test(a.htmlClass) || !/can-look/.test(b.htmlClass)) fail('buttons', '?mac=1&theme= does not set the look on the test server', [`light: ${a.theme} ${a.htmlClass}`, `dark: ${b.theme} ${b.htmlClass}`]);
  const sd = await styleDiff(p.L, p.D, false, allowLook);
  if (sd.length) fail('buttons', '?mac=1&theme=: light and dark differ in more than colour', sd);
  await Promise.all([p.L.act('s:look'), p.D.act('s:look')]); await sleep(400);
  const [a2, b2] = await Promise.all([p.L.P('snap()'), p.D.P('snap()')]);
  if (a2.theme !== 'dark' || b2.theme !== 'light') fail('buttons', '?mac=1: the light/dark button does not flip the look on the test server', [`${a2.theme} ${b2.theme}`]);
  // a plain browser never gets the button, and never data-theme
  await p.L.load(`${ORIGIN}/v2?demo=week&theme=dark`);
  const c = await p.L.js('({ theme: document.documentElement.dataset.theme || "", look: getComputedStyle(document.getElementById("look")).display, mac: document.documentElement.classList.contains("mac-app") })');
  if (c.theme || c.look !== 'none' || c.mac) fail('buttons', 'a plain browser shows the light/dark button or a theme', [JSON.stringify(c)]);
  // an older Mac app (a bridge without "appearance") gets no button and stays light, even with the Mac dark
  await p.D.prime({ app: false, seed: {}, stub: 'sample' });
  p.D.scripts.push((await p.D.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${handlerShim})();` + BRIDGE_RUN.replace('appearance: true,', '').replace(/try \{\s*var mq[\s\S]*?\} catch \(e\) \{\}/, '') })).identifier);
  await p.D.scheme('dark'); await p.D.load(`${ORIGIN}/v2?demo=week`);
  const o = await p.D.js('({ theme: document.documentElement.dataset.theme || "", look: getComputedStyle(document.getElementById("look")).display, mac: document.documentElement.classList.contains("mac-app"), bg: getComputedStyle(document.body).backgroundColor })');
  if (o.theme || o.look !== 'none' || !o.mac || o.bg !== 'rgb(244, 243, 239)') fail('buttons', 'an older Mac app (no appearance in the bridge) shows the button or goes dark', [JSON.stringify(o)]);
  p.D.primed = null; p.L.primed = null;
}

// ------------------------------------------------------------ run
try {
  if (PHASES.has('buttons')) {
    await pairUp(WORKERS);
    for (const sc of SCEN) jobs.push({ kind: 'state', sc, path: sc.prefix || [] });
    say(`crawl: ${WORKERS} light/dark pairs, ${SCEN.map((s) => `${s.key} depth ${s.depth}`).join(', ')}`);
    await runJobs();
    await recheck('smallest window (460×560)', { size: [460, 560] });
    await recheck('reduced motion', { reduce: true });
    await fakePath();
  }
  if (PHASES.has('pixels')) await pixels();
} catch (e) { fail('harness', 'the run stopped early', [String(e.stack || e).slice(0, 600)]); }

// ------------------------------------------------------------ report
const byWhat = (list) => { const m = new Map(); for (const f of list) { const k = `${f.phase}: ${f.what.replace(/ at .*| ⇒ .*|: (sample|signed):.*$/, '')}`; (m.get(k) || m.set(k, []).get(k)).push(f); } return m; };
const lines = [`# Dark-mode parity: ${R.fails.length ? `${R.fails.length} failures` : 'clean'}`, '',
  `Run ${R.started.slice(0, 16).replace('T', ' ')} UTC by \`tools/qa/dark-parity.mjs\`${QUICK ? ' (--quick)' : ''} in ${Math.round((Date.now() - t00) / 1000)} s. Clock pinned to ${new Date(T0).toLocaleString('en-US', { timeZone: 'America/New_York' })} New York. Base for pixels: \`${BASE_REF}\`.`,
  'Headless Chrome with the Mac app\'s real bridge script; WebKit itself is covered by mac/test.sh (see dark-parity.sh). Synthetic data only.', '',
  '| Checked | Count |', '|---|---|',
  `| States found and compared in full (every element's non-colour computed style and box) | ${R.states.length} |`,
  `| Clicks compared light vs dark (view, sheet, toast, controls + aria, storage, app messages, animations) | ${R.counts.probes} |`,
  `| Light/dark button flips (flipped page = page loaded in that look, colours included) | ${R.counts.flips} |`,
  `| Style checks incl. smallest window and reduced motion | ${R.counts.styleChecks} |`,
  `| Screenshots compared with ${BASE_REF} | ${R.counts.pixels} |`, '',
  '## Failures', '', ...(R.fails.length ? [...byWhat(R.fails)].flatMap(([k, v]) => [`### ${k} (${v.length})`, '', ...v.slice(0, 8).flatMap((f) => [`- ${f.what}`, ...(Array.isArray(f.detail) ? f.detail : [f.detail]).filter(Boolean).slice(0, 8).map((x) => `  - ${String(x).replace(/\n/g, ' ')}`)]), v.length > 8 ? `- … ${v.length - 8} more in results.json` : '', '']) : ['None.', '']),
  '## Warnings (worth a look; not failures)', '', ...(R.warns.length ? [...byWhat(R.warns)].flatMap(([k, v]) => [`- **${k}** (${v.length}): ${v.slice(0, 3).map((f) => f.what.replace(/^.*?⇒ /, '')).join(' · ')}`]) : ['None.']), '',
  '## Colours written as literals that show on dark screens (check each is meant to stay)', '', ...Object.entries(R.info.literals || {}).map(([k, w]) => `- \`${k}\` (first seen: ${w})`), '',
  '## States crawled', '', ...R.states.map((s) => `- ${s.scenario}: ${s.path.length ? s.path.join(' → ') : '(start)'} → ${s.view}${s.sheet ? ` · sheet "${s.sheet}"` : ''} (${s.controls} controls)`), ''];
writeFileSync(join(OUT, 'report.md'), lines.join('\n'));
writeFileSync(join(OUT, 'results.json'), JSON.stringify(R, null, 2));
say(`${R.fails.length ? '✗' : '✓'} ${R.fails.length} failures, ${R.warns.length} warnings · ${R.states.length} states, ${R.counts.probes} clicks, ${R.counts.flips} flips, ${R.counts.pixels} screenshots`);
say(`→ ${join(OUT, 'report.md')}`);
ws.close(); cleanup();
process.exit(R.fails.length ? 1 : 0);
