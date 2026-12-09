/* Halftime: the end-of-session insights built in plain code (C3, 2026-12-01). Shown after "Session N saved": what
 * went well first, then one or two things to try next time. This is what everyone sees unless they turn on "AI session
 * summary"; it's also the fallback when the AI answer fails its check, or there's no network. Same inputs as
 * /api/insight (site/api/_insight.js), which are only derived numbers.
 *   HalftimeInsight.template(inputs) → { went_well: [..], try_next: [..] }
 */
(function (root) {
  "use strict";
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const hm = (min) => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h${m ? " " + m + " min" : ""}` : `${m} min`; };

  function template(i) {
    const good = [], next = [], planned = i.planned_min || 0, studied = i.studied_min || 0;
    // what went well
    if (planned && studied >= planned * 0.9) good.push(`You studied ${studied} of the ${planned} minutes you planned.`);
    else if (studied >= 20) good.push(`You put in ${studied} minutes of study.`);
    // L13 (Ethan, days 2–4): say what happened, nothing more. A fixed timer's break is the timer's, not Halftime's; time away
    // isn't a break they chose (inputs: breaks counts only breaks they started); no claim that they "needed" it
    const who = i.timing === "fixed" ? "the timer" : "Halftime";
    if (i.taken > 0 && i.suggested > 0) good.push(i.taken === 1 ? `You took the break ${who} suggested.` : `You took ${i.taken} of the breaks ${who} suggested.`);
    else if (i.breaks > 0) good.push(i.breaks === 1 ? "You took a break along the way." : `You took ${plural(i.breaks, "break")} along the way.`);
    if (i.distraction_min === 0 && studied >= 15) good.push("No time in your distraction apps or sites this session.");
    if (i.busy > 0 && good.length < 2) good.push("You told Halftime when you were busy, so it asked again later instead.");
    if (i.focus_better > 0 && good.length < 2) good.push("Your focus felt better after the break.");
    if (i.better_place === "yes" && good.length < 2) good.push("You said you were in a better place to study this session.");
    if (!good.length) good.push(studied > 0 ? `You started, and studied ${studied} minutes. Starting is the hard part.` : "You started a session. Starting is the hard part.");

    // one or two things to try
    if (i.distraction_min >= 5) next.push(`${i.distraction_min} minutes went to your distraction apps and sites. Try closing them before you start.`);
    if (i.sleep_min != null && i.usual_sleep_min != null && i.sleep_min <= i.usual_sleep_min - 45) next.push(`You slept ${hm(i.sleep_min)}, less than your usual ${hm(i.usual_sleep_min)}. A shorter session and an earlier night may help tomorrow.`);
    if ((i.skipped > 0 || i.not_tired > 0) && !(i.taken > 0) && next.length < 2) next.push("When the break comes up, try taking a short one even if it feels early. A few minutes away still counts.");
    // L2 (Ethan, re-test 2): a call or time away cut the session short, not the plan
    const awayCut = i.away_min >= 15 && studied + i.away_min >= planned * 0.6;
    if (planned && studied < planned * 0.6 && awayCut && next.length < 2) next.push(`${hm(i.away_min)} went to time away from the screen, so the plan itself may have been fine.`);
    if (planned && studied < planned * 0.6 && !awayCut && next.length < 2) next.push(studied > 0 ? `Try planning closer to the ${studied} minutes you managed. A plan you finish feels better.` : "Try a shorter plan next time. A plan you finish feels better.");
    // L13 (Ethan's re-test): time away from the screen (a 25-min call) was a break too
    if (i.tired_start >= 4 && !(i.taken > 0) && !(i.breaks > 0) && !(i.away_min >= 5) && next.length < 2) next.push("You started tired and didn't take a break. Next time, try a short one earlier.");
    if (!next.length) next.push("Keep the same plan next time, and notice whether the break timing feels right.");
    return { went_well: good.slice(0, 2), try_next: next.slice(0, 2) };
  }
  root.HalftimeInsight = { template };
})(typeof window !== "undefined" ? window : globalThis);
