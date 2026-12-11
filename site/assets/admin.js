/* Halftime analytics admin (the page is site/admin.html, the server is site/api/admin.js, the data shapes are
   halftime_admin_data in tools/site/supabase.sql). Vanilla JS, no libraries (CSP: script-src 'self').
   Every value that came from a visitor (names, tap targets, pages, error messages) goes through esc() before it
   becomes HTML. Sample prototype data only. */
(() => {
  "use strict";

  // ------------------------------------------------------------------ small helpers
  const $ = (id) => document.getElementById(id);
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ESC[c]);
  const num = (v) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
  const n0 = (v) => num(v) ?? 0;
  const fmt = (v, digits = 0) => { const n = num(v); return n === null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: digits }); };
  const pct = (part, whole) => (n0(whole) > 0 ? Math.round((n0(part) / n0(whole)) * 100) + "%" : "—");
  const plural = (n, one, many) => `${fmt(n)} ${n0(n) === 1 ? one : many || one + "s"}`;
  const arr = (v) => (Array.isArray(v) ? v : []);
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const shortId = (v) => String(v || "").slice(0, 6) || "—";
  const who = (name, visitor) => (name ? String(name) : shortId(visitor));

  // times, always in New York time
  const TZ = "America/New_York";
  const F_TIME = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  const F_TIMES = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit" });
  const F_DAY = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" });
  const F_DAY_UTC = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }); // 1-day bins start at New York midnight
  const F_YMD = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const ampm = (s) => s.replace(/[\s ]*([AP])M$/i, (m, a) => " " + a.toLowerCase() + "m");
  const parseT = (t) => {
    if (t == null || t === "") return null;
    const d = new Date(typeof t === "string" ? t.replace(/(\.\d{3})\d+/, "$1").replace(" ", "T") : t);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const sameDay = (d) => F_YMD.format(d) === F_YMD.format(new Date());
  const tShort = (t) => { const d = parseT(t); return d ? ampm(F_TIME.format(d)) : "—"; };
  const tSec = (t) => { const d = parseT(t); return d ? ampm(F_TIMES.format(d)) : "—"; };
  const tDay = (t) => { const d = parseT(t); return d ? F_DAY.format(d) : "—"; };
  const when = (t) => { const d = parseT(t); return !d ? "—" : sameDay(d) ? tShort(d) : `${F_DAY.format(d)}, ${tShort(d)}`; };
  const ago = (t) => {
    const d = parseT(t); if (!d) return "—";
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 5) return "just now";
    if (s < 60) return `${s} s ago`;
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    return `${Math.floor(s / 86400)} d ago`;
  };
  const dur = (sec) => { const s = num(sec); if (s === null) return "—"; if (s < 90) return `${fmt(s, 1)} s`; if (s < 5400) return `${fmt(s / 60, 1)} min`; return `${fmt(s / 3600, 1)} h`; };
  // midnight in New York today, as a UTC instant
  const nyMidnight = (now) => {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" })
      .formatToParts(new Date(now)).forEach((x) => { p[x.type] = +x.value; });
    const off = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(now / 1000) * 1000;
    return Date.UTC(p.year, p.month - 1, p.day) - off;
  };

  // labels
  const RANGE_WORDS = { live: "in the last 30 minutes", today: "today", "24h": "in the last 24 hours", "7d": "in the last 7 days", all: "so far" };
  const WEARABLES = { none: "No wearable", fitbit: "Fitbit", oura: "Oura Ring", whoop: "WHOOP", apple: "Apple Watch", garmin: "Garmin", unknown: "Not recorded" };
  const ROLES = { student: "Student", athlete: "Athlete", unknown: "Not recorded" };
  const SETUP_ORDER = ["login", "account", "about", "reads", "laptop", "wearable", "permission", "syncing", "data", "calendar", "done"];
  const TOUR_ORDER = ["compare", "pill", "forecast", "body", "calendar", "card", "sources", "decide", "tabs"];
  const TOUR_LABEL = { compare: "Welcome", pill: "Pill", forecast: "Forecast", body: "Body", calendar: "Calendar", card: "Card", sources: "Sources", decide: "Decide", tabs: "Tabs" };
  const wearLabel = (k) => WEARABLES[k] || (k ? String(k) : "Not recorded");
  const roleLabel = (k) => ROLES[k] || (k ? String(k) : "Not recorded");
  const pageLabel = (p) => (p === "/" ? "Landing" : p === "/start" ? "Setup" : p === "/app" ? "App" : p ? String(p) : "—");
  const where = (page, state) => [pageLabel(page), state].filter(Boolean).join(" · ");

  // ------------------------------------------------------------------ extra CSS (only what admin.html lacks)
  const style = document.createElement("style");
  style.textContent = `
    .vh{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
    th button.sort{all:unset;cursor:pointer;display:inline-flex;gap:4px;align-items:center}
    th button.sort:focus-visible{outline:2px solid var(--mint-ink);outline-offset:2px;border-radius:4px}
    th.n button.sort{justify-content:flex-end}
    tr.click:focus-visible td{background:var(--mint-bg)}
    tr.click:focus-visible{outline:2px solid var(--mint-ink);outline-offset:-2px}
    .feed div > *{min-width:0;overflow-wrap:anywhere}
    .feed time{color:var(--ink3);font-family:var(--mono);font-size:.75rem;line-height:1.5}
    .tl .ev{grid-template-columns:86px minmax(0,110px) minmax(0,1fr)}
    .tl .ev > *{min-width:0;overflow-wrap:anywhere}
    .tl .ev .k{font-family:var(--mono);font-size:.75rem}
    .tl .ev .d{color:var(--ink3)}
    .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 12px}
    .row input[type=search]{flex:1 1 220px;min-width:0}
    .hd{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 0 14px}
    .hd h2{margin:0;font-size:1.125rem;letter-spacing:-.01em;overflow-wrap:anywhere}
    .sum{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:.8125rem;margin:0 0 14px}
    .sum dt{color:var(--ink3)}
    .sum dd{margin:0;min-width:0;overflow-wrap:anywhere}
    .stack{display:grid;gap:14px}
    .pw{display:grid;gap:12px;max-width:380px}
    .ok{color:var(--mint-ink);font-size:.875rem;margin:0;min-height:1.2em}
    .kpi small{display:block;font-size:.75rem;color:var(--ink3);margin-top:2px}
    .heat .side{display:grid;gap:10px;align-content:start;min-width:0}
    .heat.wide{grid-template-columns:1fr}
    .phone.desk{justify-self:stretch}
    .legend i.ring{background:transparent;border:2px solid #D43A2F;width:10px;height:10px}
    td .tag + .tag{margin-left:4px}
    .val .drop{display:block;text-align:right}
    /* Evaluation and EDA charts (2026-12-10): the dataviz reference palette, light and dark */
    #app{--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--s7:#6a4ce2;--s8:#ec4647}
    @media (prefers-color-scheme:dark){#app{--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--s7:#9887ef;--s8:#eb6263}}
    .s1{--c:var(--s1)}.s2{--c:var(--s2)}.s3{--c:var(--s3)}.s4{--c:var(--s4)}.s5{--c:var(--s5)}.s6{--c:var(--s6)}.s7{--c:var(--s7)}.s8{--c:var(--s8)}.mute{--c:var(--ink3)}
    .donut{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
    .donut svg{flex:none}
    .donut path.mk{fill:var(--c);stroke:var(--card);stroke-width:2}
    .donut path.mk:hover,.donut path.mk:focus-visible{opacity:.8;outline:none}
    .donut text{font:400 10px var(--mono);fill:var(--ink3)}.donut text.big{font:500 20px var(--mono);fill:var(--ink)}
    .lg{list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:.8125rem;min-width:150px;flex:1}
    .lg li{display:grid;grid-template-columns:12px 1fr auto 40px;gap:8px;align-items:center}
    .lg i{width:10px;height:10px;border-radius:3px;background:var(--c)}
    .lg b{font:500 .8125rem var(--mono)}.lg em{font:400 .75rem var(--mono);color:var(--ink3);font-style:normal;text-align:right}
    svg.cols{width:100%;height:auto;display:block}
    svg.cols rect.mk{fill:var(--c)}svg.cols g:hover rect.mk,svg.cols g:focus-visible rect.mk{opacity:.75}svg.cols g{outline:none}
    svg.cols text,svg.lc text{font:400 10px var(--mono);fill:var(--ink3)}
    svg.cols .ax,svg.lc .grid{stroke:var(--line);stroke-width:1}
    svg.lc{width:100%;height:auto;display:block}
    svg.lc .ref{stroke:var(--ink3);stroke-dasharray:4 4;stroke-width:1}
    svg.lc .ln{fill:none;stroke:var(--c);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
    svg.lc .ser.mute .ln{stroke-width:1.25;opacity:.45}
    svg.lc .dot{fill:var(--c);stroke:var(--card);stroke-width:2}
    svg.lc .dot.hollow{fill:var(--card);stroke:var(--c)}
    svg.lc g[data-tip]{outline:none}svg.lc g[data-tip]:hover .dot,svg.lc g[data-tip]:focus-visible .dot{r:6}
    .legend i.s1,.legend i.s2,.legend i.s3,.legend i.s4,.legend i.s5,.legend i.s6,.legend i.s7,.legend i.s8,.legend i.mute{background:var(--c)}
    .legend i.dash{width:16px;height:0;border-radius:0;border-top:2px dashed var(--ink3);vertical-align:3px}
    .legend i.hollow{background:var(--card);border:2px solid var(--ink3);width:10px;height:10px}
    #tip{position:fixed;z-index:30;pointer-events:none;background:var(--ink);color:var(--paper);font-size:.75rem;line-height:1.35;padding:6px 9px;border-radius:8px;max-width:300px;box-shadow:0 4px 14px rgba(0,0,0,.18)}
    @media (max-width:560px){
      select{font-size:16px}
      .tl .ev{grid-template-columns:82px minmax(0,92px) minmax(0,1fr);gap:6px}
      .funnel .brow,.brow{grid-template-columns:minmax(0,1fr) auto}
      .brow .trk{grid-column:1/-1;grid-row:2}
      .brow .lab{white-space:normal}
    }
  `;
  document.head.appendChild(style);

  // ------------------------------------------------------------------ server
  class AuthError extends Error {}
  async function call(op, body, signal) {
    const r = await fetch(`/api/admin?op=${encodeURIComponent(op)}`, {
      method: "POST", credentials: "same-origin", signal, cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Admin": "1" }, body: JSON.stringify(body || {}),
    });
    let data = null;
    try { data = await r.json(); } catch { data = null; }
    return { status: r.status, data: data || {} };
  }
  const rangeArgs = (extra) => Object.assign({ range: S.range, tests: S.tests }, S.view === "issues" ? { status: ui.issueStatus } : null, extra || {});
  async function data(view, args, signal) {
    const r = await call("data", { view, args: args || rangeArgs() }, signal);
    if (r.status === 401) { showLogin(); throw new AuthError("auth"); }
    if (r.status === 503) { showLogin(r.data.message || "The analytics database isn't connected yet."); throw new AuthError("setup"); }
    if (r.status !== 200 || r.data.error) throw new Error(`load ${view}: ${r.status} ${r.data.error || ""}`);
    return r.data;
  }

  // ------------------------------------------------------------------ state, kept in the hash: #pulse/today[/tests]
  const VIEWS = ["pulse", "issues", "people", "journey", "requests", "study", "evaluation", "eda", "funnel", "screens", "tour", "taps", "visitors", "devices", "health"];
  const RANGES = ["live", "today", "24h", "7d", "all"];
  const S = { view: "pulse", range: "today", tests: false };
  const ui = { sort: { key: "views", dir: -1 }, q: "", heatKey: null, heatDesk: false, visitors: [], showMove: false };
  function readHash() {
    const [v, r, t] = location.hash.replace(/^#/, "").split("/");
    S.view = VIEWS.includes(v) ? v : "pulse";
    S.range = RANGES.includes(r) ? r : "today";
    S.tests = t === "tests";
  }
  function writeHash() {
    const h = `#${S.view}/${S.range}${S.tests ? "/tests" : ""}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function syncControls() {
    document.querySelectorAll("#range [data-r]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.r === S.range)));
    document.querySelectorAll("#tabs [data-v]").forEach((b) => { if (b.dataset.v === S.view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    $("tests").checked = S.tests;
  }

  // ------------------------------------------------------------------ loading and auto-refresh
  const view = $("view");
  let ctl = null, timer = 0, signedIn = false, lastOk = 0, cleanups = [];
  const every = () => (S.view === "pulse" ? 10000 : 30000);
  function setStatus(ok) {
    $("sdot").className = ok ? "dot" : "dot off";
    $("stext").textContent = ok ? `Updated ${tSec(new Date())} · auto-refresh ${every() / 1000} s` : "Couldn't load, retrying";
  }
  function schedule() {
    clearTimeout(timer);
    if (!signedIn || document.hidden) return;
    timer = setTimeout(() => load(false), every());
  }
  function stop() { clearTimeout(timer); if (ctl) ctl.abort(); ctl = null; }
  function unmount() { cleanups.forEach((f) => { try { f(); } catch { /* gone */ } }); cleanups = []; }

  // user = the person changed the tab or range (cancel what's loading); otherwise a timer tick (skip if busy)
  async function load(user) {
    if (!signedIn) return;
    clearTimeout(timer);
    if (ctl) { if (!user) return; ctl.abort(); }
    const c = (ctl = new AbortController());
    const v = S.view;
    if (view.dataset.v !== v) {
      unmount(); view.dataset.v = v; view.innerHTML = `<p class="empty">Loading…</p>`;
    }
    try {
      const d = await data(v, rangeArgs(), c.signal);
      if (c !== ctl) return;
      const keep = remember();
      await RENDER[v](d, c);
      if (c !== ctl) return;
      restore(keep);
      lastOk = Date.now();
      setStatus(true);
    } catch (e) {
      if (c !== ctl || e instanceof AuthError || (e && e.name === "AbortError")) return;
      console.error("[admin]", e);
      if (view.querySelector(":scope > .empty")) view.innerHTML = `<p class="empty">Couldn't load this section. Trying again shortly.</p>`;
      setStatus(false);
    } finally {
      if (c === ctl) { ctl = null; schedule(); }
    }
  }
  // keep focus (and the caret in a text box) across a refresh
  // and where each sideways-scrolling table and the feed were scrolled to
  function remember() {
    const pos = [...view.querySelectorAll(".scroll,.feed")].map((e) => [e.scrollLeft, e.scrollTop]);
    const a = document.activeElement;
    if (!a || !view.contains(a) || !a.dataset || !a.dataset.k) return { pos };
    return { pos, k: a.dataset.k, s: a.selectionStart, e: a.selectionEnd };
  }
  function restore(keep) {
    if (!keep) return;
    const boxes = [...view.querySelectorAll(".scroll,.feed")];
    if (boxes.length === keep.pos.length) boxes.forEach((e, i) => { e.scrollLeft = keep.pos[i][0]; e.scrollTop = keep.pos[i][1]; });
    if (!keep.k) return;
    const el = [...view.querySelectorAll("[data-k]")].find((x) => x.dataset.k === keep.k);
    if (!el || el === document.activeElement) return;
    el.focus({ preventScroll: true });
    if (keep.s != null && typeof el.setSelectionRange === "function") { try { el.setSelectionRange(keep.s, keep.e); } catch { /* not a text box */ } }
  }
  document.addEventListener("visibilitychange", () => {
    if (!signedIn) return;
    if (document.hidden) { clearTimeout(timer); return; }
    if (Date.now() - lastOk > every()) load(false); else schedule();
  });

  // ------------------------------------------------------------------ building blocks
  const card = (title, sub, body, extra = "") => `<section class="card"${extra}>${title ? `<h2>${esc(title)}</h2>` : ""}${sub ? `<p class="sub">${esc(sub)}</p>` : ""}${body}</section>`;
  const empty = (msg) => `<p class="empty">${esc(msg)}</p>`;
  const kpi = (label, value, warn, small) => `<div class="kpi${warn ? " warn" : ""}"><b>${esc(value)}</b><span>${esc(label)}</span>${small ? `<small>${esc(small)}</small>` : ""}</div>`;
  const fill = (frac, m) => `<div class="trk" aria-hidden="true"><div class="fill${m ? " m" : ""}" style="transform:scaleX(${Math.max(0, Math.min(1, frac || 0)).toFixed(4)})"></div></div>`;
  // rows: [{label, n, val, title, drop}]
  function bars(rows, opts = {}) {
    if (!rows.length) return empty(opts.empty || "Nothing in this range yet.");
    const base = opts.base || Math.max(1, ...rows.map((r) => n0(r.n)));
    return `<div class="bars${opts.cls ? " " + opts.cls : ""}">${rows.map((r) => `<div class="brow"><span class="lab" title="${esc(r.title || r.label)}">${esc(r.label)}</span>${fill(n0(r.n) / base, opts.mint)}<span class="val">${esc(r.val != null ? r.val : fmt(r.n))}${r.drop ? `<span class="drop">${esc(r.drop)}</span>` : ""}</span></div>`).join("")}</div>`;
  }
  // a plain table: cols [{h, n (numeric), cls}], rows: arrays of already-escaped cell HTML
  function table(cols, rows, opts = {}) {
    if (!rows.length) return empty(opts.empty || "Nothing in this range yet.");
    const th = cols.map((c) => `<th${c.n ? ' class="n"' : ""} scope="col">${esc(c.h)}</th>`).join("");
    const tr = rows.map((r, i) => `<tr${opts.rowAttr ? opts.rowAttr(i) : ""}>${r.map((cell, j) => `<td${cols[j].n ? ' class="n"' : ""}>${cell}</td>`).join("")}</tr>`).join("");
    return `<div class="scroll"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
  }
  const trunc = (s, max = 280) => `<div class="trunc" style="max-width:${max}px" title="${esc(s)}">${esc(s || "—")}</div>`;
  const tag = (s, kind) => `<span class="tag${kind ? " " + kind : ""}">${esc(s)}</span>`;

  // ------------------------------------------------------------------ Pulse
  const STEP_MS = { live: 60e3, today: 30 * 60e3, "24h": 30 * 60e3, "7d": 6 * 3600e3, all: 864e5 };
  const ORIGIN = Date.UTC(2026, 0, 1, 5); // the SQL bins from midnight Jan 1, 2026 in New York (EST, UTC−5)
  function bucketSeries(series, rng) {
    const step = STEP_MS[rng] || 30 * 60e3, now = Date.now();
    const align = (t) => ORIGIN + Math.floor((t - ORIGIN) / step) * step;
    const pts = arr(series).map((r) => ({ t: parseT(r[0]), v: n0(r[1]), e: n0(r[2]) })).filter((r) => r.t).map((r) => ({ t: align(r.t.getTime()), v: r.v, e: r.e }));
    let start = rng === "live" ? now - 30 * 60e3 : rng === "today" ? nyMidnight(now) : rng === "24h" ? now - 864e5 : rng === "7d" ? now - 7 * 864e5 : pts.length ? pts[0].t : now;
    start = align(start);
    const end = align(Math.max(now, pts.length ? pts[pts.length - 1].t : now));
    if ((end - start) / step > 400 || end < start) return pts;
    const by = new Map(pts.map((p) => [p.t, p]));
    const out = [];
    for (let t = start; t <= end; t += step) out.push(by.get(t) || { t, v: 0, e: 0 });
    return out;
  }
  function drawChart(host, series, rng) {
    const pts = bucketSeries(series, rng);
    if (!pts.length || pts.every((p) => !p.v)) { host.innerHTML = empty(`No visits ${RANGE_WORDS[rng]} yet.`); return; }
    const W = Math.max(240, Math.round(host.clientWidth || 600)), H = 150, L = 30, B = 20, T = 8;
    const max = Math.max(1, ...pts.map((p) => p.v));
    const n = pts.length, bw = (W - L) / n, gap = bw > 6 ? Math.min(4, bw * 0.25) : 0;
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const day = rng === "7d" || rng === "all";
    const lab = (t) => (rng === "all" ? F_DAY_UTC.format(new Date(t)) : day ? `${tDay(t)} ${tShort(t).replace(":00", "")}` : tShort(t));
    const unit = rng === "live" ? "minute" : day ? (rng === "7d" ? "6 hours" : "day") : "30 minutes";
    const rects = pts.map((p, i) => p.v ? `<rect x="${(L + i * bw + gap / 2).toFixed(1)}" y="${y(p.v).toFixed(1)}" width="${Math.max(1, bw - gap).toFixed(1)}" height="${Math.max(1, H - B - y(p.v)).toFixed(1)}" rx="${bw > 8 ? 2 : 0}" style="fill:var(--ink)"><title>${esc(`${rng === "all" ? F_DAY_UTC.format(new Date(p.t)) : day ? when(p.t) : tShort(p.t)} · ${plural(p.v, "visitor")} · ${plural(p.e, "event")}`)}</title></rect>` : "").join("");
    const xl = [0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => a.indexOf(v) === i);
    const xt = xl.map((i, k) => `<text x="${(L + i * bw + (k === 0 ? 0 : k === xl.length - 1 ? bw : bw / 2)).toFixed(1)}" y="${H - 5}" text-anchor="${k === 0 ? "start" : k === xl.length - 1 ? "end" : "middle"}">${esc(lab(pts[i].t))}</text>`).join("");
    host.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`Visitors per ${unit}, highest ${fmt(max)}`)}">
      <line x1="${L}" x2="${W}" y1="${H - B + 0.5}" y2="${H - B + 0.5}" style="stroke:var(--line)"/>
      <line x1="${L}" x2="${W}" y1="${T + 0.5}" y2="${T + 0.5}" style="stroke:var(--line);stroke-dasharray:2 3"/>
      <text x="${L - 6}" y="${T + 4}" text-anchor="end">${esc(fmt(max))}</text><text x="${L - 6}" y="${H - B}" text-anchor="end">0</text>
      ${rects}${xt}</svg>`;
  }
  function feedLine(f) {
    const n = who(f.name, f.visitor), v = f.value, ev = f.event;
    switch (ev) {
      case "screen_view":
        if (f.page === "/") return `${n} opened the landing page`;
        if (f.page === "/start") return `${n} reached setup · ${v || "start"}`;
        if (f.page === "/app") return /^tab_/.test(v || "") ? `${n} opened the ${String(v).slice(4)} tab` : `${n} opened the app · ${v || "home"}`;
        return `${n} opened ${f.page || "a page"}${v ? " · " + v : ""}`;
      case "account_created": return `${n} finished setup${v ? " · " + wearLabel(v) : ""}`;
      case "identify": return `${v || n} typed a name`;
      case "tour_done": return `${n} finished the tour`;
      case "tour_skip": return `${n} skipped the tour`;
      case "rage_tap": return `${n} · rage tap on ${f.target || "the screen"}${f.state ? " (" + f.state + ")" : ""}`;
      case "js_error": return `${n} · JS error: ${v || "unknown"}`;
      case "calendar_connected": return `${n} connected a calendar${v ? " · " + v : ""}`;
      case "consent": return v === "opt_out" ? `${n} turned analytics off` : v === "opt_in" ? `${n} turned analytics back on` : `${n} changed analytics consent`;
      default: return `${n} · ${ev || "event"}`;
    }
  }
  function renderPulse(d) {
    const active = arr(d.active), feed = arr(d.feed);
    const activeT = table(
      [{ h: "Who" }, { h: "Where" }, { h: "Device" }, { h: "Last seen", n: true }],
      active.map((a) => [esc(who(a.name, a.visitor)), trunc(where(a.page, a.state), 220), esc([a.device, a.os].filter(Boolean).join(" · ") || "—"), esc(ago(a.last))]),
      { empty: "Nobody is on the site right now.", rowAttr: (i) => ` class="click" tabindex="0" data-k="a:${esc(active[i].visitor)}" data-vis="${esc(active[i].visitor)}"` });
    const feedH = feed.length
      ? `<div class="feed">${feed.map((f) => { const t = parseT(f.at); return `<div><time>${t && !sameDay(t) ? esc(tDay(t)) + "<br>" : ""}${esc(tShort(f.at))}</time><span>${esc(feedLine(f))}</span></div>`; }).join("")}</div>`
      : empty(`No milestones ${RANGE_WORDS[S.range]} yet.`);
    const errors = n0(d.errors), rage = n0(d.rage);
    view.innerHTML = `<div class="stack">
      <div class="grid g2">
        ${card("", "", `<div class="live"><b>${esc(fmt(n0(d.now)))}</b><span class="lbl">Live now · ${n0(d.now) === 1 ? "person" : "people"} active in the last 2 minutes</span></div><div style="margin-top:12px">${activeT}</div>`)}
        ${card("Visitors over time", `People per ${S.range === "live" ? "minute" : S.range === "7d" ? "6 hours" : S.range === "all" ? "day" : "30 minutes"}, ${RANGE_WORDS[S.range]}`, `<div id="chartHost"></div>`)}
      </div>
      <div class="kpis">
        ${kpi("Visitors", fmt(d.visitors))}${kpi("Sessions", fmt(d.sessions))}${kpi("Typed a name", fmt(d.named))}${kpi("Events", fmt(d.events))}
        ${kpi("Avg minutes per session", d.avg_minutes == null ? "—" : fmt(d.avg_minutes, 1))}${kpi("Came from the QR code", fmt(d.qr))}
        ${kpi("Rage taps", fmt(rage), rage > 0)}${kpi("JS errors", fmt(errors), errors > 0)}
      </div>
      ${card("What people did", `Latest milestones ${RANGE_WORDS[S.range]}`, feedH)}
    </div>`;
    const host = $("chartHost");
    drawChart(host, d.series, S.range);
    let w = host.clientWidth;
    const ro = new ResizeObserver(() => { if (Math.abs(host.clientWidth - w) > 4) { w = host.clientWidth; drawChart(host, d.series, S.range); } });
    ro.observe(host); cleanups.push(() => ro.disconnect());
  }

  // ------------------------------------------------------------------ Funnel
  function renderFunnel(d) {
    const steps = arr(d.steps).map((s) => ({ label: String(s[0] || ""), n: n0(s[1]) }));
    const base = (steps[0] && steps[0].n) || Math.max(0, ...steps.map((s) => s.n));
    const rows = steps.map((s, i) => {
      const prev = i ? steps[i - 1].n : null, lost = prev != null ? prev - s.n : 0;
      return { label: s.label, n: s.n, val: `${fmt(s.n)} · ${pct(s.n, base)}`, drop: prev != null && lost > 0 ? `−${fmt(lost)} (${pct(lost, prev)})` : "" };
    });
    const funnel = base > 0 ? bars(rows, { cls: "funnel", base }) : empty(`No visitors ${RANGE_WORDS[S.range]} yet.`);
    const fromObj = (o, label) => Object.entries(obj(o)).map(([k, v]) => ({ label: label(k), n: n0(v) })).sort((a, b) => b.n - a.n);
    const roles = fromObj(d.roles, roleLabel), wear = fromObj(d.wearables, wearLabel);
    const totalR = roles.reduce((a, r) => a + r.n, 0), totalW = wear.reduce((a, r) => a + r.n, 0);
    roles.forEach((r) => { r.val = `${fmt(r.n)} · ${pct(r.n, totalR)}`; });
    wear.forEach((r) => { r.val = `${fmt(r.n)} · ${pct(r.n, totalW)}`; });
    const setup = arr(d.setup_steps).map((s) => ({ key: String(s[0] || ""), label: String(s[0] || "—"), n: n0(s[1]) }))
      .sort((a, b) => { const ia = SETUP_ORDER.indexOf(a.key), ib = SETUP_ORDER.indexOf(b.key); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || b.n - a.n; });
    view.innerHTML = `<div class="stack">
      ${card("Funnel", `People who reached each step ${RANGE_WORDS[S.range]}. The bar is the share of people who opened the landing page; red is the drop from the step before.`, funnel)}
      <div class="grid g3">
        ${card("Role", "People who finished setup", bars(roles, { empty: "Nobody finished setup in this range yet." }))}
        ${card("Wearable", "What they said they wear", bars(wear, { empty: "Nobody finished setup in this range yet." }))}
        ${card("Setup screens reached", "People who saw each setup screen", bars(setup, { mint: true, empty: "Nobody opened setup in this range yet." }))}
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ Screens
  const SCREEN_COLS = [
    { k: "page", h: "Page" }, { k: "screen", h: "Screen" }, { k: "people", h: "People", n: true }, { k: "views", h: "Views", n: true },
    { k: "avg_s", h: "Avg s", n: true }, { k: "median_s", h: "Median s", n: true }, { k: "avg_scroll", h: "Avg scroll", n: true },
  ];
  function screensTable(list) {
    if (!list.length) return empty(`No screens viewed ${RANGE_WORDS[S.range]} yet.`);
    const { key, dir } = ui.sort, col = SCREEN_COLS.find((c) => c.k === key) || SCREEN_COLS[3];
    const sorted = list.slice().sort((a, b) => {
      const x = a[col.k], y = b[col.k];
      const c = col.n ? (num(x) ?? -Infinity) - (num(y) ?? -Infinity) : String(x == null ? "" : x).localeCompare(String(y == null ? "" : y));
      return c * dir;
    });
    const th = SCREEN_COLS.map((c) => {
      const on = c.k === col.k, sort = on ? (dir > 0 ? "ascending" : "descending") : "none";
      return `<th${c.n ? ' class="n"' : ""} scope="col" aria-sort="${sort}"><button class="sort" type="button" data-sort="${c.k}" data-k="sort:${c.k}">${esc(c.h)}<span aria-hidden="true">${on ? (dir > 0 ? "↑" : "↓") : ""}</span></button></th>`;
    }).join("");
    const tr = sorted.map((s) => `<tr><td>${esc(pageLabel(s.page))}</td><td>${trunc(s.screen, 200)}</td><td class="n">${esc(fmt(s.people))}</td><td class="n">${esc(fmt(s.views))}</td><td class="n">${esc(fmt(s.avg_s, 1))}</td><td class="n">${esc(fmt(s.median_s, 1))}</td><td class="n">${s.avg_scroll == null ? "—" : esc(fmt(s.avg_scroll)) + "%"}</td></tr>`).join("");
    return `<div class="scroll"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
  }
  function renderScreens(d) {
    const list = arr(d.screens).map(obj);
    const exits = arr(d.exits), total = exits.reduce((a, e) => a + n0(e[2]), 0);
    const exitT = table([{ h: "Page" }, { h: "Screen" }, { h: "Sessions", n: true }, { h: "Share", n: true }],
      exits.map((e) => [esc(pageLabel(e[0])), trunc(e[1], 220), esc(fmt(e[2])), esc(pct(e[2], total))]), { empty: `No sessions ${RANGE_WORDS[S.range]} yet.` });
    const att = arr(d.attention).map((a) => ({ label: String(a[0] || "—"), n: n0(a[1]), val: `${dur(a[1])} · ${plural(a[2], "person", "people")}` }));
    const depth = new Map();
    arr(d.scroll).forEach((r) => { const m = n0(r[1]); depth.set(m, (depth.get(m) || 0) + n0(r[2])); });
    const scrollRows = [25, 50, 75, 90, 100].map((m) => ({ label: `${m}% of the page`, n: depth.get(m) || 0, val: plural(depth.get(m) || 0, "session") }));
    const anyScroll = scrollRows.some((r) => r.n);
    view.innerHTML = `<div class="stack">
      ${card("Screens", "Time on each screen, from when it opened to when it closed. Click a heading to sort.", `<div id="scrT">${screensTable(list)}</div>`)}
      <div class="grid g2">
        ${card("Where sessions ended", "The last screen each session saw", exitT)}
        ${card("Landing page attention", "Total time each section was at least half on screen", bars(att, { empty: `No landing page reading ${RANGE_WORDS[S.range]} yet.` }))}
        ${card("Landing page scroll depth", "Sessions that scrolled at least this far", anyScroll ? bars(scrollRows, { mint: true, base: Math.max(1, scrollRows[0].n, ...scrollRows.map((r) => r.n)) }) : empty(`No landing page scrolling ${RANGE_WORDS[S.range]} yet.`))}
      </div>
    </div>`;
    $("scrT").addEventListener("click", (e) => {
      const b = e.target.closest("[data-sort]"); if (!b) return;
      const k = b.dataset.sort, c = SCREEN_COLS.find((x) => x.k === k);
      ui.sort = ui.sort.key === k ? { key: k, dir: -ui.sort.dir } : { key: k, dir: c && c.n ? -1 : 1 };
      const sc = $("scrT").querySelector(".scroll"), left = sc ? sc.scrollLeft : 0;
      $("scrT").innerHTML = screensTable(list);
      const sc2 = $("scrT").querySelector(".scroll"); if (sc2) sc2.scrollLeft = left;
      const nb = $("scrT").querySelector(`[data-sort="${k}"]`); if (nb) nb.focus({ preventScroll: true });
    });
  }

  // ------------------------------------------------------------------ Tour
  function renderTour(d) {
    const started = n0(d.started), done = n0(d.done), skipped = n0(d.skipped);
    const by = new Map(arr(d.steps).map((s) => [String(s[0]), n0(s[1])]));
    const order = TOUR_ORDER.concat([...by.keys()].filter((k) => !TOUR_ORDER.includes(k)));
    const rows = order.map((k) => ({ label: TOUR_LABEL[k] || k, n: by.get(k) || 0, val: `${fmt(by.get(k) || 0)} · ${pct(by.get(k) || 0, started)}` }));
    const sk = arr(d.skipped_at).map((s) => ({ label: s[0] ? TOUR_LABEL[s[0]] || String(s[0]) : "Before the first step", n: n0(s[1]) }));
    view.innerHTML = `<div class="stack">
      <div class="kpis">
        ${kpi("Started the tour", fmt(started))}${kpi("Finished", fmt(done), false, started ? `${pct(done, started)} of those who started` : "")}
        ${kpi("Skipped", fmt(skipped), false, started ? `${pct(skipped, started)} of those who started` : "")}${kpi("Replays", fmt(d.replays), false, "Taps on a tour button")}
      </div>
      <div class="grid g2">
        ${card("Tour steps", "People who reached each step, and the share of those who started", started ? bars(rows, { base: Math.max(1, started) }) : empty(`Nobody started the tour ${RANGE_WORDS[S.range]} yet.`))}
        ${card("Where people skipped", "The step on screen when they skipped", bars(sk, { empty: `Nobody skipped the tour ${RANGE_WORDS[S.range]}.` }))}
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ Taps and the heat map
  const PREVIEW_PAGES = new Set(["/", "/app", "/start"]);
  function previewUrl(page, state) {
    const st = state ? String(state) : "";
    if (page === "/app") return `/app?preview=1&state=${encodeURIComponent(!st || /^tab_/.test(st) ? "idle" : st)}`;
    if (page === "/start") return `/start?preview=1${st ? "#" + encodeURIComponent(st) : ""}`;
    if (page === "/") return "/?preview=1";
    return null; // only our own pages go in the frame
  }
  const HEAT_INK = "#141414", HEAT_DEAD = "#D9822B", HEAT_RAGE = "#D43A2F";
  const heat = { points: [], box: null, frame: null, canvas: null, ro: null, url: null, desk: null, n: 0, gen: 0 };
  async function renderTaps(d, c) {
    const top = arr(d.top), rage = arr(d.rage), dead = arr(d.dead), screens = arr(d.screens);
    const tables = `<div class="stack">
      ${card("Top taps", `What people tapped most ${RANGE_WORDS[S.range]}`, table([{ h: "Page" }, { h: "Target" }, { h: "Taps", n: true }, { h: "People", n: true }],
        top.map((t) => [esc(pageLabel(t[0])), trunc(t[1], 360), esc(fmt(t[2])), esc(fmt(t[3]))]), { empty: `No taps ${RANGE_WORDS[S.range]} yet.` }))}
      <div class="grid g2">
        ${card("Rage taps", "Three or more quick taps in one spot", table([{ h: "Where" }, { h: "Target" }, { h: "Count", n: true }],
          rage.map((t) => [esc(where(t[0], t[1])), trunc(t[2], 240), esc(fmt(t[3]))]), { empty: `No rage taps ${RANGE_WORDS[S.range]}.` }))}
        ${card("Dead taps", "Taps on things that don't respond", table([{ h: "Where" }, { h: "Target" }, { h: "Count", n: true }],
          dead.map((t) => [esc(where(t[0], t[1])), trunc(t[2], 240), esc(fmt(t[3]))]), { empty: `No dead taps ${RANGE_WORDS[S.range]}.` }))}
      </div></div>`;
    if (!$("tapsTables")) {
      view.innerHTML = `<div class="stack"><div id="tapsTables"></div><section class="card" id="heatCard"><h2>Heat map</h2><p class="sub">Where people tapped on one screen, drawn over that screen with a sample profile</p><div id="heatBody"></div></section></div>`;
      heat.box = heat.frame = heat.canvas = null; heat.url = null;
    }
    $("tapsTables").innerHTML = tables;
    const body = $("heatBody");
    if (!screens.length) {
      body.innerHTML = empty(`No taps with a position ${RANGE_WORDS[S.range]} yet.`);
      heat.box = heat.frame = heat.canvas = null; heat.url = null;
      return;
    }
    const keyOf = (s) => JSON.stringify([s[0] || "", s[1] || ""]);
    if (!ui.heatKey || !screens.some((s) => keyOf(s) === ui.heatKey)) ui.heatKey = keyOf(screens[0]);
    const opts = screens.map((s) => `<option value="${esc(keyOf(s))}"${keyOf(s) === ui.heatKey ? " selected" : ""}>${esc(`${where(s[0], s[1] || "")} (${fmt(s[2])})`)}</option>`).join("");
    let sel = $("heatSel");
    if (!sel) {
      body.innerHTML = `<div class="row">
          <label class="vh" for="heatSel">Screen</label><select id="heatSel" data-k="heatSel"></select>
          <div class="seg" role="group" aria-label="Device"><button type="button" data-dev="phone" data-k="dev:phone">Phone</button><button type="button" data-dev="desk" data-k="dev:desk">Laptop</button></div>
        </div>
        <div class="heat" id="heatWrap"><div class="phone" id="heatBox"></div><div class="side"><div class="legend" id="heatLegend"></div><p class="small muted" id="heatCount" style="margin:0"></p><p class="note" id="heatNote" style="margin:0"></p></div></div>`;
      sel = $("heatSel");
      sel.addEventListener("change", () => { ui.heatKey = sel.value; loadHeat(); });
      body.querySelector(".seg").addEventListener("click", (e) => { const b = e.target.closest("[data-dev]"); if (!b) return; ui.heatDesk = b.dataset.dev === "desk"; setupFrame(); drawHeat(); });
    }
    if (sel.dataset.sig !== opts) { sel.innerHTML = opts; sel.dataset.sig = opts; }
    sel.value = ui.heatKey;
    await loadHeat(c);
  }
  const heatPick = () => { try { const a = JSON.parse(ui.heatKey || "[]"); return [String(a[0] || ""), String(a[1] || "")]; } catch { return ["", ""]; } };
  async function loadHeat(c) {
    const [page, state] = heatPick();
    const my = ++heat.gen;
    setupFrame();
    try {
      const d = await data("heat", rangeArgs({ page, state }), c && c.signal);
      if (my !== heat.gen) return;
      heat.points = arr(d.points); heat.n = n0(d.n);
      drawHeat();
    } catch (e) {
      if (e instanceof AuthError || (e && e.name === "AbortError")) throw e;
      if (my !== heat.gen) return;
      heat.points = []; heat.n = 0;
      const cnt = $("heatCount"); if (cnt) cnt.textContent = "Couldn't load the taps for this screen.";
      if (c) throw e;
    }
  }
  function setupFrame() {
    const box = $("heatBox"); if (!box) return;
    const [page, state] = heatPick();
    const desk = !!ui.heatDesk, url = PREVIEW_PAGES.has(page) ? previewUrl(page, state) : null;
    document.querySelectorAll("#heatBody [data-dev]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.dev === "desk") === desk)));
    box.className = desk ? "phone desk" : "phone";
    $("heatWrap").classList.toggle("wide", desk);
    if (heat.box !== box || heat.url !== url || heat.desk !== desk) {
      if (heat.ro) heat.ro.disconnect();
      box.innerHTML = "";
      heat.frame = null;
      if (url) {
        const f = document.createElement("iframe");
        f.src = url; f.title = `Preview of ${where(page, state)}`; f.tabIndex = -1; f.setAttribute("aria-hidden", "true");
        f.setAttribute("sandbox", "allow-scripts allow-same-origin"); f.setAttribute("referrerpolicy", "same-origin");
        box.appendChild(f); heat.frame = f;
      }
      const cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true");
      box.appendChild(cv);
      heat.box = box; heat.canvas = cv; heat.url = url; heat.desk = desk;
      let w = 0;
      heat.ro = new ResizeObserver(() => { if (Math.abs(box.clientWidth - w) > 1) { w = box.clientWidth; drawHeat(); } });
      heat.ro.observe(box);
      cleanups.push(() => { if (heat.ro) heat.ro.disconnect(); heat.ro = null; heat.box = null; });
    }
    const note = $("heatNote");
    if (note) {
      const bits = [];
      if (page === "/") bits.push("Landing taps are placed by where they were on screen, not on the page, so they're approximate.");
      if (page === "/app" && /^tab_/.test(state || "")) bits.push(`The ${String(state).slice(4)} tab can't be opened on its own, so the main screen is shown behind these taps.`);
      if (!url) bits.push("There's no preview for this page, so the taps are drawn on a blank screen.");
      bits.push("Positions are a share of each visitor's screen, so different screen sizes line up only roughly.");
      note.textContent = bits.join(" ");
    }
  }
  function drawHeat() {
    const box = heat.box, cv = heat.canvas; if (!box || !cv || !box.isConnected) return;
    const desk = !!ui.heatDesk, W0 = desk ? 1440 : 390, H0 = desk ? 900 : 844;
    const cs = getComputedStyle(box), bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
    const w = box.clientWidth; if (!w) return;
    const s = w / W0, cw = W0 * s, ch = H0 * s;
    box.style.aspectRatio = "auto"; box.style.height = `${ch + bt + bb}px`;
    if (heat.frame) { Object.assign(heat.frame.style, { width: `${W0}px`, height: `${H0}px`, transform: `scale(${s})` }); }
    Object.assign(cv.style, { width: `${cw}px`, height: `${ch}px`, right: "auto", bottom: "auto" });
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cw, ch);
    const pts = heat.points.filter((p) => (p[3] === "desktop") === desk);
    const ink = HEAT_INK, warn = HEAT_DEAD, red = HEAT_RAGE; // the previewed pages are light-only, so fixed colours
    const r = Math.max(4, (desk ? 18 : 11) * s * (desk ? 1 : 1.6));
    const counts = [0, 0, 0];
    ctx.globalCompositeOperation = "source-over";
    for (const kind of [0, 1, 2]) {
      for (const p of pts) {
        if (n0(p[2]) !== kind) continue;
        const x = (n0(p[0]) / 100) * cw, y = (n0(p[1]) / 100) * ch;
        if (x < -r || y < -r || x > cw + r || y > ch + r) continue;
        counts[kind]++;
        ctx.beginPath(); ctx.arc(x, y, kind === 2 ? r * 1.2 : r, 0, Math.PI * 2);
        if (kind === 2) { ctx.globalAlpha = 0.85; ctx.lineWidth = 2; ctx.strokeStyle = red; ctx.stroke(); }
        else { ctx.globalAlpha = kind === 1 ? 0.35 : 0.18; ctx.fillStyle = kind === 1 ? warn : ink; ctx.fill(); }
      }
    }
    ctx.globalAlpha = 1;
    const other = heat.points.length - pts.length;
    const leg = $("heatLegend");
    if (leg) leg.innerHTML = `<span><i style="background:${ink};box-shadow:0 0 0 1px var(--ink3)"></i>Tap ${esc(fmt(counts[0]))}</span><span><i style="background:${warn}"></i>Dead tap ${esc(fmt(counts[1]))}</span><span><i class="ring"></i>Rage tap ${esc(fmt(counts[2]))}</span>`;
    const cnt = $("heatCount");
    if (cnt) {
      const dev = desk ? "laptop" : "phone", alt = desk ? "phone" : "laptop";
      cnt.textContent = !heat.points.length ? `No taps on this screen ${RANGE_WORDS[S.range]}.`
        : !pts.length ? `No ${dev} taps on this screen. ${plural(other, alt + " tap")} — switch to ${alt === "laptop" ? "Laptop" : "Phone"} to see them.`
        : `${plural(pts.length, dev + " tap")} on this screen${other ? `, plus ${fmt(other)} on ${alt === "laptop" ? "laptops" : "phones"}` : ""}${heat.n >= 4000 ? " (the latest 4,000)" : ""}.`;
    }
  }

  // ------------------------------------------------------------------ Visitors and the visitor drawer
  const STAGE_TAG = { "saw suggestion": "m", "finished tour": "m" };
  function visitorRows(list) {
    const q = ui.q.trim().toLowerCase();
    const shown = q ? list.filter((v) => [v.name, v.ip, v.device, v.os, v.browser, v.visitor].some((x) => x && String(x).toLowerCase().includes(q))) : list;
    const cols = [{ h: "Name" }, { h: "Stage" }, { h: "Role" }, { h: "Wearable" }, { h: "Device" }, { h: "Sessions", n: true }, { h: "Events", n: true },
      { h: "Minutes", n: true }, { h: "First seen" }, { h: "Last seen" }, { h: "QR" }, { h: "Errors", n: true }];
    const rows = shown.map((v) => [
      v.name ? esc(v.name) : `<span class="muted">—</span> <span class="tiny muted mono">${esc(shortId(v.visitor))}</span>`,
      tag(v.stage || "landing only", STAGE_TAG[v.stage] || ""),
      esc(v.role ? roleLabel(v.role) : "—"), esc(v.wearable ? wearLabel(v.wearable) : "—"),
      esc([v.device, v.os, v.browser].filter(Boolean).join(" · ") || "—"),
      esc(fmt(v.sessions)), esc(fmt(v.events)), esc(v.minutes == null ? "—" : fmt(v.minutes, 1)),
      `<span style="white-space:nowrap">${esc(when(v.first))}</span>`, `<span style="white-space:nowrap">${esc(ago(v.last))}</span>`,
      v.qr ? tag("QR", "m") : "", n0(v.errors) ? tag(fmt(v.errors), "w") : esc("0"),
    ]);
    const msg = list.length ? `Nobody matches "${ui.q.trim()}".` : `No visitors ${RANGE_WORDS[S.range]} yet.`;
    return { html: table(cols, rows, { empty: msg, rowAttr: (i) => ` class="click" tabindex="0" data-k="v:${esc(shown[i].visitor)}" data-vis="${esc(shown[i].visitor)}"` }), n: shown.length };
  }
  function renderVisitors(d) {
    ui.visitors = arr(d).map(obj);
    if (!$("vq")) {
      view.innerHTML = `<section class="card"><h2>Visitors</h2><p class="sub" id="vsub"></p>
        <div class="row"><label class="vh" for="vq">Search visitors</label><input type="search" id="vq" data-k="vq" placeholder="Search name, city, IP or device" autocomplete="off" spellcheck="false"></div>
        <div id="vt"></div></section>`;
      $("vq").value = ui.q;
      $("vq").addEventListener("input", (e) => { ui.q = e.target.value; paint(); });
    }
    function paint() {
      const r = visitorRows(ui.visitors);
      $("vt").innerHTML = r.html;
      $("vsub").textContent = ui.visitors.length ? `${plural(ui.visitors.length, "person", "people")} ${RANGE_WORDS[S.range]}${ui.q.trim() ? `, ${fmt(r.n)} shown` : ""}${ui.visitors.length >= 500 ? " (the latest 500)" : ""}. Tap a row for their timeline.` : `Everyone who visited ${RANGE_WORDS[S.range]}.`;
    }
    paint();
  }
  // open a visitor's drawer from any row with data-vis (Visitors table, or the live list on Pulse)
  function rowOpen(e) {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    const tr = e.target.closest("tr[data-vis]"); if (!tr || !view.contains(tr)) return;
    if (e.type === "keydown") e.preventDefault();
    const id = tr.dataset.vis;
    const known = ui.visitors.find((v) => v.visitor === id);
    openVisitor(known || { visitor: id }, tr);
  }
  view.addEventListener("click", rowOpen);
  view.addEventListener("keydown", rowOpen);

  const HIDDEN_EVENTS = new Set(["movement", "hb"]);
  function evDetail(e) {
    const bits = [];
    const w = where(e.page, e.state);
    if (w) bits.push(esc(w));
    if (e.target) bits.push(`<span class="d">${esc(e.target)}</span>`);
    if (e.value != null && e.value !== "" && !(e.event === "screen_view" && e.value === e.state)) bits.push(`<span class="d">${esc(e.value)}</span>`);
    if (e.dwell != null && ["screen_leave", "attention", "tab_hidden", "page_exit", "active"].includes(e.event)) bits.push(`<span class="d">${esc(dur(n0(e.dwell) / 1000))}</span>`);
    if (e.scroll != null && ["screen_leave", "scroll_depth", "scroll", "page_exit"].includes(e.event)) bits.push(`<span class="d">scroll ${esc(fmt(e.scroll))}%</span>`);
    if (e.x != null && e.y != null && /tap/.test(e.event || "")) bits.push(`<span class="d">at ${esc(fmt(e.x, 1))}%, ${esc(fmt(e.y, 1))}%</span>`);
    return bits.join(" · ") || `<span class="d">—</span>`;
  }
  function timeline(events) {
    if (!events.length) return empty("No events for this visitor.");
    const shown = ui.showMove ? events : events.filter((e) => !HIDDEN_EVENTS.has(e.event));
    if (!shown.length) return empty("Only movement and heartbeats so far.");
    const groups = [], by = new Map();
    for (const e of shown) {
      const k = e.session || "—";
      if (!by.has(k)) { const g = { k, list: [] }; by.set(k, g); groups.push(g); }
      by.get(k).list.push(e);
    }
    return `<div class="tl">${groups.map((g) => {
      const first = g.list[g.list.length - 1], last = g.list[0];
      return `<div class="ses">Session ${esc(shortId(g.k))} · ${esc(when(first.at))} to ${esc(tShort(last.at))} · ${esc(plural(g.list.length, "event"))}</div>${g.list.map((e) => `<div class="ev"><span class="mono tiny">${esc(tSec(e.at))}</span><span class="k">${esc(e.event || "—")}</span><span>${evDetail(e)}</span></div>`).join("")}`;
    }).join("")}</div>`;
  }
  async function openVisitor(v, opener) {
    const id = v.visitor;
    const title = v.name ? String(v.name) : `Visitor ${shortId(id)}`;
    openDrawer(`<div class="hd"><h2 id="dTitle">${esc(title)}</h2><button class="iconbtn" type="button" data-close>Close</button></div>
      <dl class="sum" id="dSum"></dl>
      <label class="chk" style="margin:0 0 6px"><input type="checkbox" id="dMove"${ui.showMove ? " checked" : ""}> <span id="dMoveL">Show movement and heartbeats</span></label>
      <div id="dTl"><p class="empty">Loading their timeline…</p></div>`, opener, "dTitle");
    panel.dataset.vis = id; // a late answer for someone else is dropped
    const sum = (latest) => {
      const s = Object.assign({}, latest || {}, Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && x !== "")));
      const rows = [
        ["IP (spam and abuse limits only)", s.ip], ["Device", [s.device, s.os, s.browser].filter(Boolean).join(" · ")],
        ["Viewport", s.viewport], ["Stage", s.stage], ["Role", s.role ? roleLabel(s.role) : ""], ["Wearable", s.wearable ? wearLabel(s.wearable) : ""],
        ["First seen", s.first ? when(s.first) : ""], ["Last seen", s.last ? `${when(s.last)} (${ago(s.last)})` : ""],
        ["Visits", s.sessions != null ? `${plural(s.sessions, "session")} · ${plural(s.events, "event")}` : ""], ["Visitor id", id],
      ].filter((r) => r[1]);
      const el = $("dSum"); if (el) el.innerHTML = rows.map((r) => `<dt>${esc(r[0])}</dt><dd${r[0] === "IP" || r[0] === "Visitor id" ? ' class="mono tiny"' : ""}>${esc(r[1])}</dd>`).join("");
    };
    sum(null);
    let events = [];
    const paint = () => {
      const tl = $("dTl"); if (!tl) return;
      const hidden = events.filter((e) => HIDDEN_EVENTS.has(e.event)).length;
      $("dMoveL").textContent = `Show movement and heartbeats${hidden ? ` (${fmt(hidden)})` : ""}`;
      tl.innerHTML = timeline(events) + (events.length >= 1500 ? `<p class="note">Showing their latest 1,500 events.</p>` : "");
    };
    $("dMove").addEventListener("change", (e) => { ui.showMove = e.target.checked; paint(); });
    try {
      const d = await data("visitor", { visitor: id, tests: S.tests });
      if (!$("dTl") || $("panel").dataset.vis !== id) return;
      events = arr(d.events).map(obj);
      const latest = events.find((e) => e.ip || e.device) || null;
      if (!v.name) { const nm = events.find((e) => e.name); if (nm) $("dTitle").textContent = nm.name; }
      sum(latest);
      paint();
    } catch (e) {
      if (e instanceof AuthError) return;
      const tl = $("dTl"); if (tl) tl.innerHTML = empty("Couldn't load their timeline. Close and try again.");
    }
  }

  // ------------------------------------------------------------------ the drawer
  const drawer = $("drawer"), panel = $("panel");
  let opener = null;
  function openDrawer(html, from, labelId) {
    opener = from || document.activeElement;
    panel.innerHTML = html;
    delete panel.dataset.vis;
    if (labelId) { panel.setAttribute("aria-labelledby", labelId); panel.removeAttribute("aria-label"); }
    drawer.hidden = false;
    document.body.style.overflow = "hidden";
    const f = panel.querySelector("[data-close]"); if (f) f.focus();
  }
  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.hidden = true; panel.innerHTML = ""; delete panel.dataset.vis;
    document.body.style.overflow = "";
    if (opener && opener.isConnected) opener.focus();
    else if (opener && opener.dataset && opener.dataset.k) { const el = [...view.querySelectorAll("[data-k]")].find((x) => x.dataset.k === opener.dataset.k); if (el) el.focus(); }
    opener = null;
  }
  drawer.addEventListener("click", (e) => { if (e.target === drawer || e.target.closest("[data-close]")) closeDrawer(); });
  document.addEventListener("keydown", (e) => {
    if (drawer.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); closeDrawer(); return; }
    if (e.key === "Tab") { // keep focus inside the drawer
      const f = [...panel.querySelectorAll("button,input,select,textarea,a[href],[tabindex]:not([tabindex='-1'])")].filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // ------------------------------------------------------------------ Devices (no location since 2026-12-01)
  function renderDevices(d) {
    const dev = arr(d.devices), vps = arr(d.viewports), src = arr(d.sources), prefs = obj(d.prefs);
    const devT = table([{ h: "Device" }, { h: "OS" }, { h: "Browser" }, { h: "People", n: true }],
      dev.map((r) => [esc(r[0] || "—"), esc(r[1] || "—"), esc(r[2] || "—"), esc(fmt(r[3]))]), { empty: `No visitors ${RANGE_WORDS[S.range]} yet.` });
    const vpB = bars(vps.map((r) => ({ label: r[0] ? String(r[0]).replace("x", " × ") : "Unknown", n: n0(r[1]), val: plural(r[1], "person", "people") })), { empty: `No visitors ${RANGE_WORDS[S.range]} yet.` });
    const srcB = bars(src.map((r) => ({ label: String(r[0] || "Unknown"), n: n0(r[1]), val: plural(r[1], "person", "people") })), { mint: true, empty: `No page views ${RANGE_WORDS[S.range]} yet.` });
    view.innerHTML = `<div class="stack">
      <div class="kpis">${kpi("Use dark mode", fmt(prefs.dark), false, "people")}${kpi("Reduce motion", fmt(prefs.reduce_motion), false, "people")}${kpi("Came back", fmt(prefs.returning), false, "people seen before on this browser")}</div>
      <div class="grid g2">
        ${card("Devices", "People by device, system and browser", devT)}
        ${card("How they arrived", "QR code, typed or bookmarked, or a link from another site", srcB)}
        ${card("Screen sizes", "Browser window sizes in CSS pixels", vpB)}
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ Health
  const lcpTag = (ms) => { const n = num(ms); return n === null ? "" : n <= 2500 ? tag("good", "m") : n <= 4000 ? tag("ok") : tag("poor", "w"); };
  const clsTag = (v) => { const n = num(v); return n === null ? "" : n <= 0.1 ? tag("good", "m") : n <= 0.25 ? tag("ok") : tag("poor", "w"); };
  function renderHealth(d) {
    const lcp = arr(d.lcp), cls = arr(d.cls), slow = arr(d.slow), load = arr(d.load), errors = arr(d.errors);
    const ms = (v) => (num(v) === null ? "—" : `${fmt(Math.round(num(v)))} ms`);
    const lcpT = table([{ h: "Page" }, { h: "p50", n: true }, { h: "p75", n: true }, { h: "" }, { h: "Samples", n: true }],
      lcp.map((r) => [esc(pageLabel(r[0])), esc(ms(r[1])), esc(ms(r[2])), lcpTag(r[2]), esc(fmt(r[3]))]), { empty: `No page loads measured ${RANGE_WORDS[S.range]} yet.` });
    const clsT = table([{ h: "Page" }, { h: "p75", n: true }, { h: "" }, { h: "Samples", n: true }],
      cls.map((r) => [esc(pageLabel(r[0])), esc(fmt(r[1], 3)), clsTag(r[1]), esc(fmt(r[2]))]), { empty: `No layout shift measured ${RANGE_WORDS[S.range]} yet.` });
    const loadT = table([{ h: "Page" }, { h: "p50", n: true }, { h: "Samples", n: true }],
      load.map((r) => [esc(pageLabel(r[0])), esc(ms(r[1])), esc(fmt(r[2]))]), { empty: `No page loads measured ${RANGE_WORDS[S.range]} yet.` });
    const slowT = table([{ h: "Page" }, { h: "Interaction" }, { h: "Count", n: true }, { h: "Slowest", n: true }],
      slow.map((r) => [esc(pageLabel(r[0])), trunc(r[1], 200), esc(fmt(r[2])), esc(ms(r[3]))]), { empty: `No interactions slower than 100 ms ${RANGE_WORDS[S.range]}.` });
    const errT = table([{ h: "Message" }, { h: "Where" }, { h: "Count", n: true }, { h: "People", n: true }, { h: "Last seen" }],
      errors.map((r) => [trunc(r[0], 320), trunc(r[1], 160), esc(fmt(r[2])), esc(fmt(r[4])), `<span style="white-space:nowrap">${esc(when(r[3]))}</span>`]), { empty: `No JS errors ${RANGE_WORDS[S.range]}.` });
    const errCount = errors.reduce((a, r) => a + n0(r[2]), 0);
    view.innerHTML = `<div class="stack">
      <div class="kpis">${kpi("JS errors", fmt(errCount), errCount > 0)}${kpi("Turned analytics off", fmt(d.opted_out), false, "people")}</div>
      <div class="grid g2">
        ${card("Largest paint (LCP)", "Time until the main content showed. Good is 2,500 ms or less at p75; over 4,000 ms is poor.", lcpT)}
        ${card("Layout shift (CLS)", "How much the page jumped while loading. Good is 0.1 or less at p75.", clsT)}
        ${card("Full load", "Time until the page finished loading, median", loadT)}
        ${card("Slow interactions", "Taps and keys that took over 100 ms to respond", slowT)}
      </div>
      ${card("JS errors", "Grouped by message and file", errT)}
    </div>`;
  }

  // ------------------------------------------------------------------ Study: real sessions, the two arms side by side
  function renderStudy(d) {
    const arms = arr(d.arms), A = (k) => obj(arms.find((a) => a.arm === k)), H = A("halftime"), P = A("pomodoro");
    const sessions = arr(d.sessions), sus = arr(d.sus), consent = obj(d.consent), push = obj(d.push), jobs = obj(d.jobs);
    const total = n0(H.sessions) + n0(P.sessions);
    const rate = (a, k) => (n0(a.suggested) ? `${fmt(a[k])} (${pct(a[k], a.suggested)})` : "—");
    const of3 = (a, keys) => keys.map((k) => fmt(a[k])).join(" / ");
    const score = (a) => (n0(a.score_n) ? `${fmt(a.score_avg, 1)}${num(a.score_sd) !== null ? " ± " + fmt(a.score_sd, 1) : ""} (n=${fmt(a.score_n)})` : "no scores yet");
    const rows = [
      ["Sessions started", fmt(H.sessions), fmt(P.sessions)],
      ["People", fmt(H.people), fmt(P.people)],
      ["Sessions ended properly", `${fmt(H.ended)} (${pct(H.ended, H.sessions)})`, `${fmt(P.ended)} (${pct(P.ended, P.sessions)})`],
      ["Check-ins finished", `${fmt(H.checkins)} (${pct(H.checkins, H.sessions)})`, `${fmt(P.checkins)} (${pct(P.checkins, P.sessions)})`],
      ["Study time, average", H.avg_min == null ? "—" : fmt(H.avg_min, 1) + " min", P.avg_min == null ? "—" : fmt(P.avg_min, 1) + " min"],
      ["Study time, median", H.median_min == null ? "—" : fmt(H.median_min, 1) + " min", P.median_min == null ? "—" : fmt(P.median_min, 1) + " min"],
      ["Planned length, average", H.avg_planned == null ? "—" : fmt(H.avg_planned, 1) + " min", P.avg_planned == null ? "—" : fmt(P.avg_planned, 1) + " min"],
      ["Suggestions shown", fmt(H.suggested), fmt(P.suggested)],
      ["… opened from a notification", rate(H, "via_push"), rate(P, "via_push")],
      ["… break taken", rate(H, "taken"), rate(P, "taken")],
      ["… kept going / skipped", rate(H, "kept"), rate(P, "kept")],
      ["… snoozed", rate(H, "snoozed"), "—"],
      ["… tapped “Looks wrong”", rate(H, "wrong_taps"), rate(P, "wrong_taps")],
      ["Breaks started by hand", fmt(H.manual_breaks), fmt(P.manual_breaks)],
      ["Better place to study: yes / no / can't say", of3(H, ["place_yes", "place_no", "place_unsure"]), of3(P, ["place_yes", "place_no", "place_unsure"])],
      ["Break timing: too soon / spot on / too late", of3(H, ["timing_soon", "timing_spot", "timing_late"]), of3(P, ["timing_soon", "timing_spot", "timing_late"])],
      ["Break timing, average (−1 too soon … +1 too late)", H.timing_n ? fmt(H.timing_avg, 2) : "—", P.timing_n ? fmt(P.timing_avg, 2) : "—"],
      ["Finished what they planned (before Dec 6): yes / mostly / no", of3(H, ["fin_yes", "fin_mostly", "fin_no"]), of3(P, ["fin_yes", "fin_mostly", "fin_no"])],
      ["Felt wrong: no / timing / reason", of3(H, ["wrong_no", "wrong_timing", "wrong_reason"]), of3(P, ["wrong_no", "wrong_timing", "wrong_reason"])],
      ["Study-task score (main outcome)", score(H), score(P)],
      // distraction apps and sites (Mac only, and only once something is picked): minutes left out of study (ADR-005)
      ["Sessions that measured distraction (Mac, something picked)", fmt(H.distract_n), fmt(P.distract_n)],
      ["… with any distraction minutes", n0(H.distract_n) ? `${fmt(H.distract_any)} (${pct(H.distract_any, H.distract_n)})` : "—", n0(P.distract_n) ? `${fmt(P.distract_any)} (${pct(P.distract_any, P.distract_n)})` : "—"],
      ["Distraction minutes per session, average", n0(H.distract_n) ? fmt(H.distract_avg, 1) + " min" : "—", n0(P.distract_n) ? fmt(P.distract_avg, 1) + " min" : "—"],
      ["… moved back to study (“was for studying”): sessions, minutes", n0(H.reclass_n) ? `${fmt(H.reclass_n)}, ${fmt(H.reclass_min)} min` : "—", n0(P.reclass_n) ? `${fmt(P.reclass_n)}, ${fmt(P.reclass_min)} min` : "—"],
      ["… as a share of study + distraction", H.distract_share == null ? "—" : fmt(100 * num(H.distract_share), 1) + "%", P.distract_share == null ? "—" : fmt(100 * num(P.distract_share), 1) + "%"],
    ];
    const armT = table([{ h: "" }, { h: "Halftime timing", n: true }, { h: "Fixed 25/5 timer", n: true }], rows.map((r) => [esc(r[0]), esc(r[1]), esc(r[2])]), { empty: "No sessions yet." });
    const armTag = (a) => `<span class="tag${a === "halftime" ? " m" : ""}">${a === "halftime" ? "Halftime" : "Fixed 25/5"}</span>`;
    const sesT = table([{ h: "Started" }, { h: "Who" }, { h: "#", n: true }, { h: "Arm" }, { h: "Planned", n: true }, { h: "Studied", n: true }, { h: "Suggested", n: true }, { h: "Taken", n: true }, { h: "Sleep" }, { h: "Notified" }, { h: "Check-in" }, { h: "Felt wrong" }, { h: "Score", n: true }],
      sessions.map((r) => [`<span style="white-space:nowrap">${esc(when(r.started))}</span>`, esc(who(r.name, r.visitor)) + (r.qa ? ' <span class="tag w">test speed</span>' : ""), esc(fmt(r.n)), armTag(r.arm),
        esc(r.planned == null ? "—" : fmt(r.planned) + " min"), esc(r.minutes == null ? (r.ended ? "—" : "running or left") : fmt(r.minutes) + " min" + (n0(r.distract_min) ? ` · ${fmt(r.distract_min)} distracted` : "")), esc(fmt(r.suggested)), esc(fmt(r.taken)),
        esc(r.sleep_h == null ? (r.sleep_src === "wearable" ? "from a watch · not saved" : "left out") : fmt(r.sleep_h, 1) + " h · " + ({ wearable_sample: "sample", self: "typed" }[r.sleep_src] || "")), esc(r.push === "on" ? (n0(r.via_push) ? "opened it" : "on") : "no"),
        esc(!r.checked ? "no check-in" : r.place || r.timing != null ? [r.place ? { yes: "better place", no: "not better", unsure: "can't say" }[r.place] : "", r.timing == null ? "" : r.timing <= -0.2 ? "breaks too soon" : r.timing >= 0.2 ? "breaks too late" : "timing spot on"].filter(Boolean).join(" · ") : r.finished ? `finished: ${r.finished}` : "—"), esc(r.wrong || "—"), esc(r.score == null ? "—" : fmt(r.score, 1))]), { empty: `No real sessions ${RANGE_WORDS[S.range]} yet.` });
    const susAvg = sus.length ? sus.reduce((a, r) => a + n0(r.score), 0) / sus.length : null;
    const susT = table([{ h: "When" }, { h: "Who" }, { h: "Score (0–100)", n: true }, { h: "Answers 1–10" }, { h: "After sessions", n: true }],
      sus.map((r) => [esc(when(r.at)), esc(who(r.name, r.visitor)), esc(fmt(r.score, 1)), `<span class="mono">${esc(arr(r.answers).join(" "))}</span>`, esc(fmt(r.sessions))]), { empty: "No surveys yet. It is offered after a person's third session." });
    const kv = (o, labels) => table([{ h: "" }, { h: "People", n: true }], Object.keys(labels).filter((k) => o[k] != null).map((k) => [esc(labels[k]), esc(fmt(o[k]))]), { empty: "Nothing yet." });
    const jobT = table([{ h: "Notification" }, { h: "Count", n: true }], Object.keys(jobs).map((k) => [esc(({ sent: "Sent", pending: "Waiting", cancelled: "Cancelled (shown in the app, or the session ended)", failed: "Failed", expired: "Too late to send", claimed: "Sending now" })[k] || k), esc(fmt(jobs[k]))]), { empty: "No notifications queued yet." });
    view.innerHTML = `<div class="stack">
      <div class="kpis">${kpi("Real sessions", fmt(total))}${kpi("People", fmt(d.people))}${kpi("Did both arms", fmt(d.both_arms), false, "people")}${kpi("Check-ins", fmt(n0(H.checkins) + n0(P.checkins)))}${kpi("SUS average", susAvg === null ? "—" : fmt(susAvg, 1), false, plural(sus.length, "survey"))}${kpi("Phones with notifications", fmt(d.subs))}</div>
      ${card("Halftime timing vs the fixed 25/5 timer", "Each session is randomly given one arm (in pairs, so each person gets both). Sessions run at test speed are left out unless “Load tests” is ticked.", armT +
        `<p class="note">Taking a suggested break is a process measure, not proof it helped. With this few sessions, read these as a check that the logging works, not as a result.</p>`)}
      ${card("Sessions", "Newest first", `<div class="scroll">${sesT}</div>`)}
      <div class="grid g2">
        ${card("System Usability Scale", "Ten questions, offered after the third session. 68 is the usual “average” mark.", `<div class="scroll">${susT}</div>`)}
        ${card("Consent", "The choice on “Before your first session”", kv(consent, { agree: "Agreed and joined", decline: "Using it without sharing" }) + `<p class="note">${plural(d.deleted, "person", "people")} used “Delete my data” ${RANGE_WORDS[S.range]}.</p>`)}
        ${card("Notifications on each phone", "Latest state per person", kv(push, { on: "On", ask: "Not turned on yet", denied: "Blocked in Settings", install: "iPhone in Safari: needs the Home Screen app", unsupported: "Browser can't", server_off: "Server key not set" }))}
        ${card("Notification queue", "What the server did with each queued notification", jobT)}
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ Requests: people asking to join the test (2026-12-01)
  // From "Request access" on the landing page and the sign-in screen (until 2026-12-10, when sign-in opened to anyone).
  // Mac installs: each run of site/mac/install.sh (started → ok | failed at a step). All time; test runs left out.
  function installsHtml(i) {
    const STEP = { macos: "macOS too old", download: "download", unzip: "unzip", copy: "copying to Applications", start: "start" };
    const rows = arr(i.recent).map(obj).map((r) => [`<span style="white-space:nowrap">${esc(when(r.at))}</span>`,
      r.result === "ok" ? tag(r.update ? "updated" : "installed", "m") : r.result === "failed" ? tag(`failed: ${STEP[r.step] || r.step || "?"}`, "w") : tag("stopped"),
      esc(r.macos ? `macOS ${r.macos}` : "—"), esc(r.arch === "arm64" ? "Apple chip" : r.arch === "x86_64" ? "Intel" : r.arch || "—")]);
    return `<div class="kpis">${kpi("Installed", fmt(n0(i.new)), false, "new Macs")}${kpi("Updated", fmt(n0(i.updates)))}${kpi("Failed", fmt(n0(i.failed)), n0(i.failed) > 0)}${kpi("Stopped", fmt(n0(i.stopped)), false, "started, never finished")}</div>
      ${card("Mac installs", "Every run of the one-line installer, all time. A run that started but never reported back was stopped (Ctrl-C, the Mac slept or lost the internet). Updates are runs on a Mac that already had Halftime.",
        table([{ h: "When" }, { h: "Result" }, { h: "macOS" }, { h: "Chip" }], rows, { empty: "No installs yet. They appear here when someone runs the install line." }))}`;
  }

  function renderRequests(d) {
    const rows = arr(d.rows), c = obj(d.counts), tr = { whoop: "WHOOP", fitbit: "Fitbit", none: "None" };
    const fresh = rows.filter((r) => r.status === "new").map((r) => r.email);
    const act = (r) => r.status === "new"
      ? `<button type="button" class="btn sm" data-req="${esc(r.id)}" data-st="added">Mark added</button> <button type="button" class="btn sm ghost" data-req="${esc(r.id)}" data-st="declined">Decline</button>`
      : `${tag(r.status === "added" ? "added" : "declined", r.status === "added" ? "m" : "")} <button type="button" class="linkbtn" data-req="${esc(r.id)}" data-st="new">Undo</button>`;
    const t = table([{ h: "When" }, { h: "Google email" }, { h: "Tracker" }, { h: "Tracker email" }, { h: "Note" }, { h: "From" }, { h: "" }],
      rows.map((r) => [`<span style="white-space:nowrap">${esc(when(r.updated || r.at))}</span>`, `<b>${esc(r.email)}</b>`, esc(tr[r.tracker] || r.tracker), esc(r.tracker_email || "—"), trunc(r.note, 260), esc(r.source || "—"), act(r)]),
      { empty: "No requests yet. They appear here when someone uses Request access on the landing page or the sign-in screen." });
    view.innerHTML = `<div class="stack">
      <div class="kpis">${kpi("New", fmt(c.new), n0(c.new) > 0, "waiting to be added")}${kpi("Added", fmt(c.added))}${kpi("Declined", fmt(c.declined))}</div>
      ${card("Requests to join", "Since 2026-12-10 anyone can sign up with Google, so nobody needs adding (once the Google app is published). Older requests stay here; reply if they asked something, then mark them.",
        `${fresh.length ? `<p style="margin:0 0 12px"><button type="button" class="btn sm" id="req-copy">Copy the ${fresh.length} new email${fresh.length === 1 ? "" : "s"}</button></p>` : ""}${t}`)}
      ${installsHtml(obj(d.installs))}
    </div>`;
    const copy = $("req-copy");
    if (copy) copy.onclick = () => { const txt = fresh.join(", "); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { copy.textContent = "Copied"; }, () => { prompt("Copy these emails:", txt); }); };
    view.querySelectorAll("[data-req]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try { await data("requests", { set: { id: Number(b.dataset.req), status: b.dataset.st } }); } catch (e) { console.error("[admin] request", e); }
      load(true);
    }));
  }

  // ------------------------------------------------------------------ Issues, People, Journey (2026-12-01)
  // Issues: every problem people hit (script errors, failed requests, server errors, rage taps, failed sign-ins and
  // tracker connections, "Looks wrong", written reports), grouped. Mark one fixed; if it happens again it reopens.
  // People: one row per Google login (a coded id; the server never keeps emails) or per browser before sign-in.
  // Journey: /v2 from "Agree and join" to the survey, and where each person stopped.
  const KIND = { error: ["Error", "w"], failure: ["Failed", "w"], friction: ["Friction", ""], report: ["Report", "m"], review: ["Chat review", "m"] };
  const kindTag = (k) => tag((KIND[k] || [k || "—"])[0], (KIND[k] || [])[1] || "");
  const STATUS_TAG = { open: "w", fixed: "m", ignored: "" };
  // signed-in people's names and emails, from their profile rows (C6, 2026-12-01; admins only)
  const PROFILES = new Map();
  async function loadProfiles() {
    try { const r = await call("data", { view: "profiles", args: {} }); if (r.status === 200) for (const p of arr(r.data.rows)) PROFILES.set(p.person, p); } catch {}
  }
  const personLabel = (pid) => {
    if (!pid) return "—";
    if (pid.startsWith("v:")) return `Browser ${String(pid).slice(2, 8)}`;
    const p = PROFILES.get(pid), code = `Person ${String(pid).slice(2, 8)}`;
    if (!p) return code;
    const who = p.name || p.email ? `${p.name || p.email}${p.email && p.name ? ` (${p.email})` : ""}` : "";
    return [who, p.username ? `@${p.username}` : "", code].filter(Boolean).join(" · ");
  };
  const clientLabel = (c) => !c ? "—" : c === "web" ? "Browser" : c === "pwa" ? "Home Screen app" : c === "server" ? "Server" : c.startsWith("mac ") ? `Mac app ${c.slice(4)}` : c;
  const screenLabel = (s) => String(s || "").replace(/^v2_/, "").replace(/^sheet_/, "sheet: ").replace(/_/g, " ") || "—";
  const mmss = (ms) => { const s = Math.round(n0(ms) / 1000); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${fmt(s / 3600, 1)} h`; };
  ui.issueStatus = ui.issueStatus || "open";

  function renderIssues(d) {
    const counts = obj(d.counts), list = arr(d.list).map(obj);
    const seg = ["open", "fixed", "ignored", "all"].map((s) => `<button type="button" data-ist="${s}" aria-pressed="${ui.issueStatus === s}">${esc(s[0].toUpperCase() + s.slice(1))}${s !== "all" ? ` ${fmt(n0(counts[s]))}` : ""}</button>`).join("");
    const cols = [{ h: "Kind" }, { h: "What" }, { h: "Where" }, { h: "Times", n: true }, { h: "People", n: true }, { h: "Last" }, { h: "First" }, { h: "Status" }];
    const rows = list.map((i) => [kindTag(i.kind), trunc(i.title, 420), `<span class="tiny">${esc(screenLabel(String(i.where || "").split(" · ").pop()))}</span>`, esc(fmt(i.count)), esc(fmt(i.people)),
      `<span style="white-space:nowrap">${esc(ago(i.last))}</span>`, `<span style="white-space:nowrap">${esc(when(i.first))}</span>`,
      tag(i.status, STATUS_TAG[i.status]) + (n0(i.reopened) ? " " + tag(`back ${fmt(i.reopened)}×`, "w") : "")]);
    view.innerHTML = `<div class="kpis">${kpi("Open", fmt(n0(counts.open)), n0(counts.open) > 0)}${kpi("Fixed", fmt(n0(counts.fixed)))}${kpi("Ignored", fmt(n0(counts.ignored)))}</div>
      <section class="card" style="margin-top:14px"><h2>Issues</h2><p class="sub">Problems people ran into, grouped, newest first. This list ignores the time range: an open issue stays until it's fixed or ignored. A fixed issue that happens again reopens by itself. Tap one for each time it happened and what the person did just before.</p>
      <div class="seg" role="group" aria-label="Show issues" style="margin:4px 0 12px">${seg}</div>
      ${table(cols, rows, { empty: ui.issueStatus === "open" ? "No open issues. Nothing has gone wrong that isn't handled." : "None here.", rowAttr: (i) => ` class="click" tabindex="0" data-iss="${esc(list[i].id)}"` })}</section>`;
  }

  // what the drawer shows, kept in variables (not attributes on the drawer, which the click handler would match)
  const open = { iss: null, pid: null };
  async function openIssue(id, from) {
    openDrawer(`<div class="hd"><h2 id="dTitle">Issue</h2><button class="iconbtn" type="button" data-close>Close</button></div><div id="dBody"><p class="empty">Loading…</p></div>`, from, "dTitle");
    open.iss = String(id); open.pid = null;
    let d;
    try { d = await data("issue", { id: String(id), tests: S.tests }); } catch (e) { if (!(e instanceof AuthError) && $("dBody")) $("dBody").innerHTML = empty("Couldn't load it. Close and try again."); return; }
    if (open.iss !== String(id) || !$("dBody")) return;
    const i = obj(d.issue), occ = arr(d.occurrences).map(obj);
    $("dTitle").textContent = (KIND[i.kind] || [i.kind])[0];
    const trail = (t) => arr(t).map(obj).map((e) => `<div class="ev"><span class="mono tiny">${esc(tSec(e.at))}</span><span class="k">${esc(e.event)}</span><span>${esc(screenLabel(e.state))}${e.target ? ` · <span class="d">${esc(e.target)}</span>` : ""}${e.value ? ` · <span class="d">${esc(String(e.value).slice(0, 80))}</span>` : ""}</span></div>`).join("");
    $("dBody").innerHTML = `<p style="font-weight:600;margin:0 0 8px">${esc(i.title)}</p>
      <dl class="sum"><dt>Status</dt><dd>${tag(i.status, STATUS_TAG[i.status])}${i.fixed_at ? ` <span class="tiny muted">fixed ${esc(when(i.fixed_at))} by ${esc(i.fixed_by || "—")}</span>` : ""}${n0(i.reopened) ? ` ${tag(`came back ${fmt(i.reopened)}×`, "w")}` : ""}</dd>
        <dt>Happened</dt><dd>${esc(plural(i.count, "time"))} · ${esc(plural(arr(i.people).length, "person", "people"))}</dd><dt>First</dt><dd>${esc(when(i.first_seen))}</dd><dt>Last</dt><dd>${esc(when(i.last_seen))} (${esc(ago(i.last_seen))})</dd>
        ${i.where_ ? `<dt>Where</dt><dd>${esc(i.where_)}</dd>` : ""}</dl>
      <label class="small" for="iNote" style="display:grid;gap:6px;margin-top:10px">Note for the team (what was wrong, the commit that fixed it)<textarea id="iNote" rows="2" maxlength="500" style="border:1px solid var(--line);border-radius:10px;padding:8px;font:inherit">${esc(i.note || "")}</textarea></label>
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 4px">
        ${i.status !== "fixed" ? `<button class="btn" type="button" data-iset="fixed">Mark fixed</button>` : ""}
        ${i.status !== "ignored" ? `<button class="btn ghost" type="button" data-iset="ignored">Ignore</button>` : ""}
        ${i.status !== "open" ? `<button class="btn ghost" type="button" data-iset="open">Reopen</button>` : ""}
        <button class="btn ghost" type="button" data-iset="${esc(i.status)}">Save note</button></div>
      <h3 class="small" style="margin:18px 0 4px">Latest ${esc(plural(occ.length, "time"))} it happened</h3>
      ${occ.length ? occ.map((o) => `<div class="card" style="padding:12px;margin:8px 0">
        <p class="small" style="margin:0"><b>${esc(when(o.at))}</b> · <button type="button" class="linkish" data-pid="${esc(o.who)}">${esc(personLabel(o.who))}</button> · ${esc(clientLabel(o.client))} · ${esc(o.device || "—")}${o.viewport ? ` · ${esc(o.viewport)}` : ""}</p>
        <p class="small" style="margin:6px 0">${esc(screenLabel(String(o.where || "").split(" · ").pop()))}${o.target ? ` · <span class="mono tiny">${esc(o.target)}</span>` : ""}${o.value ? ` · <span class="mono tiny">${esc(o.value)}</span>` : ""}</p>
        ${obj(o.extra).text ? `<blockquote class="small" style="margin:6px 0;padding:8px 10px;border-left:3px solid var(--line);white-space:pre-wrap">${esc(obj(o.extra).text)}</blockquote>` : ""}
        ${arr(o.trail).length ? `<details><summary class="small">What they did just before (${esc(fmt(arr(o.trail).length))})</summary><div class="tl">${trail(o.trail)}</div></details>` : ""}</div>`).join("")
        : empty("No occurrences in the stored events (they may have been deleted with Delete my data).")}`;
  }
  async function setIssue(btn) {
    const id = open.iss; if (!id) return;
    btn.disabled = true;
    const note = $("iNote") ? $("iNote").value : null;
    const r = await call("issue", { id: Number(id), status: btn.dataset.iset, note });
    if (r.status === 401) { showLogin(); return; }
    if (r.status !== 200) { btn.disabled = false; btn.textContent = "Couldn't save, try again"; return; }
    await openIssue(id, opener);
    if (S.view === "issues") load(true);
  }

  function renderPeople(d) {
    const list = arr(d).map(obj);
    if (!$("pfind")) {
      view.innerHTML = `<section class="card"><h2>People</h2><p class="sub" id="psub"></p>
        <form class="row" id="pfind" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><label class="vh" for="pemail">Find a person by their Google email</label>
          <input type="search" id="pemail" data-k="pemail" placeholder="Find by Google email (not stored)" autocomplete="off" spellcheck="false" style="flex:1;min-width:220px"><button class="btn ghost" type="submit">Find</button></form>
        <p class="tiny muted" id="pmsg" style="margin:0 0 8px"></p><div id="pt"></div></section>`;
      $("pfind").addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = $("pemail").value.trim(); if (!email) return;
        const r = await call("find", { email });
        if (r.status === 401) { showLogin(); return; }
        if (!r.data.id) { $("pmsg").textContent = "That doesn't look like an email."; return; }
        $("pmsg").textContent = `Their code is ${r.data.id}. Opening…`;
        openPerson(r.data.id, $("pemail"));
      });
    }
    const cols = [{ h: "Person" }, { h: "App" }, { h: "Device" }, { h: "Last seen" }, { h: "First seen" }, { h: "Visits", n: true }, { h: "Active min", n: true },
      { h: "Sessions", n: true }, { h: "Breaks taken", n: true }, { h: "Not now", n: true }, { h: "Problems", n: true }, { h: "Reports", n: true }, { h: "Tracker" }, { h: "Last screen" }];
    const rows = list.map((p) => [
      `${esc(personLabel(p.pid))}${String(p.pid).startsWith("v:") ? ` <span class="tiny muted">not signed in</span>` : ""}`,
      esc(arr(p.clients).map(clientLabel).join(", ") || "—"), trunc(arr(p.devices).join(" | "), 200),
      `<span style="white-space:nowrap">${esc(ago(p.last))}</span>`, `<span style="white-space:nowrap">${esc(when(p.first))}</span>`,
      esc(fmt(p.visits)), esc(fmt(p.active_min)), esc(fmt(p.studies)), esc(fmt(p.taken)), esc(fmt(p.not_now)),
      n0(p.errors) + n0(p.friction) ? tag(fmt(n0(p.errors) + n0(p.friction)), "w") : "0", n0(p.reports) ? tag(fmt(p.reports), "m") : "0",
      esc(p.tracker ? wearLabel(p.tracker) : "—"), esc(screenLabel(p.last_screen))]);
    $("psub").textContent = `${plural(list.length, "person", "people")} ${RANGE_WORDS[S.range]}${list.length >= 500 ? " (the latest 500)" : ""}. "Active min" counts the minutes with any input. Tap a row for their visits, screens and full timeline.`;
    $("pt").innerHTML = table(cols, rows, { empty: `Nobody ${RANGE_WORDS[S.range]} yet.`, rowAttr: (i) => ` class="click" tabindex="0" data-k="p:${esc(list[i].pid)}" data-pid="${esc(list[i].pid)}"` });
  }

  async function openPerson(pid, from) {
    openDrawer(`<div class="hd"><h2 id="dTitle">${esc(personLabel(pid))}</h2><button class="iconbtn" type="button" data-close>Close</button></div>
      <dl class="sum" id="dSum"></dl><div id="dIss"></div><div id="dVis"></div>
      <label class="chk" style="margin:10px 0 6px"><input type="checkbox" id="dMove"${ui.showMove ? " checked" : ""}> <span>Show movement and heartbeats</span></label>
      <div id="dTl"><p class="empty">Loading…</p></div>`, from, "dTitle");
    open.pid = pid; open.iss = null;
    let d;
    try { d = await data("person", { id: pid, tests: S.tests }); } catch (e) { if (!(e instanceof AuthError) && $("dTl")) $("dTl").innerHTML = empty("Couldn't load them. Close and try again."); return; }
    if (open.pid !== pid || !$("dTl")) return;
    const s = obj(d.summary), visits = arr(d.visits).map(obj), iss = arr(d.issues).map(obj), events = arr(d.events).map(obj);
    if (!n0(s.events)) { $("dTl").innerHTML = empty("Nothing recorded for this person (or they deleted their data)."); return; }
    const rows = [["Code", pid], ["App", arr(s.clients).map(clientLabel).join(", ")], ["Devices", arr(s.devices).join(" | ")], ["Window sizes", arr(s.viewports).join(", ")],
      ["First seen", when(s.first)], ["Last seen", `${when(s.last)} (${ago(s.last)})`],
      ["Use", `${plural(s.visits, "visit")} · ${fmt(s.active_min)} active min · ${plural(s.events, "event")}`],
      ["Study", `${plural(s.studies, "session")} · ${fmt(s.taken)} breaks taken · ${fmt(s.not_now)} "Not now"`], ["Tracker", s.tracker ? wearLabel(s.tracker) : "—"]].filter((r) => r[1]);
    $("dSum").innerHTML = rows.map((r) => `<dt>${esc(r[0])}</dt><dd${r[0] === "Code" ? ' class="mono tiny"' : ""}>${esc(r[1])}</dd>`).join("");
    $("dIss").innerHTML = iss.length ? `<h3 class="small" style="margin:14px 0 4px">Problems they hit</h3>${iss.map((i) => `<p class="small" style="margin:4px 0">${kindTag(i.kind)} <button type="button" class="linkish" data-iss="${esc(i.id)}">${esc(i.title)}</button> ${tag(i.status, STATUS_TAG[i.status])} <span class="tiny muted">${esc(plural(i.count, "time"))} in all · ${esc(ago(i.last))}</span></p>`).join("")}` : "";
    $("dVis").innerHTML = `<h3 class="small" style="margin:14px 0 4px">Visits</h3>${visits.map((v) => `<div class="card" style="padding:10px 12px;margin:6px 0"><p class="small" style="margin:0"><b>${esc(when(v.start))}</b> to ${esc(tShort(v.end))} · ${esc(clientLabel(v.client))} · ${esc(v.device || "—")}${v.viewport ? ` · ${esc(v.viewport)}` : ""}${n0(v.problems) ? " " + tag(`${fmt(v.problems)} problem${n0(v.problems) === 1 ? "" : "s"}`, "w") : ""}</p>
      <p class="tiny" style="margin:6px 0 0;line-height:1.7">${arr(v.screens).length ? arr(v.screens).map((x) => `${esc(screenLabel(x[0]))} <span class="muted">${esc(mmss(x[1]))}</span>`).join(" → ") : `<span class="muted">${esc(plural(v.events, "event"))}, no screen changes</span>`}</p></div>`).join("") || empty("No visits.")}`;
    const paint = () => { if ($("dTl")) $("dTl").innerHTML = `<h3 class="small" style="margin:14px 0 4px">Everything, newest first</h3>${timeline(events)}${events.length >= 1500 ? `<p class="note">Their latest 1,500 events.</p>` : ""}`; };
    $("dMove").addEventListener("change", (e) => { ui.showMove = e.target.checked; paint(); });
    paint();
  }

  function renderJourney(d) {
    const steps = arr(d.steps).map(obj), base = Math.max(1, n0(d.people)), stopped = arr(d.stopped).map(obj);
    const label = (n) => (steps.find((s) => s.n === n) || {}).label || "Not joined";
    const drows = steps.map((s) => ({ label: `${s.n}. ${s.label}`, n: n0(s.people), val: `${fmt(s.people)} · ${pct(s.people, base)}`, drop: s.n > 1 && s.median_min != null ? `median ${dur(n0(s.median_min) * 60)} after joining` : "" }));
    const cols = [{ h: "Person" }, { h: "Got as far as" }, { h: "Last screen" }, { h: "Last seen" }];
    const rows = stopped.map((p) => [esc(personLabel(p.pid)), esc(label(n0(p.step))), esc(screenLabel(p.last_screen)), `<span style="white-space:nowrap">${esc(ago(p.last))}</span>`]);
    view.innerHTML = `<section class="card"><h2>Journey</h2><p class="sub">${esc(plural(d.people, "person", "people"))} joined ${esc(RANGE_WORDS[S.range])}: how many reached each step of /v2, and how long after joining (median).</p>${bars(drows, { base, empty: "Nobody has joined in this range yet." })}</section>
      <section class="card" style="margin-top:14px"><h2>Where each person is</h2><p class="sub">The furthest step each person reached in order, and the last screen they saw. Tap one for their visits and timeline.</p>
      ${table(cols, rows, { empty: "Nobody yet.", rowAttr: (i) => ` class="click" tabindex="0" data-pid="${esc(stopped[i].pid)}"` })}</section>`;
  }

  // clicks: an issue row or link, a person row or link, the status filter, and the issue drawer's buttons
  function insightClick(e) {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    const t = e.target;
    const st = t.closest && t.closest("[data-ist]");
    if (st && e.type === "click") { ui.issueStatus = st.dataset.ist; return load(true); }
    const set = t.closest && t.closest("[data-iset]");
    if (set && e.type === "click") return setIssue(set);
    const iss = t.closest && t.closest("[data-iss]");
    if (iss) { if (e.type === "keydown") e.preventDefault(); return openIssue(iss.dataset.iss, iss); }
    const p = t.closest && t.closest("[data-pid]");
    if (p) { if (e.type === "keydown") e.preventDefault(); return openPerson(p.dataset.pid, p); }
  }
  view.addEventListener("click", insightClick); view.addEventListener("keydown", insightClick);
  panel.addEventListener("click", insightClick);

  // ------------------------------------------------------------------ Evaluation and EDA (2026-12-10, Heramb, for the Dec 11 demo)
  // Evaluation: what people said about the break timing, and how each answer moved their break threshold T (real,
  // from halftime_admin_eval and halftime_admin_study), then a seeded SYNTHETIC group run through the same formula,
  // kept apart and labelled, then the input-extremes table from /how. EDA: who uses it, on what, and how.
  // Charts are SVG strings from assets/evaldata.js; every mark has a hover/focus tooltip (data-tip).
  const EV = () => window.HalftimeEval;
  const tip = document.createElement("div");
  tip.id = "tip"; tip.setAttribute("role", "tooltip"); tip.hidden = true;
  document.body.appendChild(tip);
  const showTip = (el, x, y) => {
    const t = el && el.getAttribute("data-tip");
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 8, x - r.width / 2))}px`;
    tip.style.top = `${Math.max(8, y - r.height - 12)}px`;
  };
  view.addEventListener("pointermove", (e) => { const el = e.target.closest && e.target.closest("[data-tip]"); if (el) showTip(el, e.clientX, e.clientY); else tip.hidden = true; });
  view.addEventListener("pointerleave", () => { tip.hidden = true; });
  view.addEventListener("focusin", (e) => { const el = e.target.closest && e.target.closest("[data-tip]"); if (!el) return; const b = el.getBoundingClientRect(); showTip(el, b.left + b.width / 2, b.top); });
  view.addEventListener("focusout", () => { tip.hidden = true; });

  const synthBadge = `<span class="tag w">SYNTHETIC</span>`;
  const realBadge = `<span class="tag m">REAL</span>`;
  const T_FMT = (y) => `${y.toFixed(2)} · ~${EV().minuteOf(y)} min`;
  const pairs = (a, label) => arr(a).map((r) => ({ label: label ? label(r[0]) : String(r[0] == null ? "—" : r[0]), n: n0(r[1]) }));
  const missingNote = (what) => `<p class="note">${tag("needs the database update", "w")} ${esc(what)} comes from <span class="mono">halftime_admin_eval</span>, which is written in tools/site/supabase.sql but not yet run on the database.</p>`;
  ui.evalWho = ui.evalWho || "";
  ui.synthSeed = ui.synthSeed || 20261210;

  // one person's (or a made-up person's) threshold as line points: x = session number, before the first and after each
  const linePts = (p) => [{ x: 0, y: p.start, tip: `Start: T ${p.start.toFixed(2)} (first break near minute ${EV().minuteOf(p.start)} with nothing else known)` }]
    .concat(p.points.map((q, i) => ({ x: i + 1, y: q.after, hollow: q.kind === "reconstructed" || q.kind === "test",
      tip: `Session ${i + 1}, ${tDay(q.at)}: T ${q.before.toFixed(2)} → ${q.after.toFixed(2)} (${q.why}${q.kind === "reconstructed" ? "; reconstructed from the answer" : ""})` })));

  function personCard(P) {
    if (!P.length) return empty("No Halftime-timing sessions in this range yet. Pick “All”, or tick “Load tests” to include test and fast-forwarded sessions.");
    if (!P.some((p) => p.who === ui.evalWho)) ui.evalWho = P[0].who;
    const sel = P.find((p) => p.who === ui.evalWho);
    const xMax = Math.max(...P.map((p) => p.points.length));
    const series = P.filter((p) => p !== sel).map((p) => ({ id: p.who, cls: "mute", mute: true, pts: linePts(p) })).concat([{ id: sel.who, cls: "s1", pts: linePts(sel) }]);
    const opts = P.map((p) => `<option value="${esc(p.who)}"${p === sel ? " selected" : ""}>${esc(personLabel(p.who))} · ${plural(p.sessions, "session")}</option>`).join("");
    const rows = sel.points.map((q, i) => [esc(String(i + 1)), `<span style="white-space:nowrap">${esc(when(q.at))}</span>`, esc(q.before.toFixed(2)), esc(q.after.toFixed(2)),
      esc(q.change === 0 ? "—" : `${q.change > 0 ? "+" : ""}${q.change.toFixed(2)} (break ${q.change > 0 ? "later" : "earlier"})`), esc(q.why),
      q.kind === "logged" ? tag("logged", "m") : q.kind === "reconstructed" ? tag("reconstructed") : q.kind === "test" ? tag("test", "w") : tag("no change")]);
    return `<div class="row"><label class="small">Person <select data-k="eval-who" id="eval-who">${opts}</select></label></div>
      ${EV().svg.line(series, { left: 96, ticks: [0.3, 0.4, 0.5, 0.6], refs: [{ y: window.HalftimeBreak.T0, label: "start 0.40" }], xMax, yFmt: T_FMT, label: `Break threshold for ${personLabel(sel.who)} over ${sel.sessions} sessions` })}
      <div class="legend"><span><i class="s1"></i>${esc(personLabel(sel.who))}</span>${P.length > 1 ? `<span><i class="mute"></i>everyone else</span>` : ""}<span><i class="hollow"></i>reconstructed or test (T not stored)</span><span><i class="dash"></i>where everyone starts (0.40)</span></div>
      <p class="note">Higher T = a later first break. Each “too soon” answer raises T by up to 0.04, each “too late” lowers it; “Not now” raises it 0.02, a break taken early lowers it 0.02. T stays between 0.25 and 0.60.</p>
      ${table([{ h: "#", n: true }, { h: "Session" }, { h: "T before", n: true }, { h: "T after", n: true }, { h: "Change" }, { h: "Why" }, { h: "Source" }], rows)}`;
  }

  function synthCard() {
    const rows = EV().synthetic({ seed: ui.synthSeed }), P = EV().people(rows), sm = EV().summary(rows, P);
    const xMax = Math.max(...P.map((p) => p.points.length));
    const series = P.map((p, i) => ({ id: p.who, cls: `s${i + 1}`, pts: linePts(p).map((q) => Object.assign(q, { tip: `${p.who} · ${q.tip}` })) }));
    const pref = (p) => rows.find((r) => r.who === p.who).pref;
    return card("", "", `<div class="hd"><h2>${synthBadge} The same rule on a made-up group</h2><button type="button" class="btn sm ghost" id="synth-new">New made-up group</button></div>
      <p class="sub">Not real people. ${plural(P.length, "made-up person", "made-up people")}, ${sm.sessions} sessions, seed ${esc(ui.synthSeed)}. Each has a minute they'd like their first break at; each session's sleep and tiredness are random, the real formula (break-v2.1) picks the break, they answer “too soon / about right / too late” 80% of the time, and the real rule moves T. It shows the rule settling near what each person wants; it is not evidence that real people do.</p>
      ${EV().svg.line(series, { left: 96, ticks: [0.3, 0.4, 0.5, 0.6], refs: [{ y: window.HalftimeBreak.T0, label: "start 0.40" }], xMax, yFmt: T_FMT, label: "Synthetic: break threshold over sessions for each made-up person" })}
      <div class="legend">${P.map((p, i) => `<span><i class="s${i + 1}"></i>${esc(p.who)}: likes ~${pref(p)} min → now ~${EV().minuteOf(p.end)} min</span>`).join("")}<span><i class="dash"></i>start (0.40)</span></div>
      <div class="grid g3" style="margin-top:12px">
        <div>${EV().svg.donut([{ label: "Too soon", n: sm.timing.soon }, { label: "About right", n: sm.timing.spot }, { label: "Too late", n: sm.timing.late }], { label: "Synthetic timing answers" })}<p class="note">Synthetic timing answers</p></div>
        <div>${EV().svg.donut([{ label: "Break later", n: sm.moved.later }, { label: "Break earlier", n: sm.moved.earlier }, { label: "No change", n: sm.moved.same }], { label: "Synthetic threshold moves" })}<p class="note">Synthetic: what each answer did to T</p></div>
      </div>`, ' style="border:2px dashed var(--warn)"');
  }

  function compareCard() {
    const C = window.HalftimeCompare;
    if (!C) return "";
    const R = C.table();
    const rows = R.map((r) => [esc(r.label), esc(r.first == null ? "—" : `minute ${r.first}`), esc(r.len == null ? "—" : `${r.len} min${r.lenBy && r.lenBy !== "time" ? ` (${C.WHY[r.lenBy] || r.lenBy})` : ""}`),
      esc(r.S == null ? "—" : r.S.toFixed(2)), esc(r.F == null ? "—" : r.F.toFixed(2)), esc(r.L0.toFixed(2)), esc(C.words(r) || "—")]);
    return card("What changes when the input changes", "Made-up examples (not anyone's data), each run through the real formula and planner at the starting threshold 0.40. The public page /how has the same table and sliders.",
      EV().svg.cols(R.map((r) => ({ label: r.label, short: r.id, n: r.first || 0 })), { label: "First break minute by example", unit: "min" })
      + table([{ h: "Example" }, { h: "First break", n: true }, { h: "Break length" }, { h: "Sleep S", n: true }, { h: "Tired F", n: true }, { h: "Day L", n: true }, { h: "Planner's pick" }], rows)
      + `<p class="note"><a href="/how" target="_blank" rel="noopener">Open /how</a> to move the inputs yourself.</p>`);
  }

  async function renderEvaluation(d, c) {
    let st = {};
    try { st = await data("study", rangeArgs(), c && c.signal); } catch (e) { if (e instanceof AuthError) throw e; st = {}; }
    const missing = !!d.missing, sessions = arr(d.sessions);
    const P = EV().people(sessions), sm = EV().summary(sessions, P);
    const arms = arr(st.arms), H = obj(arms.find((a) => a.arm === "halftime")), Po = obj(arms.find((a) => a.arm === "pomodoro"));
    const sus = arr(st.sus), susAvg = sus.length ? sus.reduce((a, r) => a + n0(r.score), 0) / sus.length : null;
    const tri = (a, k) => [{ label: "Too soon", n: n0(a[`${k}_soon`]) }, { label: "About right", n: n0(a[`${k}_spot`]) }, { label: "Too late", n: n0(a[`${k}_late`]) }];
    const place = (a) => [{ label: "Yes", n: n0(a.place_yes) }, { label: "No", n: n0(a.place_no) }, { label: "Can't say", n: n0(a.place_unsure) }];
    const armRows = [
      ["Sessions", fmt(H.sessions), fmt(Po.sessions)],
      ["Check-ins answered", fmt(H.checkins), fmt(Po.checkins)],
      ["Break timing: too soon / spot on / too late", [H.timing_soon, H.timing_spot, H.timing_late].map(fmt).join(" / "), [Po.timing_soon, Po.timing_spot, Po.timing_late].map(fmt).join(" / ")],
      ["Break timing, average (−1 … +1)", H.timing_n ? fmt(H.timing_avg, 2) : "—", Po.timing_n ? fmt(Po.timing_avg, 2) : "—"],
      ["Better place to study: yes / no / can't say", [H.place_yes, H.place_no, H.place_unsure].map(fmt).join(" / "), [Po.place_yes, Po.place_no, Po.place_unsure].map(fmt).join(" / ")],
      ["Suggested breaks taken", n0(H.suggested) ? `${fmt(H.taken)} of ${fmt(H.suggested)}` : "—", n0(Po.suggested) ? `${fmt(Po.taken)} of ${fmt(Po.suggested)}` : "—"],
    ];
    const peopleRows = P.map((p) => [esc(personLabel(p.who)), esc(fmt(p.sessions)), esc(fmt(p.answers)), esc(`${p.start.toFixed(2)} → ${p.end.toFixed(2)}`),
      esc(`minute ${EV().minuteOf(p.start)} → ${EV().minuteOf(p.end)}`), esc(p.delta === 0 ? "no change" : `${p.delta > 0 ? "+" : ""}${p.delta.toFixed(2)}`) + (p.reconstructed ? " " + tag("part reconstructed") : "")]);
    view.innerHTML = `<div class="stack">
      <p class="small muted" style="margin:0">${realBadge} numbers come from real sessions ${esc(RANGE_WORDS[S.range])}${S.tests ? ", tests included" : ", tests and fast-forwarded sessions left out"}. ${synthBadge} numbers are made up and kept in their own box.</p>
      <div class="kpis">${kpi("Halftime-timing sessions", fmt(missing ? H.sessions : sm.sessions))}${kpi("People", fmt(missing ? H.people : sm.people))}${kpi("Timing answers", fmt(missing ? H.timing_n : sm.answered))}${kpi("Timing, average", missing ? (H.timing_n ? fmt(H.timing_avg, 2) : "—") : sm.timingAvg == null ? "—" : fmt(sm.timingAvg, 2), false, "−1 too soon … +1 too late")}${kpi("People whose T moved", missing ? "—" : fmt(sm.peopleMoved))}${kpi("SUS average", susAvg === null ? "—" : fmt(susAvg, 1), false, plural(sus.length, "survey"))}</div>
      <div class="grid g3">
        ${card("Did the break come at the right time?", "Halftime timing, from the check-in after each session", EV().svg.donut(tri(H, "timing"), { label: "Break timing answers, Halftime timing" }))}
        ${card("Was it a better place to study?", "Halftime timing, check-in", EV().svg.donut(place(H), { label: "Better place to study, Halftime timing" }))}
        ${card("The fixed 25/5 timer, for comparison", "Same check-in questions", EV().svg.donut(tri(Po, "timing"), { label: "Break timing answers, fixed timer" }))}
      </div>
      ${card("Halftime timing vs the fixed 25/5 timer", "Each session gets one arm. With this few sessions, read these as a check that the logging works, not as a result.", table([{ h: "" }, { h: "Halftime timing", n: true }, { h: "Fixed 25/5", n: true }], armRows.map((r) => r.map(esc))))}
      ${card("", "", `<div class="hd"><h2>${realBadge} How feedback moved each person's break threshold</h2></div><p class="sub">Each dot is a session; the line is T after the person's answers. Pick a person to follow.</p>${missing ? missingNote("Threshold history") : `<div id="eval-person">${personCard(P)}</div>`}`)}
      ${missing || !P.length ? "" : card("Everyone's threshold, start to now", "First break near this minute when nothing else is known (timer only)", table([{ h: "Person" }, { h: "Sessions", n: true }, { h: "Answers", n: true }, { h: "T" }, { h: "First break" }, { h: "Change" }], peopleRows))}
      ${synthCard()}
      ${compareCard()}
    </div>`;
    const bindWho = () => {
      const sel = $("eval-who");
      if (sel) sel.addEventListener("change", () => { ui.evalWho = sel.value; const box = $("eval-person"); if (!box) return; box.innerHTML = personCard(P); bindWho(); const s2 = $("eval-who"); if (s2) s2.focus(); });
    };
    bindWho();
    const nb = $("synth-new");
    if (nb) nb.addEventListener("click", () => { ui.synthSeed = (ui.synthSeed * 7 + 13) % 100000000; load(true); });
  }

  function renderEda(d) {
    if (d.missing) {
      view.innerHTML = `<div class="stack">${card("EDA", "", missingNote("This tab"))}</div>`;
      return;
    }
    const days = arr(d.days).map((r) => ({ label: tDay(String(r[0]) + "T12:00:00"), short: String(r[0]).slice(8, 10), p: n0(r[1]), s: n0(r[2]) }));
    const every = Math.max(1, Math.ceil(days.length / 14));
    const LEN = ["0–14 min", "15–29", "30–44", "45–59", "60–74", "75–89", "90+"];
    const lens = LEN.map((label, i) => ({ label, n: n0((arr(d.lengths).find((r) => n0(r[0]) === i) || [])[1]) }));
    const hours = Array.from({ length: 24 }, (_, h) => ({ label: `${h}:00`, short: h % 3 === 0 ? String(h) : "", n: n0((arr(d.hours).find((r) => n0(r[0]) === h) || [])[1]) }));
    const SLEEP = { wearable: "From a watch", self: "Typed in", wearable_sample: "Sample nights", none: "Left out" };
    const BAND = { whoop: "WHOOP", fitbit: "Fitbit", none: "None picked" };
    const ARM = { halftime: "Halftime timing", pomodoro: "Fixed 25/5" };
    const CONSENT = { agree: "Agreed and joined", decline: "Using it without sharing" };
    const ratings = arr(d.ratings).map((r) => ({ label: r[0] === "not rated" ? "Not rated" : `Tiredness ${r[0]}/5`, short: r[0] === "not rated" ? "—" : String(r[0]), n: n0(r[1]) }));
    const steps = arr(d.steps), top = Math.max(1, n0((steps[0] || [])[1])); // share of the first step: the steps are a funnel (2026-12-11)
    const donutCard = (title, sub, rows) => card(title, sub, EV().svg.donut(rows, { label: title }));
    view.innerHTML = `<div class="stack">
      <p class="small muted" style="margin:0">${realBadge} Everything here is counted from logged events ${esc(RANGE_WORDS[S.range])}${S.tests ? ", tests included" : ""}. People = a signed-in login, or one browser before sign-in.</p>
      <div class="kpis">${kpi("People", fmt(d.people))}${kpi("Signed in", fmt(d.signed_in))}${kpi("Sessions started", fmt(d.sessions))}${kpi("Sessions ended", fmt(d.ended))}${kpi("Events", fmt(d.events))}</div>
      <div class="grid g2">
        ${card("People per day", "New York days", EV().svg.cols(days.map((x) => ({ label: x.label, short: x.short, n: x.p })), { label: "People per day", unit: "people", every }))}
        ${card("Sessions started per day", "Real sessions (test speed left out)", EV().svg.cols(days.map((x) => ({ label: x.label, short: x.short, n: x.s })), { label: "Sessions per day", unit: "sessions", every }))}
      </div>
      <div class="grid g3">
        ${donutCard("Where they use it", "Each person's latest client", pairs(d.clients))}
        ${donutCard("Operating system", "Each person's latest", pairs(d.os))}
        ${donutCard("Browser", "Each person's latest", pairs(d.browsers))}
        ${donutCard("Device", "Each person's latest", pairs(d.devices))}
        ${donutCard("Study arm", "Sessions started", pairs(d.arms, (k) => ARM[k] || k))}
        ${donutCard("Where last night's sleep came from", "Sessions started", pairs(d.sleep, (k) => SLEEP[k] || k))}
        ${donutCard("Tracker", "Each person's latest pick", pairs(d.bands, (k) => BAND[k] || k))}
        ${donutCard("Consent", "Each person's latest choice", pairs(d.consent, (k) => CONSENT[k] || k))}
      </div>
      <div class="grid g2">
        ${card("How long sessions lasted", "Minutes studied, ended sessions", EV().svg.cols(lens, { label: "Session length", unit: "sessions" }))}
        ${card("When sessions start", "Hour of the day, New York time", EV().svg.cols(hours, { label: "Start hour", unit: "sessions" }))}
        ${card("How tired people said they were", "Halftime-timing sessions, 1 = fresh … 5 = very tired", EV().svg.cols(ratings, { label: "Tiredness rating", unit: "sessions" }))}
        ${card("From opening to the survey", "People who did each step and every step before it, as a share of those who opened the app. Sign-in isn't a step (it came on Dec 1); see Signed in above.", bars(steps.map((r) => ({ label: String(r[0]), n: n0(r[1]), val: `${fmt(r[1])} · ${pct(r[1], top)}` })), { cls: "funnel", mint: true }))}
      </div>
    </div>`;
  }

  const RENDER = { issues: renderIssues, people: renderPeople, journey: renderJourney, requests: renderRequests, study: renderStudy, evaluation: renderEvaluation, eda: renderEda, pulse: renderPulse, funnel: renderFunnel, screens: renderScreens, tour: renderTour, taps: renderTaps, visitors: renderVisitors, devices: renderDevices, health: renderHealth };

  // ------------------------------------------------------------------ Export CSV
  const CSV_HEAD = ["received_at", "ip", "country", "region", "city", "visitor", "session", "name", "device", "os", "browser", "screen", "viewport", "event", "page", "state", "target", "x", "y", "scroll", "dwell", "value", "client_time", "seq", "referrer", "extra"];
  function csvCell(v) {
    let s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // a spreadsheet would run it as a formula
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  async function exportCsv() {
    const btn = $("export");
    if (btn.disabled) return;
    btn.disabled = true; const label = btn.textContent; btn.textContent = "Exporting…";
    try {
      const rows = arr(await data("export", rangeArgs()));
      const csv = "﻿" + [CSV_HEAD.join(",")].concat(rows.map((r) => arr(r).map(csvCell).join(","))).join("\r\n") + "\r\n";
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = `halftime-analytics-${S.range}-${F_YMD.format(new Date())}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      $("stext").textContent = `Exported ${plural(rows.length, "event")}${rows.length >= 50000 ? " (the newest 50,000)" : ""}.`;
    } catch (e) {
      if (!(e instanceof AuthError)) { console.error("[admin]", e); $("sdot").className = "dot off"; $("stext").textContent = "Couldn't export. Try again in a moment."; }
    } finally { btn.disabled = false; btn.textContent = label; }
  }

  // ------------------------------------------------------------------ password
  let me = "";
  function openPassword() {
    openDrawer(`<div class="hd"><h2 id="pwTitle">Change password</h2><button class="iconbtn" type="button" data-close>Close</button></div>
      <form class="pw" id="pwForm" novalidate>
        <input type="text" name="username" autocomplete="username" value="${esc(me)}" hidden>
        <label>Current password<input type="password" id="pwOld" autocomplete="current-password" required></label>
        <label>New password<input type="password" id="pwNew" autocomplete="new-password" minlength="12" required aria-describedby="pwHint"></label>
        <label>New password again<input type="password" id="pwRep" autocomplete="new-password" minlength="12" required></label>
        <p class="tiny muted" id="pwHint" style="margin:0">At least 12 characters. Other signed-in devices will be signed out.</p>
        <p class="err" id="pwErr" role="alert"></p>
        <button class="btn" type="submit">Change password</button>
      </form>`, $("pwbtn"), "pwTitle");
    $("pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("pwErr"), btn = e.target.querySelector("button[type=submit]");
      const old = $("pwOld").value, nw = $("pwNew").value, rep = $("pwRep").value;
      err.className = "err";
      if (!old) { err.textContent = "Type your current password."; $("pwOld").focus(); return; }
      if (nw.length < 12) { err.textContent = "Use at least 12 characters for the new password."; $("pwNew").focus(); return; }
      if (nw !== rep) { err.textContent = "The new passwords don't match."; $("pwRep").focus(); return; }
      btn.disabled = true; err.textContent = "";
      try {
        const r = await call("password", { old, new: nw });
        if (r.status === 401) { closeDrawer(); showLogin(); return; }
        if (r.data.ok) {
          e.target.reset(); err.className = "ok";
          err.textContent = "Password changed. Other devices were signed out.";
        } else {
          err.textContent = r.data.error === "wrong" ? "Your current password is wrong." : r.data.error === "short" ? "Use at least 12 characters for the new password." : "Couldn't change it. Try again in a moment.";
        }
      } catch { err.textContent = "Couldn't reach the server. Try again in a moment."; }
      finally { btn.disabled = false; }
    });
  }

  // ------------------------------------------------------------------ sign in and out
  function showLogin(msg) {
    signedIn = false; stop(); unmount(); closeDrawer();
    view.innerHTML = ""; delete view.dataset.v;
    $("app").hidden = true; $("login").hidden = false;
    $("loginErr").textContent = msg || "";
    const u = $("user"); if (u && !u.value) u.focus(); else $("pass").focus();
  }
  function showApp(user) {
    signedIn = true; if (user) me = String(user);
    $("login").hidden = true; $("app").hidden = false;
    $("logout").title = me ? `Signed in as ${me}` : "";
    readHash(); writeHash(); syncControls();
    load(true);
  }
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]"), err = $("loginErr");
    const user = $("user").value.trim(), pass = $("pass").value;
    if (!user || !pass) { err.textContent = "Type your username and password."; return; }
    btn.disabled = true; err.textContent = "";
    try {
      const r = await call("login", { user, pass });
      if (r.status === 200 && r.data.ok) { $("pass").value = ""; showApp(r.data.user || user); return; }
      err.textContent = r.data.error === "locked" ? "Too many tries. Wait 15 minutes."
        : r.data.error === "setup" ? (r.data.message || "The analytics database isn't connected yet.")
        : r.data.error === "wrong" ? "Wrong username or password." : "Couldn't sign in. Try again in a moment.";
      $("pass").select();
    } catch { err.textContent = "Couldn't reach the server. Try again in a moment."; }
    finally { btn.disabled = false; }
  });
  $("logout").addEventListener("click", async () => {
    try { await call("logout"); } catch { /* signed out locally either way */ }
    $("user").value = ""; $("pass").value = "";
    showLogin();
  });
  $("pwbtn").addEventListener("click", openPassword);
  $("export").addEventListener("click", exportCsv);

  // ------------------------------------------------------------------ header controls
  $("range").addEventListener("click", (e) => {
    const b = e.target.closest("[data-r]"); if (!b || b.dataset.r === S.range) return;
    S.range = b.dataset.r; writeHash(); syncControls(); load(true);
  });
  $("tests").addEventListener("change", (e) => { S.tests = e.target.checked; writeHash(); syncControls(); load(true); });
  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]"); if (!b || b.dataset.v === S.view) return;
    S.view = b.dataset.v; writeHash(); syncControls(); closeDrawer();
    if (scrollY > 0) scrollTo(0, 0);
    load(true);
  });
  addEventListener("hashchange", () => {
    const before = `${S.view}/${S.range}/${S.tests}`;
    readHash(); syncControls();
    if (signedIn && before !== `${S.view}/${S.range}/${S.tests}`) load(true);
  });

  // On a phone the header wraps to four rows; let the controls scroll away and keep only the tabs pinned.
  const hdr = document.querySelector("header"), nav = $("tabs");
  if (hdr && nav && "ResizeObserver" in window) {
    const fit = () => {
      const off = Math.round(nav.getBoundingClientRect().top - hdr.getBoundingClientRect().top - 6);
      hdr.style.top = off > 60 ? `${-off}px` : "";
    };
    new ResizeObserver(fit).observe(hdr);
  }

  // ------------------------------------------------------------------ start: am I signed in?
  readHash(); syncControls();
  (async () => {
    try {
      const r = await call("data", { view: "me", args: {} });
      if (r.status === 200 && !r.data.error) { await loadProfiles(); showApp(r.data.user); }
      else showLogin(r.status === 503 ? r.data.message || "The analytics database isn't connected yet." : "");
    } catch {
      showLogin("Couldn't reach the server. Check your connection and reload.");
    }
  })();
})();
