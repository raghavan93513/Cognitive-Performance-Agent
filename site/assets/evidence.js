/* Halftime: the evidence finder (2026-12-05, Raghavan: "build it"). Plain code, no AI.
 * It finds the facts behind a break suggestion and attaches them, with sources. It never decides anything: the break
 * score (break.js) and the policy rules (v2.js) decide; this only explains.
 *   1. Research: one approved finding for the card's main reason, from a fixed list. Every line is in our own words and
 *      comes from a checked row of Wiki/…/12-research/break-v2-evidence.md (its E-number is kept with it), so it can't
 *      invent a study. If no finding fits, it says nothing.
 *   2. Your history: what happened after your own past suggested breaks (focus better / same / worse), with the counts.
 *      Only once there are at least 2 answers, and never more than the numbers say.
 *   HalftimeEvidence.finding(reason) → { text, source, link, e, strength } | null
 *   HalftimeEvidence.history(log, reason, nights) → { text, n } | null
 */
(function (root) {
  "use strict";
  // reason → finding. Reasons are the card's main driver: sleep, awake, late, tired, day, time, hrv, length.
  const FINDINGS = {
    sleep: { e: "E3, E4", text: "Even one short night slows attention the next day, and several short nights add up, often without people noticing.", source: "Van Dongen et al. 2003; Belenky et al. 2003 (sleep-restriction trials)", link: "https://doi.org/10.1093/sleep/26.2.117", strength: "strong" },
    awake: { e: "E4, E9", text: "Past about 16 hours awake, attention lapses climb with every extra hour.", source: "Van Dongen et al. 2003 (sleep-restriction trial)", link: "https://doi.org/10.1093/sleep/26.2.117", strength: "strong" },
    late: { e: "E9, E22", text: "Late at night the body clock adds to tiredness, so focus fades sooner than in the day.", source: "Schmidt et al. 2007 (review of time-of-day effects)", link: "https://doi.org/10.1080/02643290701754158", strength: "medium" },
    time: { e: "E7", text: "The longer you stay on one task without a break, the more your mind wanders.", source: "Zanesco et al. 2025 (meta-analysis, over 10,000 people)", link: "https://doi.org/10.1037/bul0000424", strength: "strong" },
    tired: { e: "E10", text: "How tired you say you feel tracks real attention lapses fairly well within a day.", source: "Kaida et al. 2006 (lab study)", link: "https://doi.org/10.1016/j.clinph.2006.03.011", strength: "medium" },
    day: { e: "E8", text: "Tiredness builds over a long day of mental work, and a break of 20 to 30 minutes helps offset it.", source: "Sievertsen et al. 2016 (2 million Danish school tests)", link: "https://doi.org/10.1073/pnas.1516947113", strength: "medium" },
    hrv: { e: "E12, E16", text: "A lower overnight HRV than usual is only a weak sign for studying, so Halftime counts it least.", source: "Forte et al. 2019 (systematic review)", link: "https://doi.org/10.3389/fnins.2019.00710", strength: "weak" },
    length: { e: "E17", text: "Short breaks lower fatigue, and longer ones give a bigger boost to performance.", source: "Albulescu et al. 2022 (meta-analysis of 22 studies)", link: "https://doi.org/10.1371/journal.pone.0272460", strength: "medium" },
  };
  const finding = (reason) => (Object.prototype.hasOwnProperty.call(FINDINGS, reason) ? { reason, ...FINDINGS[reason] } : null);

  /* Your history, from the sessions saved on this device (ht2-log): the focus answers after suggested breaks.
   * With a sleep reason it looks only at days after a short night, if there are enough of them. */
  function history(log, reason, nights) {
    const fbs = [];
    for (const s of log || []) {
      if (!s || s.qa || !s.bf || !Array.isArray(s.bf.fb)) continue;
      for (const f of s.bf.fb) if (f && !f.skipped && (f.focus === "better" || f.focus === "same" || f.focus === "worse")) fbs.push({ focus: f.focus, day: s.startAt });
    }
    let pool = fbs, when = "after a break Halftime suggested";
    if (reason === "sleep" && Array.isArray(nights) && nights.length) {
      const byDay = new Map(nights.filter((n) => n && n.date && n.sleepMin != null).map((n) => [n.date, n.sleepMin]));
      const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
      const short = fbs.filter((f) => byDay.has(dayKey(f.day)) && byDay.get(dayKey(f.day)) < 360);
      if (short.length >= 2) { pool = short; when = "after a suggested break on days after a night under 6 hours"; }
    }
    if (pool.length < 2) return null;
    const better = pool.filter((f) => f.focus === "better").length, worse = pool.filter((f) => f.focus === "worse").length, n = pool.length;
    const text = better > n / 2 ? `Your own history: ${better} of ${n} times ${when}, you said your focus was better.`
      : worse > n / 2 ? `Your own history: ${worse} of ${n} times ${when}, you said your focus was worse. Tell Halftime with "Looks wrong" if breaks don't help you.`
      : `Your own history: ${better} of ${n} times ${when}, your focus was better; ${n - better === 1 ? "once" : `${n - better} times`} it was the same or worse.`;
    return { text, n, better, worse };
  }

  root.HalftimeEvidence = { FINDINGS, finding, history };
})(typeof window !== "undefined" ? window : globalThis);
