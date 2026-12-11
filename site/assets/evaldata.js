/* Halftime admin: the Evaluation and EDA tabs' numbers and charts (2026-12-10, asked for by Heramb for the Dec 11 demo).
   Plain functions, no DOM: admin.js puts the strings on the page, tools/qa/evaldata-test.mjs checks them in node.
   - people(): each person's break threshold T, session by session. T comes from the logged numbers (bf_t before,
     bf_t_after after the person's answers). Older sessions without bf_t_after are replayed through the real rule
     in break.js (adaptTiming / adapt) and marked "reconstructed", never passed off as logged.
   - synthetic(): a seeded, made-up group of people run through the real formula (compare.js → break.js) and the real
     threshold rule, so the charts can be shown before there is much real data. Every row carries synthetic: true and
     the page labels it SYNTHETIC. It is never mixed into the real numbers.
   - svg: a donut, columns and a line chart as SVG strings. Every mark carries data-tip (the hover tooltip) and an
     aria-label; colours come from --s1…--s8 in admin.js (the dataviz reference palette, light and dark). */
(function (root) {
  "use strict";
  const BF = () => root.HalftimeBreak;
  const num = (v) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
  const r2 = (x) => Math.round(x * 100) / 100;
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ESC[c]);
  const tms = (t) => { const d = t instanceof Date ? t : new Date(typeof t === "string" ? t.replace(" ", "T") : t); return Number.isNaN(d.getTime()) ? 0 : d.getTime(); };

  // the person's answer in words (timing: −1 too soon … 0 spot on … +1 too late)
  const timingWord = (t) => (t == null ? "" : t <= -0.2 ? "breaks came too soon" : t >= 0.2 ? "breaks came too late" : "timing was about right");

  /* ------------------------------------------------------------ each person's threshold over time */
  // sessions: rows from halftime_admin_eval('evaluation') (or synthetic()): { who, started, t, t_after, timing,
  // by_timing, not_now, self_early, qa, ... }. Returns one entry per person, oldest session first.
  function people(sessions) {
    const B = BF(), T0 = B.T0, by = new Map();
    for (const s of sessions || []) {
      if (!s || !s.who) continue;
      if (!by.has(s.who)) by.set(s.who, []);
      by.get(s.who).push(s);
    }
    const out = [];
    for (const [who, list] of by) {
      list.sort((a, b) => tms(a.started) - tms(b.started));
      let cur = null;
      const pts = list.map((s, i) => {
        const t = num(s.t), ta = num(s.t_after), timing = num(s.timing);
        const before = t != null ? t : cur != null ? cur : T0;
        let after = before, kind = "none", why = "no answer, so T stays";
        if (s.qa) { kind = "test"; why = "a test or fast-forwarded session, so T isn't changed"; }
        else if (ta != null) {
          after = ta; kind = "logged";
          why = timing != null ? `said the ${timingWord(timing)}` : s.not_now ? "said Not now to a suggestion" : s.self_early ? "took a break before it was suggested" : "no answer";
        } else if (timing != null) {
          after = B.adaptTiming(before, timing); kind = "reconstructed"; why = `said the ${timingWord(timing)}`;
        } else if (s.not_now || s.self_early) {
          after = B.adapt(before, { dismissed: !!s.not_now, selfEarly: !!s.self_early }); kind = "reconstructed";
          why = s.not_now ? "said Not now to a suggestion" : "took a break before it was suggested";
        }
        cur = after;
        return { i, at: s.started, before: r2(before), after: r2(after), change: r2(after - before), timing, kind, why, startLogged: t != null, place: s.place || null, minutes: num(s.minutes) };
      });
      const first = pts[0].before, last = pts[pts.length - 1].after;
      out.push({ who, sessions: pts.length, answers: pts.filter((p) => p.timing != null).length, start: first, end: last, delta: r2(last - first),
        reconstructed: pts.some((p) => p.kind === "reconstructed"), points: pts, synthetic: list.some((s) => s.synthetic) });
    }
    return out.sort((a, b) => b.sessions - a.sessions || String(a.who).localeCompare(String(b.who)));
  }

  /* ------------------------------------------------------------ the totals on top of the tab */
  function summary(sessions, ppl) {
    const S = (sessions || []).filter((s) => !s.qa), P = ppl || people(sessions);
    const tim = S.map((s) => num(s.timing)).filter((t) => t != null);
    const moves = P.flatMap((p) => p.points).filter((p) => p.kind === "logged" || p.kind === "reconstructed");
    return {
      sessions: S.length, people: P.length,
      answered: tim.length,
      timing: { soon: tim.filter((t) => t <= -0.2).length, spot: tim.filter((t) => t > -0.2 && t < 0.2).length, late: tim.filter((t) => t >= 0.2).length },
      timingAvg: tim.length ? r2(tim.reduce((a, b) => a + b, 0) / tim.length) : null,
      place: { yes: S.filter((s) => s.place === "yes").length, no: S.filter((s) => s.place === "no").length, unsure: S.filter((s) => s.place === "unsure").length },
      moved: { later: moves.filter((p) => p.change > 0).length, earlier: moves.filter((p) => p.change < 0).length, same: moves.filter((p) => p.change === 0).length },
      peopleMoved: P.filter((p) => p.delta !== 0).length,
      avgDelta: P.length ? r2(P.reduce((a, p) => a + p.delta, 0) / P.length) : null,
      reconstructed: moves.filter((p) => p.kind === "reconstructed").length,
    };
  }

  // a threshold in minutes: with nothing else known (timer only), T means a first break near this minute
  const minuteOf = (T) => Math.round(BF().fireMin({}, T));

  /* ------------------------------------------------------------ the synthetic group (SYNTHETIC, never real) */
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // Each made-up person has a minute they'd like their first break at on a normal day (pref). Each session gets a
  // random night's sleep and tiredness; compare.js runs that day through the real formula at the person's current T.
  // The person answers how the timing felt (with some noise, and not every time); the real rule moves T.
  function synthetic({ seed = 20261210, n = 6, sessions = 10, start = Date.UTC(2026, 10, 23, 19) } = {}) {
    const R = rng(seed), C = root.HalftimeCompare, B = BF(), rows = [];
    const NAMES = ["Synthetic A", "Synthetic B", "Synthetic C", "Synthetic D", "Synthetic E", "Synthetic F", "Synthetic G", "Synthetic H"];
    for (let p = 0; p < n; p++) {
      const pref = 38 + Math.round(R() * 44); // likes a first break between minute 38 and 82 on a rested day
      let T = B.T0;
      for (let k = 0; k < sessions; k++) {
        const lastSleep = 330 + Math.round(R() * 6) * 30, rating = 1 + Math.floor(R() * 5);
        const day = C.custom({ lastSleep, priorSleep: 450, rating, T });
        const base = C.custom({ lastSleep, priorSleep: 450, rating, T: B.T0 });
        // on a tired day they'd also like it earlier, by as much as the formula moves it at the start value
        const want = pref + ((base.first || 60) - 60);
        const answered = R() < 0.8;
        const noise = (R() - 0.5) * 0.3;
        const timing = answered ? Math.max(-1, Math.min(1, Math.round((((day.first || 60) - want) / 25 + noise) * 10) / 10)) : null;
        const after = timing != null ? B.adaptTiming(T, timing) : T;
        rows.push({ synthetic: true, who: NAMES[p % NAMES.length], pref, started: new Date(start + (k * 1.5 + p * 0.1) * 864e5).toISOString(), rule: "break-v2.1",
          t: T, t_after: after, timing, by_timing: timing != null, sleep_h: lastSleep / 60, rating, fire_min: day.first,
          place: answered ? (R() < 0.6 ? "yes" : R() < 0.5 ? "unsure" : "no") : null, minutes: 40 + Math.round(R() * 60), qa: false });
        T = after;
      }
    }
    return rows;
  }

  /* ------------------------------------------------------------ SVG charts (strings) */
  const COLORS = 8;
  // rows [{label, n}] → at most `max` slices; the rest fold into "Other" (never a 9th colour)
  function fold(rows, max = 6) {
    // the order given is kept (colour follows the category, not its rank); only folding sorts by size
    const r = (rows || []).map((x, ci) => Object.assign({}, x, { ci })).filter((x) => (num(x.n) || 0) > 0);
    if (r.length <= max) return r;
    r.sort((a, b) => b.n - a.n);
    const keep = r.slice(0, max - 1).map((x, ci) => Object.assign(x, { ci })), rest = r.slice(max - 1).reduce((a, x) => a + x.n, 0);
    return keep.concat([{ label: "Other", n: rest, other: true, ci: max - 1 }]);
  }
  // a donut with a legend that names every slice (count and share), so colour is never the only key
  function donut(rows, { size = 150, label = "", max = 6 } = {}) {
    const r = fold(rows, max), total = r.reduce((a, x) => a + x.n, 0);
    if (!total) return `<p class="empty">Nothing in this range yet.</p>`;
    const R = size / 2, rIn = R * 0.6, cx = R, cy = R;
    let a0 = -Math.PI / 2, paths = "";
    const pt = (rad, a) => `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
    r.forEach((x, i) => {
      const frac = x.n / total, a1 = a0 + frac * 2 * Math.PI, big = a1 - a0 > Math.PI ? 1 : 0;
      const pc = Math.round(frac * 100), tip = `${x.label}: ${x.n} (${pc}%)`;
      const d = frac >= 0.9999
        ? `M${pt(R, -Math.PI / 2)}A${R},${R} 0 1 1 ${pt(R, Math.PI * 1.5 - 0.0001)}Z M${pt(rIn, -Math.PI / 2)}A${rIn},${rIn} 0 1 0 ${pt(rIn, Math.PI * 1.5 - 0.0001)}Z`
        : `M${pt(R, a0)}A${R},${R} 0 ${big} 1 ${pt(R, a1)}L${pt(rIn, a1)}A${rIn},${rIn} 0 ${big} 0 ${pt(rIn, a0)}Z`;
      paths += `<path d="${d}" class="mk s${(x.ci % COLORS) + 1}" fill-rule="evenodd" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}"></path>`;
      a0 = a1;
    });
    const legend = r.map((x, i) => `<li><i class="s${(x.ci % COLORS) + 1}" aria-hidden="true"></i><span>${esc(x.label)}</span><b>${x.n}</b><em>${Math.round((x.n / total) * 100)}%</em></li>`).join("");
    return `<div class="donut"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(label || "Share")}: ${esc(r.map((x) => `${x.label} ${x.n}`).join(", "))}">${paths}<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="big">${total}</text><text x="${cx}" y="${cy + 14}" text-anchor="middle">total</text></svg><ul class="lg">${legend}</ul></div>`;
  }
  // vertical columns (a histogram or counts by day); one colour, labels under the axis, value on hover
  function cols(rows, { h = 150, label = "", unit = "", every = 1 } = {}) {
    const r = rows || [];
    if (!r.length || !r.some((x) => (num(x.n) || 0) > 0)) return `<p class="empty">Nothing in this range yet.</p>`;
    const W = 600, top = 14, bot = 22, ph = h - top - bot, max = Math.max(1, ...r.map((x) => num(x.n) || 0));
    const bw = W / r.length, gap = Math.min(6, bw * 0.25);
    let marks = "", labs = "";
    r.forEach((x, i) => {
      const v = num(x.n) || 0, bh = (v / max) * ph, w = Math.max(2, Math.min(36, bw - gap)), X = i * bw + (bw - w) / 2, tip = `${x.label}: ${v}${unit ? " " + (v === 1 ? unit.replace(/s$/, "") : unit) : ""}`;
      // the hit area is the whole column, taller than the mark
      marks += `<g tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}"><rect x="${(i * bw).toFixed(1)}" y="${top}" width="${bw.toFixed(1)}" height="${ph}" fill="transparent"></rect>${v ? `<rect class="mk s1" x="${X.toFixed(1)}" y="${(top + ph - bh).toFixed(1)}" width="${w.toFixed(1)}" height="${bh.toFixed(1)}" rx="3"></rect>` : ""}</g>`;
      if (i % every === 0) labs += `<text x="${(X + w / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle">${esc(x.short != null ? x.short : x.label)}</text>`;
    });
    return `<svg class="cols" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(label)}: ${esc(r.map((x) => `${x.label} ${x.n}`).join(", "))}"><line x1="0" x2="${W}" y1="${top + ph}" y2="${top + ph}" class="ax"></line>${marks}${labs}<text x="2" y="10">${max}</text></svg>`;
  }
  // a line chart over session number: series [{id, label, cls ("s1"… or "mute"), pts: [{x, y, tip, hollow}]}]
  // refs: dashed horizontal lines [{y, label}]
  function line(series, { h = 200, yMin = 0.25, yMax = 0.6, xMax, refs = [], label = "", left = 40, ticks = null, yFmt = (y) => y.toFixed(2) } = {}) {
    const all = (series || []).flatMap((s) => s.pts);
    if (!all.length) return `<p class="empty">No threshold history yet.</p>`;
    const W = 560, L = left, Rt = 12, top = 10, bot = 24, pw = W - L - Rt, ph = h - top - bot;
    const xm = xMax != null ? xMax : Math.max(1, ...all.map((p) => p.x));
    const X = (x) => L + (xm ? (x / xm) * pw : 0), Y = (y) => top + (1 - (y - yMin) / (yMax - yMin)) * ph;
    let g = "";
    (ticks || [yMin, (yMin + yMax) / 2, yMax]).forEach((t) => { g += `<line x1="${L}" x2="${W - Rt}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" class="grid"></line><text x="${L - 6}" y="${(Y(t) + 3).toFixed(1)}" text-anchor="end">${esc(yFmt(t))}</text>`; });
    refs.forEach((r) => { g += `<line x1="${L}" x2="${W - Rt}" y1="${Y(r.y).toFixed(1)}" y2="${Y(r.y).toFixed(1)}" class="ref"></line>`; }); // (named in the legend: a label on the line would sit under the lines that start there)
    const step = Math.max(1, Math.ceil(xm / 10));
    for (let x = 0; x <= xm; x += step) g += `<text x="${X(x).toFixed(1)}" y="${h - 6}" text-anchor="middle">${x}</text>`;
    const lines = (series || []).map((s) => {
      const d = s.pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
      const dots = s.pts.map((p) => `<g tabindex="0" data-tip="${esc(p.tip || "")}" aria-label="${esc(p.tip || "")}"><circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="10" fill="transparent"></circle><circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4" class="dot ${s.cls || "s1"}${p.hollow ? " hollow" : ""}"></circle></g>`).join("");
      return `<g class="ser ${s.cls || "s1"}" data-ser="${esc(s.id)}"><path d="${d}" class="ln"></path>${s.mute ? "" : dots}</g>`;
    }).join("");
    return `<svg class="lc" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(label)}">${g}${lines}<text x="${L + pw / 2}" y="${h + 0}" text-anchor="middle" class="xl"></text></svg>`;
  }

  root.HalftimeEval = { people, summary, synthetic, minuteOf, timingWord, fold, svg: { donut, cols, line }, esc };
})(typeof window !== "undefined" ? window : globalThis);
