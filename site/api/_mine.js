// The phone's read-only view (2026-12-08, Heramb): a signed-in person's own sessions, rebuilt from the events their Mac
// already sent because they agreed to share (halftime_my_events in tools/site/supabase.sql). Nothing new is collected:
// the plan text, distraction app names, break-by-break detail and tracker readings never left the Mac, so they are not
// here, and the phone says so. Plain code; tests: node tools/qa/phone-test.mjs.
//
// Each session comes back in the shape of a /v2 history entry (site/assets/v2.js, ht2-log), so the phone's Today, Week,
// day and session pages draw it with the same code as the Mac, plus remote: true and the sleep typed at its start.
const num = (v) => (v == null || v === "" || !Number.isFinite(+v) ? null : +v);
const int = (v, lo, hi) => { const n = num(v); return n == null ? null : Math.max(lo, Math.min(hi, Math.round(n))); };
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : null);
const ms = (t) => { const x = Date.parse(t); return Number.isFinite(x) ? x : null; };

export function sessionsFrom(rows) {
  const by = new Map();
  const get = (id) => { if (!by.has(id)) by.set(id, { id, fb: [], extended: 0 }); return by.get(id); };
  for (const r of Array.isArray(rows) ? rows : []) {
    const x = (r && r.extra) || {}, id = str(x.study, 64), at = ms(r && r.at);
    if (!id || at == null) continue;
    const s = get(id);
    if (r.event === "study_start") Object.assign(s, { startAt: at, arm: x.arm === "pomodoro" ? "pomodoro" : "halftime", n: int(x.n, 0, 9999), plannedStart: int(x.planned, 1, 720),
      sleepH: x.sleep_src === "self" ? num(x.sleep_h) : null, sleepSrc: str(x.sleep_src, 16), rating: int(x.bf_rating, 1, 5),
      pomo: x.work ? [int(x.work, 1, 240), int(x.brk, 1, 60)] : null, mac: !!x.mac });
    else if (r.event === "study_end") Object.assign(s, { endAt: at, ended: str(x.ended, 16), minutes: int(x.minutes, 0, 720), breakMin: int(x.break_min, 0, 720), planned: int(x.planned, 1, 900),
      breaks: int(x.breaks, 0, 99), cues: int(x.suggested, 0, 99), taken: int(x.taken, 0, 99), distractMin: num(x.distract_min) == null ? null : int(x.distract_min, 0, 720),
      notNow: int(x.bf_not_now, 0, 99), answers: x.bf_busy != null || x.bf_not_tired != null ? { busy: int(x.bf_busy, 0, 99) || 0, not_tired: int(x.bf_not_tired, 0, 99) || 0, skip: int(x.bf_skip, 0, 99) || 0 } : null });
    else if (r.event === "study_checkin") Object.assign(s, { place: ["yes", "no", "unsure"].includes(x.place) ? x.place : null, timing: num(x.timing) == null ? null : Math.max(-1, Math.min(1, num(x.timing))), needed: ["yes", "no"].includes(x.needed) ? x.needed : null });
    else if (r.event === "study_feedback" && r.value !== "skip") s.fb.push({ focus: ["better", "same", "worse"].includes(x.focus) ? x.focus : null, rating: int(x.after, 1, 5) });
    else if (r.event === "study_extend") s.extended += int(r.value, 0, 240) || 0;
  }
  const out = [];
  for (const s of by.values()) {
    // only finished sessions: a start with no end is still running (or was closed without ending), a discard never counts
    if (s.startAt == null || s.endAt == null || s.minutes == null || s.ended === "discard") continue;
    const fb = s.fb.filter((f) => f.focus || f.rating);
    out.push({
      id: s.id, n: s.n, arm: s.arm || "halftime", startAt: s.startAt, endAt: s.endAt, minutes: s.minutes, planned: s.planned || s.plannedStart || s.minutes || 1,
      extended: s.extended || 0, plan: "", breaks: s.breaks || 0, breakMin: s.breakMin != null ? s.breakMin : null, cues: s.cues || 0, offers: s.cues || 0, taken: s.taken || 0,
      distractMin: s.distractMin, watch: s.distractMin != null, apps: [], place: s.place || null, timing: s.timing != null ? s.timing : null, needed: s.needed || null,
      ...(s.pomo ? { pomo: s.pomo } : {}),
      ...(s.notNow != null || fb.length || s.rating ? { bf: { notNow: s.notNow || 0, answers: s.answers, ratingStart: s.rating, fb } } : {}),
      sleepH: s.sleepH, remote: true, qa: false,
    });
  }
  return out.sort((a, z) => z.startAt - a.startAt).slice(0, 120);
}
