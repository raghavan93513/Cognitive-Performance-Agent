/* Halftime: replay a past session minute by minute (2026-12-11, Heramb: "open it, drag it, and see how stats change").
 * Plain code over what the session saved on this device (an ht2-log entry); it changes nothing and sends nothing.
 *
 *   at(entry, m, formula) → the session as it stood m minutes after it started (wall-clock minutes, as on the time bar):
 *     state      "study" | "break" | "away" | "pause" | "distract" | "ended"
 *     studied    study minutes so far (breaks, time away, pauses and distraction stretches don't count, as live)
 *     breaks     breaks started so far, time away from the Mac included (as on the session page; pauses aren't);
 *                breakMin (time away included), awayMin, distractMin: minutes so far
 *     longest    the longest stretch of study between breaks so far
 *     meter      the break meter, 0–100, as it read then (null: no Halftime timing, or saved before snapshots)
 *     due        study minutes until the meter reaches 100 from there (null when unknown)
 *     events     what had happened so far, oldest first: { m, text, kind }
 *
 * The meter: sessions from 2026-12-11 save a small snapshot each time the formula's inputs change (start, after a
 * break, a new tiredness rating): { m, from, t0, T, inp }. Between snapshots the meter is the same formula the live
 * screen uses, score(t0 + studied − from, inp) / T. Older sessions have no snapshots, so their meter isn't guessed.
 */
(function (root) {
  const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const r1 = (x) => Math.round(x * 10) / 10;
  const KIND = { consider: "a break", keep: "keep going", stop: "stopping for tonight", pomo: "the fixed timer's break" };
  const RESP = { take: "you took it", keep: "you kept going", snooze: "you asked again later", wrong: "you said the timing was wrong", missed: "it went unanswered", away: "you were away from the Mac", seen: "you saw it" };
  const DETAIL = { busy: " (busy)", not_tired: " (not tired yet)", manual: " (from the break button)" };

  // the session's length in wall minutes, as on its time bar
  function total(e) {
    const sp = e.speed || 1, end = e.endAt || null;
    if (end && e.startAt) return Math.max(0, ((end - e.startAt) * sp) / 60000);
    const brk = e.brk || [];
    return Math.max(e.minutes || 0, ...brk.map((b) => b.at + b.len));
  }
  // minutes of a set of stretches [{at, len}] that fall before m
  const before = (list, m) => list.reduce((a, s) => a + clip(m - s.at, 0, s.len), 0);
  // time off the clock (breaks of any kind and distraction stretches), where they overlap counted once
  function offBefore(e, m) {
    const spans = [...(e.brk || []), ...(e.dis || [])].map((s) => [s.at, s.at + s.len]).filter(([a, z]) => z > a).sort((x, y) => x[0] - y[0]);
    let sum = 0, cur = null;
    for (const [a, z] of spans) {
      if (a >= m) break;
      const zz = Math.min(z, m);
      if (!cur || a > cur[1]) { if (cur) sum += cur[1] - cur[0]; cur = [a, zz]; } else cur[1] = Math.max(cur[1], zz);
    }
    if (cur) sum += cur[1] - cur[0];
    return sum;
  }
  // never above the minutes the session saved (rounding, or a distraction later counted as study), and exactly those at the end
  function studiedAt(e, m) {
    const T = total(e), mm = clip(m, 0, T), raw = Math.max(0, mm - offBefore(e, mm)), saved = Number.isFinite(e.minutes) ? e.minutes : null;
    return saved == null ? raw : mm >= T ? saved : Math.min(raw, saved);
  }

  function events(e) {
    const out = [];
    for (const b of e.brk || []) {
      const end = r1(b.at + b.len);
      if (b.from === "away") { out.push({ m: b.at, kind: "away", text: "Away from the Mac" }, { m: end, kind: "back", text: `Back after ${Math.round(b.len)} min away` }); continue; }
      if (b.from === "pause") { out.push({ m: b.at, kind: "pause", text: "Paused" }, { m: end, kind: "back", text: `Back after a ${Math.round(b.len)}-min pause` }); continue; }
      const who = b.from === "suggest" ? "suggested by Halftime" : b.from === "pomo" ? "from the fixed timer" : "your own";
      out.push({ m: b.at, kind: "break", text: `Break${b.plan ? ` of ${b.plan} min` : ""}, ${who}` },
        { m: end, kind: "back", text: b.over ? `Back, ${Math.round(b.over)} min over` : `Back to studying after ${Math.round(b.len)} min` });
    }
    for (const d of e.dis || []) out.push({ m: d.at, kind: "distract", text: `${d.app || "A distraction"} for ${Math.max(1, Math.round(d.len))} min` });
    for (const c of e.cueLog || []) {
      if (c.r === "take" && c.d === "manual") { out.push({ m: c.at, kind: "cue", text: "You started a break yourself" }); continue; }
      out.push({ m: c.at, kind: "cue", text: `Halftime suggested ${KIND[c.k] || "a break"}: ${RESP[c.r] || c.r}${DETAIL[c.d] || ""}` });
    }
    return out.filter((x) => Number.isFinite(x.m)).sort((a, z) => a.m - z.m);
  }

  // where the meter stood at m, from the last snapshot at or before m
  function meterAt(e, m, formula, studied) {
    const snaps = Array.isArray(e.snaps) ? e.snaps : null;
    if (!snaps || !snaps.length || !formula || !e.bf) return { meter: null, due: null };
    let s = snaps[0];
    for (const x of snaps) if (x.m <= m + 1e-9) s = x; else break;
    if (!s || !s.inp || !(s.T > 0)) return { meter: null, due: null };
    const t = Math.max(0, (s.t0 || 0) + studied - (s.from || 0));
    const B = formula.score(t, s.inp);
    const fire = formula.fireMin ? formula.fireMin(s.inp, s.T) : Infinity;
    return { meter: Math.min(100, Math.max(0, Math.round((B / s.T) * 100))), due: Number.isFinite(fire) ? Math.max(0, Math.round(fire - t)) : null };
  }

  function at(e, m0, formula) {
    const T = total(e), m = clip(Number(m0) || 0, 0, T);
    const brk = e.brk || [], dis = e.dis || [];
    const inSpan = (s) => m >= s.at && m < s.at + s.len;
    const b = brk.find(inSpan), d = dis.find(inSpan);
    const state = m >= T && T > 0 ? "ended" : b ? (b.from === "away" ? "away" : b.from === "pause" ? "pause" : "break") : d ? "distract" : "study";
    const real = brk.filter((x) => x.from !== "pause"); // as the session page counts them: breaks and time away
    const studied = studiedAt(e, m);
    // the longest study stretch so far: from the start or the end of a break to the next break (or m)
    let from = 0, longest = 0;
    for (const x of [...brk].sort((p, q) => p.at - q.at)) { if (x.at >= m) break; longest = Math.max(longest, studiedAt(e, x.at) - studiedAt(e, from)); from = Math.min(m, x.at + x.len); }
    longest = Math.max(longest, studied - studiedAt(e, from));
    const ev = events(e).filter((x) => x.m <= m + 1e-9);
    return { m: r1(m), total: r1(T), state, studied: Math.round(studied), breaks: real.filter((x) => x.at <= m).length,
      breakMin: Math.round(before(real, m)), awayMin: Math.round(before(brk.filter((x) => x.from === "away"), m)), distractMin: Math.round(before(dis, m)),
      longest: Math.round(longest), ...meterAt(e, m, formula, studied), events: ev, app: d && d.app ? d.app : null };
  }

  // the minutes the scrubber can snap to: the start, every event and the end
  const marks = (e) => [...new Set([0, ...events(e).map((x) => Math.round(x.m)), Math.round(total(e))])].sort((a, z) => a - z);

  root.HalftimeReplay = { at, events, marks, total };
})(typeof window !== "undefined" ? window : globalThis);
