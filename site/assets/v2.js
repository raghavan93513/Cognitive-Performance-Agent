/* Halftime /v2: the decluttered phone app (2026-11-16, from the declutter brief of 2026-11-15).
 *
 * Four screens and a sheet:
 *   Today     "the two halves": last night on the left, today's studying on the right, one button (Start studying)
 *   Session   the timer and the one suggestion card (reasons, sources, how sure)
 *   Check-in  were you in a better place to study? + did the breaks come at the right time (a slider)? (2026-12-05; + the study task once chosen)
 *   Week      seven pairs of halves, the link sentence once there's enough, and your sessions
 *   Settings (2026-12-01, was the Sources & privacy sheet): account, where data lives, permissions, apps, reminders
 * First run: Today (labelled sample) → consent → "have a band?" → length → Start: 5 taps to a running timer.
 *
 * Shared with /app on purpose (one engine, one rule): RULE v0, the study tasks and the SUS score come from
 * assets/study.js (window.STUDY); the push server, /api/collect and /api/forget are the same. Its own storage keys
 * (ht2-*), so a session on /app and one here never mix. Events are the same names as /app with extra.app = "v2", so
 * /admin's Study tab counts both.
 * New here: minutes the app was out of view during a session (route A of the brief: another app, or the screen
 * locked; never which app), and the check-in's phone-pull answer. Both are in the consent text (v2).
 * Halftime's timing (2026-11-30): the break formula break-v0 (assets/break.js, after Raghavan's feedback) replaces
 * RULE v0 in new sessions. B = 0.60·time since the last break + 0.15·sleep debt + 0.15·tiredness (optional 1–5 tap,
 * re-rate any time) + 0.10·overnight HRV drop (a WHOOP synced here); "Consider a break?" when B ≥ T. "Not now" asks
 * again 15 minutes later; after a suggested break, two taps (focus vs before, tiredness now) feed the feedback loop,
 * never B. T moves ±0.02 per session (ht2-T). A push job for the card uses the kind suggest_break (the database
 * only queues known kinds). RULE v0 still finishes a session that was started before the change.
 * Plain code computes every number: link-v0 (assets/link.js), break-v0/v1/v2 (assets/break.js) and RULE v0. The one
 * language model is optional and only words the end-of-session summary (C3, 2026-12-01: "AI session summary" in
 * Settings, off by default; /api/insight gets that session's derived numbers only, and its answer is checked in code).
 * 2026-12-01 (Raghavan's feedback, branch raghavan-feedback): break-v2 for new sessions, "Busy / Not tired" after
 * Not now, break length 10/15/20, "studied already today", distraction apps (Mac), edit past nights in Week, a full
 * Settings page (it replaces the Sources & privacy sheet), and the insights after a session.
 * QA: ?speed=N (study.js), ?arm=halftime|pomodoro, ?demo=week (a labelled synthetic fortnight; saves and sends nothing).
 */
(() => {
  "use strict";
  const Qs = new URLSearchParams(location.search);
  const DEMO = Qs.get("demo") === "week";
  const L = window.HalftimeLink, ST = window.STUDY, BF = window.HalftimeBreak;
  const RULE = ST.RULE, TASKS = ST.TASKS, susScore = ST.susScore;
  const CUE_KINDS = ["suggest_walk", "suggest_break", "suggest_keep"];

  // ---------- storage (demo mode: an in-memory copy, so nothing on this phone changes)
  const mem = {};
  const store = {
    get(k, d) { if (DEMO) return k in mem ? JSON.parse(mem[k]) : d; try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { if (DEMO) { mem[k] = JSON.stringify(v); return; } try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { if (DEMO) { delete mem[k]; return; } try { localStorage.removeItem(k); } catch {} },
  };
  const sget = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
  const sset = (k, v) => { try { sessionStorage.setItem(k, v); } catch {} };
  const esc = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MIN = 60000;
  // ---------- settings (C3, C8, E): saved on this device at once, and to the profile row when signed in (syncPrefs)
  const PREF0 = { ai: false, aiplan: false, front: false, eye: false, nudge: false, breakDefault: 10 }; // opt-in means off by default
  const prefs = () => ({ ...PREF0, ...store.get("ht2-prefs", {}) });
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const SPEED = clampN(+(sget("ht-speed") || 1) || 1, 1, 600); // set by study.js from ?speed=N

  // ---------- words
  const clock = (ms) => { const d = new Date(ms); let h = d.getHours(); const m = d.getMinutes(), ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12; return `${h}:${String(m).padStart(2, "0")} ${ap}`; };
  const dur = (min) => { min = Math.max(0, Math.round(min)); return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min` : `${min} min`; };
  const sleepText = (min) => { min = Math.round(min); return `${Math.floor(min / 60)}\u00a0h${min % 60 ? "\u00a0" + String(min % 60).padStart(2, "0") + "\u00a0min" : ""}`; };
  const sleepShort = (min) => { min = Math.round(min); return `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`; };
  const dayLabel = (key) => { const [y, m, d] = key.split("-").map(Number); const dt = new Date(y, m - 1, d); return `${dt.toLocaleDateString("en-US", { weekday: "short" })} ${d}`; };
  const longDate = (ms) => new Date(ms).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const dayName = (ms) => { const k = L.dayOf(ms), t = L.dayOf(Date.now()); return k === t ? "Today" : k === L.addDays(t, -1) ? "Yesterday" : dayLabel(k); };
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  // ---------- who this is on (words and a few behaviours)
  const COMPUTER = !/iPhone|iPad|iPod|Android|Mobi/i.test(navigator.userAgent) && !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // 2026-12-01: the phone parts are switched off (the team pilot is laptop-only). PHONE = true brings back, unchanged:
  // using /v2 on a phone, out-of-view tracking, the "phone pull" check-in question, and their words in consent and Sources.
  const PHONE = false;
  // 2026-12-01: Halftime is the Mac app only (Heramb). The app injects window.halftimeMac and the "halftime" message
  // handler before the page draws (mac/PLAN.md); ?mac=1 fakes the app on this laptop's own test server only.
  // BROWSER = true keeps /v2 working in a plain browser for the team until the app ships; false shows "Halftime runs in
  // the Mac app" instead.
  const MAC = (() => { try { return !!(window.halftimeMac && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.halftime); } catch { return false; } })()
    || (/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(location.host) && Qs.get("mac") === "1");
  const BROWSER = true;
  if (MAC) document.documentElement.classList.add("mac-app");
  const here = MAC ? "this Mac" : COMPUTER ? "this computer" : "this phone";
  // where sessions live, said in words (round 2, 2026-12-08): the phone runs no sessions, so the sample there says "in the sample"
  // 2026-12-08 (Heramb): on a phone, Halftime is a read-only view of what your Mac shared with the team's server, and
  // the phone can get your Mac session's breaks as notifications (the relay, below). The phone runs no sessions. Only
  // what the Mac already sends reaches it: never the plan text, app names, break-by-break detail or tracker readings.
  // ?demo=week on a phone shows the same view over the labelled sample.
  const PHONEVIEW = !COMPUTER && !PHONE;
  if (PHONEVIEW) document.documentElement.classList.add("phone-view"); // v2.html: the wide (open Duo, Fold) and short (sideways) phone layouts
  const onHere = DEMO ? "in the sample" : PHONEVIEW ? "shared from your Mac" : `on ${here}`;
  // your sessions from the server (GET /api/me?op=sessions, site/api/_mine.js), kept on this phone as ht2-remote
  const REMOTE = { state: "idle", at: 0, sessions: [], busy: false, tried: 0 };
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const visitor = () => { try { return localStorage.getItem("ht-visitor") || ""; } catch { return ""; } };

  // ---------- consent (v2 adds out-of-view time and the phone-pull answer) and analytics
  const CONSENT_V = 6; // v6 (2026-12-05): a username for everyone; for people who share, the leaderboard and community chat (messages checked by OpenAI moderation); v5 v5 (2026-12-01): no location; name and email in a profile; AI summaries (opt-in); distraction-app totals; v3 (2026-11-30): the optional tiredness rating and the after-break answers; v4 (2026-12-01): a coded login id links your devices, and problems (errors, failed requests) are recorded
  let reportSent = false; // the "Report a problem" sheet has sent its message
  const consent = () => store.get("ht2-consent", null); // { choice: "agree" | "decline", at, v }
  // a choice made on an older consent version counts as not chosen yet: the new "What's saved" is asked first (v5)
  const consentOld = () => !!consent() && (consent().v || 1) < CONSENT_V;
  const joined = () => (consent() || {}).choice === "agree" && !consentOld();
  function sev(type, value, extra) {
    if (DEMO || !window.HT || !joined()) return;
    HT.event(type, { value, extra: { app: "v2", ...extra, ...(SPEED !== 1 || (S && S.ff) ? { qa: true } : {}) } });
  }
  const sflush = () => { if (window.HT && HT.flush && !DEMO) HT.flush(); };
  const screen = (name) => { if (window.HT && !DEMO) HT.screen("v2_" + name); };

  // ---------- the band they wear (asked once): only changes the words, never what is read
  // 2026-11-30: only the two trackers Halftime can read. An older answer (Oura, Apple Watch, Garmin) is asked again.
  const BANDS = { whoop: "WHOOP", fitbit: "Fitbit", none: "" };
  const band = () => { const b = store.get("ht2-band", null); return b in BANDS ? b : null; };
  const bandSrc = (src) => src === "whoop4" || src === "fitbit" || src === "whoop";
  // why a connected tracker has no night for today yet (it reaches Halftime only after its phone app syncs)
  const cloudHint = () => {
    const p = cloud(); if (!p) return "";
    if (cs().state === "connected") { const c = cloudCache(band()); return `No ${p.name} night for today yet${c && c.lastSync ? ` (last synced ${syncedWhen(Date.parse(c.lastSync))})` : ""}: open the ${p.name} app to sync it. `; }
    return cs().reason === "reconnect" ? `Your ${p.name} connection expired. ` : "";
  };
  const syncedWhen = (ms) => { const days = (Date.now() - ms) / 864e5; return days < 6 ? `${dayName(ms).toLowerCase()}, ${clock(ms)}` : new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  const srcName = (src) => (src === "whoop4" ? "WHOOP 4.0" : src === "fitbit" ? "Fitbit" : src === "whoop" ? "WHOOP" : "");
  const bandName = () => BANDS[band()] || "";

  // ---------- nights: typed here, or a WHOOP night synced in this browser (assets/night.js, laptop Chrome)
  // on the phone: the sleep typed at the start of a Mac session (the only nights the Mac sends), the latest per day
  function macNights() {
    const by = new Map();
    for (const s of [...REMOTE.sessions].sort((a, z) => a.startAt - z.startAt)) if (s.sleepH != null) by.set(L.dayOf(s.startAt), { date: L.dayOf(s.startAt), sleepMin: Math.round(s.sleepH * 60), src: "mac" });
    return [...by.values()];
  }
  const typedNights = () => (PHONEVIEW && !DEMO ? macNights() : store.get("ht2-nights", []));
  function whoopNights() {
    if (DEMO) return [];
    try { return window.HalftimeNight ? HalftimeNight.nightsAll().filter((n) => n.ok).map((n) => ({ date: n.date, sleepMin: n.sleepMin, rhr: n.rhr, hrv: n.hrv, src: "whoop4" })) : []; } catch { return []; }
  }
  // a tracker account through Halftime's own sign-in: Fitbit via Google (/api/fitbit), or WHOOP (/api/whoop; needs an
  // active WHOOP membership). Nights (sleep, bed and wake time, HRV, resting HR) are kept on this device, refreshed every 15 min.
  const CLOUD = {
    fitbit: { api: "/api/fitbit", key: "ht2-fitbit", src: "fitbit", name: "Fitbit", via: "Google", reads: "sleep, resting heart rate and HRV" },
    whoop: { api: "/api/whoop", key: "ht2-whoopcloud", src: "whoop", name: "WHOOP", via: "WHOOP", reads: "sleep, HRV and resting heart rate" },
  };
  const CS = { fitbit: { state: "unknown", reason: "", busy: false }, whoop: { state: "unknown", reason: "", busy: false } };
  const cloud = () => CLOUD[band()] || null;
  const cs = () => CS[band()] || { state: "none", reason: "", busy: false };
  const cloudOn = () => !!cloud() && cs().state === "connected";
  const cloudCache = (k) => (DEMO || !CLOUD[k] ? null : store.get(CLOUD[k].key, null));
  function cloudNights() {
    const out = [];
    for (const k of Object.keys(CLOUD)) { const c = cloudCache(k); if (c && Array.isArray(c.nights)) for (const n of c.nights) if (n.sleepMin != null) out.push({ ...n, src: CLOUD[k].src }); }
    return out;
  }
  async function cloudSync(force) {
    const p = cloud(), st = cs(); if (DEMO || !p || st.busy) return;
    // P6 (Ethan, day 4): disconnected here means disconnected, until they connect again, whatever a later sync says
    if (store.get("ht2-cloud-off", null) === band()) { const was = st.state; st.state = "disconnected"; if (booted && was !== "disconnected") draw(); return; }
    const c = cloudCache(band());
    if (!force && c && Date.now() - c.at < 15 * MIN) { const was = st.state; st.state = "connected"; if (booted && was !== "connected") draw(); return; } // Today drawn before this knew it's connected
    st.busy = true;
    try {
      const r = await (await fetch(p.api + "?op=nights", { cache: "no-store", credentials: "same-origin" })).json();
      if (r.connected) { store.set(p.key, { at: Date.now(), device: r.device, lastSync: r.lastSync, nights: r.nights }); st.state = "connected"; st.reason = ""; }
      else { st.state = r.reason === "off" ? "off" : r.reason === "unavailable" && c ? "connected" : "disconnected"; st.reason = r.reason || ""; if (r.reason === "reconnect" || r.reason === "not_connected") store.del(p.key); }
      sev(p.src + "_sync", r.connected ? "ok" : r.reason || "no", r.connected ? { nights: (r.nights || []).length, hrv: (r.nights || []).filter((n) => n.hrv != null).length } : {});
    } catch { st.state = c ? "connected" : "unavailable"; }
    st.busy = false; if (booted) draw();
  }
  const cloudOff = () => !!cloud() && store.get("ht2-cloud-off", null) === band();
  const connectCloud = (k) => { store.del("ht2-cloud-off"); sev(CLOUD[k].src + "_connect", "start"); sflush(); location.href = CLOUD[k].api + "?op=start"; };
  async function disconnectCloud(k) {
    try { await fetch(CLOUD[k].api + "?op=disconnect", { method: "POST", credentials: "same-origin" }); } catch {}
    store.del(CLOUD[k].key); store.set("ht2-cloud-off", k); CS[k].state = "disconnected"; CS[k].reason = ""; sev(CLOUD[k].src + "_connect", "disconnect");
  }
  // Sync (Raghavan, 2026-12-10): fetch the tracker now, and wherever it has a night, it replaces what was typed or
  // edited by hand for that night. Nothing typed is dropped unless the tracker has that night.
  let syncing = false;
  const syncBtn = (cls = "ghost sm") => (cloudOn() ? btn(syncing ? "Syncing…" : `Sync ${cloud().name}`, "cloud-sync", cls) : "");
  async function syncNow() {
    const p = cloud(); if (!p || syncing || DEMO) return;
    syncing = true; draw();
    await cloudSync(true);
    syncing = false;
    if (!cloudOn()) { draw(); return toast(cs().reason === "reconnect" ? `Your ${p.name} connection expired. Connect it again.` : `Couldn't reach ${p.name}. Try again in a minute.`); }
    const typed = typedNights(), replaced = typed.filter((n) => trackerNight(n.date));
    if (replaced.length) store.set("ht2-nights", typed.filter((n) => !trackerNight(n.date)));
    const t = trackerNight(todayKey());
    if (draft && t) Object.assign(draft, { sleepMin: t.sleepMin, sleepSrc: t.src, sleepKnown: true, sleepEdit: false, sleepTouched: false, sleepSkip: false });
    if (sheet === "night" && editNight && trackerNight(editNight.key)) closeSheet();
    sev(p.src + "_sync", "manual", { replaced: replaced.length, today: !!t });
    draw();
    toast(t ? `Synced. Last night is from your ${p.name}: ${hm(t.sleepMin)}${replaced.some((n) => n.date === todayKey()) ? ", in place of what you typed" : ""}.`
      : `Synced, but ${p.name} has no night for today yet. Open the ${p.name} app on your phone, then sync again.${replaced.length ? ` ${plural(replaced.length, "earlier night")} now use${replaced.length === 1 ? "s" : ""} ${p.name}.` : ""}`);
  }
  function nights() {
    const by = new Map();
    for (const n of typedNights()) if (n.sleepMin != null) by.set(n.date, { ...n, src: n.src || "typed" });
    for (const n of cloudNights()) by.set(n.date, n); // a tracker wins over a typed number for the same night…
    for (const n of whoopNights()) by.set(n.date, n);
    // …unless the night was edited in Week (C5): then the edit wins, keeps the tracker's wake time and HRV, and says so
    for (const n of typedNights()) if (n.edited && n.sleepMin != null) { const t = by.get(n.date); by.set(n.date, { ...(t && t.src !== "typed" ? t : {}), date: n.date, sleepMin: n.sleepMin, src: "typed", edited: true, was: t && t.src !== "typed" ? t.sleepMin : null }); }
    return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  const trackerNight = (key) => [...cloudNights(), ...whoopNights()].filter((n) => n.date === key).pop() || null;
  const todayKey = () => L.dayOf(Date.now());
  const nightFor = (key) => nights().find((n) => n.date === key) || null;
  function saveTyped(key, sleepMin, edited) {
    const all = typedNights().filter((n) => n.date !== key);
    if (sleepMin != null) all.push({ date: key, sleepMin: Math.round(sleepMin), src: "typed", at: Date.now(), ...(edited ? { edited: true } : {}) });
    all.sort((a, b) => (a.date < b.date ? -1 : 1));
    store.set("ht2-nights", all.slice(-60));
  }
  const lastTyped = () => { const t = typedNights(); return t.length ? t[t.length - 1].sleepMin : 420; };
  // a pattern that should point to a person (brief item 4): 3 or more nights under 6 h in the last 5 logged
  function shortRun() {
    const last = nights().filter((n) => n.date > L.addDays(todayKey(), -8)).slice(-5);
    const short = last.filter((n) => n.sleepMin < 360).length;
    return short >= 3 ? { short, of: last.length } : null;
  }

  // ---------- sessions
  // "Studied already today (before Halftime)" (C4): typed in 15-minute steps, kept for that day only
  const priorToday = () => { const p = store.get("ht2-prior", null); return p && p.date === todayKey() ? clampN(+p.min || 0, 0, 900) : 0; };
  const setPrior = (min) => { if (min > 0) store.set("ht2-prior", { date: todayKey(), min: clampN(Math.round(min / 15) * 15, 0, 900) }); else store.del("ht2-prior"); };
  // the sample on a phone shows only what a real phone gets from the Mac (no plan text, app names or break detail)
  const asRemote = (e) => ({ ...e, plan: "", apps: [], brk: undefined, dis: undefined, cueLog: undefined, snaps: undefined, stretch: null, remote: true });
  const logList = () => (!PHONEVIEW ? store.get("ht2-log", []) : DEMO ? store.get("ht2-log", []).map(asRemote) : REMOTE.sessions);
  // test-speed sessions show only while testing; fast-forwarded ones (demo tools) while the demo tools are on
  const shownS = (s) => !s.qa || SPEED !== 1 || (!!s.ff && ffOn());
  const todaySessions = () => logList().filter((s) => L.dayOf(s.startAt) === todayKey() && shownS(s));
  // the fixed timer's lengths: 25/5 by default, or what the student picked (2026-12-01, Heramb: "let testers pick")
  const brkFor = (work) => (work <= 30 ? 5 : work <= 60 ? 10 : 15);
  const PW = () => (S && S.pomo && S.pomo.work) || 25, PB = () => (S && S.pomo && S.pomo.brk) || 5, PC = () => PW() + PB();
  const TIMERS = [["halftime", "Halftime timing"], ["25", "25 on, 5 off"], ["50", "50 on, 10 off"], ["own", "My own length"], ["pick", "Pick for me (random)"]];
  const timerWork = (t, own) => (t === "25" ? 25 : t === "50" ? 50 : t === "own" ? clampN(Math.round(+own || 40), 10, 120) : null);
  function nextArm() {
    const forced = Qs.get("arm"); if (forced === "halftime" || forced === "pomodoro") return forced;
    const arms = store.get("ht2-arms", []), n = store.get("ht2-n", 0);
    if (arms.length <= n) { const pair = Math.random() < 0.5 ? ["halftime", "pomodoro"] : ["pomodoro", "halftime"]; while (arms.length <= n) arms.push(...pair); store.set("ht2-arms", arms); }
    return arms[n];
  }

  // ---------- the relay (2026-12-08): a session on the Mac (or a laptop browser) queues the same notifications for the
  // person's phones that asked for them (/api/push?op=relay; the server reads who from the sign-in cookie). One request
  // at a time, in order, so a cancel and the schedule after it never cross. Only for a signed-in person who shares.
  const Relay = {
    q: Promise.resolve(),
    send(body) {
      if (PHONEVIEW || DEMO || !body.study || !ME.signedIn || !joined()) return;
      const req = JSON.stringify({ visitor: visitor(), ...body, ...(SPEED !== 1 ? { test: true } : {}) });
      this.q = this.q.then(() => fetch("/api/push?op=relay", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json", "x-halftime": "1" }, body: req })).catch(() => {});
    },
  };
  // the phone side: this phone's push address also gets the Mac session's notifications (ht2-relay remembers it)
  const relayOn = () => PHONEVIEW && !DEMO && Push.state === "on" && !!store.get("ht2-relay", false);
  async function relayLink(on) {
    try {
      const r = await (await fetch("/api/push?op=link", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-halftime": "1" }, body: JSON.stringify({ visitor: visitor(), relay: on }) })).json();
      if (r && r.ok && (r.linked || !on)) { if (on) store.set("ht2-relay", true); else store.del("ht2-relay"); sev("relay", on ? "on" : "off"); return true; }
      return false;
    } catch { return false; }
  }
  // why this phone can't get notifications yet ("" when it can): the relay card and Settings both use it
  const relayWhy = () => ({ install: `iPhones send notifications only to Home Screen apps. ${hintOpen ? "" : "Add Halftime to your Home Screen first."}`, denied: "Notifications are off for Halftime in Settings → Notifications → Halftime.", unsupported: "This browser can't get notifications.", server_off: "Notifications aren't switched on for this prototype yet." }[Push.state] || "");
  async function turnOnRelay() {
    // in Safari, before Home Screen: the steps, on Today (not a consent screen that ends in "weren't turned on")
    if (Push.state === "install") { hintOpen = true; closeSheet(); view === "today" ? draw() : go("today"); return void requestAnimationFrame(() => { const c = document.querySelector('[data-attn="v2-relay"]'); if (c) c.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }); }
    if (["denied", "unsupported", "server_off"].includes(Push.state)) return void toast(relayWhy());
    if (!joined()) { afterConsent = "relay"; return go("consent"); }
    const ok = Push.state === "on" || (await Push.enable());
    if (!ok) { toast(pushMsg(false)); return draw(); }
    toast((await relayLink(true)) ? "On. Your Mac's breaks will come to this phone." : "This phone's notifications are on, but linking it to your Mac didn't work. Try again in a minute.");
    draw();
  }

  // ---------- delivery: Home Screen app + Web Push (same server as /app), with a fallback when either is missing
  const Push = {
    cfg: null, reg: null, sub: null, state: "checking",
    async init() {
      if (DEMO) { this.state = "unsupported"; if (booted) draw(); return; }
      if (MAC) { this.state = "mac"; if (booted) draw(); return; } // Halftime for Mac shows them natively (no Web Push in an app's web view)
      try { if ("serviceWorker" in navigator) this.reg = await navigator.serviceWorker.register("/sw.js"); } catch {}
      try { this.cfg = await (await fetch("/api/push?op=config")).json(); } catch { this.cfg = { configured: false }; }
      await this.refresh();
    },
    async refresh() {
      if (MAC) { this.state = "mac"; return; }
      const before = this.state;
      if (!this.reg || !("PushManager" in window) || !("Notification" in window)) this.state = isIOS() && !standalone() ? "install" : "unsupported";
      else if (!this.cfg || !this.cfg.configured) this.state = "server_off";
      else if (consent() && !joined()) this.state = "not_shared";
      else if (Notification.permission === "denied") this.state = "denied";
      else {
        try { this.sub = await this.reg.pushManager.getSubscription(); } catch { this.sub = null; }
        this.state = Notification.permission === "granted" && this.sub && store.get("ht-push-saved", "") === this.sub.endpoint ? "on" : "ask";
      }
      if (before !== this.state) { if (before !== "checking" || this.state !== "ask") sev("push_status", this.state, { standalone: standalone() }); if (booted) draw(); }
    },
    async enable() {
      if (this.state === "on") return true;
      if (this.state !== "ask" || !joined()) return false;
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") { await this.refresh(); return false; }
        const b64 = this.cfg.key.replace(/-/g, "+").replace(/_/g, "/"), key = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((res) => setTimeout(() => res(this.reg), 4000))]);
        this.sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
        const r = await fetch("/api/push?op=subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: visitor(), sub: this.sub.toJSON() }) });
        if (!r.ok) throw new Error("save " + r.status);
        store.set("ht-push-saved", this.sub.endpoint);
        await this.refresh(); return this.state === "on";
      } catch (e) {
        this.lastError = `${(e && e.name) || "Error"}: ${String((e && e.message) || e).slice(0, 120)}`;
        sev("push_status", "error", { error: this.lastError, standalone: standalone() });
        await this.refresh(); return false;
      }
    },
    async post(op, body) {
      if (this.state !== "on" || !joined() || DEMO) return null;
      try { const r = await fetch("/api/push?op=" + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: visitor(), ...body }), keepalive: true }); return r.ok ? await r.json() : null; } catch { return null; }
    },
    schedule(jobs, replace = true) { Relay.send({ study: S.id, jobs, replace }); return this.post("schedule", { study: S.id, jobs, replace }); },
    // keepRelay: the Mac showed the card itself; the phone's copy still buzzes (it's for when you've walked away)
    cancel(kinds, keepRelay) { if (!keepRelay) Relay.send({ study: S ? S.id : "", cancel: kinds || null }); return this.post("cancel", { study: S ? S.id : "", kinds: kinds || null }); },
    async test() {
      try {
        const reg = this.reg || (await navigator.serviceWorker.ready);
        await reg.showNotification("Halftime test", { body: `Notifications work on ${here}.`, tag: "halftime-test", icon: "/icon-192.png", data: { url: "/v2", kind: "test" } });
        sev("push_status", "test", { standalone: standalone() });
        toast(COMPUTER ? "Sent. Nothing appeared? Allow notifications for your browser in your computer's settings." : "Sent. Nothing appeared? Check Settings → Notifications → Halftime, and Focus.");
      } catch { toast(`${cap(here)} couldn't show a test notification.`); }
    },
    async off() { try { if (this.sub) await this.sub.unsubscribe(); } catch {} try { await fetch("/api/push?op=unsubscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: visitor() }) }); } catch {} store.del("ht-push-saved"); this.sub = null; await this.refresh(); },
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  // a tapped notification for this session opens /v2, not /app (sw.js matches the notification's session id to this)
  function rememberStudy(id) { try { if (window.caches && !DEMO) caches.open("halftime-v1").then((c) => c.put("/__v2study", new Response(id))).catch(() => {}); } catch {} }
  // notifications are off for the Mac app: say so where it matters, with the way to turn them on (testers, 2026-12-01)
  const macNotifOff = () => (MAC && Mac.perm === "off" ? `<p class="fine center"><button type="button" class="link sm" data-s="notif">Turn on notifications</button> so your break reaches you while you work in other apps.</p>` : "");
  // N13 (Ethan, re-test 2): the sample sends nothing, in a browser or in the Mac app
  const deliveryLine = () => DEMO ? "The sample doesn't send notifications. In a real session your break reaches you as one." : ({
    mac: Mac.perm === "off" ? "Notifications are off for Halftime on this Mac, so your break only shows in this window. 5 minutes away still counts as a break."
      : "You'll get a notification, and 5 minutes away from your Mac counts as a break.",
    on: COMPUTER ? "It arrives as a notification, even with this tab in the background." : "It arrives as a notification, even with the phone locked.",
    ask: COMPUTER ? "Turn on notifications to get it with this tab in the background." : "Turn on notifications to get it on a locked phone.",
    denied: COMPUTER ? "Notifications are blocked for this site in your browser, so it shows here while this tab is open." : "Notifications are off for Halftime in Settings, so it shows when you open the app.",
    install: "In Safari it shows when you open this page. For a locked phone, add Halftime to your Home Screen.",
    unsupported: "This browser can't send notifications, so it shows when you open the app.",
    not_shared: "You're not sharing data, and a notification needs the server to keep a push address. So it shows when you open the app.",
    server_off: "Notifications aren't switched on for this prototype yet, so it shows when you open the app.",
    checking: "",
  }[Push.state]);
  function pushMsg(ok) {
    if (ok) return "Notifications on.";
    if (Push.state === "denied") return COMPUTER ? "Notifications are blocked for this site. Allow them from the icon left of the address." : "Notifications are blocked for Halftime in Settings.";
    if (Push.lastError) return `Notifications couldn't be set up (${Push.lastError}). The suggestion will show when you open the app.`;
    return "Notifications weren't turned on.";
  }
  const turnOnPush = () => Push.enable().then((ok) => { toast(pushMsg(ok)); draw(); });
  let wake = null, wakeWanted = false;
  async function setWake(on) {
    wakeWanted = on;
    try { if (on && "wakeLock" in navigator && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } else if (!on && wake) { await wake.release(); wake = null; } } catch { wake = null; }
  }
  function localNotice(title, body) {
    if (MAC) return; // the app shows it (Mac.report: the cue is sent ahead, with its words)
    try {
      if (!title || !document.hidden || Push.state === "on" || !("Notification" in window) || Notification.permission !== "granted" || !joined()) return;
      if (Push.reg && Push.reg.showNotification) Push.reg.showNotification(title, { body, tag: "halftime-local", icon: "/icon-192.png", data: { url: "/v2", kind: "local" } });
      else new Notification(title, { body, tag: "halftime-local", icon: "/icon-192.png" });
    } catch {}
  }

  // ---------- state
  let root, S = null, view = "today", sheet = null, playerSel = "", draft = null, tickT = null, booted = false, dead = false;
  let typingUntil = 0, cardOpen = false, whyOpen = false, wrongOpen = false, endAsk = false, breakAsk = false, checkin = null, susA = null, delBusy = false;
  let notNowAsk = false, editNight = null, settingsFrom = null, apps = null, appsWeek = null, sites = null, browsers = [], siteErr = "", insight = null, extendAsk = false, notifWait = false;
  let sessSel = "", sessFrom = "today", sessAll = false, daysAll = false, daySel = ""; let supportBack = false; // Support opened from Settings gets "‹ Settings" (round 2, P40) // the past session open (drawSession), where it was opened from, Week shows all
  let starting = false, taskRunning = false, drawnAt = 0, lastKey = "", afterConsent = null, backTo = null, setPage = null, sleepDraft = null, hintOpen = false, howOpen = false, planHow = false, rateOpen = false;
  let pushOpen = Qs.get("from") === "push" && /^(suggest|pomo_break)/.test(Qs.get("k") || "");
  // Community and Support left the tab bar (Heramb, 2026-12-07). Support is still a page, from the Halftime menu and
  // Settings → Talk to someone, so the 988 and Columbia counseling numbers stay one tap from anywhere.
  const TABS = ["today", "week", "board", "community", "stats", "support"]; // community and stats: tabs inside Leaderboard (2026-12-10)
  const tabView = () => TABS.includes(view);
  const SHARE_TABS = []; // the leaderboard is for everyone now (2026-12-07)
  const home = () => (!S ? "today" : S.phase === "checkin" ? "checkin" : S.brk ? "break" : "live");
  const toast = (m) => { const t = document.getElementById("toast"); if (!t) return; t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 3600); };
  const save = () => { if (S) store.set("ht2-session", S); else store.del("ht2-session"); };

  // session time: real milliseconds × SPEED
  const sessMin = (at = Date.now()) => ((at - S.startAt) * SPEED) / MIN;
  const realAt = (min) => S.startAt + (min * MIN) / SPEED;
  const breakMs = (at = Date.now()) => (S.breaks || []).reduce((a, b) => a + (Math.min(b.endAt || at, at) - b.startAt), 0);
  // minutes with a distraction app in front (C7, Mac app): not study, and not a break either. The Mac app says which
  // app by the name the person picked (Raghavan, 2026-12-06); the name stays on this Mac and is never sent.
  const distractMs = (at = Date.now()) => (S.distract || []).reduce((a, d) => a + Math.max(0, Math.min(d.endAt || at, at) - d.startAt), 0);
  const distractMin = (at = Date.now()) => (S ? (distractMs(at) * SPEED) / MIN : 0);
  const offMs = (at = Date.now()) => breakMs(at) + distractMs(at);
  // minutes in each distraction app, most first: "Discord 8 min, Spotify 3 min" (an older Mac app sends no name)
  const distractApps = (s, at = Date.now()) => { const m = new Map(); for (const d of (s && s.distract) || []) { const k = d.app || "Other"; m.set(k, (m.get(k) || 0) + Math.max(0, Math.min(d.endAt || at, at) - d.startAt)); }
    return [...m].map(([app, ms]) => [app, Math.round((ms * ((s && s.speed) || SPEED)) / MIN)]).filter(([, n]) => n > 0).sort((a, z) => z[1] - a[1]); };
  const appsText = (s, at) => { const l = distractApps(s, at); return l.length && !(l.length === 1 && l[0][0] === "Other") ? l.slice(0, 3).map(([a, n]) => `${esc(a)} ${n} min`).join(", ") + (l.length > 3 ? `, ${l.length - 3} more` : "") : ""; };
  // one session's own record (2026-12-08, Heramb: "we are not able to tell the user how he studied in that session").
  // Saved with the session (ht2-log), on this device only: when each break came, how long and how it ended, each
  // distraction stretch by the name picked, and what was answered to each suggestion. Minutes from the session's start,
  // to 0.1 so a test-speed stretch still draws. Nothing here is sent: the server keeps hearing minutes only (study_end).
  function logDetail(s, ck) {
    const sp = s.speed || 1, end = s.endAt || Date.now(), m = (ms) => Math.round(((ms * sp) / MIN) * 10) / 10;
    const brk = (s.breaks || []).map((b) => ({ at: m(b.startAt - s.startAt), len: m(Math.min(b.endAt || end, end) - b.startAt), from: b.from,
      ...(b.min ? { plan: b.min } : {}), ...(b.how ? { how: b.how } : {}), ...(b.over ? { over: b.over } : {}), ...(b.why ? { why: b.why } : {}) })).filter((b) => b.len > 0);
    const dis = (s.distract || []).map((d) => ({ at: m(d.startAt - s.startAt), len: m(Math.min(d.endAt || end, end) - d.startAt), ...(d.app ? { app: String(d.app).slice(0, 40) } : {}) })).filter((d) => d.len > 0);
    return { endAt: end, speed: sp, brk, dis, apps: distractApps(s, end), watch: distractOn(), cueLog: (s.cueLog || []).slice(0, 24),
      ...(s.pomo ? { pomo: [s.pomo.work, s.pomo.brk] } : {}), ...(ck && ck.needed ? { needed: ck.needed } : {}) };
  }
  const noteCue = (c, r, d, at = Date.now()) => { if (S && c) (S.cueLog = S.cueLog || []).push({ at: Math.round(sessMin(at) * 10) / 10, k: c.kind, r, ...(d ? { d } : {}) }); };
  const studyMin = (at = Date.now()) => Math.max(0, ((at - S.startAt - offMs(at)) * SPEED) / MIN);
  const awayMin = (at = Date.now()) => { if (!S) return 0; let ms = (S.away || []).reduce((a, w) => a + w.ms, 0); if (S.hidAt) ms += Math.max(0, at - S.hidAt); return (ms * SPEED) / MIN; };

  // ---------- start a session
  // unfinished work from a session in the last 24 hours, offered again at the next start
  const carried = () => { const c = store.get("ht2-carry", null); return c && c.plan && Date.now() - c.at < 24 * 60 * MIN ? c : null; };
  function newDraft() {
    const n = nightFor(todayKey()), last = store.get("ht2-last", {}), carry = carried();
    return { planned: last.planned || 60, timer: last.timer || "halftime", own: last.own || 40, plan: carry ? carry.plan : "", carried: !!carry, sleepMin: n ? n.sleepMin : lastTyped(), sleepSrc: n ? n.src : "typed", sleepKnown: !!n, sleepSkip: false, sleepEdit: !n, rating: null, prior: priorToday() || null };
  }

  // ---------- the break formula (break-v0, assets/break.js): inputs, the moment B reaches T, and re-planning
  const pushKind = (k) => (k === "consider" ? "suggest_break" : "suggest_" + k);
  // L12 (Ethan, days 2–4): the threshold moves for a reason; keep the last change and say it where the numbers are shown
  const T_WHY = { notnow: "you said Not now to a suggestion", early: "you took a break before Halftime suggested one", both: "you said Not now once and took a break early once",
    soon: "you said the breaks came too soon", late: "you said the breaks came too late" };
  function noteT(from, to, why) { if (from == null || to == null || Math.abs(to - from) < 0.005) return; store.set("ht2-T-why", { from, to, why, at: Date.now() }); }
  const tWhy = () => { const w = store.get("ht2-T-why", null); const d = w && dayName(w.at), when = d === "Today" || d === "Yesterday" ? d.toLowerCase() : `on ${d}`; return w && T_WHY[w.why] ? `Last change ${when}: ${w.from.toFixed(2)} → ${w.to.toFixed(2)}, because ${T_WHY[w.why]}.` : ""; };
  const myT = () => { const t = store.get("ht2-T", null); return typeof t === "number" ? t : BF.T0; };
  // the nights the formula may use this session: none if sleep was left out
  const bfNights = (skip) => (skip ? [] : nights());
  // break-v2 (assets/break.js, 2026-12-01, Raghavan's feedback) for new sessions; a session keeps the formula it started
  // with, so an old session still explains itself with v1 or v0
  const V1 = BF.v1 || null, V2 = BF.v2 || null;
  const isV2 = () => !!(V2 && S && S.bf && (S.bf.v === V2.version || S.bf.v === "break-v2")); // break-v2.1 since 2026-12-05
  const isV1 = () => !!(V1 && S && S.bf && S.bf.v === V1.version);
  const isTimed = () => isV1() || isV2(); // v1 and v2 share the active-minutes clock, hours awake and the day's load
  const fx = () => (isV2() ? V2 : isV1() ? V1 : BF);
  const NEW = V2 || V1; // the formula new sessions and Today use
  // active study minutes today (Halftime for Mac: idle stretches of 5+ minutes are breaks, so they don't count), plus
  // what you said you'd studied before Halftime (C4)
  const todayActiveMin = (at = Date.now()) => priorToday() + todaySessions().reduce((a, x) => a + (x.minutes || 0), 0) + (S && S.phase === "live" ? studyMin(at) : 0);
  function bfInputs(rating) {
    const nts = bfNights(S ? S.bf.skip : false), key = todayKey();
    if (!isTimed()) return BF.inputs({ nights: nts, key, rating });
    // v1/v2 count from the start of this stretch: t active minutes ago, with the minutes before it as "earlier today"
    const now = Date.now(), t = S.bfFrom != null ? sinceBreakMin(now) : 0;
    return fx().inputs({ nights: nts, key, rating, nowMs: now - t * MIN, todayActiveMin: Math.max(0, todayActiveMin(now) - t) });
  }
  // t: active minutes since the start or the last break (v1: what a short break left of it, S.bfT0, carries on)
  const sinceBreakMin = (at = Date.now()) => (S.bfT0 || 0) + studyMin(at) - (S.bfFrom != null ? S.bfFrom : 0);
  // the replay of a past session (assets/replay.js, 2026-12-11, Heramb): each time the formula's inputs change, a small
  // snapshot of them is kept with the session, so the replayed break meter reads exactly as the live one did. Only the
  // numbers the formula uses; saved in ht2-log on this device, never sent.
  // a snapshot that fails is only a replay without a meter: it must never stop a live session
  function snapBf(at = Date.now()) { try { snapBf2(at); } catch (err) { console.warn("replay snapshot", err); } }
  function snapBf2(at) {
    if (!S || !S.bf || !S.bf.inp || !isV2()) return;
    const i = S.bf.inp, x = { m: Math.round(sessMin(at) * 10) / 10, from: Math.round((S.bfFrom || 0) * 100) / 100, t0: Math.round((S.bfT0 || 0) * 100) / 100, T: S.bf.T,
      inp: { S: i.S, F: i.F, H: i.H, wakeMin: i.wakeMin, nowMs: i.nowMs, A0: i.A0 } };
    const l = (S.snaps = S.snaps || []), last = l[l.length - 1];
    if (last && JSON.stringify({ ...last, m: 0 }) === JSON.stringify({ ...x, m: 0 })) return;
    if (last && last.m === x.m) l.pop();
    if (l.length < 60) l.push(x);
  }
  // after any break, suggested, taken, or away from the Mac: v0 starts D again; v1 winds t back by the break's length
  // kind "away": time away from the Mac rests you less than a break you take (break-v2, 2026-12-05)
  // t0: the load before the break, when it was saved (an overrun re-runs this after the first wind-back; code review 2026-12-07)
  function afterBreakBf(startAt, endedAt, kind, t0) {
    if (!S || !S.bf) return;
    const len = ((endedAt - startAt) * SPEED) / MIN;
    S.bfT0 = isTimed() ? fx().afterBreak(t0 != null ? t0 : sinceBreakMin(startAt), len, kind) : 0;
    S.bfWound = S.bfT0 > 0.5 ? Math.round(len) : 0; // a short break left part of the load: See why says by how much
    S.bfFrom = studyMin(endedAt);
    if (isTimed()) S.bf.inp = bfInputs(S.bf.rating);
    snapBf(endedAt); replan();
  }
  // when the formula's break would have come, in study minutes, for the "keep going" card (null: nothing to show)
  // real active minutes since the last break ended (or the start). The formula's t can be higher after a short break,
  // which only winds part of the load back: the card says both, so "since your last break" is always true (Anika, day 4)
  const realSince = (at = Date.now()) => Math.max(0, studyMin(at) - (S.bfFrom || 0));
  // late at night, or very tired in the evening: the card offers stopping for tonight first (Anika, day 4, 12:46 am)
  // D2 (Ethan, day 3): a bedtime from their own wake times (the middle of the last 7 nights a tracker gave one), and the
  // sleep to aim for: their usual night, or 7 h when their usual is under that. Wellness words only, never a rule.
  function bedtime() {
    const ws = nights().filter((n) => n.wakeMin != null && n.date > L.addDays(todayKey(), -7)).map((n) => n.wakeMin);
    if (ws.length < 3) return null;
    const wake = Math.round(L.median(ws)), u = L.usual(nights(), todayKey()), need = Math.max(420, u.mid != null ? Math.round(u.mid) : 420);
    const now = Date.now(), d = new Date(now); d.setHours(0, 0, 0, 0);
    let wakeAt = d.getTime() + wake * 60000; if (wakeAt <= now) wakeAt += 24 * 60 * 60000; // after midnight, the wake time is still today
    return { wakeAt, bedAt: wakeAt - need * 60000, need };
  }
  // N4 (Ethan's re-test, 11:03 pm "bed by 10:10 pm"): once that bedtime has passed, say what's left instead
  const bedLine = (b) => {
    if (!b) return "";
    const left = Math.floor((b.wakeAt - Date.now()) / (15 * 60000)) * 15;
    if (Date.now() <= b.bedAt) return `You usually wake around ${clock(b.wakeAt)}. For ${hm(b.need)} of sleep, that's bed by ${clock(b.bedAt)}.`;
    return `You usually wake around ${clock(b.wakeAt)}. Stop now and there's about ${hm(Math.max(0, left))} until then.`;
  };
  // late enough that the planned end should be a "stop for tonight": past 11 pm, very tired in the evening, or after
  // 10:30 pm on a short-sleep day
  const lateNight = (at = Date.now()) => { const d = new Date(at), m = d.getHours() * 60 + d.getMinutes(); return lateStop(at) || (m >= 22 * 60 + 30 && !!(S && S.bf && S.bf.inp && S.bf.inp.S > 0)); };
  const lateStop = (at = Date.now()) => { const h = new Date(at).getHours(); return h >= 23 || h < 5 || (!!S && !!S.bf && S.bf.rating === 5 && h >= 19); };
  // the next "Consider a break?" for this session, counted from the study clock at the last break (or the start)
  function planCue() {
    const T = S.bf.T, fire = fx().fireMin(S.bf.inp, T), fl = fx().FLOOR || BF.FLOOR;
    if (S.endMin < 20 || !isFinite(fire)) return null;
    const dueStudy = S.bfFrom + Math.max(fl, fire - (S.bfT0 || 0)); // never before the stretch floor (15 min in v2, 10 in v0/v1)
    const at = S.startAt + offMs() + (dueStudy * MIN) / SPEED; // real time: the study clock runs only outside breaks and distraction apps
    const min = sessMin(at);
    if (S.endMin - min < 10) { // the break would come in the last 10 minutes: the planned end is the break
      // never before the stretch floor after the start or a break, and not in the last 2 minutes
      const floorMin = sessMin(S.startAt + offMs() + ((S.bfFrom + fl) * MIN) / SPEED), keepMin = Math.max(floorMin, S.endMin - 10);
      if (S.bf.keepShown || keepMin > S.endMin - 2) return null;
      return { kind: "keep", breakMin: 0, at: realAt(keepMin), min: keepMin, block: fire, snoozes: 0, B: null };
    }
    // break-v2: 10 / 15 / 20 minutes by composite fatigue severity (the card says which); earlier formulas always suggest 10
    const len = isV2() ? V2.breakLen(fire, S.bf.inp) : { min: BF.BREAK_MIN, by: "time" };
    return { kind: "consider", breakMin: len.min, lenBy: len.by, at, min, block: fire, snoozes: 0, fire: Math.round(fire), T };
  }
  // after a break, a new rating, or "Not now": the next cue replaces the one waiting (a card on screen stays)
  function replan(opts = {}) {
    if (!S || S.arm !== "halftime" || !S.bf) return;
    const c = S.cue;
    if (c && c.shownAt && !c.done) return;
    const next = opts.at ? { ...c, at: opts.at, min: sessMin(opts.at), shownAt: 0, done: false } : planCue();
    S.cue = next;
    // "Keep going." never interrupts (Anika's week, 2026-12-01: "it interrupts me to tell me to keep doing what I'm doing")
    Push.cancel(CUE_KINDS).then(() => { if (S && S.cue === next && next && next.kind !== "keep") Push.schedule([{ kind: "suggest_break", at: new Date(next.at).toISOString(), m: Math.round(next.min) }], false); });
    save();
  }
  async function begin() { if (starting) return; starting = true; try { await begin2(); } finally { starting = false; } }
  async function begin2() {
    if (Push.state === "ask") await Promise.race([Push.enable(), new Promise((res) => setTimeout(res, 15000))]);
    if (!draft) return;
    const forced = Qs.get("arm") === "halftime" || Qs.get("arm") === "pomodoro", tm = draft.timer || "halftime";
    const now = Date.now(), n = store.get("ht2-n", 0) + 1, arm = forced || tm === "pick" ? nextArm() : tm === "halftime" ? "halftime" : "pomodoro";
    const work = arm === "pomodoro" ? (forced || tm === "pick" || tm === "halftime" ? 25 : timerWork(tm, draft.own)) : null;
    // the night: a typed number is saved for today (Week and the link read it); a band's night is only read
    // ...but a tracker that hasn't synced yet doesn't get a made-up 7 h night: unless they changed the number, the
    // earlier nights speak for themselves (Anika, day 5: missing sleep read as a rested day)
    const waitingSync = cloudOn() && !draft.sleepKnown && !draft.sleepTouched;
    if (!draft.sleepSkip && !waitingSync && !bandSrc(draft.sleepSrc) && (draft.sleepEdit || !draft.sleepKnown)) saveTyped(todayKey(), draft.sleepMin);
    if (draft.prior != null) setPrior(draft.prior);
    const night = draft.sleepSkip ? null : nightFor(todayKey());
    const sleepH = night ? night.sleepMin / 60 : null, sleepSrc = !night ? "none" : bandSrc(night.src) ? "wearable" : "self";
    S = { id: crypto.randomUUID ? crypto.randomUUID() : now.toString(36) + Math.random().toString(36).slice(2), arm, n, startAt: now, planned: draft.planned, plan: draft.plan.trim().slice(0, 60),
      sleepH, sleepSrc, sleepDev: sleepSrc === "wearable" ? srcName(night.src) : "", endMin: draft.planned, speed: SPEED, breaks: [], away: [], distract: [], hidAt: 0, cues: 0, taken: 0, seenAt: now, phase: "live", eyeNext: 20 };
    if (arm === "halftime") {
      S.bf = { v: NEW ? NEW.version : BF.version, T: myT(), skip: draft.sleepSkip, rating: draft.rating, ratingStart: draft.rating, inp: null, dismissed: 0, notNow: { busy: 0, not_tired: 0, skip: 0 }, selfEarly: false, keepShown: false, fb: [] };
      S.bf.inp = bfInputs(draft.rating); S.bfFrom = 0; snapBf(now);
      S.cue = planCue();
    } else S.pomo = { cycle: -1, work, brk: brkFor(work) };
    S.timer = forced ? "qa" : tm;
    store.set("ht2-n", n); store.set("ht2-last", { planned: draft.planned, timer: tm, own: draft.own });
    draft = null; save(); rememberStudy(S.id);
    const jobs = [];
    if (S.cue && S.cue.kind !== "keep") jobs.push({ kind: pushKind(S.cue.kind), at: new Date(S.cue.at).toISOString(), m: Math.round(S.cue.min) });
    if (arm === "pomodoro") for (let c = 0; c * PC() + PW() <= Math.min(S.endMin + PC(), 360) && jobs.length < 23; c++)
      jobs.push({ kind: "pomo_break", at: new Date(realAt(c * PC() + PW())).toISOString(), m: c * PC() + PW() }, { kind: "pomo_work", at: new Date(realAt(c * PC() + PC())).toISOString(), m: c * PC() + PC() });
    sev("study_start", arm, { study: S.id, arm, n, timer: S.timer, chosen: !forced && tm !== "pick", ...(S.pomo ? { work: S.pomo.work, brk: S.pomo.brk } : {}), planned: S.planned, sleep_h: sleepSrc === "self" ? Math.round(sleepH * 4) / 4 : null, sleep_src: sleepSrc, ...(sleepSrc === "wearable" ? { sleep_watch: night.src } : {}),
      next_min: null, next_src: "none", fire_min: S.cue ? Math.round(S.cue.min) : null, kind: S.cue ? S.cue.kind : arm === "pomodoro" ? "pomo" : "none", rule: S.bf ? S.bf.v : RULE.version, mac: MAC, push: Push.state, standalone: standalone(), plan_len: S.plan.length, computer: COMPUTER, band: band() || "",
      ...(S.bf ? { bf_t: S.bf.T, bf_rating: S.bf.rating, bf_s: sleepSrc === "self" && S.bf.inp.S != null ? Math.round(S.bf.inp.S * 100) / 100 : null, bf_s_used: S.bf.inp.S != null, bf_h_used: S.bf.inp.H != null, bf_fire: Math.round(fx().fireMin(S.bf.inp, S.bf.T)) } : {}) });
    sflush();
    if (jobs.length) Push.schedule(jobs).then((r) => { if (S && r) { S.pushed = r.scheduled > 0; save(); } });
    cardOpen = false; go("live");
  }

  // ---------- the tick: once a second while a session runs, and at once when the app comes back
  function tick() {
    if (!S || S.phase === "checkin" || view === "stale" || view === "delete" || view === "consent") return;
    const now = Date.now();
    if ((now - S.seenAt) * SPEED > 45 * MIN && sessMin(now) > S.planned + 90) { S.staleAt = S.seenAt; save(); view = "stale"; clearInterval(tickT); tickT = null; return draw(); }
    S.seenAt = now;
    if (S.brk && now >= S.brk.endAt) endBreak("time");
    if (S.arm === "halftime" && S.cue && !S.cue.done && !S.brk && !awayOpen() && now >= S.cue.at && !S.cue.shownAt) showCue(now);
    if (S.arm === "pomodoro") pomoTick(now);
    if (view === "live" || view === "break") paintClock();
    eyeTick();
    nudgeTick(now);
    endTick(now);
    if (Math.floor(now / 1000) % 10 === 0) save();
    Mac.report();
  }
  // D1 (Ethan, Mac test): one quiet notice when the planned end arrives, so someone studying with Halftime hidden behind
  // another window still hears it. Once per planned end; Extend sets a new end, which gets its own notice.
  function endTick(now) {
    if (!S || S.phase !== "live" || S.brk || awayOpen() || S.endNoticed === S.endMin || sessMin(now) < S.endMin) return;
    S.endNoticed = S.endMin; save();
    const title = "Planned end", body = "You've reached the time you planned. Wrap up, or open Halftime to extend.";
    if (MAC) Mac.post("planned-end", { title, body }); else localNotice(title, body);
    sev("planned_end", "notice", { study: S.id, arm: S.arm, min: Math.round(S.endMin) });
  }
  // 20-20-20 (C8, opt-in): every 20 minutes of active study, a quiet "look far away" notice from the Mac app. It isn't a
  // break and doesn't touch the score; breaks, time away and distraction apps don't count toward the 20 minutes.
  function eyeTick() {
    if (!S || S.phase !== "live" || S.brk || awayOpen() || !prefs().eye) return;
    const m = studyMin();
    if (S.eyeNext == null || S.eyeNext < m - 20) S.eyeNext = Math.ceil((m + 1) / 20) * 20;
    if (m >= S.eyeNext) { S.eyeNext += 20; Mac.post("eye", { title: "Eye rest", body: "Look at something about 20 feet away for 20 seconds. Some people find it eases tired eyes." }); sev("eye_rest", "sent", { study: S.id, min: Math.round(m) }); }
  }
  // Distraction nudge (2026-12-06, opt-in, both arms): after NUDGE_MIN in a picked app or site, one quiet note per
  // stretch from the Mac app: "Back to it, or make this your break?" Making it a break counts the stretch as rest from
  // when it started (so B winds back and the next break comes later), instead of time lost. No score term (ADR-005).
  const NUDGE_MIN = 5;
  function nudgeTick(now) {
    if (!MAC || !S || S.phase !== "live" || S.brk || awayOpen() || !prefs().nudge) return;
    const d = (S.distract || []).find((x) => !x.endAt);
    if (!d || d.nudged) return;
    const m = ((now - d.startAt) * SPEED) / MIN;
    if (m < NUDGE_MIN) return;
    d.nudged = true; save();
    Mac.post("nudge", { title: `${d.app ? d.app.slice(0, 40) : "A distraction"} for ${Math.round(m)} min`, body: "Back to it, or make this your break? A break counts as rest, so your next one comes later." });
    sev("nudge", "sent", { study: S.id, arm: S.arm, min: Math.round(m) });
  }
  // "Make it my break" (from the nudge): the open stretch becomes a break that started when the stretch did
  function nudgeBreak() {
    if (!S || S.phase !== "live" || S.brk) return false;
    const now = Date.now(), d = (S.distract || []).find((x) => !x.endAt);
    if (!d) return false;
    const from = d.startAt, len = prefs().breakDefault || 10, sofar = ((now - from) * SPEED) / MIN;
    S.distract = S.distract.filter((x) => x !== d);
    startBreak(Math.max(len, Math.ceil(sofar) + 2), "nudge");
    S.brk.startAt = from; S.brk.endAt = from + (S.brk.min * MIN) / SPEED; S.breaks[S.breaks.length - 1].startAt = from;
    if (S.bf) replan();
    const endAt = S.brk.endAt; // the break-over reminder startBreak queued was for a break starting now: move it
    Promise.resolve(Push.cancel(["break_over"])).catch(() => {}).finally(() => { if (S && S.brk) Push.schedule([{ kind: "break_over", at: new Date(endAt).toISOString(), m: 0 }], false); });
    sev("nudge", "break", { study: S.id, arm: S.arm, min: Math.round(sofar) });
    // L8 (Ethan, day 2): once it's a break it's rest, not distraction, on Week too. The report first, so the app ends the
    // stretch and logs its minutes; then the same minutes come off that app's (or site's) count on this Mac.
    if (MAC && d.app) { Mac.report(); Mac.post("apps-reclass", { app: d.app, min: sofar, at: now }); }
    save(); draw(); return true;
  }
  function via(now, at) { if (pushOpen) { pushOpen = false; return "push"; } return (now - at) * SPEED < 20000 && document.visibilityState === "visible" ? "app" : "return"; }
  function showCue(now) {
    const c = S.cue; c.shownAt = now; c.via = via(now, c.at); S.cues++; notNowAsk = false;
    if (c.kind !== "keep" && S.endMin - sessMin(now) < c.breakMin + 1) { c.kind = "keep"; c.breakMin = 0; }
    if (c.kind === "consider" && !c.repeat) S.offers = (S.offers || 0) + 1; // one per suggestion: re-asks and wrap-up cards aren't new ones
    if (S.bf) { if (c.kind === "keep") S.bf.keepShown = true; c.B = Math.round(fx().score(sinceBreakMin(now), S.bf.inp) * 100) / 100; c.since = Math.round(sinceBreakMin(now) * 100) / 100; c.real = Math.round(realSince(now) * 100) / 100; c.stop = c.kind === "consider" && lateStop(now); } // unrounded, so See why's sums match the moment B reached T
    if (c.via === "app" || c.kind === "keep") Push.cancel(CUE_KINDS, c.kind !== "keep");
    sev("study_suggest", c.kind, { study: S.id, arm: S.arm, min: Math.round(sessMin(c.at)), late_s: Math.round(((now - c.at) * SPEED) / 1000), via: c.via, snoozes: c.snoozes, ...(S.bf ? { bf_b: c.B, bf_t: S.bf.T, since: c.since, repeat: c.repeat || 0 } : {}) });
    if (c.kind !== "keep") localNotice(cueHead(c), S.bf && c.kind === "consider" ? cueBody(c, now) : "Open Halftime to see why.");
    sflush(); save(); cardOpen = true; whyOpen = false; wrongOpen = false; if (view === "live" || view === "break") go("live", true);
  }
  function pomoTick(now) {
    const t = sessMin(now), cyc = Math.floor(t / PC()), inBreak = t % PC() >= PW(), c = S.cue;
    if (c && !c.done && (cyc > c.cycle || !inBreak) && !S.brk) respond("missed");
    const passed = cyc - 1;
    if (S.pomo.cycle < passed) { const k = Math.min(12, passed - S.pomo.cycle); S.missed = (S.missed || 0) + k; S.pomo.cycle = passed;
      sev("study_response", "missed", { study: S.id, arm: S.arm, kind: "pomo", min: Math.round(t), detail: "closed", n: k }); save(); }
    if (inBreak && S.pomo.cycle < cyc && !S.brk) {
      S.pomo.cycle = cyc; const at = realAt(cyc * PC() + PW());
      S.cue = { kind: "pomo", breakMin: PB(), at, min: cyc * PC() + PW(), cycle: cyc, shownAt: now, via: via(now, at) }; S.cues++;
      localNotice(`${PW()} minutes done`, `Take ${PB()}. Fixed-timer session.`);
      sev("study_suggest", "pomo", { study: S.id, arm: S.arm, min: cyc * PC() + PW(), late_s: Math.round(((now - at) * SPEED) / 1000), via: S.cue.via, cycle: cyc });
      sflush(); save(); cardOpen = true; whyOpen = false; wrongOpen = false; if (view === "live" || view === "break") go("live", true);
    }
  }
  function respond(kind, detail) {
    const c = S.cue; if (!c || c.done) return;
    notNowAsk = false;
    const now = Date.now();
    if (c.kind !== "pomo") Relay.send({ study: S.id, cancel: CUE_KINDS }); // answered here: the phone's copy isn't needed
    sev("study_response", kind, { study: S.id, arm: S.arm, kind: c.kind, min: Math.round(sessMin(now)), rt_s: Math.round((now - c.shownAt) / 1000), ...(detail ? { detail } : {}) });
    noteCue(c, kind, detail, now);
    // "Not now" then (break-v2) "Busy right now" / "Not tired yet" / skip. Only "Not tired yet" and a skipped answer
    // mean "too early" and move T up after the session; "Busy" asks again in 10 minutes and leaves T alone.
    const answer = c.kind === "consider" && kind === "keep" ? (detail === "busy" || detail === "not_tired" ? detail : "skip") : null;
    if (answer && S.bf.notNow) S.bf.notNow[answer]++;
    if (c.kind === "consider" && ((kind === "keep" && (!isV2() || V2.countsAsTooEarly(answer))) || (kind === "wrong" && detail === "no_need"))) S.bf.dismissed++; // too early for this student: T goes up after the session
    if (c.kind === "consider" && kind === "keep") { // "Not now": B stays at or above T, so it asks again in 15 minutes (10 if busy), if that still fits
      notNowAsk = false;
      const at = now + ((answer === "busy" && isV2() ? V2.BUSY_MIN : BF.NOT_NOW) * MIN) / SPEED;
      // it asks again once, 15 minutes later (Anika's week: four asks after "suggests a break once"); "Busy" may ask once more
      if ((c.repeat || 0) < (answer === "busy" ? 2 : 1) && S.endMin - sessMin(at) >= c.breakMin + 1) { c.repeat = (c.repeat || 0) + 1; c.shownAt = 0; replan({ at }); cardOpen = false; save(); sflush(); toast(`OK. Halftime will ask again at ${clock(at)}.`); return go("live"); }
      c.done = true; c.response = kind; cardOpen = false; save(); sflush(); toast(c.repeat ? "OK. Halftime won't ask again this session." : "OK, keep going. You're close to your planned end."); return go("live");
    }
    if (kind === "snooze") { c.snoozes++; c.at = now + (10 * MIN) / SPEED; c.shownAt = 0; Push.schedule([{ kind: pushKind(c.kind), at: new Date(c.at).toISOString(), m: Math.round(sessMin(c.at)) }]); toast(`Snoozed. Quiet until ${clock(c.at)}.`); }
    else { c.done = true; c.response = kind; }
    if (kind === "take") { S.taken++; startBreak(c.kind === "pomo" ? PB() : c.breakMin, // N8 (Ethan, re-test 2): the full break from the tap, not what's left of the clock's slot
       c.kind === "pomo" ? "pomo" : "suggest"); }
    if (kind === "keep" && c.kind !== "keep") toast(S.arm === "pomodoro" ? `Skipped. Next break in about ${PW()} minutes.` : "OK, keep going. It won't bring it up again this session.");
    if (kind === "wrong") toast("Thanks. That's noted, and this suggestion is closed.");
    cardOpen = false; wrongOpen = false; whyOpen = false; save(); sflush();
    if (kind !== "take") go("live");
  }
  // Pause (2026-12-05): the study clock stops until you resume. It isn't counted as a break you took, but like any time
  // away it rests you: a pause of 15 minutes or more resets the study clock, a shorter one winds it back.
  const isBreak = (b) => b.from !== "pause";
  function startPause() {
    const now = Date.now(); if (!S || S.phase !== "live" || S.brk) return;
    S.brk = { startAt: now, endAt: now + (12 * 60 * MIN) / SPEED, min: 0, from: "pause", plus: 1, asked: false, beforeRating: S.bf ? S.bf.rating : null };
    S.breaks.push({ startAt: now, endAt: null, from: "pause" });
    if (S.arm === "halftime") Push.cancel(CUE_KINDS);
    sev("study_pause", "start", { study: S.id, arm: S.arm, min: Math.round(sessMin(now)) });
    save(); breakAsk = false; extendAsk = false; cardOpen = false; go("break");
  }
  // Extend (2026-12-05): add time to the plan while studying; the break and the end are worked out again
  function extend(m) {
    if (!S || S.phase !== "live") return;
    S.endMin += m; S.planned += m; S.extended = (S.extended || 0) + m; extendAsk = false;
    if (S.bf) { S.bf.keepShown = false; const c = S.cue; if (c && c.kind === "keep" && !c.shownAt) S.cue = null; replan(); }
    if (S.pomo) Push.schedule([], false);
    sev("study_extend", String(m), { study: S.id, arm: S.arm, planned: S.planned });
    save(); toast(`Added ${m} minutes. Planned end: ${clock(realAt(S.endMin))}.`); draw();
  }
  function startBreak(min, from) {
    const now = Date.now(), c = S.cue;
    const cueOn = !!(c && !c.done && c.shownAt), asked = from === "suggest" || (from === "manual" && cueOn && c.kind === "consider");
    if (from === "manual" && S.bf && !cueOn && sinceBreakMin(now) >= 10 && fx().score(sinceBreakMin(now), S.bf.inp) < S.bf.T) S.bf.selfEarly = true; // wanted a break before B reached T: T goes down after the session
    if (from === "manual" && c && !c.done && c.shownAt) {
      sev("study_response", "take", { study: S.id, arm: S.arm, kind: c.kind, min: Math.round(sessMin(now)), rt_s: Math.round((now - c.shownAt) / 1000), detail: "manual" });
      c.done = true; c.response = "take"; S.taken++; noteCue(c, "take", "manual", now);
    } else if (from === "manual" && S.arm === "halftime" && c && !c.done) Push.cancel(CUE_KINDS);
    S.brk = { startAt: now, endAt: now + (min * MIN) / SPEED, min, from, plus: 0, asked: asked && !!S.bf, beforeRating: S.bf ? S.bf.rating : null }; S.breaks.push({ startAt: now, endAt: null, from, min });
    sev("study_break", from === "manual" ? "manual" : "start", { study: S.id, arm: S.arm, from, len: Math.round(min), min: Math.round(sessMin(now)) });
    if (from !== "pomo") Push.schedule([{ kind: "break_over", at: new Date(S.brk.endAt).toISOString(), m: 0 }], false);
    save(); breakAsk = false; cardOpen = false; go("break");
  }
  function endBreak(how) {
    if (!S.brk) return; const now = Date.now(), b = S.breaks[S.breaks.length - 1];
    if (b) { b.endAt = Math.min(now, how === "time" ? S.brk.endAt : now); b.how = how; }
    sev("study_break", "end", { study: S.id, arm: S.arm, how, len: Math.round((((b ? b.endAt : now) - S.brk.startAt) * SPEED) / MIN) });
    if (how !== "time" && S.brk.from !== "pause") Push.cancel(["break_over"]);
    if (S.brk.from === "pause") sev("study_pause", "end", { study: S.id, arm: S.arm, len: Math.round((((b ? b.endAt : now) - S.brk.startAt) * SPEED) / MIN) });
    const endedAt = b ? b.endAt : now, c = S.cue, brk = S.brk;
    S.brk = null;
    if (S.bf) { // D starts again (v0) or winds back (v1) after any break; a break Halftime suggested gets the two after-break taps
      if (b && isTimed()) b.t0 = sinceBreakMin(brk.startAt); // kept for an overrun, which winds back from the same load
      afterBreakBf(brk.startAt, endedAt);
      if (brk.asked) S.fb = { at: endedAt, cue: S.cues, before: brk.beforeRating, focus: null, rating: null, len: Math.round(((endedAt - brk.startAt) * SPEED) / MIN) };
    } else if (S.arm === "halftime" && c && !c.done && !c.shownAt && c.kind !== "keep") {
      const at = endedAt + ((c.block || c.min) * MIN) / SPEED;
      if (sessMin(at) > S.endMin - 10) { c.done = true; c.response = "not_needed"; }
      else { c.at = at; c.min = sessMin(at); Push.schedule([{ kind: "suggest_" + c.kind, at: new Date(at).toISOString(), m: Math.round(c.min) }], false); }
    }
    save();
    if (document.visibilityState === "visible") toast(brk.from === "pause" ? "Resumed." : how === "time" ? "Break's over. Back to it when you're ready." : "Welcome back.");
    if (view === "break") go("live");
  }
  // ---------- demo fast-forward (2026-12-10, Heramb: for the Dec 11 demo to the professors). A control at the bottom of
  // the session screen moves this session's clock by whole minutes, forwards or back. It works by moving everything the
  // session has recorded (its start, breaks, time away, distractions, the waiting suggestion) earlier by that much, so
  // every clock in the app already follows: the timer, the break meter, when the card comes, when a break ends, the
  // summary. There is no second clock to keep in step. Off unless turned on (setup → More options → Demo tools); the
  // sample (?demo=week) runs no sessions, so it has none. A moved session is a test: its events carry qa, so /admin, the
  // leaderboard and your threshold leave it out (as with ?speed=).
  const FF_MAX = 240; // one move at most 4 hours
  const ffOn = () => !DEMO && !!store.get("ht2-ff", false);
  function ffLimit() { // how far back the clock may go: not before the start, nor before anything that already happened
    if (!S) return 0;
    const now = Date.now(), at = [S.startAt, S.hidAt || 0, S.cue && S.cue.shownAt ? S.cue.shownAt : 0, S.fb ? S.fb.at : 0];
    for (const b of S.breaks || []) at.push(b.startAt, b.endAt || 0);
    for (const d of S.distract || []) at.push(d.startAt, d.endAt || 0);
    for (const w of S.away || []) at.push(w.at + w.ms);
    return Math.max(0, Math.floor(((now - Math.max(...at)) * SPEED) / MIN));
  }
  function fastForward(min) {
    if (!S || (S.phase !== "live") || !ffOn()) return;
    const asked = Math.round(+min || 0);
    min = Math.round(clampN(asked, -Math.min(FF_MAX, ffLimit()), FF_MAX));
    if (!min) return toast(asked < 0 ? "Can't go back past the start or the last thing that happened (a break, time away or a suggestion)." : "Nothing to move.");
    const d = -(min * MIN) / SPEED, sh = (o, k) => { if (o && o[k]) o[k] += d; };
    sh(S, "startAt"); sh(S, "hidAt"); sh(S.brk, "startAt"); sh(S.brk, "endAt"); sh(S.fb, "at");
    for (const b of S.breaks || []) { sh(b, "startAt"); sh(b, "endAt"); }
    for (const x of S.distract || []) { sh(x, "startAt"); sh(x, "endAt"); }
    for (const w of S.away || []) sh(w, "at");
    if (S.cue) { sh(S.cue, "at"); sh(S.cue, "shownAt"); }
    if (S.bf && S.bf.inp) sh(S.bf.inp, "nowMs");
    for (const x of S.snaps || []) sh(x.inp, "nowMs");
    S.ff = (S.ff || 0) + min;
    sev("study_ff", String(min), { study: S.id, arm: S.arm, min: Math.round(sessMin()), total: S.ff });
    // the notifications queued for the old times go; the waiting suggestion and a break's end are queued again
    Push.cancel(null).then(() => {
      if (!S) return;
      const jobs = [];
      if (S.cue && !S.cue.done && !S.cue.shownAt && S.cue.kind !== "keep" && S.cue.at > Date.now()) jobs.push({ kind: pushKind(S.cue.kind), at: new Date(S.cue.at).toISOString(), m: Math.round(S.cue.min) });
      if (S.brk && S.brk.from !== "pause" && S.brk.from !== "pomo" && S.brk.endAt > Date.now()) jobs.push({ kind: "break_over", at: new Date(S.brk.endAt).toISOString(), m: 0 });
      if (jobs.length) Push.schedule(jobs, false);
    });
    save(); toast(`${min > 0 ? "Moved ahead" : "Moved back"} ${dur(Math.abs(min))}. This session is marked as a test.`);
    tick(); if (S && (view === "live" || view === "break")) draw();
  }
  // the control: a slider with a tick a minute and a label every 15 (drag, then let go), 5-minute steps, and a box
  function ffHtml() {
    if (!ffOn() || !S || S.phase !== "live") return "";
    const back = Math.min(90, ffLimit());
    return `<section class="ff" aria-label="Demo: fast-forward this session" data-attn="v2-ff">
      <p class="ffh"><b>Demo · fast-forward</b><span>${S.ff ? `${S.ff > 0 ? "+" : "−"}${dur(Math.abs(S.ff))} so far · ` : ""}marked as a test</span></p>
      <div class="ffw"><input id="v-ff" type="range" min="${-back}" max="90" step="1" value="0" aria-label="Move the session clock, in minutes" aria-valuetext="0 min">
        <div class="ffs" aria-hidden="true"><span>${back ? `−${back}` : "0"}</span><span id="v-ff-n">drag to move</span><span>+90</span></div></div>
      <div class="row ffr">${btn("−5 min", "ff", "ghost sm", -5)}${btn("+5 min", "ff", "ghost sm", 5)}
        <label class="ffi"><span class="sr">Minutes to move</span><input id="v-ffn" class="input num" type="text" inputmode="numeric" placeholder="+21" maxlength="5" autocomplete="off"></label>${btn("Go", "ff-go", "ghost sm")}</div>
    </section>`;
  }
  // ---------- Halftime for Mac (mac/PLAN.md): away from the Mac, and the bridge
  // The app reads only how long since the last keyboard or trackpad input, and when the screen locks or the Mac sleeps.
  // Once someone has been away 5 minutes it says so (awayStart, back-dated to when they left); when they're back it
  // says when (awayEnd). That stretch is a break like any other: it comes off the study clock, and the formula treats it
  // as one (afterBreakBf). Shorter pauses still count as studying.
  const AWAY_MIN = 5;
  const awayOpen = () => !!(S && (S.breaks || []).some((b) => b.from === "away" && !b.endAt));
  const AWAY_WHY = { idle: "no keyboard or trackpad", lock: "the screen was locked", sleep: "the Mac was asleep" };
  function awayStart(from, why) {
    if (!S || S.phase !== "live" || S.brk || awayOpen()) return false;
    const now = Date.now(), lastEnd = (S.breaks || []).reduce((a, b) => Math.max(a, b.endAt || 0), S.startAt);
    from = Math.min(now, Math.max(+from || now, lastEnd));
    // L4: away from the moment a break ran out means the break ran over, not that studying stopped: it joins that break
    const prev = (S.breaks || []).filter((b) => b.endAt && isBreak(b) && b.from !== "away").pop();
    const overrun = !!(prev && prev.how === "time" && Math.abs(from - prev.endAt) * SPEED < 60000);
    S.breaks.push({ startAt: from, endAt: null, from: "away", why: AWAY_WHY[why] ? why : "idle", ...(overrun ? { overrun: true } : {}) });
    const c = S.cue; // a card that came up after they'd already left never really showed: it waits for them
    if (c && c.shownAt && !c.done && c.shownAt >= from) { c.shownAt = 0; c.via = null; S.cues = Math.max(0, S.cues - 1); if (c.kind === "consider" && !c.repeat) S.offers = Math.max(0, (S.offers || 0) - 1); cardOpen = false; }
    save(); if (view === "live") draw();
    return true;
  }
  function awayEnd(to) {
    const b = S && (S.breaks || []).find((x) => x.from === "away" && !x.endAt); if (!b) return false;
    const now = Date.now(); b.endAt = Math.min(now, Math.max(b.startAt, +to || now));
    const len = ((b.endAt - b.startAt) * SPEED) / MIN;
    if (b.overrun && len < 60) { // L4: the break they were on simply lasted longer
      const prev = (S.breaks || []).filter((x) => x !== b && x.endAt && isBreak(x) && x.from !== "away").pop();
      S.breaks.splice(S.breaks.indexOf(b), 1);
      if (prev) { prev.endAt = b.endAt; prev.over = Math.round(len); if (S.bf) afterBreakBf(prev.startAt, prev.endAt, undefined, prev.t0); if (S.fb) S.fb.at = b.endAt; }
      sev("study_break", "overrun", { study: S.id, arm: S.arm, len: Math.round(len) });
      save(); sflush();
      if (len >= 1) toast(`Welcome back. Your break ran ${dur(len)} over, so that counts as break, not study.`);
      if (view === "live") draw();
      return true;
    }
    if (len < AWAY_MIN) { S.breaks.splice(S.breaks.indexOf(b), 1); save(); if (view === "live") draw(); return true; } // back sooner: still studying
    if (len >= 60) { // an hour or more away (left running overnight, a lecture, dinner): ask instead of counting a long break
      S.staleAt = b.startAt; S.awayLong = Math.round(len); save(); sflush();
      if (tickT) { clearInterval(tickT); tickT = null; }
      view = "stale"; draw(); return true;
    }
    sev("study_break", "away", { study: S.id, arm: S.arm, why: b.why, len: Math.round(len), min: Math.round(sessMin(b.startAt)) });
    // L3 (Ethan, day 3): a break card that was up when they left is answered by the time away; close it, so they
    // aren't told to take a break on the way back, and the next one is worked out from zero
    const open = S.cue; if (open && open.shownAt && !open.done && open.kind !== "keep") { open.done = true; open.response = "away"; noteCue(open, "away", null, b.startAt); cardOpen = false; if (!S.bf) Promise.resolve(Push.cancel(CUE_KINDS)).catch(() => {}); }
    if (S.bf) afterBreakBf(b.startAt, b.endAt, "away");
    else if (S.arm === "halftime" && S.cue && !S.cue.done && !S.cue.shownAt && S.cue.kind !== "keep") { S.cue.at += b.endAt - b.startAt; S.cue.min = sessMin(S.cue.at); } // rule v0
    save(); sflush();
    toast(`Welcome back. You were away ${dur(len)} (${AWAY_WHY[b.why] || AWAY_WHY.idle}), so Halftime counted it as a break.`);
    if (view === "live") draw();
    return true;
  }
  // the words for a "Consider a break?" that's coming, so the app can show it on time even with the window hidden
  // `at`: when it shows. The minutes are real active minutes since the last break, worked out for that moment, so a
  // re-ask or a card after your own break never repeats old numbers (Anika's week, 2026-12-01)
  function cueBody(c, at = c.at) {
    const i = S.bf && S.bf.inp, t = Math.round(sinceBreakMin(at)), real = Math.round(realSince(at)), bits = [];
    if (i && i.S > 0 && i.sleep) bits.push(`about ${debtTxt(i.sleep)} ${lessTxt(i.sleep)}${debtOver(i.sleep)}`);
    if (i && isTimed()) { const a = fx().at(t, i); if (a.W > (i.S || 0)) bits.push(`${Math.floor(a.hoursAwake)} h awake`); if (a.L > 0) bits.push(`${hm(todayActiveMin(at))} studied today`); }
    if (S.bf && S.bf.rating === 5) bits.push("tiredness 5 of 5");
    if (c.drift) bits.push(driftBit(c));
    const head = `${real} active min since ${S.bfFrom ? "your last break" : "you started"}${t - real >= 2 ? ` (a short one, so it still counts ${t} min of load)` : ""}${bits.length ? ", " + bits.join(", ") : ""}.`;
    return lateStop(at) ? `${head} Stopping for tonight may help more than a break. Or take ${c.breakMin} minutes.` : `${head} ${c.breakMin} minutes, away from the screen if you can.`;
  }
  // a fixed timer's next break, so the Mac app can wake a hidden window on time (Anika's week: a 50/10 break never came)
  function nextPomo(now) {
    if (!S || !S.pomo || S.brk) return null;
    const t = sessMin(now), cyc = Math.floor(t / PC()), due = t % PC() < PW() ? cyc : cyc + 1;
    if (due * PC() + PW() > Math.min(S.endMin + PC(), 360)) return null;
    return { at: realAt(due * PC() + PW()), id: `${S.id}:p${due}`, title: `${PW()} minutes done`, body: `Take ${PB()}. Fixed ${PW()}/${PB()} timer.` };
  }
  // ---------- laptop minutes (team test, 2026-12-01; off unless the Mac app's LaptopMinutes setting is on: Laptop.swift,
  // chrome/PROTOCOL.md). The app sends only counts per kind (social, video, chat, other, browser, away), never an app or
  // site. Code works out every number here; neutral words, never "wasted". Stored as test data until the team decides.
  const LAP_KIND = { social: "social", video: "video", chat: "chat" };
  const lapLabel = (k) => ({ social: "Social", video: "Video", chat: "Chat" }[k] || "");
  const Lap = { on: false, chrome: false };
  // one event, in its own batch marked test (/api/collect stores a batch with test: true apart from real use)
  function lapEvent(event, value, extra) {
    if (DEMO || !joined() || !visitor()) return;
    try {
      const row = { visitor: visitor(), session: "laptop-" + (extra.study || "x"), seq: Math.floor(Date.now() / 1000) % 1e8, event, value, page: "/v2", client: "mac", t: new Date().toISOString(), extra };
      fetch("/api/collect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ test: true, events: [row] }), keepalive: true }).catch(() => {});
    } catch {}
  }
  // from the app: status (on / Chrome connected), each study minute (the last 10 minutes), and the session's totals
  function lapMessage(a) {
    if (!a || typeof a !== "object") return false;
    if (a.op === "status") { Lap.on = !!a.on; Lap.chrome = !!a.chrome; return true; }
    const num = (v) => (typeof v === "number" && isFinite(v) && v >= 0 && v < 1e5 ? v : 0);
    if (a.op === "minute") {
      if (!S || S.id !== a.id || S.phase !== "live") return false;
      S.lap = { drift: num(a.drift), of: num(a.of), top: LAP_KIND[a.top] || "", topMin: num(a.topMin), source: a.source === "chrome+apps" ? "chrome+apps" : "apps" };
      lapDrift(); return true;
    }
    if (a.op === "end") {
      const m = a.min || {}, min = {}; for (const k of ["social", "video", "chat", "other", "browser", "away", "paused"]) min[k] = Math.round(num(m[k]));
      const sw = a.switches && typeof a.switches === "object" ? { social: Math.round(num(a.switches.social)), video: Math.round(num(a.switches.video)), chat: Math.round(num(a.switches.chat)) } : null;
      const rec = { min, source: a.source === "chrome+apps" ? "chrome+apps" : "apps", top: LAP_KIND[a.top] || "", after: Math.round(num(a.after)), ...(sw ? { switches: sw } : {}) };
      // the session may still be on its check-in, already saved, or on the Done screen
      if (S && S.id === a.id) S.laptop = rec;
      const log = logList(), e = log.find((x) => x.id === a.id); if (e) { e.laptop = rec; store.set("ht2-log", log); }
      if (checkin && checkin.done && checkin.done.id === a.id) checkin.done.laptop = rec;
      lapEvent("study_laptop", rec.source, { study: a.id, social_min: min.social, video_min: min.video, chat_min: min.chat, other_min: min.other, browser_min: min.browser, away_min: min.away, paused_min: min.paused, top: rec.top, after: rec.after,
        ...(sw ? { social_n: sw.social, video_n: sw.video, chat_n: sw.chat } : {}) });
      save(); if (booted) draw(); return true;
    }
    return false;
  }
  // the drift rule (chrome/PROTOCOL.md 5): 4 or more of the last 10 study minutes on social, video or chat apps and
  // sites can bring the break card early, once a session, when the formula is already most of the way there. B's
  // weights don't change: this only moves when the card shows, and says why.
  function lapDrift() {
    const l = S.lap, c = S.cue; if (!l || l.of < 10 || l.drift < 4 || !S.bf || S.arm !== "halftime" || S.driftUsed) return;
    if (!c || c.done || c.shownAt || c.kind !== "consider" || S.brk || awayOpen()) return;
    const now = Date.now(), B = fx().score(sinceBreakMin(now), S.bf.inp);
    if (realSince(now) < 20 || B < 0.75 * S.bf.T) return;
    S.driftUsed = true; c.drift = { min: Math.round(l.drift), top: l.top, topMin: Math.round(l.topMin) }; c.at = now;
    lapEvent("study_drift", l.top || "mixed", { study: S.id, drift_min: Math.round(l.drift), top: l.top, b: Math.round(B * 100) / 100, t: S.bf.T, source: l.source });
    save(); tick();
  }
  const driftBit = (c) => (c && c.drift ? `${c.drift.min} of the last 10 min were on ${c.drift.top ? lapLabel(c.drift.top).toLowerCase() + " apps or sites" : "social, video or chat"}` : "");
  // the end-of-session line: "About 6 min on Video, mostly after minute 40."
  function lapLine(s) {
    const l = s && s.laptop; if (!l) return "";
    const d = l.min.social + l.min.video + l.min.chat;
    if (d < 1) return `No time on social, video or chat apps${l.source === "chrome+apps" ? " or sites" : ""} during this session.`;
    const top = l.top || ["social", "video", "chat"].sort((a, z) => l.min[z] - l.min[a])[0], tm = l.min[top];
    return `About ${tm} min on ${lapLabel(top)}${d - tm >= 1 ? ` (${d} min on social, video and chat in all)` : ""}${l.after >= 10 ? `, mostly after minute ${l.after}` : ""}.${l.source === "apps" ? " Chrome tabs weren't split: Halftime for Chrome isn't set up." : ""}`;
  }
  // Week: does drift go up after short nights? Only with 5 or more sessions on each side; otherwise it says so.
  function lapWeek() {
    const rows = logList().filter((x) => x.laptop && !x.qa);
    if (!rows.length) return "";
    const share = (x) => { const m = x.laptop.min, all = m.social + m.video + m.chat + m.other + m.browser; return all > 0 ? (m.social + m.video + m.chat) / all : null; };
    const short = [], usual = [];
    for (const x of rows) { const n = nightFor(L.dayOf(x.startAt)), sh = share(x); if (!n || sh == null) continue; (n.sleepMin < 360 ? short : usual).push(sh); }
    if (short.length < 5 || usual.length < 5) return `Laptop drift and sleep: not enough data yet (${plural(short.length, "session")} after nights under 6 h, ${usual.length} after longer ones; it needs 5 of each).`;
    const mean = (a) => a.reduce((p, v) => p + v, 0) / a.length, ms = mean(short), mu = mean(usual);
    if (mu <= 0) return `After nights under 6 h, ${Math.round(ms * 100)}% of study time went to social, video and chat; after longer nights, none (${short.length} and ${usual.length} sessions, could be chance).`;
    return `After nights under 6 h, drift to social, video and chat was about ${(ms / mu).toFixed(1)}× what it was after longer nights (${short.length} and ${usual.length} sessions, could be chance).`;
  }
  const Mac = {
    last: "", perm: "", // the Mac's notification setting for Halftime: on | off | not_asked | quiet (from the app)
    post(type, body = {}) { if (!MAC) return; try { window.webkit.messageHandlers.halftime.postMessage({ type, ...body }); } catch {} },
    // what the menu bar and the notifications need, sent on change (and once a study minute while a session runs)
    report() {
      if (!MAC || !booted) return;
      const now = Date.now(), live = S && S.phase === "live";
      // a "Keep going." card is no news: the app stays "live", so it never sends a notification for it
      const state = !live ? "none" : view === "stale" ? "stale" : S.brk ? "break" : awayOpen() ? "away" : S.cue && S.cue.shownAt && !S.cue.done && (S.cue.kind !== "keep" || lateNight(S.cue.shownAt)) ? "card" : "live"; // D2: a late "stop for tonight" is news
      const c = live && S.bf && S.cue && !S.cue.done && !S.cue.shownAt && S.cue.kind === "consider" ? S.cue : null;
      const pc = live && !c && S.arm === "pomodoro" ? nextPomo(now) : null; // fixed timers get their wake-up too
      const B = live && S.bf ? Math.round(fx().score(sinceBreakMin(now), S.bf.inp) * 10000) / 10000 : null;
      const msg = {
        state, view, signedIn: !!ME.signedIn, at: now, speed: SPEED, id: live ? S.id : "",
        startAt: live ? S.startAt : 0, studyMin: live ? Math.round(studyMin(now) * 100) / 100 : 0, plan: live ? S.plan : "", arm: live ? S.arm : "",
        breaks: live ? S.breaks.filter((b) => b.endAt).length : 0, B, T: live && S.bf ? S.bf.T : null, formula: live && S.bf ? S.bf.v : "",
        cueAt: c ? c.at : pc ? pc.at : 0,
        cue: c ? { id: `${S.id}:${Math.round(c.at / 1000)}`, title: cueHead(c), body: cueBody(c) } : pc ? { id: pc.id, title: pc.title, body: pc.body } : null,
        // body: the words as of the moment the card came up (the app prefers these to the ones sent ahead)
        card: state === "card" ? { title: cueHead(S.cue), kind: S.cue.kind, breakMin: S.cue.breakMin || 0,
          body: S.cue.kind === "consider" && S.bf ? cueBody(S.cue, S.cue.shownAt || now) : S.cue.kind === "pomo" ? `Take ${PB()}. Fixed ${PW()}/${PB()} timer.` : S.cue.kind === "keep" ? (bedLine(bedtime()) || "Stopping for tonight is often the better call.") : "" } : null,
        breakEndAt: live && S.brk && S.brk.from !== "pause" ? S.brk.endAt : 0, paused: !!(live && S.brk && S.brk.from === "pause"), todayMin: Math.round(todayActiveMin(now)),
        front: !!prefs().front, distracting: !!(live && (S.distract || []).some((d) => !d.endAt)),
      };
      const key = JSON.stringify({ ...msg, at: 0, studyMin: Math.floor(msg.studyMin), B: null, todayMin: 0 });
      if (key === this.last) return;
      this.last = key; this.post("session", msg);
    },
    // commands from the app's menus, menu bar and notifications
    run(cmd, a) {
      if (!booted || dead) return false;
      const card = () => S && S.cue && S.cue.shownAt && !S.cue.done;
      switch (cmd) {
        case "awayStart": return awayStart(a && a.from, a && a.why);
        case "awayEnd": return awayEnd(a && a.to);
        case "tick": if (S) tick(); return true;
        // the app's own notifications: sent (with the Mac's setting), skipped and why, or clicked (2026-12-01)
        case "laptop": return lapMessage(a);
        case "notified": if (a && a.perm && a.perm !== Mac.perm) { Mac.perm = a.perm; if (booted) setTimeout(draw, 0); } // older app builds report the setting only here
          sev("mac_notify", a && a.sent === false ? (a.why === "error" ? "failed" : "skipped") : "sent", { ...(S ? { study: S.id, arm: S.arm } : {}), kind: (a && a.kind) || "", why: (a && a.why) || "", perm: (a && a.perm) || "" }); return true;
        case "notifPerm": { const was = Mac.perm; Mac.perm = (a && a.perm) || ""; if (a && a.asked) { sev("mac_notify", "permission", { perm: Mac.perm, ...(S ? { study: S.id, arm: S.arm } : {}) }); sflush(); }
          if (view === "notif" && notifOk()) { notifWait = false; startFlow(); return true; } // allowed: on to the session
          if (view === "notif") { notifWait = false; draw(); return true; }
          if (booted && was !== Mac.perm) draw(); return true; }
        // a signal while a session runs (the Mac app sends it each minute), so /admin counts studying people as active
        case "hb": if (S && S.phase === "live") { sev("study_alive", S.brk ? (S.brk.from === "pause" ? "paused" : "break") : awayOpen() ? "away" : "studying", { study: S.id, arm: S.arm }); sflush(); } return true;
        case "notifyClick": sev("mac_notify", "clicked", { ...(S ? { study: S.id, arm: S.arm } : {}), kind: (a && a.kind) || "", action: (a && a.action) || "" }); sflush(); return true;
        case "start": if (!ME.signedIn) return false; if (S) { go(home()); return true; } if (sheet) closeSheet(); startFlow(); return true;
        case "take": if (!S || S.phase !== "live") return false; if (card()) respond("take"); else if (!S.brk) startBreak(a === 15 ? 15 : S.cue && S.cue.breakMin ? S.cue.breakMin : 10, "manual"); return true;
        case "keep": if (!card()) return false; respond("keep"); return true;
        case "nudgeBreak": return nudgeBreak();
        case "appsWeek": appsWeek = { total: Math.max(0, Math.round(+(a && a.total) || 0)), items: Array.isArray(a && a.items) ? a.items.slice(0, 8).map((x) => [String(x.name || "").slice(0, 60), Math.round(+x.min || 0)]).filter(([n, m]) => n && m > 0) : [] }; if (view === "week") draw(); return true;
        case "nudgeBack": if (S) sev("nudge", "back", { study: S.id, arm: S.arm }); return true;
        case "break": if (!S || S.phase !== "live" || S.brk) return false; startBreak(a === 15 ? 15 : 5, "manual"); return true;
        case "plus5": if (!S || !S.brk || S.brk.plus) return false; S.brk.plus = 5; S.brk.endAt += (5 * MIN) / SPEED; sev("study_break", "plus5", { study: S.id, arm: S.arm, via: "mac" }); save(); toast(`Added 5 minutes. Back by ${clock(S.brk.endAt)}.`); draw(); return true;
        case "breakEnd": if (!S || !S.brk) return false; endBreak("user"); return true;
        case "end": if (!S || S.phase !== "live") return false; if (S.brk) endBreak("user"); if (S.fb) finishFeedback(true); cardOpen = false; endAsk = true; breakAsk = false; go("live"); return true;
        case "why": if (!card()) return false; cardOpen = true; whyOpen = true; go("live"); return true;
        case "go": if (S && S.phase === "live") { go(home()); return true; } if (TABS.includes(a)) { if (tabView()) go(a); return true; } return false;
        case "settings": openSettings(); return true;
        case "update": UPD.state = String((a && a.state) || ""); UPD.latest = String((a && a.latest) || ""); UPD.note = String((a && a.note) || ""); clearTimeout(UPD.timer);
          if (a && a.auto && UPD.state === "available") { UPD.ask = true; askUpdate(false); }
          if (sheet === "update" || sheet === "about") paintSheet(); if (view === "settings") draw(); return true;
        case "checkUpdates": if (!dead && booted) { openSheet("about"); if (UPD.state !== "checking" && UPD.state !== "installing" && UPD.state !== "restarting") { UPD.state = "checking"; paintSheet(); Mac.post("update-check");
          clearTimeout(UPD.timer); UPD.timer = setTimeout(() => { if (UPD.state === "checking") { UPD.state = "old"; if (sheet === "about") paintSheet(); } }, 15000); } } return true;
        case "updatePrompt": if (UPD.state === "available") askUpdate(true); else { openSettings("mac"); } return true;
        case "reads": openSettings("privacy"); return true;
        // distraction apps (C7): a picked app came to the front (with the name the person picked), or left it
        case "distractStart": if (!S || S.phase !== "live" || S.brk || awayOpen()) return false; if (!(S.distract || []).some((d) => !d.endAt)) { (S.distract = S.distract || []).push({ startAt: Math.min(Date.now(), +(a && a.from) || Date.now()), endAt: null, ...(a && typeof a.app === "string" && a.app ? { app: a.app.slice(0, 60) } : {}) }); save(); draw(); } return true;
        case "distractEnd": { const d = S && (S.distract || []).find((x) => !x.endAt); if (!d) return false; d.endAt = Math.max(d.startAt, Math.min(Date.now(), +(a && a.to) || Date.now())); if (S.bf) replan(); save(); draw(); return true; }
        case "apps": {
          if (a && typeof a.error === "string") { siteErr = a.error.slice(0, 120); if (view === "apps" || view === "settings") draw(); return true; }
          const pick = (l) => (Array.isArray(l) ? l.slice(0, 60).map((x) => ({ id: String(x.id || ""), name: String(x.name || ""), picked: !!x.picked, todayMin: Math.round(+x.todayMin || 0) })) : []);
          apps = pick(a && a.apps);
          sites = a && Array.isArray(a.sites) ? pick(a.sites) : null; // an older Mac app has no websites
          browsers = a && Array.isArray(a.browsers) ? a.browsers.slice(0, 8).map((b) => ({ name: String(b.name || "").slice(0, 20), access: String(b.access || "") })) : [];
          siteErr = "";
          store.set("ht2-apps-n", pickedN());
          if (view === "apps" || view === "settings") draw(); return true;
        }
        default: return false;
      }
    },
    listen() {
      if (!MAC) return;
      Look.init();
      this.post("prefs", prefs());
      if (window.halftimeMac && typeof window.halftimeMac.on === "function") window.halftimeMac.on((c, a) => Mac.run(c, a));
      else window.__halftimeMacRun = (c, a) => Mac.run(c, a); // ?mac=1 on the test server
      // the title strip moves the window (a press that isn't on Today · Week); a double-click zooms, as in any Mac app
      const strip = document.getElementById("tabs");
      if (strip) strip.addEventListener("mousedown", (e) => { if (e.button === 0 && !e.target.closest("button")) Mac.post(e.detail === 2 ? "zoom" : "drag"); });
    },
  };
  // ---------- light or dark (2026-12-08, Heramb: "Lamp off", design/mockups/mac-dark-mode/). The app owns the look:
  // Match Mac (until the button is first pressed), Light or Dark, saved on this Mac. Its bridge keeps data-theme in
  // step with the window before the first paint; the button only asks the app to switch. Older apps don't offer it
  // (no halftimeMac.appearance), so they get no button and stay light. ?mac=1&theme=dark fakes it on the test server.
  const Look = {
    app: () => { try { return !!(window.halftimeMac && window.halftimeMac.appearance === true); } catch { return false; } },
    dark: () => document.documentElement.dataset.theme === "dark",
    paint() {
      const b = document.getElementById("look"); if (!b) return;
      const d = this.dark(); b.setAttribute("aria-pressed", String(d)); b.title = d ? "Switch to light" : "Switch to dark";
    },
    init() {
      const fake = !window.halftimeMac, h = document.documentElement;
      if (!this.app() && !fake) return;
      if (fake) h.dataset.theme = Qs.get("theme") === "dark" ? "dark" : "light";
      h.classList.add("can-look");
      this.paint();
      try { new MutationObserver(() => this.paint()).observe(h, { attributes: true, attributeFilter: ["data-theme"] }); } catch {}
    },
    flip() {
      const to = this.dark() ? "light" : "dark";
      if (this.app()) Mac.post("appearance", { to }); else document.documentElement.dataset.theme = to;
    },
  };
  function closeAway(at) { if (S && S.hidAt) { const ms = Math.max(0, at - S.hidAt); if (ms * SPEED >= 5000) S.away.push({ at: S.hidAt, ms }); S.hidAt = 0; } }
  function endSession(how, at) {
    const now = at || Date.now();
    closeAway(now);
    { const b = (S.breaks || []).find((x) => x.from === "away" && !x.endAt); if (b) b.endAt = Math.max(b.startAt, now); }
    if (S.brk) { const b = S.breaks[S.breaks.length - 1]; if (b && !b.endAt) b.endAt = now; S.brk = null; }
    if (S.cue && !S.cue.done && S.cue.shownAt) { S.cue.done = true; S.cue.response = "ended"; }
    S.endAt = now; S.phase = "checkin"; { const t = document.getElementById("toast"); if (t) t.classList.remove("on"); }
    const minutes = Math.round(studyMin(now)), bmin = Math.round((breakMs(now) * SPEED) / MIN);
    { const d = (S.distract || []).find((x) => !x.endAt); if (d) d.endAt = now; }
    S.minutes = minutes; S.breakMin = bmin; S.awayN = S.away.length; S.awayMin = Math.round(awayMin(now)); S.distractMin = S.distract ? Math.round(distractMin(now)) : null;
    Push.cancel(null); setWake(false);
    if (how === "discard") {
      sev("study_end", S.arm, { study: S.id, arm: S.arm, minutes, break_min: bmin, planned: S.planned, ended: "discard" }); sflush();
      store.set("ht2-n", Math.max(0, store.get("ht2-n", 1) - 1));
      Mac.post("laptop", { op: "discard", id: S.id }); // its laptop minutes are forgotten too
      S = null; save(); endAsk = false; toast("Session discarded."); return go("today");
    }
    if (S.bf) { // the threshold learns between sessions, never during one (test-speed sessions leave it alone)
      if (S.fb) { S.bf.fb.push({ ...S.fb, skipped: true }); S.fb = null; }
      S.bf.Tafter = BF.adapt(S.bf.T, { dismissed: S.bf.dismissed > 0, selfEarly: S.bf.selfEarly });
      if (SPEED === 1 && !DEMO && !S.ff) { S.bf.whyBefore = store.get("ht2-T-why", null); store.set("ht2-T", S.bf.Tafter); noteT(S.bf.T, S.bf.Tafter, S.bf.dismissed > 0 && S.bf.selfEarly ? "both" : S.bf.dismissed > 0 ? "notnow" : "early"); }
    }
    sev("study_end", S.arm, { study: S.id, arm: S.arm, minutes, break_min: bmin, planned: S.planned, breaks: S.breaks.length, suggested: S.cues, taken: S.taken, ended: how, away_n: S.awayN, away_min: S.awayMin,
      ...(S.distractMin != null && distractOn() ? { distract_min: S.distractMin } : {}),
      ...(S.bf ? { rule: S.bf.v, bf_t: S.bf.T, bf_t_after: S.bf.Tafter, bf_not_now: S.bf.dismissed, bf_self_early: S.bf.selfEarly, ...(S.bf.notNow ? { bf_busy: S.bf.notNow.busy, bf_not_tired: S.bf.notNow.not_tired, bf_skip: S.bf.notNow.skip } : {}) } : {}) });
    sflush(); endAsk = false;
    checkin = { step: task().run ? "task" : "place", task: null, place: null, timing: null, pull: null }; S.ck = checkin; save(); go("checkin");
  }
  // a new tiredness rating (1–5) moves F, so the next break moves too (a card already on screen stays)
  function setRating(r, where) {
    if (!S || !S.bf) return;
    S.bf.rating = r; S.bf.inp = bfInputs(r); snapBf(); replan();
    sev("study_rating", String(r), { study: S.id, arm: S.arm, where, min: Math.round(studyMin()), bf_fire: Math.round(S.bfFrom + fx().fireMin(S.bf.inp, S.bf.T) - (S.bfT0 || 0)) });
    save();
  }
  // the feedback loop: after a suggested break. Its answers never enter B (only the new tiredness rating does, as F)
  function finishFeedback(skipped) {
    const f = S.fb; if (!f) return;
    S.bf.fb.push({ ...f, skipped: !!skipped });
    sev("study_feedback", skipped ? "skip" : f.focus || "none", { study: S.id, arm: S.arm, cue: f.cue, focus: f.focus, before: f.before, after: f.rating, len: f.len });
    S.fb = null;
    if (!skipped && f.rating != null) setRating(f.rating, "after_break"); else save();
    sflush(); if (!skipped) toast(joined() ? "Thanks. That helps the team check the formula." : `Saved on ${here}.`);
    draw();
  }
  const task = () => TASKS[store.get("ht-task", "placeholder")] || TASKS.placeholder;
  function finishCheckin() {
    const timing = checkin.timing == null ? null : Math.round(clampN(checkin.timing, -1, 1) * 100) / 100;
    // the timing answer is the clearest signal for the threshold: when given, it replaces the indirect guess (break.js)
    if (S.bf && timing != null && S.arm === "halftime") { S.bf.Tafter = BF.adaptTiming(S.bf.T, timing); S.bf.byTiming = true; if (SPEED === 1 && !DEMO && !S.ff) {
      store.set("ht2-T", S.bf.Tafter);
      // the timing answer replaces the guess made at the end: if it leaves the threshold where it was, the reason
      // recorded then no longer holds, so the one from before this session comes back (code review, 2026-12-07)
      if (Math.abs(S.bf.Tafter - S.bf.T) >= 0.005) noteT(S.bf.T, S.bf.Tafter, timing < 0 ? "soon" : "late");
      else if (S.bf.whyBefore) store.set("ht2-T-why", S.bf.whyBefore); else if (S.bf.whyBefore === null) store.del("ht2-T-why");
    } }
    sev("study_checkin", S.arm, { study: S.id, arm: S.arm, task: checkin.task || { id: task().id, score: null }, place: checkin.place, timing, ...(checkin.needed ? { needed: checkin.needed } : {}), pull: checkin.pull, ...(S.bf ? { bf_t_after: S.bf.Tafter, by_timing: !!S.bf.byTiming } : {}) });
    sflush();
    // stopped well short of the plan: the next session opens with the same work filled in (it stays on this device, never sent)
    // N2: the check-in doesn't ask "finished?", so the carry-over says only that the session ended short of its plan
    if (SPEED === 1 && !S.ff) { if (S.plan && S.minutes < S.planned * 0.9) store.set("ht2-carry", { plan: S.plan, at: Date.now(), short: true }); else store.del("ht2-carry"); }
    const log = logList();
    // the longest stretch of study between breaks (Anika: "longest stretch" showed the whole session)
    const stretch = (() => { let from = S.startAt, best = 0; for (const b of [...(S.breaks || [])].sort((a, z) => a.startAt - z.startAt)) { best = Math.max(best, b.startAt - from); from = Math.max(from, b.endAt || b.startAt); } return Math.round((Math.max(best, (S.endAt || Date.now()) - from) * SPEED) / MIN); })();
    log.unshift({ id: S.id, n: S.n, arm: S.arm, startAt: S.startAt, minutes: S.minutes, stretch, planned: S.planned, extended: S.extended || 0, plan: S.plan, breaks: S.breaks.filter(isBreak).length, pauses: S.breaks.filter((b) => !isBreak(b)).length, awayN: S.awayN, awayMin: S.awayMin, distractMin: S.distractMin,
      cue: S.cue ? { kind: S.cue.kind, response: S.cue.response || (S.cue.shownAt ? "seen" : "none") } : null, cues: S.cues, offers: S.offers || 0, taken: S.taken, place: checkin.place, timing, pull: checkin.pull, qa: SPEED !== 1 || !!S.ff, ...(S.ff ? { ff: S.ff } : {}),
      ...(S.bf ? { bf: { v: S.bf.v, T: S.bf.T, Tafter: S.bf.Tafter, notNow: S.bf.dismissed, answers: S.bf.notNow, selfEarly: S.bf.selfEarly, byTiming: !!S.bf.byTiming, rating: S.bf.rating, ratingStart: S.bf.ratingStart, fb: S.bf.fb } } : {}), ...(S.laptop ? { laptop: S.laptop } : {}), ...(S.snaps ? { snaps: S.snaps } : {}), ...logDetail(S, checkin) });
    store.set("ht2-log", log.slice(0, 120));
    const done = S; S = null; save(); checkin.done = done;
    insight = { inputs: insightInputs(done, checkin.place), text: null, by: "code", busy: false };
    insight.text = window.HalftimeInsight ? HalftimeInsight.template(insight.inputs) : null;
    if (prefs().ai && ME.signedIn && !DEMO) askInsight(insight);
    go("done");
  }

  // ---------- drawing helpers
  const btn = (label, s, cls = "", v) => `<button type="button" class="btn ${cls}" data-s="${s}"${v != null ? ` data-v="${esc(v)}"` : ""}>${label}</button>`;
  const chip = (label, s, on, v) => `<button type="button" class="chip" data-s="${s}" data-v="${esc(v)}" aria-pressed="${on}">${label}</button>`;
  const num = (k, label) => `<span class="n" aria-label="Source ${k}: ${esc(label)}">${k}</span>`;
  const RATE_WORDS = ["", "not at all", "a little", "moderately", "very", "extremely"];
  const rateRow = (s, on) => `<div class="row rate" role="group" aria-label="How tired, 1 to 5">${[1, 2, 3, 4, 5].map((r) => `<button type="button" class="chip" data-s="${s}" data-v="${r}" aria-pressed="${on === r}" aria-label="${r}, ${RATE_WORDS[r]}">${r}</button>`).join("")}</div>`;
  const topbar = (title) => `<header class="top"><button type="button" class="brand" data-s="about" aria-haspopup="dialog" aria-label="Halftime: about, check for updates"><span class="dot" aria-hidden="true"></span>Halftime<span class="chev" aria-hidden="true">⌄</span></button><button type="button" class="link" data-s="privacy">Settings</button></header>${title ? `<p class="date">${esc(title)}</p>` : ""}`;

  // ---------- Today: layout A (2026-12-01; picked by Heramb after a five-persona review of five layouts,
  // 25-journal/2026-12-01-icp-home-layouts). The one question: "When should I take my break today, and why?"
  //   1. one big number ("about 25 min of study"), why in at most four bullets that keep their numbers, and how the
  //      number is worked out, so it doesn't look more precise than it is
  //   2. Start studying, and on a tired evening "Stop for tonight" just as big
  //   3. two small boxes: last night's sleep (or how to add it, with no watch) and what you've studied today
  // HRV appears only as a reason, explained in a few words; resting heart rate isn't on Home.
  const roundQ = (min) => Math.max(15, Math.round(min / 15) * 15); // "about 2 h 15 min", not "2 h 18 min"
  // the sleep shortfall, said the same way everywhere (Today, the card, its notification, See why): to the nearest 5 min,
  // a night, over the last nights (Anika: 15 on Today, 10 on the card, the same day)
  const debtTxt = (sl) => hm(Math.max(5, Math.round(sl.debt / 5) * 5));
  // L1: "usual" is always the student's own middle night. When their usual is under 7 h, the formula counts the shortfall
  // against a 7 h floor instead, and the copy says so rather than calling it "less than usual" (Ethan, Mac test)
  const lessTxt = (sl) => (sl && sl.cappedAtFloor ? "less sleep than 7 h (a healthy floor)" : "less sleep than usual");
  const debtOver = (sl) => (sl.nights > 1 ? (sl.from === "both" || sl.from === "prior" ? ` across the last ${sl.nights} nights` : ` a night (last ${sl.nights} nights)`) : " last night");
  // how the debt is made up, so it can be rebuilt from Week's nights (Anika and Ethan, round 2): last night counts in
  // full, the nights before it at PRIOR_W (45%), less half of any extra sleep last night (break.js sleepV2)
  const debtParts = (sl) => {
    if (!sl || !sl.priorShort) return "";
    const pw = Math.round((NEW.PRIOR_W || 0.45) * 100), before = sl.nights - (sl.last != null ? 1 : 0), extra = sl.last != null && sl.last > sl.usual;
    return ` (${sl.lastShort ? `last night's ${hm(sl.lastShort)} short in full, plus ` : ""}${pw}% of the ${hm(sl.priorShort)} short on the ${plural(before, "night")} before${extra ? ", less half of last night's extra sleep" : ""})`;
  };
  const srcLabel = (src) => (src === "whoop" || src === "whoop4" ? "WHOOP" : src === "fitbit" ? "Fitbit" : "");
  // when today's first (or next) break would come if you started now, and the reasons, each with its number
  function todayPlan() {
    const n = nightFor(todayKey()), now = Date.now(), T = myT(), next = todaySessions().length > 0;
    if (!NEW) return null;
    // every night on file, even before last night syncs: the formula's last-3-nights window still sees the short ones
    // (Anika, day 5: 66 min before her Fitbit synced, 42 after)
    const inp = NEW.inputs({ key: todayKey(), nights: nights(), nowMs: now, todayActiveMin: todayActiveMin(now) });
    const plainInp = NEW.inputs({ key: todayKey(), nights: [], nowMs: now, todayActiveMin: 0 });
    const plain = Math.round(NEW.fireMin(plainInp, T)), plain0 = Math.round(NEW.fireMin(plainInp, BF.T0)), fire = NEW.fireMin(inp, T); // plain0: the usual before any learning
    if (!isFinite(fire) || !isFinite(plain)) return null;
    const p = NEW.parts(0, inp), why = [], dev = n && srcLabel(n.src);
    // L1 (Ethan's re-test): debt from earlier nights says what it's counted against, and says when last night itself was fine
    const lastOk = n && inp.sleep.ownMid != null && n.sleepMin >= inp.sleep.ownMid;
    if (inp.S > 0 && inp.sleep.debt > 0) why.push(inp.sleep.nights > 1 && inp.sleep.from !== "last" ? `<b>Sleep debt:</b> about ${debtTxt(inp.sleep)} short${debtOver(inp.sleep)}${lastOk ? ", though last night was at or above your usual" : ""}.` : `<b>Last night:</b> about ${debtTxt(inp.sleep)} ${lessTxt(inp.sleep)}`);
    // Today shows the finding; the working (which nights, how much each counts, against what) is one tap away (Heramb, 2026-12-09)
    const debtHow = inp.S > 0 && inp.sleep.debt > 0 && inp.sleep.nights > 1 && inp.sleep.from !== "last"
      ? `Sleep debt: ${debtParts(inp.sleep).replace(/^ \(|\)$/g, "")}, counted against ${inp.sleep.cappedAtFloor ? "7 h a night (a healthy floor; your usual is under it)" : "your usual night"}.` : "";
    if (p.W > 0) why.push(`<b>Awake:</b> ${Math.floor(p.hoursAwake)} h since you woke up`);
    if (p.C > 0) why.push(`<b>Late night:</b> biological-night window`);
    if (p.rows.find((x) => x.k === "L").value > 0) why.push(`<b>Studied today:</b> ${hm(inp.A0)} already${priorToday() ? ` (${hm(priorToday())} before Halftime)` : ""}`);
    if (inp.H > 0) why.push(`<b>HRV</b> (a recovery signal${dev ? ` from your ${dev}` : ""}): ${Math.round(inp.hrv.hrv)} ms last night, usually ${Math.round(inp.hrv.usualHrv)} ms`);
    // on a usual day, still show what Halftime read (testers, 2026-12-01: "it took my WHOOP data and showed me nothing")
    const calm = [], sl = inp.sleep, hv = inp.hrv;
    if (sl && sl.S != null && !(inp.S > 0 && sl.debt > 0)) calm.push(`<b>Sleep lately:</b> ${hm(sl.avg)} a night (last ${plural(sl.nights, "night")}), no shortfall, so it doesn't bring your break sooner`);
    if (hv && hv.H != null && !(inp.H > 0)) calm.push(`<b>HRV</b> (a recovery signal${dev ? ` from your ${dev}` : ""}): ${Math.round(hv.hrv)} ms last night, usually ${Math.round(hv.usualHrv)} ms`);
    else if (hv && hv.why === "learning") calm.push(`<b>HRV:</b> learning your usual (${hv.have} of ${hv.need} nights)`);
    return { n, inp, fire: Math.round(fire), plain, plain0, why, calm, debtHow, next, sooner: Math.round(fire) <= plain - 5, dev }; // a few minutes either way is a usual day
  }
  // the evening after a long or short-sleep day: stopping is offered as plainly as studying (testers, 2026-12-01)
  function tiredEvening(t) {
    const h = new Date().getHours();
    return !!t && ((h >= 19 || h < 5) && (t.fire <= t.plain - 15 || todayActiveMin() >= 180) || ((h >= 23 || h < 5) && todayActiveMin() >= 30)); // a real tired evening, not a 4-minute nudge; past 11 pm after studying, always
  }
  function planCard(t) {
    const first = t && t.next ? "Next" : "First", mine = Math.abs(myT() - BF.T0) > 0.001;
    // N7 (Ethan's re-test): no tracker connected, so no break estimate; say what it needs instead
    if (!S && !DEMO && !trackerOk()) return `<section class="plan" aria-label="Today's break"><p class="pk">No tracker connected</p><p class="ps">Halftime needs your WHOOP or Fitbit to time your breaks. Connect ${cloud() ? `${esc(cloud().name)} again` : "one"} to see when your first break comes.</p>
      <div class="row">${cloud() ? btn(`${cloudOff() ? "Reconnect" : "Connect"} ${esc(cloud().name)}`, "cloud-connect", "ghost sm") : btn("Pick a tracker", "start", "ghost sm")}</div></section>`;
    if (!t) return `<section class="plan"><p class="pk">Ready when you are</p><p class="ps">Start a session. Halftime counts your study minutes, looks at how you slept, and suggests a break with its reasons. Say Not now and it asks once more, 15 minutes later (10 if you say you're busy).</p></section>`;
    const waiting = !t.n && t.inp.S != null; // last night isn't in yet, but earlier nights are
    const status = waiting ? `Last night isn't in yet${cloudOn() ? ` from your ${cloud().name}` : ""}, so this uses your last ${plural(t.inp.sleep.nights, "night")}${t.sooner ? `. Sooner than a usual ${t.plain} min, because of:` : "."}`
      : !t.n ? "No sleep logged for last night, so this is study time alone." : t.sooner ? `Sooner than a usual ${t.plain} min, because of:` : t.fire >= t.plain + 5 ? `Later than a usual ${t.plain} min. What Halftime read:` : "A usual day, so a usual break. What Halftime read:";
    const how = `Plain code adds up your study time, sleep, hours awake, tiredness and today's studying${mine ? (t.plain !== t.plain0 ? `, with a threshold set by your last sessions: your usual first break moved from ${t.plain0} to ${t.plain} min (${tWhy() ? tWhy().replace(/\.$/, "").replace(/^Last/, "last") : t.plain > t.plain0 ? "Not now makes it later" : "breaks you took early make it sooner"})` : ", with a threshold set by your last sessions") : tWhy() ? ` (the threshold is back at its starting ${BF.T0.toFixed(2)}; ${tWhy().replace(/\.$/, "").replace(/^Last/, "last")})` : ""}.`; // its sources are the line above it (src)
    const src = `${t.dev ? `Sleep from your ${t.dev}` : t.n ? (DEMO ? "Sample sleep, made up" : "Sleep typed by you") : t.inp.S != null ? "Sleep from your last nights" : "No sleep logged"}${MAC ? " · study time from this Mac" : ""}`;
    return `<section class="plan" aria-label="Today's break"><p class="pk">${first} break after about</p><p class="pn">${t.fire}<small>min of study</small></p>
      <p class="ps">${status}</p>${(() => { const rows = t.sooner ? t.why : t.why.concat(t.calm || []); return rows.length ? `<ul>${rows.map((w) => `<li><span>${w}</span></li>`).join("")}</ul>` : ""; })()}
      <p class="pf">${esc(src)} · <button type="button" class="link sm" data-s="plan-how" aria-expanded="${planHow}">${planHow ? "Hide how it's worked out" : "How it's worked out"}</button></p>
      ${planHow ? `<div class="how">${t.debtHow ? `<p>${esc(t.debtHow)}</p>` : ""}<p>${esc(how)}</p></div>` : ""}</section>`;
  }
  function sleepMini(t) {
    const n = t ? t.n : nightFor(todayKey());
    if (!n && PHONEVIEW && !DEMO) return `<section class="mini" data-s="tab" data-v="week" data-go="week" title="See your week"><p class="hl">Last night's sleep</p><p class="mb none">–</p><p class="mt">Shows when you type it on your Mac. A tracker's nights stay on your Mac.</p></section>`;
    if (!n) return `<section class="mini" data-s="tab" data-v="week" data-go="week" title="See your week"><p class="hl">Last night's sleep</p><p class="mb none">–</p><p class="mt">${cloudOn() ? `Not synced yet. Open the ${esc(cloud().name)} app on your phone to sync it.` : cloudOff() ? `${esc(cloud().name)} disconnected.` : "Not logged yet."}</p>
      <div class="mbtns">${cloud() && !cloudOn() && (S || DEMO || trackerOk()) ? btn(`${cloudOff() ? "Reconnect" : "Connect"} ${cloud().name}`, "cloud-connect", "ghost sm") : ""}${syncBtn()}${btn(cloud() ? "Or type it" : "Add it", "sleep-open", "ghost sm")}</div></section>`;
    // the same "usual" as the break formula (the middle of your nights before these), to the nearest 5 min, so this box,
    // Today's reasons and the card never disagree (Anika: 29 here, 15 on Today, 10 on the card). When that middle is under
    // 7 h the formula uses a 7 h floor; this box still shows their own usual and adds "under 7 h" (Ethan: L1)
    const tsl = t && t.inp && t.inp.sleep, fu = tsl && tsl.ownUsual ? (tsl.cappedAtFloor ? tsl.ownMid : tsl.usual) : null; // their own usual, never the 7 h floor
    const u = L.usual(nights(), todayKey()), sm = Math.round(n.sleepMin), mid = fu != null ? fu : u.mid, d = mid != null ? Math.round((sm - mid) / 5) * 5 : null;
    const vs = d == null ? `learning your usual (${u.n} of ${u.need} nights)` : Math.abs(d) < 15 ? "about your usual" : `${hm(Math.abs(d))} ${d < 0 ? "less" : "more"} than usual`;
    const floorNote = fu != null && fu < 420 && sm < 420 ? " · under 7 h" : "";
    return `<section class="mini" data-s="tab" data-v="week" data-go="week" title="See your week"><p class="hl">Last night's sleep</p><p class="mb">${hm(sm)}</p><p class="mt">${esc(vs + floorNote)}</p>
      <p class="ms">${srcLabel(n.src) ? `From your ${srcLabel(n.src)}` : DEMO ? "Sample night, made up" : n.src === "mac" ? "Typed on your Mac" : "Typed by you"}${bandSrc(n.src) || PHONEVIEW ? "" : ` · <button type="button" class="link sm" data-s="sleep-open">Change</button>${cloudOn() ? ` · <button type="button" class="link sm" data-s="cloud-sync">${syncing ? "Syncing…" : `Sync ${esc(cloud().name)}`}</button>` : ""}`}</p></section>`;
  }
  function studyMini() {
    // L10 (Ethan, day 1): the same "studied today" as Today's reasons and the card: sessions plus minutes outside Halftime
    const list = todaySessions(), kept = list.reduce((a, x) => a + x.minutes, 0), out = priorToday(), any = list.length || out;
    return `<section class="mini" data-s="tab" data-v="week" data-go="week" title="See your week"><p class="hl">Studied today</p><p class="mb${any ? "" : " none"}">${any ? hm(kept + out) : "–"}</p>
      <p class="mt">${list.length ? `${plural(list.length, "session")}${list.some((x) => x.qa) ? " (test speed)" : ""}${out ? ` + ${hm(out)} outside Halftime` : ""}` : out ? `${hm(out)} outside Halftime` : ""}</p>
      ${list.length ? (() => { const br = list.reduce((a, x) => a + (x.breaks || 0), 0), longest = Math.max(...list.map((x) => (x.stretch != null ? x.stretch : x.minutes) || 0)), fin = list.filter((x) => x.finished === "yes").length;
        return `<p class="ms">${plural(br, "break")}${list.some((x) => x.remote) ? "" : ` · longest stretch ${hm(longest)}`}${fin ? ` · ${fin} finished` : ""}</p>`; })() : ""}</section>`;
  }
  // the last four weeks of sleep, at a glance, from the first sync (testers, 2026-12-01: "show me something on day one")
  // their own usual night (the formula's middle of past nights), the one number Today, Week and Done all use (L1)
  const ownUsual = (key, nowMs) => { try { const sl = NEW.inputs({ key, nights: nights(), nowMs, todayActiveMin: 0 }).sleep; return sl && sl.ownUsual ? sl.ownMid : null; } catch { return null; } };
  function sleepHistory() {
    const all = nights(), t = todayKey(), from = L.addDays(t, -28), recent = all.filter((n) => n.date > from && n.date <= t && n.sleepMin != null);
    if (recent.length < 7) return null;
    const u = L.usual(all, t), wk = recent.filter((n) => n.date > L.addDays(t, -7));
    const shortN = recent.filter((n) => { const uu = L.usual(all, n.date); return uu.mid != null && n.sleepMin <= uu.mid - L.SHORT_BY; }).length;
    const src = recent.map((n) => srcLabel(n.src)).filter(Boolean).pop() || "";
    // L1 (Ethan's re-test: "2 h 15 min less than usual" beside "Usual night: 6 h 23"): the same usual as the sleep box
    const own = ownUsual(t, Date.now());
    return { n: recent.length, usual: own != null ? own : u.mid, avg7: wk.length ? Math.round(wk.reduce((a, n) => a + n.sleepMin, 0) / wk.length) : null, n7: wk.length, shortN, src };
  }
  const histLine = (h) => `${h.usual != null ? `Usual night: ${hm(h.usual)}` : "Usual night: still learning"}${h.avg7 != null ? ` · last ${plural(h.n7, "night")}: ${hm(h.avg7)} on average` : ""} · ${plural(h.shortN, "shorter night")} in 4 weeks`;
  // one study day's totals (the link keeps per-session averages)
  const dayTotals = (p) => ({ kept: Math.round(p.kept), planned: Math.round(p.planned), done: p.done, finished: p.finished || 0 }); // link.js: a day's real totals
  // the line under Today's boxes: today's own result first, then what the comparison says or still needs
  function linkLine(k) {
    const tp = k.pairs && k.pairs.find((p) => p.date === k.today), d = tp && dayTotals(tp);
    const today = tp ? `Today, after a ${tp.short ? "shorter" : "usual"} night: ${d.kept} of ${d.planned} planned min studied. ` : "";
    if (k.state === "ready" && k.hidePct) return today + k.sentence;
    if (k.state === "ready") return today + `After shorter nights: ${k.shorter.done}% of your plan studied; after usual nights, ${k.usualSide.done}% (${k.early ? "early: " : ""}${plural(k.pairs.length, "study day")}, could be chance).`;
    if (k.state === "one_side") return today + k.sentence;
    if (k.progress.what === "night") { const left = k.progress.need - k.progress.have; return `Halftime needs ${left} more night${left === 1 ? "" : "s"} of sleep to learn what's usual for you.`; }
    return today + (k.progress.missing === "short" ? "The comparison shows after you study following a shorter night." : k.progress.missing === "usual" ? "The comparison shows after you study following a usual night." : "Study today and your first result shows on Week.");
  }
  // after the first session, one at a time (Heramb, 2026-12-08): what used to sit in front of it. Settings has both too.
  function laterAsk() {
    if (S || !logList().length) return "";
    if (nameAsk()) return `<section class="note" data-attn="v2-name-ask"><h2>Want to show up on the Leaderboard?</h2><p>Pick a username. Others see it instead of your name, and the sessions you've already shared still count.</p><div class="row">${btn("Pick a username", "name-open", "ghost sm")}${btn("Not now", "name-later", "ghost sm")}</div></section>`;
    if (MAC && !store.get("ht2-apps-asked", false)) return `<section class="note" data-attn="v2-apps-ask"><h2>Do some apps pull you away?</h2><p>Pick them, and minutes in them won't count as study. Optional.</p><div class="row">${btn("Pick apps", "apps-open", "ghost sm")}${btn("Not now", "apps-later", "ghost sm")}</div></section>`;
    return "";
  }
  // ---------- Today on the phone (2026-12-08): what your Mac shared, and your Mac's breaks on this phone
  function macCard() {
    const n = logList().length, when = REMOTE.at ? syncedWhen(REMOTE.at) : "";
    const status = DEMO ? "These sessions are the sample, made up."
      : REMOTE.state === "off" ? "The team's server isn't connected here, so nothing from your Mac can show."
      : REMOTE.state === "error" || REMOTE.state === "offline" ? `Couldn't reach the server just now${when ? `. Showing what came in ${when}` : ""}.`
      : !REMOTE.at ? (REMOTE.busy || REMOTE.state === "idle" ? "Looking for your Mac's sessions…" : "")
      : n ? `Updated ${when}.` : `Nothing from your Mac yet (checked ${when}). Sessions show here once you run one on your Mac with Share with the team on.`;
    return `<section class="card" data-attn="v2-phone-mac"><h2>From your Mac</h2>
      <p class="fine sh">When you studied, your breaks and your answers, as your Mac shared them. What you worked on, app names and tracker readings stay on the Mac.</p>
      <p class="fine" aria-live="polite">${esc(status)}</p>${DEMO ? "" : `<div class="row">${btn(REMOTE.busy ? "Checking…" : "Check again", "remote-refresh", "ghost sm")}</div>`}</section>`;
  }
  function relayCard() {
    if (DEMO) return `<section class="note" data-attn="v2-relay"><h2>Your Mac's breaks, on this phone</h2><p>Signed in for real, this phone can buzz when your Mac suggests a break, even locked. The sample doesn't send notifications.</p></section>`;
    if (relayOn()) return `<section class="note" data-attn="v2-relay"><h2>Your Mac's breaks come to this phone</h2><p>When your Mac suggests a break, and when a break is over, this phone gets a notification too. The reasons stay on your Mac.</p>
      <div class="row">${btn("Send a test", "push-test", "ghost sm")}${btn("Turn off", "relay-off", "ghost sm")}</div></section>`;
    const why = relayWhy();
    const can = ["ask", "on", "not_shared"].includes(Push.state);
    return `<section class="note" data-attn="v2-relay"><h2>Get your Mac's breaks on this phone</h2><p>When your Mac suggests a break, this phone buzzes too, even locked: handy when you've stepped away. ${esc(why)}</p>
      ${Push.state === "install" && hintOpen ? `<ol class="steps"><li>Tap the <b>Share</b> button (or <b>•••</b>, then <b>Share</b>).</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>Halftime</b> from your Home Screen and sign in there.</li></ol>` : ""}
      <div class="row">${can ? btn("Turn on", "relay-on", "sm") : Push.state === "install" ? btn(hintOpen ? "Hide the steps" : "Show me how", "hint", "ghost sm") : ""}</div></section>`;
  }
  function drawPhoneToday() {
    const link = L.compute({ nights: nights(), sessions: logList() }), run = shortRun();
    return `${topbar(longDate(new Date(todayKey() + "T12:00").getTime()))}
      <h1 class="sr">Today</h1>
      <div class="pcols"><div class="pcol">
      <div class="minis">${sleepMini(null)}${studyMini()}</div>
      ${macCard()}
      ${relayCard()}
      </div><div class="pcol">
      ${sessionsCard()}
      <p class="fine lk">${esc(linkLine(link))} <button type="button" class="link sm" data-s="tab" data-v="week">How your sleep affects your studying ›</button></p>
      ${run ? `<section class="note care" data-attn="v2-care"><h2>Several short nights</h2><p>${run.short} of your last ${run.of} nights were under 6 hours.</p></section>` : ""}
      ${laterAsk()}
      </div></div>
      <p class="foot">A class project (BINF 4070). A wellness tool, not medical advice.</p>`;
  }
  function drawToday() {
    if (PHONEVIEW) return drawPhoneToday();
    const link = L.compute({ nights: nights(), sessions: logList() }), run = shortRun(), t = todayPlan(), tired = tiredEvening(t);
    const installNote = Push.state === "install" && !store.get("ht2-install-hide", false)
      ? `<section class="note" data-attn="v2-install"><h2>Want your break on a locked phone?</h2><p>Add Halftime to your Home Screen. In Safari only, it shows when you open the page.</p>
        ${hintOpen ? `<ol class="steps"><li>Tap the <b>Share</b> button (or <b>•••</b>, then <b>Share</b>).</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>Halftime</b> from your Home Screen.</li></ol>` : ""}
        <div class="row">${btn(hintOpen ? "Hide the steps" : "Show me how", "hint", "ghost sm")}${btn("Not now", "install-hide", "ghost sm")}</div></section>` : "";
    // the study day, not the calendar: at 12:46 am it's still Tuesday's studying (days start at 5 am; Anika, day 4)
    return `${topbar(longDate(new Date(todayKey() + "T12:00").getTime()))}
      <h1 class="sr">Today</h1>
      ${planCard(t)}
      <div class="go">${tired ? `<div class="row two">${(() => { const h = new Date().getHours(); return h >= 23 || h < 5; })() ? `${btn("Stop for tonight", "tonight", "big")}${btn("Start studying", "start", "big ghost")}` : `${btn("Start studying", "start", "big")}${btn("Stop for tonight", "tonight", "big ghost")}`}</div>` : btn("Start studying", "start", "big")}
        <p class="fine">Rate your tiredness when you start: it can bring the break sooner.${DEMO ? "" : ` ${esc(deliveryLine())}`}</p></div>
      <div class="minis">${sleepMini(t)}${studyMini()}</div>
      ${sessionsCard()}
      <p class="fine lk">${esc(linkLine(link))} <button type="button" class="link sm" data-s="tab" data-v="week">More on Week ›</button></p>
      ${run ? `<section class="note care" data-attn="v2-care"><h2>Several short nights</h2><p>${run.short} of your last ${run.of} nights were under 6 hours.</p></section>` : ""}
      ${(() => { const h = sleepHistory(); return h && h.src && !store.get("ht2-hist-seen", false) ? `<section class="note" data-attn="v2-history"><h2>What your ${h.src} shows</h2><p>${esc(histLine(h))}.</p><div class="row">${btn("See your week", "hist-week", "ghost sm")}${btn("Got it", "hist-hide", "ghost sm")}</div></section>` : ""; })()}
      ${installNote}
      ${laterAsk()}
      ${Push.state === "ask" && consent() && joined() ? `<p class="fine center"><button type="button" class="link sm" data-s="push-on">Turn on notifications</button> to get your break on a locked phone.</p>` : ""}
      ${macNotifOff()}
      ${SPEED !== 1 ? `<p class="fine qa">Test speed ×${SPEED}: sessions are marked as tests.</p>` : ""}
      <p class="foot">A class project (BINF 4070). A wellness tool, not medical advice.</p>`;
  }

  // ---------- your sessions (2026-12-08, Heramb: "show some insights on the home Today page, about the study sessions
  // and how it went, and the distractions part"). Plain code only: every line says what it rests on and how many
  // sessions, and says "not enough data yet" below 3. A pattern to notice, never a cause; no AI computes any of it.
  const PAT_DAYS = 14, PAT_NEED = 3;
  const planBase = (s) => Math.max(1, (s.planned || 0) - (s.extended || 0)); // the plan set at the start (Extend isn't a plan they missed)
  const planPct = (s) => Math.round((Math.min(s.minutes || 0, planBase(s)) / planBase(s)) * 100);
  const sessEnd = (s) => s.endAt || null;
  const partOfDay = (ms) => { const h = new Date(ms).getHours(); return h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : "evening"; };
  const recentSessions = () => { const since = Date.now() - PAT_DAYS * 864e5; return logList().filter((s) => shownS(s) && s.startAt >= since); };
  const appTimes = (s, name) => (s.dis || []).filter((d) => d.app === name).length;
  const sessLine = (s) => `studied ${s.minutes} of ${planBase(s)} min · ${plural(s.breaks || 0, "break")}${s.distractMin ? ` · ${dur(s.distractMin)} in distractions` : ""}`;
  function patterns() {
    const l = recentSessions(), out = [], n = l.length, base = `${plural(n, "session")}, last ${PAT_DAYS} days`;
    // 1. when they finish their plan: by time of day once two times have 3 sessions each, else the share at 90%+
    { const g = {}; for (const s of l) (g[partOfDay(s.startAt)] = g[partOfDay(s.startAt)] || []).push(planPct(s));
      const ready = Object.entries(g).filter(([, v]) => v.length >= PAT_NEED).map(([k, v]) => [k, Math.round(v.reduce((a, x) => a + x, 0) / v.length), v.length]).sort((a, z) => z[1] - a[1]);
      const have = Object.entries(g).map(([k, v]) => `${v.length} ${k}`).join(", ");
      if (ready.length >= 2) {
        const [hi, lo] = [ready[0], ready[ready.length - 1]];
        out.push({ k: "plan", l: "When you finish your plan", t: hi[1] - lo[1] >= 10 ? `${cap(hi[0])}: <b>${hi[1]}%</b> of the plan studied (${hi[2]} sessions). ${cap(lo[0])}: <b>${lo[1]}%</b> (${lo[2]}).` : `About the same any time of day: ${ready.map(([k, p, c]) => `${k} <b>${p}%</b> (${c})`).join(", ")} of the plan studied.`,
          b: `${base} (${ready.map(([k, , c]) => `${c} ${k}`).join(", ")})` });
      } else if (n >= PAT_NEED) {
        const most = l.filter((s) => planPct(s) >= 90).length;
        out.push({ k: "plan", l: "When you finish your plan", t: `You studied 90% or more of your plan in <b>${most} of ${n}</b> sessions. The time-of-day comparison shows after ${PAT_NEED} sessions at two times of day (you have ${have}).`, b: base });
      } else out.push({ k: "plan", l: "When you finish your plan", na: true, t: `Not enough data yet: this shows after ${PAT_NEED} sessions (you have ${n}).` });
    }
    // 2. after Halftime's suggested breaks: the "focus vs before" answers (self-report, never part of the break score)
    { const fb = l.flatMap((s) => ((s.bf && s.bf.fb) || []).filter((f) => !f.skipped && f.focus));
      const c = (w) => fb.filter((f) => f.focus === w).length, words = [["better", c("better")], ["the same", c("same")], ["worse", c("worse")]].filter(([, x]) => x > 0);
      if (fb.length >= PAT_NEED) out.push({ k: "breaks", l: "After Halftime's breaks", t: `You said your focus was ${words.map(([w, x], i) => i === 0 ? `<b>${w} ${x} of ${fb.length} times</b>` : `${w} ${x}`).join(", ")}.`, b: `your answers after ${plural(fb.length, "suggested break")}, last ${PAT_DAYS} days` });
      else out.push({ k: "breaks", l: "After Halftime's breaks", na: true, t: `Not enough data yet: this shows after ${PAT_NEED} answers about your focus after a suggested break (you have ${fb.length}).` });
    }
    // 3. distractions: which picked app or site took the most time, over sessions where the Mac was watching
    { const w = l.filter((s) => s.watch || (s.apps && s.apps.length));
      if (w.length >= PAT_NEED) {
        const m = new Map(), seen = new Map();
        for (const s of w) for (const [a, x] of s.apps || []) { if (a === "Other") continue; m.set(a, (m.get(a) || 0) + x); seen.set(a, (seen.get(a) || 0) + 1); }
        const top = [...m].sort((a, z) => z[1] - a[1]), tot = w.reduce((a, s) => a + (s.distractMin || 0), 0);
        out.push({ k: "distract", l: "Distractions", t: top.length ? `<b>${esc(top[0][0])}</b> took the most time: ${dur(top[0][1])} across ${plural(seen.get(top[0][0]), "session")}.${top[1] ? ` ${esc(top[1][0])}: ${dur(top[1][1])}.` : ""}${(() => { const rest = tot - top[0][1] - (top[1] ? top[1][1] : 0); return rest > 0 ? ` Others: ${dur(rest)} (${dur(tot)} in all).` : ""; })()}` : tot ? `${dur(tot)} in distraction apps and sites (${PHONEVIEW ? "which ones stays on your Mac" : "which ones wasn't recorded"}).` : "None during these sessions.",
          b: `${plural(w.length, "session")} with distraction apps picked, last ${PAT_DAYS} days${DEMO ? "" : ` · names stay on ${PHONEVIEW ? "your Mac" : here}`}` });
      } else if (w.length || MAC) out.push({ k: "distract", l: "Distractions", na: true, t: MAC && !distractOn() && !w.length ? "Pick your distraction apps and sites in Settings, and this shows which take the most time." : `Not enough data yet: this shows after ${PAT_NEED} sessions with distraction apps picked (you have ${w.length}).` });
    }
    return out;
  }
  // what every row above rests on, in one line (Heramb, 2026-12-09: Today was too wordy; each row used to repeat it)
  function patBase() {
    const l = recentSessions(), w = l.filter((s) => s.watch || (s.apps && s.apps.length)).length;
    return `Last ${PAT_DAYS} days ${onHere}: ${plural(l.length, "session")}${w && w !== l.length ? `, ${w} with distraction apps picked` : ""}. Plain code; a pattern, not proof.`;
  }
  function sessionsCard() {
    const last = logList().find(shownS); if (!last) return "";
    return `<section class="card sess" data-attn="v2-today-sessions"><h2>Your sessions${DEMO ? ` <span class="smp">sample</span>` : ""}</h2>
      <button type="button" class="last" data-s="sess-open" data-v="${esc(last.id)}" aria-label="${esc(`Last session, ${dayName(last.startAt)} ${clock(last.startAt)}: ${sessLine(last)}. See how it went`)}"><span class="lw">${esc(dayName(last.startAt))} · ${esc(clock(last.startAt))}</span>
        <span class="lt">${esc(last.plan || "Study session")}</span><span class="ln">${esc(sessLine(last))}</span><span class="lgo">See how it went ›</span></button>
      <ul class="pats">${patterns().map((p) => `<li data-pat="${p.k}"><span class="pl">${p.l}</span><span class="pt${p.na ? " na" : ""}">${p.t}</span></li>`).join("")}</ul>
      <p class="fine">${esc(patBase())}</p></section>`;
  }
  // ---------- one past session, opened from Today or Week ▸ Sessions
  const TIMING_WORD = (x) => { x = Math.round(x * 100); return x <= -60 ? "Too soon" : x <= -20 ? "A bit too soon" : x < 20 ? "Spot on" : x < 60 ? "A bit too late" : "Too late"; };
  const FOCUS_WORD = { better: "better", same: "about the same", worse: "worse" };
  const NOTNOW_WORD = { busy: "busy", not_tired: "not tired yet" };
  const atTxt = (m) => `${Math.round(m)} min`;
  const minTxt = (m) => (m > 0 && m < 0.5 ? "under 1 min" : dur(m)); // the same rounding in the facts and the list (Done session, 2026-12-08)
  // watched for distractions: the Mac app with apps picked (s.watch); an entry from before 2026-12-08 counts if it has minutes
  const watched = (s) => !!(s.watch || (s.apps && s.apps.length) || s.distractMin > 0);
  function breakText(b) {
    const len = minTxt(b.len);
    if (b.from === "away") return `<b>Away from the Mac, ${len}</b> (${esc(AWAY_WHY[b.why] || AWAY_WHY.idle)}). Counted as a break.`;
    if (b.from === "pause") return `<b>Paused, ${len}</b>. The study clock stopped.`;
    const who = b.from === "suggest" ? "suggested by Halftime" : b.from === "pomo" ? "from the fixed timer" : "your own";
    const end = b.over ? `ran ${dur(b.over)} over` : b.how === "time" ? "back on time" : b.plan && b.len < b.plan - 0.5 ? `back after ${len}` : "";
    return `<b>${b.over ? dur(Math.round(b.len)) : b.plan ? `${b.plan} min` : len} break</b>, ${who}${end ? `. ${cap(end)}` : ""}.`;
  }
  // the cards of one saved session (ht2-log entry): how the time went, breaks, distractions, how it felt. Shared by a
  // past session's page and the Done screen, so both count the same. o.disExtra: more for the Distractions card (Done's
  // "was for studying" buttons)
  function sessionCards(s, o = {}) {
    const sp = s.speed || 1, end = sessEnd(s), detail = Array.isArray(s.brk);
    const total = end ? ((end - s.startAt) * sp) / MIN : null;
    const brk = detail ? s.brk : [], real = brk.filter((b) => b.from !== "away" && b.from !== "pause"), away = brk.filter((b) => b.from === "away"), paused = brk.filter((b) => b.from === "pause");
    const sum = (a) => a.reduce((x, b) => x + b.len, 0);
    const timing = s.arm === "pomodoro" ? `fixed ${s.pomo ? s.pomo.join("/") : "25/5"} timer` : "Halftime's timing";
    // the time bar: studied (ink), breaks and time away (mint), paused (striped mint), distraction stretches (striped gold)
    const pc = (m) => clampN((m / total) * 100, 0, 100);
    const bar = detail && total > 0 ? `<div class="track sbar" role="img" aria-label="${esc(`${s.minutes} min studied, ${Math.round(sum(real) + sum(away))} min of breaks and time away${s.distractMin ? `, ${s.distractMin} min in distractions` : ""}`)}"><span class="done" style="width:100%"></span>
        ${brk.map((b) => `<span class="${b.from === "pause" ? "fill paused" : "fill"}" style="left:${pc(b.at)}%;width:${Math.max(1.2, pc(b.len))}%"></span>`).join("")}${(s.dis || []).map((d) => `<span class="dis" style="left:${pc(d.at)}%;width:${Math.max(1.2, pc(d.len))}%"></span>`).join("")}</div>
      <div class="ticks"><span>${esc(clock(s.startAt))}</span><span>${esc(clock(end))}</span></div>
      <ul class="key" aria-hidden="true"><li><i class="k-done"></i>Studied</li><li><i class="k-fill"></i>Break or away</li>${paused.length ? `<li><i class="k-paused"></i>Paused</li>` : ""}${(s.dis || []).length ? `<li><i class="k-dis"></i>Distraction</li>` : ""}</ul>` : "";
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const awayMinAll = sum(away);
    const facts = [row("Studied", dur(s.minutes)),
      // time away counts as a break (as in the saved count, s.breaks, and the list below), so the total includes it
      row("Breaks", detail ? `${plural(real.length + away.length, "break")}${brk.length > paused.length ? `, ${minTxt(sum(real) + awayMinAll)}` : ""}`
        // a session from the Mac, on the phone: only the rounded total was shared, so 0 with a break means under a minute
        : `${plural(s.breaks || 0, "break")}${s.remote && s.breaks && s.breakMin != null ? `, ${s.breakMin ? dur(s.breakMin) : "under 1 min"}` : ""}`),
      paused.length ? row("Paused", minTxt(sum(paused))) : "",
      (detail && MAC) || awayMinAll ? row(`Away from ${MAC ? "the Mac" : "the computer"}`, awayMinAll ? `${minTxt(awayMinAll)}${real.length ? ` <small>(${away.length === 1 ? "1 of the breaks" : `${away.length} of the breaks`})</small>` : ""}` : "none") : "",
      PHONE && s.awayN ? row("Out of view", `${s.awayN}× · ${dur(s.awayMin || 0)}`) : "",
      watched(s) ? row("In distraction apps", s.distractMin ? dur(s.distractMin) : "none") : "",
      s.stretch ? row("Longest stretch", dur(s.stretch)) : "",
      s.extended ? row("Added with Extend", dur(s.extended)) : ""].join("");
    // breaks: what was suggested and answered, then each break in order
    const cl = s.cueLog || [], nn = (s.bf && s.bf.answers) || null, nnTxt = nn ? Object.entries(NOTNOW_WORD).filter(([k]) => nn[k]).map(([k, w]) => `${w} ${nn[k] > 1 ? nn[k] + "×" : ""}`.trim()) : [];
    const head = s.arm === "pomodoro" ? `The ${timing}: ${plural(s.cues || 0, "break")} came up · you took ${s.taken || 0}`
      : `Halftime suggested ${s.offers != null ? s.offers : s.cues || 0} · you took ${s.taken || 0}${s.bf && s.bf.notNow ? ` · Not now ${s.bf.notNow === 1 ? "once" : s.bf.notNow + "×"}${nnTxt.length ? ` (${nnTxt.join(", ")})` : ""}` : ""}`;
    const items = [...brk.map((b) => ({ at: b.at, h: breakText(b) })),
      ...cl.filter((c) => c.k === "consider" && c.r === "keep").map((c) => ({ at: c.at, h: `<b>Suggested, Not now</b>${NOTNOW_WORD[c.d] ? ` (${NOTNOW_WORD[c.d]})` : ""}.` })),
      ...cl.filter((c) => c.r === "snooze").map((c) => ({ at: c.at, h: `<b>Suggested, snoozed</b> 10 min.` })),
      ...cl.filter((c) => c.r === "wrong").map((c) => ({ at: c.at, h: `<b>Suggested</b>; you said it didn't fit.` }))].sort((a, z) => a.at - z.at);
    const breaksCard = `<section class="card" data-attn="v2-sess-breaks"><h2>Breaks</h2><p class="fine sh">${head}.</p>
      ${!detail ? `<p class="fine">${s.remote ? "Break-by-break detail stays on your Mac: open this session there to see each break." : "Break-by-break detail wasn't recorded for this session: sessions saved from Dec 8 have it."}</p>` : items.length ? `<ul class="bl">${items.map((i) => `<li><span class="at">${atTxt(i.at)}</span><span>${i.h}</span></li>`).join("")}</ul>` : `<p class="fine">No breaks in this session.</p>`}</section>`;
    // distractions, by the name picked (kept on this device)
    const apps = (s.apps || []).filter(([a]) => a !== "Other");
    const disTxt = !watched(s) ? `Distraction apps weren't being watched in this session${MAC ? ": pick them in Settings" : " (the Mac app watches the ones you pick)"}.`
      : s.remote && s.distractMin ? `<b>${dur(s.distractMin)}</b> in distraction apps, not counted as study. Which ones stays on your Mac.`
      : !s.distractMin ? "None in this session."
      : apps.length ? `<b>${dur(s.distractMin)}</b>, not counted as study: ${apps.map(([a, m]) => { const t = appTimes(s, a); return `${esc(a)} ${m} min${t > 1 ? ` (${t} times)` : ""}`; }).join(", ")}.`
      : `<b>${dur(s.distractMin)}</b> in distraction apps, not counted as study (which ones wasn't recorded for this session).`;
    const disCard = `<section class="card" data-attn="v2-sess-distract"><h2>Distractions</h2><p class="fine sh">${disTxt}</p>${(s.studied || []).length ? `<p class="fine">Counted as study: ${s.studied.map(([a, m]) => `${esc(a)} (${m} min)`).join(", ")}.</p>` : ""}${o.disExtra || ""}${apps.length && !DEMO ? `<p class="fine">Names kept on ${here} only.</p>` : ""}</section>`;
    // how it felt: the tiredness taps and the check-in answers, as given
    const fb = ((s.bf && s.bf.fb) || []).filter((f) => !f.skipped && (f.focus || f.rating));
    const felt = [s.bf && s.bf.ratingStart ? row("Tiredness at the start", `${s.bf.ratingStart} of 5 (${RATE_WORDS[s.bf.ratingStart]})`) : "",
      ...fb.map((f, i) => row(fb.length > 1 ? `After suggested break ${i + 1}` : "After the suggested break", [f.focus ? `focus ${FOCUS_WORD[f.focus] || f.focus}` : "", f.rating ? `tiredness ${f.rating} of 5` : ""].filter(Boolean).join(", "))),
      s.place ? row("A better place to study?", { yes: "Yes", no: "No", unsure: "Can't say" }[s.place] || esc(s.place)) : "",
      s.timing != null ? row(s.arm === "pomodoro" ? "The timer's breaks" : "Break timing", TIMING_WORD(s.timing)) : "",
      s.needed ? row("Should a break have come?", s.needed === "yes" ? "Yes, I needed one" : "No, I was fine") : "",
      PHONE && s.pull ? row("Phone pull", { none: "Not at all", little: "A little", lot: "A lot" }[s.pull] || esc(s.pull)) : ""].join("");
    return `<section class="card" data-attn="v2-sess-time"><h2>How the time went</h2>${bar}<dl class="dl">${facts}</dl></section>
      ${breaksCard}${disCard}
      <section class="card" data-attn="v2-sess-felt"><h2>How it felt</h2>${felt ? `<dl class="dl">${felt}</dl>` : `<p class="fine sh">No tiredness taps or check-in answers for this session.</p>`}</section>`;
  }
  function drawSession() {
    const s = logList().find((x) => x.id === sessSel), back = `<header class="sub"><button type="button" class="back" data-s="sess-back">‹ ${sessFrom === "day" && daySel ? esc(dayLabel(daySel)) : sessFrom === "week" ? "Week" : "Today"}</button>${DEMO ? `<span class="smp">sample</span>` : "<span></span>"}</header>`;
    if (!s) return `${back}<h1 class="title">Session not found</h1><p class="lead">It may have been deleted from ${here}.</p>`;
    const base = planBase(s), pct = planPct(s), end = sessEnd(s), timing = s.arm === "pomodoro" ? `fixed ${s.pomo ? s.pomo.join("/") : "25/5"} timer` : "Halftime's timing";
    return `${back}<p class="kick">${esc(dayName(s.startAt))} · ${esc(clock(s.startAt))}${end ? ` – ${esc(clock(end))}` : ""} · ${timing}${s.qa ? " · test" : ""}</p>
      <h1 class="title">${esc(s.plan || "Study session")}</h1>
      <p class="sbig">${s.minutes}<small>of ${base} min studied${s.extended ? ` (+${s.extended} added)` : ""}</small></p>
      <div class="keptbar" role="img" aria-label="${pct}% of your planned time studied"><i style="width:${pct}%"></i></div>
      ${s.remote ? "" : replayHtml(s)}${sessionCards(s)}
      <p class="foot">${s.remote ? "What your Mac shared for this session" : `What Halftime recorded ${onHere} during this session`}${DEMO ? " (sample data, synthetic)" : ""}. A wellness tool, not medical advice.</p>`;
  }

  // ---------- replay a past session (2026-12-11, Heramb: "open it, drag it, and see how stats change"). The numbers
  // come from assets/replay.js over what the session saved on this device; replaying changes nothing and sends nothing.
  const RP = window.HalftimeReplay || null;
  const rp = { id: "", m: 0, timer: 0 };
  const rpFx = (s) => (s && s.bf && V2 && (s.bf.v === V2.version || s.bf.v === "break-v2") ? V2 : null);
  const rpSession = () => (view === "sess" ? logList().find((x) => x.id === sessSel) : null);
  const RP_STATE = { study: "Studying", break: "On a break", away: "Away from the Mac", pause: "Paused", distract: "In a distraction", ended: "Session over" };
  function replayOut(s, m) {
    const a = RP.at(s, m, rpFx(s)), sp = s.speed > 0 ? s.speed : 1, when = Number.isFinite(s.startAt) ? ` · ${clock(s.startAt + (a.m * MIN) / sp)}` : "";
    const tile = (l, v, sub) => `<div class="tile"><span class="tl">${l}</span><b>${v}</b><span class="ts">${sub}</span></div>`;
    const halftime = s.arm !== "pomodoro";
    const meter = a.meter != null ? `<div class="tile wide"><span class="tl">Break meter then</span><b>${a.meter}<small>%</small></b><span class="bar meter${a.meter >= 80 ? " warm" : ""}"><i style="width:${a.meter}%"></i></span>
        <span class="ts">${a.state === "ended" ? "Where it stood when the session ended." : a.meter >= 100 ? "Full: Halftime suggests a break here." : a.due != null ? `Full in about ${plural(a.due, "more study minute")}.` : "It fills as you study and drops after a break."}</span></div>`
      : halftime ? `<p class="fine rpn">The break meter replays for sessions recorded from Dec 11 on. This one replays everything else.</p>` : "";
    const ev = a.events.slice(-3).reverse();
    const evs = ev.length ? `<ul class="bl rpev">${ev.map((x, i) => `<li${i ? "" : ' class="now"'}><span class="at">min ${Math.round(x.m)}</span><span>${i ? esc(x.text) : `<b>${esc(x.text)}</b>`}</span></li>`).join("")}</ul>` : `<p class="fine">Nothing has happened yet: just studying.</p>`;
    // saved before Dec 8 (no break-by-break record): only the study minutes were kept, so that's all it replays (Heramb, 2026-12-11)
    if (!Array.isArray(s.brk)) return `<p class="rph"><b>Minute ${Math.round(a.m)}</b>${esc(when)} · <span class="rps rp-${a.state}">${RP_STATE[a.state]}</span></p>
      <div class="tiles">${tile("Studied", dur(a.studied), a.state === "ended" ? "in all" : "so far")}${tile("Breaks", String(s.breaks || 0), "in the whole session")}</div>
      <p class="fine rpn">This session was saved before Dec 8, when Halftime began keeping when each break came. It replays your study minutes; sessions from Dec 8 on replay breaks, distractions and suggestions too.</p>`;
    return `<p class="rph"><b>Minute ${Math.round(a.m)}</b>${esc(when)} · <span class="rps rp-${a.state}">${a.state === "distract" && a.app ? `In ${esc(a.app)}` : RP_STATE[a.state]}</span></p>
      <div class="tiles">${tile("Studied", dur(a.studied), "so far")}${tile("Breaks", String(a.breaks), a.breaks && !a.breakMin ? "the first just started" : `${dur(a.breakMin)} in all${a.awayMin ? `, ${dur(a.awayMin)} away` : ""}`)}${tile("In distractions", dur(a.distractMin), "not counted as study")}${tile("Longest stretch", dur(a.longest), "of study so far")}${meter}</div>${evs}`;
  }
  // the replay must never break the page it sits on: any error leaves it out (or stops it) and the rest still draws
  function replayHtml(s) { try { return replayHtml2(s); } catch (err) { rpStop(); console.warn("replay", err); return ""; } }
  function replayHtml2(s) {
    if (!RP || !s || s.remote) return ""; // a phone's copy has no timeline to replay
    const total = RP.end(s); if (!(total > 0)) return "";
    if (rp.id !== s.id) { rpStop(); rp.id = s.id; rp.m = 0; }
    const m = clampN(rp.m, 0, total), pc = (x) => clampN((x / total) * 100, 0, 100);
    const c = RP.clean(s); // the bar is drawn from the checked copy, so a damaged entry can't break it
    const cues = c.cueLog.map((x) => `<span class="rpc" style="left:${pc(x.at)}%"></span>`).join("");
    return `<section class="card rp" aria-label="Replay this session" data-attn="v2-replay"><h2>Replay this session</h2>
      <p class="fine">Drag along the session to see how it went, minute by minute. It shows what happened and changes nothing.</p>
      <div class="rpw"><div class="track sbar rpbar" aria-hidden="true"><span class="done" style="width:100%"></span>
        ${c.brk.map((b) => `<span class="${b.from === "pause" ? "fill paused" : "fill"}" style="left:${pc(b.at)}%;width:${Math.max(1.2, pc(b.len))}%"></span>`).join("")}${c.dis.map((d) => `<span class="dis" style="left:${pc(d.at)}%;width:${Math.max(1.2, pc(d.len))}%"></span>`).join("")}${cues}
        <span class="rph-line" id="v-rp-line" style="left:${pc(m)}%"></span></div>
        <input id="v-rp" class="rpin" type="range" min="0" max="${total}" step="1" value="${m}" aria-label="Minute of the session" aria-valuetext="Minute ${m} of ${total}"><span class="rphit" aria-hidden="true"></span></div>
      <div class="row rpr">${btn("‹ Back", "rp-prev", "ghost sm")}${btn(rp.timer ? "Pause" : "Play", "rp-play", "ghost sm")}${btn("Next ›", "rp-next", "ghost sm")}<span class="fine rpt">${total} min</span></div>
      <div id="v-rp-out" aria-live="${rp.timer ? "off" : "polite"}">${replayOut(s, m)}</div></section>`;
  }
  // moves the playhead and redraws only the readout, so dragging stays smooth
  function rpSet(m) { try { rpSet2(m); } catch (err) { rpStop(); console.warn("replay", err); } }
  function rpSet2(m) {
    const s = rpSession(); if (!s || !RP) return rpStop();
    const total = RP.end(s); if (!(total > 0)) return rpStop();
    rp.m = clampN(Math.round(m), 0, total);
    const inp = document.getElementById("v-rp"), line = document.getElementById("v-rp-line"), out = document.getElementById("v-rp-out");
    if (inp) { inp.value = String(rp.m); inp.setAttribute("aria-valuetext", `Minute ${rp.m} of ${total}`); }
    if (line) line.style.left = `${clampN((rp.m / total) * 100, 0, 100)}%`;
    if (out) out.innerHTML = replayOut(s, rp.m);
    if (rp.m >= total) rpStop();
  }
  function rpStop() { if (rp.timer) { clearInterval(rp.timer); rp.timer = 0; const b = document.querySelector('[data-s="rp-play"]'), o = document.getElementById("v-rp-out"); if (b) b.textContent = "Play"; if (o) o.setAttribute("aria-live", "polite"); } }
  function rpPlay() {
    const s = rpSession(); if (!s || !RP) return;
    if (rp.timer) return rpStop();
    if (rp.m >= RP.end(s)) rp.m = 0;
    const b = document.querySelector('[data-s="rp-play"]'), o = document.getElementById("v-rp-out"); if (b) b.textContent = "Pause";
    if (o) o.setAttribute("aria-live", "off"); // a screen reader isn't read every tick while it plays
    // stops by itself if you leave the page, open another session or the card is gone
    rp.timer = setInterval(() => { const x = rpSession(); if (!x || x.id !== rp.id || !document.getElementById("v-rp")) return rpStop(); rpSet(rp.m + 1); }, 120);
  }
  function rpJump(dir) {
    const s = rpSession(); if (!s || !RP) return; rpStop();
    let marks; try { marks = RP.marks(s); } catch (err) { return console.warn("replay", err); }
    const to = dir > 0 ? marks.find((x) => x > rp.m) : [...marks].reverse().find((x) => x < rp.m);
    rpSet(to != null ? to : dir > 0 ? RP.end(s) : 0);
  }

  // ---------- one day, opened from Week (2026-12-08, Heramb: "when one clicks on a day he should be able to see the
  // full analytics and analysis of the day"). The night before, the day's studying and distractions added up from its
  // sessions, and the day against the middle of their other study days in the last 4 weeks (3 needed). Plain code.
  const DAY_NEED = 3;
  const daySessions = (k) => logList().filter((s) => L.dayOf(s.startAt) === k && shownS(s)).sort((a, z) => a.startAt - z.startAt);
  function dayStats(list) {
    const kept = list.reduce((a, s) => a + (s.minutes || 0), 0), planned = list.reduce((a, s) => a + planBase(s), 0);
    const rec = list.filter((s) => Array.isArray(s.brk)), dRec = list.filter(watched);
    return { n: list.length, kept, planned, pct: planned ? Math.round((Math.min(kept, planned) / planned) * 100) : 0,
      breaks: list.reduce((a, s) => a + (s.breaks || 0), 0), taken: list.reduce((a, s) => a + (s.taken || 0), 0),
      suggested: list.reduce((a, s) => a + (s.arm === "pomodoro" ? s.cues || 0 : s.offers != null ? s.offers : s.cues || 0), 0),
      away: rec.length ? Math.round(rec.reduce((a, s) => a + s.brk.filter((b) => b.from === "away").reduce((x, b) => x + b.len, 0), 0)) : null,
      distract: dRec.length ? dRec.reduce((a, s) => a + (s.distractMin || 0), 0) : null };
  }
  function drawDay() {
    const k = daySel, all = nights(), n = all.find((x) => x.date === k), u = L.usual(all, k), list = daySessions(k), d = dayStats(list);
    const back = `<header class="sub"><button type="button" class="back" data-s="day-back">‹ Week</button>${DEMO ? `<span class="smp">sample</span>` : "<span></span>"}</header>`;
    const [y, m, dd] = k.split("-").map(Number), title = new Date(y, m - 1, dd).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    // the night before
    const src = n ? (n.edited ? "You edited it." : bandSrc(n.src) ? `From your ${srcName(n.src)}.` : DEMO ? "Sample night, made up." : n.src === "mac" ? "Typed on your Mac." : "You typed it.") : "";
    const nightTxt = !n ? (PHONEVIEW && !DEMO ? "No night for this day. Only sleep typed on your Mac reaches this phone." : "No night logged for this day.")
      : u.mid == null ? `Halftime learns your usual night after ${u.need} nights (it has ${u.n} before this one).`
      : n.sleepMin <= u.mid - L.SHORT_BY ? `A shorter night: ${hm(u.mid - n.sleepMin)} under your usual ${hm(u.mid)} (the middle of your nights in the 28 days before).`
      : `A usual night: your usual is ${hm(u.mid)} (the middle of your nights in the 28 days before). Shorter means 45 min or more under it.`;
    const nightCard = `<section class="card" data-attn="v2-day-night"><h2>The night before</h2>${n ? `<p class="dbig">${sleepShort(n.sleepMin)}</p>` : ""}<p class="fine sh">${nightTxt}${src ? ` ${src}` : ""}</p>
      ${PHONEVIEW ? "" : `<p class="fine"><button type="button" class="link sm" data-s="night-edit" data-v="${k}">${n ? "Edit this night" : "Add this night"}</button></p>`}</section>`;
    if (!list.length) return `${back}<p class="kick">Your day</p><h1 class="title">${esc(title)}</h1>${nightCard}<section class="card"><h2>Studying</h2><p class="fine sh">No sessions on this day.</p></section>`;
    const row = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    const studyCard = `<section class="card" data-attn="v2-day-study"><h2>Studying</h2><p class="dbig">${d.kept}<small>of ${d.planned} min planned</small></p>
      <div class="keptbar" role="img" aria-label="${d.pct}% of the day's plan studied"><i style="width:${d.pct}%"></i></div>
      <dl class="dl">${row("Sessions", d.n)}${row("Breaks", `suggested ${d.suggested} · taken ${d.taken}`)}${d.away != null && (MAC || d.away) ? row(`Away from ${MAC ? "the Mac" : "the computer"}`, d.away ? dur(d.away) : "none") : ""}${d.distract != null ? row("In distraction apps", d.distract ? dur(d.distract) : "none") : ""}</dl></section>`;
    // distractions by app or site, summed over the day's sessions
    const per = new Map(), seen = new Map();
    for (const s of list) for (const [a, x] of s.apps || []) { if (a === "Other") continue; per.set(a, (per.get(a) || 0) + x); seen.set(a, (seen.get(a) || 0) + 1); }
    const top = [...per].sort((a, z) => z[1] - a[1]);
    const disCard = d.distract == null ? "" : `<section class="card" data-attn="v2-day-distract"><h2>Distractions</h2><p class="fine sh">${!d.distract ? "None on this day." : top.length ? top.map(([a, x]) => `${esc(a)} ${x} min${seen.get(a) > 1 ? ` (${seen.get(a)} sessions)` : ""}`).join(", ") + "." : `${dur(d.distract)} in distraction apps (${PHONEVIEW ? "which ones stays on your Mac" : "which ones wasn't recorded"}).`}</p>${top.length && !DEMO ? `<p class="fine">Names kept on ${here} only.</p>` : ""}</section>`;
    // the day against the middle of their other study days in the last 4 weeks
    const since = L.addDays(todayKey(), -27), others = [...new Set(logList().filter(shownS).map((s) => L.dayOf(s.startAt)))].filter((x) => x !== k && x >= since).map((x) => dayStats(daySessions(x)));
    const mid = (f) => { const v = others.map(f).filter((x) => x != null); return v.length >= DAY_NEED ? Math.round(L.median(v)) : null; };
    const cmpRows = others.length >= DAY_NEED ? [row("Of your plan", `${d.pct}% · usually ${mid((o) => o.pct)}%`), row("Minutes studied", `${d.kept} · usually ${mid((o) => o.kept)}`),
      row("Breaks taken", `${d.taken} · usually ${mid((o) => o.taken)}`), d.distract != null && mid((o) => o.distract) != null ? row("In distractions", `${d.distract ? dur(d.distract) : "none"} · usually ${mid((o) => o.distract) ? dur(mid((o) => o.distract)) : "none"}`) : ""].join("") : "";
    const cmpCard = `<section class="card" data-attn="v2-day-compare"><h2>Compared with your usual day</h2>${cmpRows ? `<dl class="dl">${cmpRows}</dl><p class="fine">“Usually” is the middle of your other ${plural(others.length, "study day")} in the last 4 weeks. A pattern to notice, not a cause.</p>` : `<p class="fine sh">Not enough data yet: this compares after ${DAY_NEED} other study days in the last 4 weeks (you have ${others.length}).</p>`}</section>`;
    const sessCard = `<section class="card" data-attn="v2-day-sessions"><h2>Sessions</h2><ul class="log">${list.map((s) => `<li><button type="button" class="srow2" data-s="sess-open" data-v="${esc(s.id)}"><span class="when">${esc(clock(s.startAt))}</span><span><b>${esc(s.plan || "Study session")}</b><br><span class="what">${esc(sessLine(s))}</span></span><span class="chev" aria-hidden="true">›</span></button></li>`).join("")}</ul></section>`;
    return `${back}<p class="kick">Your day</p><h1 class="title">${esc(title)}</h1>${nightCard}${studyCard}${disCard}${cmpCard}${sessCard}
      <p class="foot">Added up in plain code from the sessions saved ${onHere}${DEMO ? " (sample data, synthetic)" : ""}. A wellness tool, not medical advice.</p>`;
  }

  // ---------- Week: seven pairs of halves, the link, your sessions
  // Week on the Mac (2026-12-06): minutes in distraction apps and sites during sessions, last 7 days, by name. The Mac
  // app keeps them; this card shows them and nothing sends them anywhere.
  function weekDistract() {
    if (!MAC || !appsWeek || (!distractOn() && !appsWeek.total)) return "";
    const top = appsWeek.items.slice(0, 3).map(([n, m]) => `${esc(n)} ${m} min`).join(", ");
    return `<section class="card" data-attn="v2-week-distract"><h2>Distractions, last 7 days</h2>
      <p class="ls">${appsWeek.total ? `<b>${dur(appsWeek.total)}</b> in your distraction apps and websites during sessions${top ? `: ${top}${appsWeek.items.length > 3 ? `, and ${appsWeek.items.length - 3} more` : ""}` : ""}.` : "None during your sessions this week."}</p>
      <p class="fine">Kept on this Mac only. A pattern to notice, not a cause: it doesn't change your break score. Some apps can be part of studying: untick one in Settings, or tap “was for studying” after a session.</p></section>`;
  }
  // Sync on Week (Raghavan, 2026-12-10: "I wanted it in the week tab"): when a tracker is connected, one row above the
  // nights saying when they last came in, with the same Sync button as Today
  function weekSync() {
    if (!cloudOn()) return "";
    const c = cloudCache(band()), m = c ? Math.round((Date.now() - c.at) / MIN) : null;
    const when = m == null ? "not synced yet" : m < 1 ? "synced just now" : m < 60 ? `synced ${m} min ago` : m < 1440 ? `synced ${Math.round(m / 60)} h ago` : `synced ${Math.round(m / 1440)} d ago`;
    return `<div class="wsync"><p class="fine">Nights from your ${esc(cloud().name)} · ${when}</p>${syncBtn()}</div>`;
  }
  function drawWeek() {
    const all = nights(), log = logList().filter(shownS), link = L.compute({ nights: all, sessions: log }), t = todayKey();
    const days = Array.from({ length: 7 }, (_, i) => L.addDays(t, -i));
    const maxKept = Math.max(60, ...days.map((k) => log.filter((s) => L.dayOf(s.startAt) === k).reduce((a, s) => a + s.minutes, 0)));
    const rows = days.map((k) => {
      const n = all.find((x) => x.date === k), u = L.usual(all, k), sess = log.filter((s) => L.dayOf(s.startAt) === k);
      const kept = sess.reduce((a, s) => a + s.minutes, 0), planned = sess.reduce((a, s) => a + s.planned, 0);
      const nw = n ? clampN((n.sleepMin / 600) * 100, 3, 100) : 0, uw = u.mid != null ? clampN((u.mid / 600) * 100, 0, 100) : null;
      const short = n && u.mid != null && n.sleepMin <= u.mid - L.SHORT_BY;
      const aria = `${dayLabel(k)}: ${n ? "slept " + sleepText(n.sleepMin) + (n.edited ? ", edited" : "") + (short ? ", a shorter night" : "") : "no sleep logged"}; ${sess.length ? `kept ${kept} of ${planned} min` : "no studying"}. Tap to ${n ? "change" : "add"} the night.`;
      // the date and the studied bar open the day (2026-12-08); the night cell still edits the night
      return `<li class="pair"><button type="button" class="pd" data-s="day-open" data-v="${k}" aria-label="${esc(`Open ${dayLabel(k)}: the night, the sessions and how the day went`)}">${k === t ? "Today" : esc(dayLabel(k))}</button>
        ${PHONEVIEW ? `<span class="pn" aria-label="${esc(aria.replace(/ Tap to (change|add) the night\.$/, ""))}">${n ? `<span class="bar${short ? " short" : ""}"><i style="width:${nw}%"></i>${uw != null ? `<em style="left:${uw}%"></em>` : ""}</span><b>${sleepShort(n.sleepMin)}</b>` : `<span class="dash">–</span>`}</span>`
          : `<button type="button" class="pn ned" data-s="night-edit" data-v="${k}" aria-label="${esc(aria)}">${n ? `<span class="bar${short ? " short" : ""}"><i style="width:${nw}%"></i>${uw != null ? `<em style="left:${uw}%"></em>` : ""}</span><b>${sleepShort(n.sleepMin)}${n.edited ? `<small class="edt">edited</small>` : ""}</b>` : `<span class="dash">–</span><b class="add">Add</b>`}</button>`}
        ${sess.length ? `<button type="button" class="pk" data-s="day-open" data-v="${k}" aria-label="${esc(`${dayLabel(k)}: studied ${kept} of ${planned} min. Open the day`)}"><span class="bar day"><i style="width:${clampN((kept / maxKept) * 100, 3, 100)}%"></i></span><b>${kept}<small> min</small></b></button>` : `<span class="pk"><span class="dash">–</span></span>`}</li>`;
    }).join("");
    const linkBlock = link.state === "ready" && link.hidePct ? `<p class="early">Early</p><p class="ls">${esc(link.sentence)}</p>`
      : link.state === "ready"
      ? `<div class="cmp"><div><span>After shorter nights</span><b>${link.shorter.done}%<small> of plan done</small></b><em>${plural(link.shorter.n, "day")}</em></div><div><span>After usual nights</span><b>${link.usualSide.done}%<small> of plan done</small></b><em>${plural(link.usualSide.n, "day")}</em></div></div>${link.early ? `<p class="early">Early result</p>` : ""}<p class="ls">${esc(link.sentence)}</p>`
      : link.state === "one_side" ? `<p class="ls">${esc(link.sentence)}</p>`
      : `<div class="prog" role="img" aria-label="${esc(link.progress.text)}">${Array.from({ length: link.progress.need }, (_, i) => `<i class="${i < link.progress.have ? "on" : ""}"></i>`).join("")}</div><p class="ls">${esc(link.sentence)}</p>`;
    // every study day after a logged night is a result on its own, from day one (testers, 2026-12-01)
    const pairsNew = link.pairs.slice().reverse(), dayRows = pairsNew.slice(0, daysAll ? pairsNew.length : 7).map((p) => { const d = dayTotals(p);
      return `<li><span class="dd">${p.date === t ? "Today" : esc(dayLabel(p.date))}</span><span class="dn">${sleepShort(p.sleepMin)} night · ${p.short ? "shorter" : "usual"}${d.finished ? ` · ${d.finished === p.sessions ? "finished" : `${d.finished} of ${p.sessions} finished`}` : ""}</span><b>${d.kept}<small> of ${d.planned} min · ${d.done}%</small></b></li>`; }).join("");
    const daysBlock = dayRows ? `<ul class="days" aria-label="Your study days so far">${dayRows}</ul><p class="fine">Each day you study after a logged night: the minutes you studied of the minutes you planned, and how much of the plan got done.${link.state === "ready" && !link.hidePct ? (pairsNew.length > 7 && !daysAll ? ` The two averages above are the averages of all ${pairsNew.length} days' percentages; the last 7 are shown.` : " The two averages above are the averages of these percentages.") : ""} Minutes added with Extend don't count against the plan.${pairsNew.length > 7 ? ` <button type="button" class="link sm" data-s="days-all">${daysAll ? "Show the last 7" : `Show all ${pairsNew.length}`}</button>` : ""}</p>` : "";
    // a row opens that session's own page (2026-12-08); ten at first, then all of them
    const sessRows = log.slice(0, sessAll ? log.length : 10).map((s) => `<li><button type="button" class="srow2" data-s="sess-open" data-v="${esc(s.id)}"><span class="when">${esc(dayName(s.startAt))}<br>${esc(clock(s.startAt))}</span><span><b>${esc(s.plan || "Study session")}</b><br><span class="what">studied ${s.minutes} of ${Math.max(1, s.planned - (s.extended || 0))} min${s.extended ? ` (+${s.extended} added)` : ""} · ${plural(s.breaks, "break")}${s.distractMin ? ` · ${s.distractMin} min distracted` : ""}${s.awayN ? ` · out of view ${s.awayN}×` : ""} · ${s.arm === "pomodoro" ? "fixed timer" : "Halftime timing"}${s.qa ? " · test" : ""}</span></span><span class="chev" aria-hidden="true">›</span></button></li>`).join("");
    return `${topbar("Your last seven days")}
      <h1 class="title">Your week</h1>
      ${weekSync()}
      <section class="card" data-attn="v2-week-pairs"><div class="phead"><span></span><span>Night</span><span>Studied (of planned)</span></div><ul class="pairs">${rows}</ul>
        <p class="fine">The red tick is your usual night (after 7 nights). An outlined bar is a shorter night: 45 min or more under your usual. ${PHONEVIEW ? `Tap a day to see how it went.${DEMO ? "" : " Nights here are the ones typed on your Mac; change them there."}` : "Tap a day to see how it went, or a night to change it; an edited night says “edited”."}</p></section>
      ${(() => { const h = sleepHistory(); return h ? `<section class="card" data-attn="v2-week-sleep"><h2>Your sleep, last 4 weeks</h2><div class="cmp three"><div><span>Usual night</span><b>${h.usual != null ? sleepShort(h.usual) : "–"}</b><em>the middle of your nights</em></div><div><span>Last ${plural(h.n7, "night")}</span><b>${h.avg7 != null ? sleepShort(h.avg7) : "–"}</b><em>on average</em></div><div><span>Shorter nights</span><b>${h.shortN}</b><em>45+ min under usual</em></div></div>
        <p class="fine">${plural(h.n, "night")} ${h.src ? `from your ${h.src}` : "you logged"}.</p></section>` : ""; })()}
      <section class="card" data-attn="v2-week-link"><h2>How your sleep affects your studying</h2>${linkBlock}${daysBlock}${lapWeek() ? `<p class="fine">${esc(lapWeek())} Laptop minutes are a team test.</p>` : ""}
        <button type="button" class="link sm" data-s="how" aria-expanded="${howOpen}">${howOpen ? "Hide how it's worked out" : "How it's worked out"}</button>
        ${howOpen ? `<div class="how"><p>Plain code compares two numbers. For each day you studied, it takes the minutes you kept on the timer (breaks left out) against the minutes you planned. It splits those days by the night before: <b>shorter</b> (45 min or more under your usual) or <b>usual</b>. Your usual is the middle night of the 28 days before, once there are 7.</p><p>It needs ${L.NEED_NIGHTS} logged nights and ${L.NEED_DAYS} study days after them, and ${L.PCT_SIDE} on each side before it compares them, and it always says how many it rests on. An edited night counts as you set it. AI summaries, if you turn them on, only describe these numbers. Method: ${esc(link.v)}.</p></div>` : ""}</section>
      ${weekDistract()}
      <section class="card" data-attn="v2-week-sessions"><h2>Sessions</h2>${log.length ? `<ul class="log">${sessRows}</ul><p class="fine">Tap a session to see how it went.${log.length > 10 ? ` <button type="button" class="link sm" data-s="sess-all">${sessAll ? "Show the last 10" : `Show all ${log.length}`}</button>` : ""}</p>` : `<p class="fine">${PHONEVIEW ? "None yet. Sessions you run on your Mac show here." : "None yet. Start one from Today."}</p>`}</section>
      <p class="foot">${PHONEVIEW && !DEMO ? "Sessions and typed nights shared from your Mac. " : typedNights().length || whoopNights().length ? `Nights and sessions are kept ${onHere}.` : ""} A wellness tool, not medical advice.</p>`;
  }

  // ---------- first run: consent and the band question
  // What's saved (C1, 2026-12-01): every item in exactly one place, "the Halftime team's server" or "this Mac / phone"
  function consentList() {
    const li = (b, t) => `<li><b>${b}</b> ${t}</li>`;
    return `<div class="where2"><section class="card"><h2>Sent to the Halftime team's server</h2><ul class="clist">
        ${li("Your sessions.", "Start and end, the length you planned, your breaks, and what you tapped on each suggestion (including Busy or Not tired yet).")}
        ${MAC ? li("Time away from this Mac.", "When a session's 5-minute-or-longer breaks away from the keyboard and trackpad start and end, and when the screen locks or the Mac sleeps.") : ""}
        ${MAC ? li("Distraction minutes.", "If you pick distraction apps or websites: the total minutes in them per session. Never which app or site.") : ""}
        ${PHONE ? li("Out of view.", "How many times, and how long, Halftime was out of view during a session. Never which app.") : ""}
        ${li("Your answers.", "The sleep hours you type, which sleep tracker you have, how tired you say you are, studied-before-Halftime minutes, two taps after a suggested break, your check-in, and a 10-question survey after a few sessions.")}
        ${li("How you use the app.", COMPUTER ? "Screens, clicks, scrolling, time on each screen and rough mouse paths." : "Screens, taps, scrolling, time on each screen and rough finger paths.")}
        ${li("Your device and IP address.", "The IP address is used only to limit spam and abuse. No location.")}
        ${li("When something goes wrong.", "Error messages, failed requests and repeated taps, so the team can fix them, and anything you send with Report a problem.")}
        ${li("Your account.", "Your name and email from Google sign-in, when you joined, your consent choice and your settings, in a profile only Halftime's server can read. Events carry a coded number for you instead of your email.")}
        ${li("Your username.", "Kept on the server for everyone, so no two people share one. It's what others see instead of your name.")}
        ${li("The leaderboard.", "Your username, your study minutes per day in Halftime sessions and the points they earn, shown to other Halftime users.")}
        ${li("Community messages.", "What you post in the community chat, with your username: kept and shown to all Halftime users. Each message is checked by OpenAI's moderation model first, and once a day an AI reviews the day's messages together (only usernames and text are sent); a message it finds harmful is hidden, not deleted. Delete my data removes your messages.")}
        ${li("If you turn on AI session summaries:", "after each session, its numbers (minutes, breaks, sleep hours, your taps; never your name, email or notes) go to OpenAI to write the summary. Off unless you turn it on.")}
        ${li("If you turn on notifications:", PHONEVIEW ? "a push address for this phone, used only to send your Mac session's breaks. It carries your account's coded number, so your Mac can reach it." : `a push address for ${here}, used only to send your break.${MAC || COMPUTER ? " If a phone of yours asked for them, your sessions' breaks go to it too." : ""}`)}</ul></section>
      <section class="card"><h2>Kept only on ${here}</h2><ul class="clist">
        ${li("What you're working on.", "The \"Working on\" text.")}
        ${li("A tracker's readings.", `A WHOOP or Fitbit you connect: its nights, HRV and heart rate stay on ${here}. Halftime's server passes them from WHOOP or Google to you and keeps nothing; a session notes only that sleep came from a tracker.`)}
        ${li("Your nights and edits.", "The nights you type or edit in Week.")}
        ${MAC ? li("Which apps and websites distract you.", "The apps and sites you pick and the minutes in each one. To spot a picked site, the front tab's address is checked during a session and not kept.") : ""}
        ${li("The insights after each session.", "")}</ul>
      <p class="fine">Never collected anywhere: your keystrokes, screen, browsing history, messages, photos, contacts, Screen Time or location.${MAC ? " A website you pick is matched against the front tab during a session, and the address is never stored." : ""}</p></section></div>
      <section class="card"><h2>Good to know</h2><ul class="clist">
        ${li("Your break is plain code.", "Halftime computes your break with plain code. If you turn on AI summaries, the numbers from a session (never your name, email or notes) are sent to OpenAI to write the summary.")}
        ${li("Your timing.", "Each session uses the timing you pick: Halftime's timing, a fixed timer (25/5, 50/10 or your own length), or \"Pick for me\", which picks Halftime's timing or 25/5 at random so the team can compare them.")}
        ${li("Who sees it.", "The four students on the project team, for the course report. How long it's kept isn't set yet.")}
        ${li("Wellness, not medicine.", "Halftime suggests study breaks. It doesn't diagnose or treat anything.")}
        ${li("You can stop any time.", `Settings → Delete my data removes everything from the server, including your profile, and from ${here}.`)}</ul></section>`;
  }
  // ---------- "Sign in with Google" before anything else (2026-12-01); /api/me says who is signed in. Open to anyone since
  // 2026-12-10 (Heramb): signing in makes the account, no invite. The sample week (?demo=week) stays open without it.
  const ME = { known: false, signedIn: false, name: "", email: "" };
  const meCache = () => store.get("ht2-me", null);
  // REAL: who is really signed in while the sample runs (2026-12-11, Heramb: signed in on his phone, he saw the made-up
  // sample next to his real username on the leaderboard). The sample still runs as "signed in"; REAL only changes words.
  const REAL = { signedIn: false, name: "", username: "" };
  async function checkMe() {
    if (DEMO) {
      ME.known = true; ME.signedIn = true;
      try { const r = await (await fetch("/api/me", { cache: "no-store", credentials: "same-origin" })).json(); Object.assign(REAL, { signedIn: !!r.signedIn, name: r.name || "" }); } catch {}
      if (REAL.signedIn) draw();
      return;
    }
    try {
      const r = await (await fetch("/api/me", { cache: "no-store", credentials: "same-origin" })).json();
      Object.assign(ME, { known: true, signedIn: !!r.signedIn, name: r.name || "", email: r.email || "" });
      { const c = store.get("ht2-remote", null); if (c && (!r.signedIn || c.email !== ME.email)) forgetRemote(); } // signed out, or someone else: not their sessions
      if (r.signedIn) store.set("ht2-me", { name: ME.name, email: ME.email, at: Date.now() }); else store.del("ht2-me");
      if (r.signedIn && r.settings && store.get("ht2-prefs", null) == null) store.set("ht2-prefs", r.settings); // a new device starts with your settings
      if (r.signedIn && joined() && !r.settings) syncPrefs(); // signed in and sharing, but no profile yet: /api/me makes it
    } catch { const c = meCache(); Object.assign(ME, { known: true, signedIn: !!c, name: c ? c.name : "", email: c ? c.email : "" }); } // offline: trust the last answer
  }
  const firstName = () => (ME.name || "").split(" ")[0];
  // the phone's copy of your sessions: on sign-in, when the app comes back (at most once a minute), and Check again
  async function loadRemote(force) {
    if (!PHONEVIEW || DEMO || !ME.signedIn || REMOTE.busy || (!force && Date.now() - REMOTE.tried < 60000)) return;
    REMOTE.busy = true; REMOTE.tried = Date.now(); if (booted && force) draw();
    try {
      const res = await fetch("/api/me?op=sessions", { cache: "no-store", credentials: "same-origin" });
      const r = await res.json().catch(() => ({}));
      if (r.ok && Array.isArray(r.sessions)) { Object.assign(REMOTE, { sessions: r.sessions, at: r.at || Date.now(), state: "ok" }); store.set("ht2-remote", { at: REMOTE.at, email: ME.email, sessions: REMOTE.sessions }); }
      else REMOTE.state = r.off ? "off" : res.status === 401 ? "signin" : "error";
    } catch { REMOTE.state = "offline"; }
    REMOTE.busy = false;
    if (force) toast(REMOTE.state === "ok" ? `Up to date: ${plural(REMOTE.sessions.length, "session")} from your Mac.` : REMOTE.state === "off" ? "The team's server isn't connected here." : "Couldn't reach the server. Try again in a minute.");
    if (booted && (tabView() || ["sess", "day", "settings"].includes(view))) draw();
  }
  function forgetRemote() { store.del("ht2-remote"); store.del("ht2-relay"); Object.assign(REMOTE, { state: "idle", at: 0, sessions: [], tried: 0 }); }
  function drawMacOnly() {
    return `<header class="top"><p class="brand"><span class="dot" aria-hidden="true"></span>Halftime</p></header>
      <h1 class="title">Halftime runs in the Mac app.</h1>
      <p class="lead">It counts your study minutes and breaks from your Mac, so it needs Halftime for Mac. Ask the team for it.</p>
      <section class="note"><h2>Just looking?</h2><p>The sample week works here.</p><div class="row"><a class="btn ghost sm" href="/v2?demo=week">See a sample week</a></div></section>
      <p class="foot">A class project (BINF 4070). A wellness tool, not medical advice.</p>`;
  }
  // "Request access" (2026-12-01): kept as an optional "Ask the team" note; since 2026-12-10 sign-in is open to
  // anyone (Heramb), so nobody needs to be added by hand.
  // The email they'll sign in with (for a Fitbit, the Google account it's on), their tracker, and a note go to
  // /api/me?op=request; the team reads them in /admin → Requests.
  const REQ = { tracker: "", email: "", temail: "", note: "", busy: false, error: "", open: false };
  const reqSent = () => store.get("ht2-requested", null);
  function requestForm(source) {
    const sent = reqSent();
    if (sent) return `<p class="lead">Thanks. Your request for <b>${esc(sent.email)}</b> is in. The team will add you and email you when you're in. Then come back and sign in.</p>
      <p class="fine"><button type="button" class="link sm" data-s="rq-again">Use a different email</button></p>`;
    const chip = (v, l) => `<button type="button" class="chip" data-s="rq-tracker" data-v="${v}" aria-pressed="${REQ.tracker === v}">${l}</button>`;
    return `<label class="fl" for="rq-email">Your Google email</label>
      <input id="rq-email" class="input" type="email" inputmode="email" autocomplete="email" placeholder="you@gmail.com" value="${esc(REQ.email)}">
      <p class="fine">The one you'll sign in with.${REQ.tracker === "fitbit" ? " Use the Google account your Fitbit is on." : ""}</p>
      <p class="fl">Your sleep tracker</p>
      <div class="row" role="group" aria-label="Your sleep tracker">${chip("whoop", "WHOOP")}${chip("fitbit", "Fitbit")}${chip("none", "Neither yet")}</div>
      ${REQ.tracker === "none" ? `<p class="fine">Halftime needs a WHOOP or a Fitbit to time your breaks. Ask now, and connect one before your first session.</p>` : ""}
      ${REQ.tracker === "whoop" ? `<label class="fl" for="rq-temail">Email on your WHOOP account <span class="opt-t">if different</span></label><p class="fine">WHOOP lets Halftime connect only accounts the team has added to its test list, so the team needs this one.</p>
        <input id="rq-temail" class="input" type="email" inputmode="email" autocomplete="off" value="${esc(REQ.temail)}">` : ""}
      <label class="fl" for="rq-note">Anything else? <span class="opt-t">optional</span></label>
      <input id="rq-note" class="input" maxlength="300" autocomplete="off" placeholder="e.g. I study late, mostly orgo" value="${esc(REQ.note)}">
      <input id="rq-web" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" aria-label="Leave this empty" style="position:absolute;left:-9999px;width:1px;height:1px">
      <div class="go" style="margin-top:14px">${btn(REQ.busy ? "Sending…" : "Request access", "rq-send", "big")}</div>
      ${REQ.error ? `<p class="fine qa" role="alert">${esc(REQ.error)}</p>` : ""}
      <p class="fine">We use this only to add you to the test and to tell you when you're in. To stop spam, we also keep the IP address it came from.</p>`;
  }
  async function sendRequest(source) {
    if (REQ.busy) return;
    const email = REQ.email.trim();
    if (!email) { REQ.error = "Add the Google email you'll sign in with."; return draw(); }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { REQ.error = "That email doesn't look right. Check it and try again."; return draw(); }
    if (!REQ.tracker) { REQ.error = "Pick your sleep tracker, or Neither yet."; return draw(); }
    REQ.busy = true; REQ.error = ""; draw();
    try {
      const r = await fetch("/api/me?op=request", { method: "POST", headers: { "content-type": "application/json", "x-halftime": "1" },
        body: JSON.stringify({ email, tracker: REQ.tracker, tracker_email: REQ.temail, note: REQ.note, source, website: (document.getElementById("rq-web") || {}).value || "" }) });
      if (r.ok) { store.set("ht2-requested", { email, at: Date.now() }); sev("access_request", REQ.tracker, { source }); REQ.email = REQ.temail = REQ.note = ""; }
      else REQ.error = r.status === 429 ? "Too many requests from here. Try again in an hour." : r.status === 400 ? "That email doesn't look right. Check it and try again." : "That didn't go through. Please try again in a minute.";
    } catch { REQ.error = "You seem to be offline. Try again when you're connected."; }
    REQ.busy = false; draw();
  }
  // open sign-up (2026-12-10, Heramb): no invite and no "Ask to join" form any more; the first sign-in makes the account.
  // (The "Ask the team" form only shows once someone opens it; nobody is turned away at sign-in any more.)
  const reqOpen = () => REQ.open || !!REQ.error;
  function drawSignin() {
    if (!ME.known) return `<p class="lead center" aria-live="polite">Checking your sign-in…</p>`;
    return `<header class="top"><p class="brand"><span class="dot" aria-hidden="true"></span>Halftime</p></header>
      <h1 class="title">${PHONEVIEW ? "Your Mac's study sessions, on your phone." : "Halftime tells you when to take a study break, and why."}</h1>
      <p class="lead">${PHONEVIEW ? "Halftime runs on your Mac. Sign in here with the same Google account to see your sessions and get your Mac's breaks on this phone." : "Anyone can join: students, athletes and researchers. Sign in with Google and your account is made right away."}</p>
      <div class="go">${btn("Sign in with Google", "signin", "big")}
        <p class="fine">Halftime gets your name and email from Google, only to make your account. Not your Gmail, contacts or files.</p></div>
      ${reqOpen() ? `<section class="card" id="request" style="margin-top:22px"><h2>Ask the team</h2>${requestForm(MAC ? "app" : "signin")}</section>` : ""}
      <p class="fine center" style="margin-top:16px"><a class="link sm" href="/v2?demo=week">Or look around a sample week first</a></p>
      <p class="foot">A class project (BINF 4070). A wellness tool, not medical advice.</p>`;
  }
  // three plain lines before the full list (Heramb, 2026-12-08). The full list below stays open and unchanged.
  const consentShort = () => `<section class="card" data-attn="v2-consent-short"><h2>In short</h2><ul class="clist">
      <li><b>Sent to the team's server if you join:</b> your sessions and breaks, your answers, how you use the app, your profile (name, email, settings), and your username and points on the leaderboard.</li>
      <li><b>Kept only on ${PHONEVIEW ? "your Mac" : here}:</b> your tracker's readings, the nights you type and what you're working on.</li>
      <li><b>Never collected:</b> your keystrokes, screen, browsing history, messages, photos, contacts or location.</li></ul>
      <p class="fine">Use it without sharing and nothing is shared from ${here}. Everything is listed below.</p></section>`;
  function drawConsent() {
    const c = consent();
    return `<header class="sub"><button type="button" class="back" data-s="consent-back">‹ Back</button><span>${stepTag("consent", "Class project · BINF 4070")}</span></header>
      <h1 class="title">${consentOld() ? "What's saved has changed" : c ? "What's collected" : PHONEVIEW ? "Before you turn this on" : "Before your first session"}</h1>
      <p class="lead">${consentOld() ? "Since you last chose, Halftime added usernames, a leaderboard and a community chat (checked by AI for anything unkind). Please choose again." : "Halftime is a student prototype, and this is a class test of it. If you join, this is everything it saves."}</p>
      ${PHONEVIEW && !DEMO ? `<section class="note" data-attn="v2-consent-phone"><h2>On this phone</h2><p>This phone runs no sessions: it shows what your Mac shared. Agreeing here lets it record how you use the app, and keep a push address so your Mac's breaks can reach it. The address carries the coded number for your account, never your name or email.</p></section>` : ""}
      ${consentShort()}
      ${consentList()}
      <div class="stick">${btn(c && c.choice === "agree" && !consentOld() ? "Keep sharing" : "Agree and join", "consent-yes", c && !consentOld() ? "big ghost" : "big")}${btn(c && c.choice === "decline" && !consentOld() ? "Keep not sharing" : "Use it without sharing", "consent-no", "ghost")}</div>`;
  }
  function drawBand() {
    const on = trackerOk() && SPEED === 1 ? band() : ""; // N18: say which one is connected now
    const opt = (k, label, sub) => `<button type="button" class="opt" data-s="band" data-v="${k}" aria-current="${on === k}"><b>${label}${on === k ? " · connected" : ""}</b><span>${sub}</span></button>`;
    return `<header class="sub"><button type="button" class="back" data-s="band-back">‹ Back</button><span>${stepTag("band", "Sleep tracker")}</span></header>
      <h1 class="title">Connect your sleep tracker</h1>
      <p class="lead">Halftime needs your sleep to time your breaks, so it works with a connected WHOOP or Fitbit. ${MAC ? "" : "A WHOOP 4.0 without a membership can still sync over Bluetooth on a laptop."}</p>
      <div class="opts">${opt("whoop", "WHOOP", "Connect your WHOOP account (needs an active membership): sleep, HRV, resting heart rate")}
        ${opt("fitbit", "Fitbit", "Connect through Google: Halftime reads your sleep, resting heart rate and HRV, nothing else")}
        </div>
      <p class="fine">Both sign-ins are in testing: Fitbit works only for Google accounts the team has added, and WHOOP for up to 10 members. You can change this in Settings.</p>`;
  }

  // sleep can be typed exactly, as well as stepped by 15 minutes (Raghavan, 2026-12-05)
  const sleepTyper = (pre, min) => `<p class="typed"><label for="${pre}-h">Or type it:</label> <input id="${pre}-h" class="input num sm" type="number" inputmode="numeric" min="0" max="14" value="${Math.floor(Math.round(min) / 60)}" aria-label="Hours"> h <input id="${pre}-m" class="input num sm" type="number" inputmode="numeric" min="0" max="59" value="${Math.round(min) % 60}" aria-label="Minutes"> min</p>`;
  const typedMin = (pre) => { const h = +((document.getElementById(pre + "-h") || {}).value || 0), m = +((document.getElementById(pre + "-m") || {}).value || 0); return clampN(Math.round((isFinite(h) ? h : 0) * 60 + (isFinite(m) ? m : 0)), 0, 840); };

  // ---------- setup (length; and last night if it isn't logged yet)
  // D6 (Ethan, day 4): very tired after a short night, one calm line before the session; their call, not a rule
  function tiredHint(d) {
    if (!(d.rating >= 4) || d.sleepSkip) return "";
    const n = nightFor(todayKey()), u = L.usual(nights(), todayKey());
    const short = n && (u.mid != null ? n.sleepMin <= u.mid - 90 : n.sleepMin < 360);
    if (!short) return "";
    return `<p class="note" style="margin-top:12px">A short night (${hm(n.sleepMin)}) and tired ${d.rating} of 5. A shorter plan may suit today, or a 20-minute rest before you start. Your call.${d.planned > 30 ? ` ${btn("Make it 30 min", "len", "ghost sm", 30)}` : ""}</p>`;
  }

  // ---------- the Plan Agent (2026-12-10, Raghavan: "add an agent"; design approved in chat). Code builds and scores
  // 2–4 plans with the break formula (assets/plan.js); with "AI study planner" on, the agent (/api/insight?op=plan)
  // looks up what it needs and picks one, and code checks the pick (_guard.js guardPlan). Off, offline, or a failed
  // check: the best-scoring plan, with reasons built in code. Facts are derived numbers only.
  const PL = window.HalftimePlan || null;
  let planAsk = { key: "", busy: false, pick: null, why: "" }, planT = 0;
  const freeMin = (d) => { const m = /^(\d\d):(\d\d)$/.exec((d && d.freeUntil) || ""); if (!m) return null; const now = new Date(), t = new Date(now); t.setHours(+m[1], +m[2], 0, 0); const x = Math.round((t - now) / MIN); return x >= 0 ? x : null; };
  function planCtx(d) {
    if (!PL || !NEW || !NEW.score || !d) return null;
    const now = Date.now(), key = todayKey(), have = nights().filter((n) => n.date !== key);
    const night = nightFor(key);
    const nts = d.sleepSkip ? have : [...have, { date: key, sleepMin: d.sleepMin, wakeMin: night ? night.wakeMin : null, hrv: night ? night.hrv : null, src: night ? night.src : undefined }];
    const inp = NEW.inputs({ nights: nts, key, rating: d.rating, nowMs: now, todayActiveMin: (d.prior || 0) + todaySessions().reduce((a, x) => a + (x.minutes || 0), 0) });
    const log = logList().filter((s) => !s.qa), recent = log.filter((s) => now - s.startAt < 14 * 864e5);
    const lens = log.slice(0, 10).map((s) => Math.max(1, s.planned - (s.extended || 0)));
    const usualLen = lens.length >= 3 ? PL.LENS.reduce((a, l) => (Math.abs(l - PL.median(lens)) < Math.abs(a - PL.median(lens)) ? l : a), 60) : null;
    const todayMin = Math.round(inp.A0), h = new Date(now).getHours(), sl = inp.sleep || {};
    const late = (h >= 23 || h < 5) && ((sl.lastShort || 0) >= 45 || todayMin >= 180 || (d.rating || 0) >= 4);
    const free = freeMin(d);
    const r = PL.plans({ F: NEW, inp, T: myT(), nowMs: now, freeMin: free, usualLen, todayMin, late });
    const at0 = NEW.at(0, inp);
    const facts = {
      sleep: d.sleepSkip ? {} : { last_night_min: Math.round(d.sleepMin), usual_min: sl.usual, under_usual_min: sl.usual != null ? Math.max(0, Math.round(sl.usual - d.sleepMin)) : undefined },
      today: { now: `${String(h).padStart(2, "0")}:${String(new Date(now).getMinutes()).padStart(2, "0")}`, studied_today_min: todayMin, hours_awake: at0.hoursAwake == null ? undefined : Math.round(at0.hoursAwake * 2) / 2, tired_rating: d.rating || undefined },
      calendar: free == null ? {} : { free_min: free, source: "typed" },
      history: usualLen == null ? {} : { usual_session_min: usualLen, sessions_14d: recent.length, breaks_suggested_14d: recent.reduce((a, s) => a + (s.cues || 0), 0), breaks_taken_14d: recent.reduce((a, s) => a + (s.taken || 0), 0) },
      plans: r.plans.map(({ tired_load, ...p }) => p), // eslint-disable-line no-unused-vars
    };
    return { ...r, facts, codeWhy: PL.reason(r.best, { plan_count: r.plans.length, free_min: free, debt_min: facts.sleep.under_usual_min || 0 }) };
  }
  const endsAt = (t) => { const [h, m] = t.split(":").map(Number), d = new Date(); d.setHours(h, m, 0, 0); if (d < Date.now() - 60000) d.setDate(d.getDate() + 1); return d.getTime(); };
  // what the AI's answer depends on, minus the clock (now and each plan's end move every minute; asking again each minute would waste calls)
  const planKey = (f) => JSON.stringify({ ...f, today: { ...f.today, now: undefined }, plans: f.plans.map((p) => [p.id, p.kind, p.length, p.first_break, p.score]) });
  const aiPlanOn = () => prefs().aiplan && ME.signedIn && !DEMO;
  function askPlan(ctx) {
    const key = planKey(ctx.facts);
    if (!aiPlanOn() || planAsk.key === key) return;
    planAsk = { key, busy: true, pick: null, why: "" };
    clearTimeout(planT);
    planT = setTimeout(async () => {
      let j = null;
      try { const r = await fetch("/api/insight?op=plan", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-halftime": "1" }, body: JSON.stringify({ facts: ctx.facts }) }); j = r.ok ? await r.json() : null; } catch { j = null; }
      if (planAsk.key !== key) return; // the inputs changed while it ran
      planAsk.busy = false;
      if (j && j.ok) planAsk.pick = { plan_id: j.plan_id, reasons: j.reasons, called: j.called || [] }; else planAsk.why = (j && (j.why || j.error)) || "offline";
      sev("plan_agent", j && j.ok ? "ai" : "code", { why: planAsk.why, called: (j && j.called || []).length }); // never the reasons
      if (view === "setup") draw();
    }, 600);
  }
  const TOOL_WORD = { get_sleep: "your sleep", get_today: "today so far", get_calendar: "your free time", get_history: "your last 2 weeks", get_plans: "the scored plans" };
  function agentCard(d) {
    const ctx = planCtx(d); if (!ctx || !ctx.best) return "";
    askPlan(ctx);
    const key = planKey(ctx.facts), ai = planAsk.key === key && planAsk.pick ? planAsk.pick : null;
    const chosen = (ai && ctx.plans.find((p) => p.id === ai.plan_id)) || ctx.best, why = ai ? ai.reasons : ctx.codeWhy;
    const title = (p) => p.kind === "rest" ? "Stop for tonight" : p.kind === "later" ? "Start after your next thing" : `${hm(p.length)}${p.first_break != null ? `, a break around minute ${p.first_break}` : ", no break"}`;
    const using = chosen.kind === "now" && d.planned === chosen.length;
    const others = ctx.plans.filter((p) => p !== chosen).map((p) => `<li><span>${esc(title(p))}</span><b>${p.score}</b></li>`).join("");
    const by = ai ? `Chosen by the AI planner from plans scored in code. It looked at ${ai.called.map((c) => TOOL_WORD[c]).filter(Boolean).join(", ")}; then code checked its pick and its reasons.`
      : aiPlanOn() && planAsk.key === key && planAsk.busy ? "Asking the AI planner…"
      : `Worked out in code: each plan scored with the break formula from your sleep, today's study${freeMin(d) != null ? ", your free time" : ""} and how tired you are.${aiPlanOn() && planAsk.why ? " The AI planner's answer didn't pass the checks, so this is the best-scoring plan." : ""}`;
    const act = chosen.kind === "now" ? btn(using ? "Using this plan" : "Use this plan", "plan-use", using ? "ghost sm on" : "ghost sm", chosen.id)
      : chosen.kind === "rest" ? btn("Stop for tonight", "plan-rest", "ghost sm") : "";
    return `<section class="card aplan" data-attn="v2-setup-plan"><h2>Suggested plan <span class="sc">${chosen.score}<small> of 100</small></span></h2>
      <p class="val">${esc(title(chosen))}</p>${chosen.ends_at ? `<p class="fine">Ends about ${esc(clock(endsAt(chosen.ends_at)))}${chosen.breaks > 1 ? `, with ${chosen.breaks} breaks` : ""}.</p>` : ""}
      <ul class="clist">${why.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="row">${act}</div>
      ${others ? `<details class="pother"><summary>Other plans</summary><ul class="pl">${others}</ul><p class="fine">Scores: 100 is the best plan for right now.</p></details>` : ""}
      <p class="freerow"><label for="v-free">Free until</label> <input id="v-free" class="input" type="time" value="${esc(d.freeUntil || "")}"> ${d.freeUntil ? btn("Clear", "free-clear", "link sm") : `<span class="fine">optional: when your next thing starts</span>`}</p>
      <p class="fine">${esc(by)}</p></section>`;
  }
  function drawSetup() {
    const d = draft, lens = [[30, "30 min"], [45, "45 min"], [60, "1 h"], [90, "1.5 h"], [120, "2 h"], [180, "3 h"]];
    const from = bandName() && band() !== "none" ? `from your ${esc(bandName())} app` : "";
    const sleepBlock = d.sleepSkip
      ? `<p class="val">Left out</p><p class="fine">Halftime goes on time alone, and says so.</p>${btn("Add my sleep", "sleep-unskip", "ghost sm")}`
      : cloudOn() && !d.sleepKnown && !d.sleepTouched // the tracker hasn't synced last night: use the earlier nights, or type it
        ? `<p class="val">Not synced yet</p><p class="fine">${cloudHint()}Until it does, Halftime uses your last nights.</p><div class="row">${syncBtn()}${btn("Type it instead", "sleep-type", "ghost sm")}${btn("Leave it out", "sleep-skip", "ghost sm")}</div>`
      : d.sleepKnown && !d.sleepEdit
        ? `<p class="val">${sleepText(d.sleepMin)}</p><p class="fine">${d.sleepSrc === "whoop4" ? "From your WHOOP 4.0, synced in this browser." : d.sleepSrc === "fitbit" ? "From your Fitbit, through Google." : d.sleepSrc === "whoop" ? "From your WHOOP." : "You logged it this morning."}</p><div class="row">${bandSrc(d.sleepSrc) ? "" : btn("Change", "sleep-edit", "ghost sm") + syncBtn()}${btn("Leave it out", "sleep-skip", "ghost sm")}</div>`
        : `<div class="stepper"><button type="button" data-repeat data-s="sleep-dec" aria-label="15 minutes less">−</button><p class="val" data-val="v-sleep" aria-live="polite">${sleepText(d.sleepMin)}</p><button type="button" data-repeat data-s="sleep-inc" aria-label="15 minutes more">+</button></div>${sleepTyper("v-sleep", d.sleepMin)}
           <p class="fine">${cloudHint()}${from ? `Type it ${from}.` : "A rough guess is fine."} It's saved for today's Week.</p><div class="row">${cloud() && !cloudOn() ? btn(`Connect ${cloud().name}`, "cloud-connect", "ghost sm") : ""}${syncBtn()}${btn("Leave it out", "sleep-skip", "ghost sm")}</div>`;
    const forcedArm = Qs.get("arm") === "halftime" || Qs.get("arm") === "pomodoro" ? Qs.get("arm") : null, tm = d.timer || "halftime";
    const arm = forcedArm || (tm === "halftime" ? "halftime" : tm === "pick" ? null : "pomodoro");
    const tw = timerWork(tm, d.own), timerHelp = forcedArm ? `Test link: this session uses ${forcedArm === "pomodoro" ? "the fixed 25/5 timer" : "Halftime's timing"}.`
      : tm === "halftime" ? "Halftime looks at your sleep, how long you've studied and how tired you say you are, and suggests a break with its reasons. Say Not now and it asks once more, 15 minutes later (10 if you say you're busy)."
      : tm === "pick" ? "Halftime picks its own timing or a fixed 25/5 timer at random, and says which. This helps the team compare the two."
      : `A break every ${tw} minutes (${brkFor(tw)} min long), whatever your night was.`;
    // simpler setup (Heramb, 2026-12-08): length, sleep and how tired first; timing, other study and "working on" under
    // More options, with a line that says what's set. It opens by itself when something there needs a look.
    const more = d.more != null ? d.more : (tm === "own" && !forcedArm) || !!(d.carried && d.plan);
    const moreLine = [forcedArm ? "Test link timing" : (TIMERS.find(([v]) => v === tm) || TIMERS[0])[1], d.prior ? `${hm(d.prior)} studied outside Halftime` : "", d.plan ? `working on ${d.plan}` : ""].filter(Boolean).join(" · ");
    return `<header class="sub"><button type="button" class="back" data-s="cancel-setup">‹ Today</button><span>New session</span></header>
      <h1 class="title">Ready when you are</h1>
      ${forcedArm || tm !== "halftime" ? "" : agentCard(d)}
      <section class="card" data-attn="v2-setup-length"><h2>How long?</h2><div class="row wrap">${lens.map(([m, l]) => chip(l, "len", d.planned === m, m)).join("")}</div></section>
      <section class="card" data-attn="v2-setup-sleep"><h2>Last night's sleep</h2>${sleepBlock}</section>
      ${arm !== "pomodoro" ? `<section class="card" data-attn="v2-setup-tired"><h2>How tired is your mind right now? <span class="opt-t">optional</span></h2>${rateRow("rate", d.rating)}
        <p class="fine">1 is not at all, 5 is extremely. You can change it during the session.</p>${tiredHint(d)}</section>` : ""}
      ${arm !== "pomodoro" ? `<p class="fine center"><a class="link sm" href="/how" data-attn="v2-setup-how">How sleep, tiredness and the time of day move your break →</a></p>` : ""}
      <div class="rows" style="margin-top:14px"><button type="button" class="srow" data-s="setup-more" aria-expanded="${more}" aria-controls="setup-more"><span><b>More options</b><small>${esc(moreLine)}</small></span><em>${more ? "Hide" : "Show"}</em></button></div>
      <div id="setup-more"${more ? "" : " hidden"}>
      <section class="card" data-attn="v2-setup-timer"><h2>Timing</h2>${forcedArm ? "" : `<div class="row wrap">${TIMERS.map(([v, l]) => chip(l, "timer", tm === v, v)).join("")}</div>`}
        ${tm === "own" && !forcedArm ? `<p class="ownrow"><label for="v-own">I usually focus for</label> <input id="v-own" class="input num" type="number" inputmode="numeric" min="10" max="120" step="5" value="${esc(String(d.own))}"> <span>min, then a break</span></p>` : ""}
        <p class="fine">${esc(timerHelp)}</p></section>
      <section class="card" data-attn="v2-setup-prior"><h2>Studied today outside Halftime <span class="opt-t">optional</span></h2>
        <div class="stepper"><button type="button" data-repeat data-s="prior-dec" aria-label="30 minutes less">−</button><p class="val" aria-live="polite">${d.prior ? hm(d.prior) : "None"}</p><button type="button" data-repeat data-s="prior-inc" aria-label="30 minutes more">+</button></div>
        <p class="fine">${todaySessions().length ? `Halftime already counts its own sessions today (${hm(todaySessions().reduce((a, x) => a + (x.minutes || 0), 0))}). ` : "Halftime counts its own sessions by itself. "}Add only what you did without it: lectures, a library session, homework. It brings the break a little sooner after a long day. Kept for today only.</p></section>
      <section class="card" data-attn="v2-setup-demo"><h2>Demo tools</h2>
        <button type="button" class="sw" role="switch" aria-checked="${ffOn()}" data-s="ff-tools"><span>Fast-forward control<br><small>Adds a control under the session timer that moves its clock ahead or back, for showing Halftime to someone. Sessions you move are marked as tests: they don't count toward your threshold, the leaderboard or the team's study numbers.</small></span><i></i></button></section>
      <section class="card"><h2><label for="v-plan">Working on</label> <span class="opt-t">optional</span></h2><input id="v-plan" class="input" maxlength="60" placeholder="e.g. Problem set 7" value="${esc(d.plan)}" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="off" enterkeyhint="done" aria-label="What are you working on"><p class="fine">${d.carried && d.plan ? `Picked up from your last session, which ended short of your plan. Change it if you've moved on.` : `Stays on ${here}.`}</p></section>
      </div>
      ${MAC && Mac.perm === "not_asked" ? `<p class="fine center">When you start, your Mac asks whether Halftime may send notifications. Choose <b>Allow</b>, so your break reaches you while you work in other apps.</p>` : ""}
      <div class="stick">${btn("Start the timer", "begin", "big")}</div>`;
  }

  // ---------- the session
  function lineHtml() {
    const now = Date.now(), endAt = realAt(Math.max(S.endMin, sessMin(now) + 1)), span = endAt - S.startAt, pct = (t) => clampN(((t - S.startAt) / span) * 100, 0, 100);
    const slots = [];
    (S.breaks || []).forEach((b) => slots.push(`<span class="fill${isBreak(b) ? "" : " paused"}" style="left:${pct(b.startAt)}%;width:${Math.max(1.2, pct(b.endAt || now) - pct(b.startAt))}%"></span>`));
    (S.distract || []).forEach((d) => slots.push(`<span class="dis"${d.app ? ` title="${esc(d.app)}"` : ""} style="left:${pct(d.startAt)}%;width:${Math.max(1.2, pct(d.endAt || now) - pct(d.startAt))}%"></span>`));
    if (S.arm === "pomodoro") for (let c = 0; c * PC() + PW() < S.endMin; c++) slots.push(`<span class="slot" style="left:${pct(realAt(c * PC() + PW()))}%;width:${Math.max(1.5, pct(realAt(c * PC() + PC())) - pct(realAt(c * PC() + PW())))}%"></span>`);
    if (S.arm === "halftime" && S.cue && S.cue.shownAt && !S.cue.done && S.cue.kind !== "keep") slots.push(`<span class="slot" style="left:${pct(now)}%;width:${Math.max(2, pct(now + (S.cue.breakMin * MIN) / SPEED) - pct(now))}%"></span>`);
    const over = sessMin(now) > S.endMin;
    return `<section class="line" aria-label="This session as a line, from ${clock(S.startAt)} to your planned end at ${clock(realAt(S.endMin))}">
      <div class="ll"><span>This session</span><span class="ol">${over ? "past your plan" : "to your planned end"}</span></div>
      <div class="track"><span class="done" style="width:${pct(now)}%"></span>${slots.join("")}<span class="nowm" style="left:${pct(now)}%"></span><span class="stop"></span></div>
      <div class="ticks"><span>${clock(S.startAt)}</span><span class="tn">now ${clock(now)}</span><span>${clock(realAt(S.endMin))}</span></div>
      <ul class="key" aria-label="What the colours mean"><li><i class="k-done"></i>Studied</li><li><i class="k-fill"></i>Break or time away</li>${(S.breaks || []).some((b) => !isBreak(b)) ? `<li><i class="k-paused"></i>Paused</li>` : ""}${(S.distract || []).length ? `<li><i class="k-dis"></i>Distractions</li>` : ""}<li><i class="k-slot"></i>${S.arm === "pomodoro" ? "Planned breaks" : "Suggested break"}</li><li><i class="k-now"></i>Now</li><li><i class="k-stop"></i>Planned end</li></ul></section>`;
  }
  function clockHtml() { const secs = Math.floor(studyMin() * 60), h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60; return `${h}:${String(m).padStart(2, "0")}<small><span class="secs">:${String(s).padStart(2, "0")}</span> studying</small>`; }
  function titleNow() {
    if (!S || !(view === "live" || view === "break")) return "Halftime";
    if (S.cue && S.cue.shownAt && !S.cue.done) return (S.cue.kind === "keep" && lateNight(S.cue.shownAt) ? "Stop for tonight?" : pastEnd(S.cue) ? "Time to wrap up" : { walk: "Short walk now?", break: "Take a break?", consider: S.cue.stop ? "Stop for tonight?" : "Consider a break?", keep: "Keep going.", pomo: `Take ${PB()}?` }[S.cue.kind] || "Halftime") + " · Halftime";
    if (S.brk && S.brk.from === "pause") return "Paused · Halftime";
    if (S.brk) { const left = Math.max(0, Math.round(((S.brk.endAt - Date.now()) * SPEED) / 1000)); return `Break ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} · Halftime`; }
    const secs = Math.floor(studyMin() * 60); return `${Math.floor(secs / 3600)}:${String(Math.floor((secs % 3600) / 60)).padStart(2, "0")} studying · Halftime`;
  }
  function paintClock() {
    document.title = titleNow();
    const c = root.querySelector("#v-clock"); if (c) c.innerHTML = clockHtml();
    const b = root.querySelector("#v-bleft"); if (b && S.brk && S.brk.from === "pause") { const up = Math.max(0, Math.round(((Date.now() - S.brk.startAt) * SPEED) / 1000)); b.textContent = `${Math.floor(up / 60)}:${String(up % 60).padStart(2, "0")}`; }
    else if (b && S.brk) { const left = Math.max(0, Math.round(((S.brk.endAt - Date.now()) * SPEED) / 1000)); b.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; }
    const now = Date.now(), nm = root.querySelector(".line .nowm"), dn = root.querySelector(".line .done"), tn = root.querySelector(".line .tn");
    if (nm && dn) { const endAt = realAt(Math.max(S.endMin, sessMin(now) + 1)), p = clampN(((now - S.startAt) / (endAt - S.startAt)) * 100, 0, 100); nm.style.left = p + "%"; dn.style.width = p + "%"; if (tn) tn.textContent = "now " + clock(now); }
    const sc = root.querySelector("#v-score"); if (sc && S.bf) sc.textContent = scoreLine();
    const st = root.querySelector(".stats"); if (st && Math.floor(now / 1000) % 5 === 0) st.outerHTML = statsHtml(); // the tiles follow the clock (every 5 s)
    const mt = root.querySelector("#v-meter"); if (mt && S.bf && !S.brk) { const m = Math.min(100, Math.round((fx().score(sinceBreakMin(now), S.bf.inp) / S.bf.T) * 100)); mt.style.width = m + "%"; mt.parentNode.classList.toggle("warm", m >= 80); const mn = root.querySelector("#v-meter-n"); if (mn) mn.innerHTML = m + "<small>%</small>"; }
    const pn = root.querySelector("#v-pomo"); if (pn && S.arm === "pomodoro") pn.textContent = pomoLine();
    const ol = root.querySelector(".line .ol"); if (ol) ol.textContent = sessMin(now) > S.endMin ? "past your plan" : "to your planned end";
  }
  const pomoLine = () => { const t = sessMin(), r = t % PC(); return r < PW() ? `Fixed timer: next break in ${Math.max(1, Math.ceil(PW() - r))} min.` : `Fixed timer: break time, ${Math.max(1, Math.ceil(PC() - r))} min left.`; };
  const pastEnd = (c) => c.kind === "keep" && S.endMin - sessMin(c.shownAt || Date.now()) < 1.5;
  const cueHead = (c) => (c.kind === "keep" && lateNight(c.shownAt || c.at) ? "Time to stop for tonight?" : pastEnd(c) ? "Time to wrap up." : { walk: "Short walk now?", break: "Take a 15-minute break?", consider: (c.shownAt ? c.stop : lateStop(c.at)) ? "Time to stop for tonight?" : "Consider a break?", keep: "Keep going.", pomo: `${PW()} minutes done. Take ${PB()}?` }[c.kind]);
  const lastBreakEnd = () => { const b = (S.breaks || []).filter((x) => x.endAt).pop(); return b ? b.endAt : S.startAt; };
  // break-v0: which inputs counted, in words, and the reason any one was left out
  const bfMissing = () => {
    const i = S.bf.inp, out = [];
    if (i.S == null) out.push(S.bf.skip ? "sleep (left out)" : "sleep (none logged)");
    if (i.F == null) out.push("tiredness (not rated)");
    if (i.H == null) out.push(i.hrv.why === "learning" ? `HRV (learning: ${i.hrv.have} of ${i.hrv.need} nights)` : "HRV (no WHOOP or Fitbit connected)");
    if (isTimed() && i.wakeMin == null) out.push("hours awake (no wake time)");
    return out;
  };
  const hm = (min) => { min = Math.round(Math.abs(min)); const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h${m ? " " + String(m).padStart(2, "0") + " min" : ""}` : `${m} min`; };
  function bfSureLine() {
    const miss = bfMissing(), mine = Math.abs(S.bf.T - BF.T0) > 0.001;
    // L12 (Ethan's re-test): back at 0.40 after a change, still say what moved it
    return `${mine ? `Your threshold is ${S.bf.T.toFixed(2)}, set by your last sessions.${tWhy() ? " " + tWhy() : ""}` : `Your threshold is ${BF.T0.toFixed(2)}${tWhy() ? `, back at its starting value. ${tWhy()}` : "."}`}${miss.length ? ` Not used: ${miss.join(", ")}.` : " Every input was used."}${takeRate()}`;
  }
  // D8 (Ethan, day 4): how often its suggestions were actually taken, from the last 14 days of real sessions (not QA-speed ones)
  function takeRate() {
    const n = (s) => (s.offers != null ? s.offers : s.cues || 0); // offers: first showings only (older sessions kept cues)
    const since = Date.now() - 14 * 864e5, l = logList().filter((s) => !s.qa && s.arm === "halftime" && s.startAt >= since && n(s) > 0);
    const sug = l.reduce((a, s) => a + n(s), 0), took = l.reduce((a, s) => a + Math.min(n(s), s.taken || 0), 0);
    return sug >= 3 ? ` In the last 2 weeks you took ${took} of the ${sug} breaks it suggested.` : "";
  }
  // break-v1's See why (12-research/break-decision-formula.md §1–2): active minutes, sleep pressure (which speeds up
  // row 1 and has no weight of its own), studied today, tiredness and HRV, each with its sum (assets/break.js v1.parts)
  function bfRowsV1(c) {
    const i = S.bf.inp, t = c && c.since != null ? c.since : sinceBreakMin(), p = V1.parts(t, i), pv = (k) => p.rows.find((x) => x.k === k), sl = i.sleep, hv = i.hrv;
    const adds = (k, value) => { const x = pv(k); return x.value == null ? "not used, so it adds 0" : `${value} = ${x.value.toFixed(3)} × ${x.w.toFixed(2)} = ${x.adds.toFixed(3)}`; };
    const B = p.rows.reduce((a, x) => a + x.adds, 0), earlier = Math.max(0, Math.round(i.A0 || 0)), D = pv("D"), rows = [];
    const ev = (k, v, m) => `<div class="ev"><span class="k">${k}</span><span class="v">${v}</span><span class="m">${m}</span></div>`;
    rows.push(ev("1 · Active study minutes since your last break", `${Math.round(t)} min`,
      `${MAC ? "this Mac · pauses under 5 min still count" : `${here}'s timer`}${S.bfWound ? ` · wound back by your ${S.bfWound}-min break` : ""} · ${Math.round(t)} ÷ ${Math.round(p.k)} = D* ${D.value.toFixed(3)} × 0.60 = ${D.adds.toFixed(3)}`));
    const sp = [`sleep debt: ${i.S == null ? (S.bf.skip ? "left out" : "no nights logged") : sl.debt > 0 ? `${debtTxt(sl)} less than ${sl.cappedAtFloor ? "7 h (your usual is under the 7 h floor)" : "your usual"} a night${sl.ownUsual ? "" : " (a 7 h stand-in until 5 more nights are logged)"} over ${sl.nights === 1 ? "last night" : `the last ${sl.nights} nights`} (S ${p.S.toFixed(2)})` : `no less than your usual (S ${(p.S || 0).toFixed(2)})`}`,
      `awake: ${p.W == null ? "no wake time from a tracker" : `${p.hoursAwake.toFixed(1)} h since your wake time (W ${p.W.toFixed(2)})`}`];
    rows.push(ev("2 · Sleep pressure (speeds up row 1)", `P ${p.P.toFixed(2)}`, `${sp.join(" · ")} · P is the larger of the two, so 90 min of load arrive at ${Math.round(p.k)} min`));
    rows.push(ev("3 · Studied today", dur(earlier + t), `${MAC ? "active minutes on this Mac" : "your sessions today"} · ${adds("L", `(${earlier + Math.round(t)} − 120) ÷ 240`)}`));
    rows.push(ev("4 · How tired you said you are", i.F == null ? "not rated" : `${S.bf.rating} of 5`, i.F == null ? "optional · not used, so it adds 0" : `${RATE_WORDS[S.bf.rating]} · ${adds("F", `(${S.bf.rating} − 1) ÷ 4`)}`));
    rows.push(ev("5 · HRV last night", i.H == null ? "not used" : `${hv.hrv} ms`, i.H == null ? (hv.why === "learning" ? `learning your usual: ${hv.have} of ${hv.need} nights` : "needs a WHOOP or Fitbit connected") : `your usual ${hv.usualHrv} ms, ${hv.z.toFixed(1)} SD · ${adds("H", `${(-hv.z).toFixed(1)} ÷ 2`)}`));
    rows.push(ev("How the moment was picked", `B ${B.toFixed(3)} · T ${S.bf.T.toFixed(2)}`, `B adds rows 1, 3, 4 and 5. When B reaches your threshold T, Halftime suggests a break. Formula ${V1.version}, plain code.`));
    return `<div class="evs">${rows.join("")}</div>`;
  }
  // break-v2's See why (04-agent-engine/alg-01-break-v2.md): the five terms, each with its sum, then length and moment
  const lenKey = (c) => (c.lenBy === "sleep" && S && S.bf && S.bf.inp && S.bf.inp.sleep && S.bf.inp.sleep.cappedAtFloor ? "sleepFloor" : c.lenBy);
  const LEN_WHY = { sleep: "you slept less than usual", sleepFloor: "you slept under 7 h", awake: "you've been awake a long time", late: "it's late at night", tired: "you said you're tired", day: "you've studied a lot today", time: "" };
  function bfRowsV2(c) {
    const i = S.bf.inp, t = c && c.since != null ? c.since : sinceBreakMin(), p = V2.parts(t, i), pv = (k) => p.rows.find((x) => x.k === k), sl = i.sleep, hv = i.hrv;
    const adds = (k, value) => { const x = pv(k); return x.value == null ? "not used, so it adds 0" : `${value} = ${x.value.toFixed(3)} × ${x.w.toFixed(2)} = ${x.adds.toFixed(3)}`; };
    const B = p.rows.reduce((a, x) => a + x.adds, 0), earlier = Math.max(0, Math.round(i.A0 || 0)), D = pv("D"), rows = [];
    const ev = (k, v, m) => `<div class="ev"><span class="k">${k}</span><span class="v">${v}</span><span class="m">${m}</span></div>`;
    const dm = Math.round(distractMin());
    rows.push(ev("1 · Active study minutes since your last break", `${Math.round(t)} min`,
      `${MAC ? "this Mac · pauses under 5 min still count" : `${here}'s timer`}${dm ? ` · ${dm} min in your distractions left out${appsText(S) ? ` (${appsText(S)})` : ""}` : ""}${S.bfWound ? ` · wound back by your ${S.bfWound}-min break` : ""} · ${Math.round(t)} ÷ ${Math.round(p.k)} = D* ${D.value.toFixed(3)} × 0.60 = ${D.adds.toFixed(3)}`));
    const sleepBaseNote = sl.cappedAtFloor ? " (7 h healthy floor)" : sl.ownUsual ? "" : " (7 h until 5 more nights are logged)";
    const sleepSource = sl.from === "last" ? "from last night" : sl.from === "prior" ? `carried from prior ${sl.nights} nights` : `accumulated over ${sl.nights} nights`;
    const sleepWhy = i.S == null ? (S.bf.skip ? "left out" : "no nights logged")
      : sl.debt > 0 ? `${hm(sl.debt)} shortfall vs ${hm(sl.usual)}${sleepBaseNote}, ${sleepSource} (S ${p.S.toFixed(2)})` : `no shortfall vs ${hm(sl.usual)} (S ${(p.S || 0).toFixed(2)})`;
    rows.push(ev("2 · Sleep pressure", `P ${p.P.toFixed(2)}`, `sleep: ${sleepWhy} · awake: ${p.W == null ? "no wake time from a tracker" : `${p.hoursAwake.toFixed(1)} h (W ${p.W.toFixed(2)})`}${p.C > 0 ? ` · biological night (C ${p.C.toFixed(2)})` : ""} · Two-Process P combines them and speeds up row 1 (90 min arrive at ${Math.round(p.k)}) · ${adds("P", "P")}`));
    rows.push(ev("3 · How tired you said you are", i.F == null ? "not rated" : `${S.bf.rating} of 5`, i.F == null ? "optional · not used, so it adds 0" : `${RATE_WORDS[S.bf.rating]} · ${adds("F", `(${S.bf.rating} − 1) ÷ 4`)}`));
    rows.push(ev("4 · Studied today", dur(earlier + t), `${MAC ? "active minutes on this Mac" : "your sessions today"}${priorToday() ? `, with ${hm(priorToday())} before Halftime` : ""} · ${adds("L", `(${earlier + Math.round(t)} − 120) ÷ 240`)}`));
    rows.push(ev("5 · HRV last night", i.H == null ? "not used" : `${hv.hrv} ms`, i.H == null ? (hv.why === "learning" ? `learning your usual: ${hv.have} of ${hv.need} nights` : "needs a WHOOP or Fitbit connected") : hv.z < -0.5 ? `your usual ${hv.usualHrv} ms, ${hv.z.toFixed(1)} SD · ${adds("H", `(${(-hv.z).toFixed(1)} − 0.5) ÷ 1.5`)}` : (hv.z > 0.5 ? `your usual ${hv.usualHrv} ms, ${hv.z.toFixed(1)} SD above (only lower HRV adds, so 0)` : `your usual ${hv.usualHrv} ms, ${hv.z.toFixed(1)} SD (within 0.5 SD of usual, so adds 0)`)));
    { const E = window.HalftimeEvidence, f = E && E.finding(c && c.lenBy && c.lenBy !== "time" ? c.lenBy : "time"), g = E && E.finding("length");
      if (f) rows.push(ev("Research behind it", f.strength, `${esc(f.text)} ${esc(f.source)} (evidence ${esc(f.e)})${g && c && c.breakMin > 10 ? ` · ${esc(g.text)} ${esc(g.source)}` : ""}`)); }
    rows.push(ev("How the moment and length were picked", `B ${B.toFixed(3)} · T ${S.bf.T.toFixed(2)}`, `B adds rows 1–5. When B reaches your threshold T (after at least 15 active min), Halftime suggests a break. ${c && c.breakMin ? `${c.breakMin} minutes${LEN_WHY[lenKey(c)] ? ` because ${LEN_WHY[lenKey(c)]}` : ""}: 10, 15 or 20 by composite fatigue load.` : ""} Formula ${V2.version}, plain code. Sleep counts most and HRV least, from the research.`));
    return `<div class="evs">${rows.join("")}</div>`;
  }
  function bfRows(c) {
    if (isV2()) return bfRowsV2(c);
    if (isV1()) return bfRowsV1(c);
    const i = S.bf.inp, since = c.since != null ? c.since : sinceBreakMin(), p = BF.parts(since, i), pv = (k) => p.find((x) => x.k === k);
    const calc = (k, label) => { const x = pv(k); return x.value == null ? "not used, so it adds 0" : `${label} = ${x.value.toFixed(3)} × weight ${x.w.toFixed(2)} = ${x.adds.toFixed(3)}`; };
    const B = BF.parts(since, i).reduce((a, x) => a + x.adds, 0);
    const sl = i.sleep, hv = i.hrv, rows = [];
    rows.push(`<div class="ev"><span class="k">1 · Time since your last break</span><span class="v">${dur(since)}</span><span class="m">${here}'s timer · ${calc("D", `${Math.round(since)} ÷ 90 min`)}</span></div>`);
    rows.push(`<div class="ev"><span class="k">2 · Sleep, last ${sl.nights || 3} nights</span><span class="v">${i.S == null ? "not used" : `${sleepText(sl.avg)} a night`}</span><span class="m">${i.S == null ? (S.bf.skip ? "you left sleep out" : "no nights logged") : `against your usual ${sleepText(sl.usual)}${sl.ownUsual ? "" : " (a 7 h stand-in until 5 more nights are logged)"}: ${sl.debt > 0 ? hm(sl.debt) + " less" : "no shortfall"} · ${calc("S", `${Math.max(0, sl.debt)} ÷ 120 min`)}`}</span></div>`);
    rows.push(`<div class="ev"><span class="k">3 · How tired you said you are</span><span class="v">${i.F == null ? "not rated" : `${S.bf.rating} of 5`}</span><span class="m">${i.F == null ? "optional · not used, so it adds 0" : `${RATE_WORDS[S.bf.rating]} · ${calc("F", `(${S.bf.rating} − 1) ÷ 4`)}`}</span></div>`);
    rows.push(`<div class="ev"><span class="k">4 · HRV last night</span><span class="v">${i.H == null ? "not used" : `${hv.hrv} ms`}</span><span class="m">${i.H == null ? (hv.why === "learning" ? `learning your usual: ${hv.have} of ${hv.need} nights` : "needs a WHOOP or Fitbit connected") : `your usual ${hv.usualHrv} ms, ${hv.z.toFixed(1)} SD · ${calc("H", `${(-hv.z).toFixed(1)} ÷ 2`)}`}</span></div>`);
    rows.push(`<div class="ev"><span class="k">How the moment was picked</span><span class="v">B ${B.toFixed(3)} · T ${S.bf.T.toFixed(2)}</span><span class="m">Break score B adds the four lines above. When B reaches your threshold T, Halftime suggests a break. Formula ${BF.version}, plain code.</span></div>`);
    return `<div class="evs">${rows.join("")}</div>`;
  }
  function sureLine() {
    if (S.bf) return bfSureLine();
    if (S.sleepSrc === "none") return "No sleep number, so this rests on time alone. A rough guess.";
    if (S.sleepSrc === "wearable") return "Based on this timer and last night's sleep from your WHOOP.";
    return "Based on this timer and the sleep you typed.";
  }
  function sourceRows() {
    if (S.bf) return bfRows(S.cue);
    const c = S.cue, since = lastBreakEnd(), rows = [];
    rows.push(`<div class="ev"><span class="k">1 · Time since your last break</span><span class="v">${dur(sessMin(c.shownAt || Date.now()) - sessMin(since))}</span><span class="m">${here}'s timer · ${since === S.startAt ? "started" : "last break ended"} ${clock(since)}</span></div>`);
    rows.push(`<div class="ev"><span class="k">2 · Sleep last night</span><span class="v">${S.sleepH == null ? "not given" : sleepText(S.sleepH * 60)}</span><span class="m">${S.sleepSrc === "wearable" ? "WHOOP 4.0, synced in this browser" : S.sleepSrc === "self" ? "you typed this" : "left out of this suggestion"}</span></div>`);
    rows.push(`<div class="ev"><span class="k">3 · Planned end</span><span class="v">${clock(realAt(S.planned))}</span><span class="m">the length you picked: ${dur(S.planned)}</span></div>`);
    const steps = (S.rule && S.rule.steps || []).map((s) => `${esc(s.text)}: ${esc(s.val)}`).join(" · ");
    rows.push(`<div class="ev"><span class="k">How the moment was picked</span><span class="v">rule ${RULE.version}</span><span class="m">${steps}. The same rule for everyone, in plain code.</span></div>`);
    return `<div class="evs">${rows.join("")}</div>`;
  }
  // the evidence finder's part of the card: one approved research finding for the main reason, with its source, and
  // what happened after your own past breaks (evidence.js; plain code, it can't invent a study)
  function evidenceHtml(reason) {
    const E = window.HalftimeEvidence; if (!E) return "";
    const f = E.finding(reason) || E.finding("time"), h = E.history(logList(), reason, nights());
    if (!f && !h) return "";
    return `<div class="evd" data-attn="v2-evidence"><p class="tag">Why it helps</p>${f ? `<p>${esc(f.text)} <a href="${esc(f.link)}" target="_blank" rel="noopener">${esc(f.source)}</a></p>` : ""}${h ? `<p class="mine">${esc(h.text)}</p>` : ""}</div>`;
  }
  function cardHtml() {
    const c = S.cue, now = c.shownAt || Date.now(), since = dur(sessMin(now) - sessMin(lastBreakEnd()));
    const late = c.via !== "app" && (now - c.at) * SPEED > 2 * MIN ? `waiting since ${clock(c.at)}` : "";
    const talk = ""; // "Talk to someone" removed (Heramb, 2026-12-01: "it's just useless")
    // "The reason" → which number (Anika, day 3: the team only learned "something" was off)
    if (wrongOpen === "which") return `<div class="status"><span>Halftime · you choose</span><span></span></div><h2 class="q q2">Which part looks off?</h2>
      <div class="rungs">${[["minutes", "The minutes", "Since my last break, or studied today"], ["sleep", "My sleep", "Last night, or less than usual"], ["tired", "How tired I am", "The tiredness I gave"],
        ...(S.bf && S.bf.inp && S.bf.inp.H > 0 ? [["hrv", "HRV", "Below my usual"]] : []), ["other", "Something else", "Another number or a source"]]
        .map(([v, b, l]) => `<button type="button" class="rung" data-s="wrong-which" data-v="${v}"><b>${b}</b><span>${l}</span></button>`).join("")}</div>
      <div class="links"><button type="button" data-s="wrong-open">Back</button></div>`;
    if (wrongOpen) return `<div class="status"><span>Halftime · you choose</span><span></span></div><h2 class="q q2">What looks wrong?</h2>
      <div class="rungs"><button type="button" class="rung" data-s="wrong" data-v="timing"><b>The timing</b><span>Too early, or too late</span></button><button type="button" class="rung" data-s="wrong" data-v="reason"><b>The reason</b><span>A number or a source is off</span></button><button type="button" class="rung" data-s="wrong" data-v="no_need"><b>I don't need a break</b><span>I'm in a good stretch</span></button></div>
      <div class="links"><button type="button" data-s="wrong-back">Back</button></div>`;
    if (c.kind === "pomo") return `<div class="status"><span>Fixed timer · ${dur(c.min)} in</span><span>${late || `${PW()} on, ${PB()} off`}</span></div>
      <h2 class="q">${PW()} minutes done. Take ${PB()}?</h2>
      <p class="why">This session uses a <b>fixed timer</b>${S.timer && S.timer !== "pick" && S.timer !== "qa" ? " you picked" : ""}, not Halftime's own timing: a break every ${PW()} minutes, whatever your night was.</p>
      <div class="acts"><button type="button" class="a yes" data-s="take">Start break</button><button type="button" class="a no" data-s="keep">Skip it</button></div>
      <div class="links"><button type="button" data-s="wrong-open">Looks wrong</button>${talk}</div>`;
    let evReason = "time"; // the card's main reason, for the evidence finder (evidence.js)
    if (c.kind === "consider") {
      const i = S.bf.inp, sinceC = dur(c.since != null ? c.since : sinceBreakMin()), bits = [];
      if (isTimed()) { // break-v1/v2: X active min, then only the parts that apply (numbers match the See why rows)
        const t = c.since != null ? c.since : sinceBreakMin(), p = fx().parts(t, i), fromS = p.P > 0 && (p.S || 0) >= (p.W || 0) && (p.S || 0) >= 0.35 * (p.C || 0), L = p.rows.find((x) => x.k === "L");
        const nL = isV2() ? 4 : 3, nF = isV2() ? 3 : 4; // the See why rows are numbered differently in v1 and v2
        if (p.P > 0 && fromS) bits.push(`you've built about <b>${debtTxt(i.sleep)}</b> of sleep debt${isV2() && i.sleep.from === "last" ? " last night" : debtOver(i.sleep)}<span class="nw">${num(2, "sleep pressure")}</span>`);
        if (p.P > 0 && !fromS && p.hoursAwake != null && (p.W || 0) > 0) bits.push(`you've been awake <b>${Math.floor(p.hoursAwake)} h</b><span class="nw">${num(2, "sleep pressure")}</span>`);
        else if (p.P > 0 && !fromS && (p.C || 0) > 0) bits.push(`it's late in your biological night<span class="nw">${num(2, "sleep pressure")}</span>`);
        // N6 (Ethan's re-test): the parts in See why's row order, so the numbers read 1, 2, 3, 4
        const lBit = L.value > 0 ? `you've studied <b>${hm(todayActiveMin())}</b> today<span class="nw">${num(nL, "studied today")}</span>` : null;
        const fBit = i.F > 0 ? `you rated your tiredness <b>${S.bf.rating} of 5</b><span class="nw">${num(nF, "how tired you said you are")}</span>` : null;
        for (const x of nL < nF ? [lBit, fBit] : [fBit, lBit]) if (x) bits.push(x);
        // the biggest reason after time itself: what the length was chosen for, else the largest raised input
        evReason = c.lenBy && c.lenBy !== "time" ? c.lenBy : p.P > 0.15 ? (fromS ? "sleep" : (p.W || 0) > 0 ? "awake" : "late") : (i.F || 0) >= 0.5 ? "tired" : L.value > 0.25 ? "day" : (i.H || 0) > 0.5 ? "hrv" : "time";
        if (i.H > 0) bits.push(`last night's HRV was below your usual<span class="nw">${num(5, "HRV last night")}</span>`);
        const real = c.real != null ? c.real : realSince(), carried = Math.round(t) - Math.round(real) >= 2; // a short break left part of the load
        // laptop minutes (team test): drift brings the card early when the score is close, and the card says so plainly
        const close = c.drift ? ` That's close to your break threshold, and <b>${esc(driftBit(c))}</b>, so it came a little early.` : "";
        const whyV1 = `You've been going <b>${Math.round(real)} active min</b> since ${S.bfFrom ? "your last break" : "you started"}${carried ? ` (that break was short, so Halftime still counts <b>${Math.round(t)} min</b> of load)` : ""}<span class="nw">${num(1, "active study minutes since your last break")}</span>${close ? `${bits.length ? `, and ${bits.join(", and ")}.` : "."}${close}` : bits.length ? `, and ${bits.join(", and ")}. Together that reaches your break threshold.` : ". On its own, that reaches your break threshold."}`;
        return consider(whyV1);
      }
      if (i.S > 0) bits.push(`over your last ${plural(i.sleep.nights, "night")} you slept about <b>${debtTxt(i.sleep)}</b> less than your usual<span class="nw">${num(2, "sleep, last nights")}</span>`);
      if (i.F > 0) bits.push(`you rated your tiredness <b>${S.bf.rating} of 5</b><span class="nw">${num(3, "how tired you said you are")}</span>`);
      if (i.H > 0) bits.push(`last night's HRV was below your usual<span class="nw">${num(4, "HRV last night")}</span>`);
      return consider(`You've been going <b>${sinceC}</b> since ${S.bfFrom ? "your last break" : "you started"}<span class="nw">${num(1, "time since your last break")}</span>${bits.length ? `, and ${bits.join(", and ")}. Together that reaches your break threshold.` : ". On its own, that reaches your break threshold."}`);
    }
    function consider(why) {
      if (notNowAsk) return `<div class="status"><span>Halftime · Not now</span><span>optional</span></div>
      <h2 class="q q2">What's going on?</h2>
      <div class="rungs"><button type="button" class="rung" data-s="notnow" data-v="busy"><b>Busy right now</b><span>Ask again in 10 minutes</span></button><button type="button" class="rung" data-s="notnow" data-v="not_tired"><b>Not tired yet</b><span>Breaks will come a little later next time</span></button></div>
      <div class="links"><button type="button" data-s="notnow" data-v="skip">Skip</button></div>`;
      // late at night, or very tired in the evening: stopping for tonight comes first, a break second (Anika, day 4)
      const stop = !!c.stop, h = new Date(c.shownAt || Date.now()).getHours(), lateH = h >= 23 || h < 5;
      const subq = stop ? `It's ${clock(c.shownAt || Date.now())}${S.bf.rating === 5 ? `${lateH ? " and" : ", and"} you said you're very tired (5 of 5)` : ""}. Stopping for tonight is often the better call. ${bedLine(bedtime())}${bedtime() ? " " : ""}A ${c.breakMin}-minute break is the other option.`
        : `${c.breakMin} minutes, away from the screen if you can. Back by ${clock(Date.now() + (c.breakMin * MIN) / SPEED)}.${isV2() && c.breakMin > 10 && LEN_WHY[lenKey(c)] ? ` Longer because ${LEN_WHY[lenKey(c)]}.` : ""}`;
      const acts = stop ? `<button type="button" class="a yes" data-s="stop-tonight">Stop for tonight</button><button type="button" class="a no" data-s="take">Take ${c.breakMin} min</button>`
        : `<button type="button" class="a yes" data-s="take">Start break</button><button type="button" class="a no" data-s="keep">Not now</button>`;
      return `<div class="status"><span>Halftime · ${isTimed() ? `${Math.round(c.real != null ? c.real : realSince())} active min` : `${dur(sessMin(c.at))} in`}</span><span>${late || (c.repeat ? "asking again" : "")}</span></div>
      <h2 class="q">${cueHead(c)}</h2><p class="subq">${subq}</p><p class="why">${why}</p>
      ${isV2() && !stop ? `<div class="row lens" role="group" aria-label="Break length">${[5, 10, 15, 20].map((m) => `<button type="button" class="chip" data-s="len-pick" data-v="${m}" aria-pressed="${c.breakMin === m}">${m} min</button>`).join("")}</div>` : ""}
      ${evidenceHtml(evReason)}
      <p class="sure"><span class="tag">How sure</span><span>${bfSureLine()}</span></p>
      ${whyOpen ? bfRows(c) : ""}
      <div class="acts">${acts}</div>
      <div class="links">${stop ? `<button type="button" data-s="keep">Not now</button>` : ""}<button type="button" data-s="why" aria-expanded="${whyOpen}">${whyOpen ? "Hide why" : "See why"}</button><button type="button" data-s="wrong-open">Looks wrong</button>${talk}</div>`;
    }
    const leftMin = S.endMin - sessMin(), atEnd = leftMin < 1.5;
    const nx = atEnd ? "you've reached your planned end" : `your planned end is in ${dur(leftMin)}`;
    const sleepBit = S.sleepH == null ? "" : `, on <b>${sleepText(S.sleepH * 60)}</b> of sleep<span class="nw">${num(2, "sleep last night")}</span>`;
    // one clock only: the planned end, as on the live screen (Anika, day 3: "66 isn't after 90")
    const night = c.kind === "keep" && lateNight(c.shownAt || Date.now()), bt = night ? bedtime() : null;
    const sub = night ? `It's ${clock(c.shownAt || Date.now())} and ${nx}. Stopping for tonight is often the better call. ${bedLine(bt)}`
      : c.kind === "keep" ? (pastEnd(c) ? "You're at your planned end. Stopping now is your break." : `Your planned end comes before your next break would, so the end is your break.`) : `${c.breakMin} minutes. Back by ${clock(Date.now() + (c.breakMin * MIN) / SPEED)}.`;
    const why = c.kind === "keep"
      ? `You've been going <b>${since}</b><span class="nw">${num(1, "time since your last break")}</span>${sleepBit}. But ${nx}, so a break now wouldn't fit. Finish up, then rest.`
      : `You've been going <b>${since}</b> without a break<span class="nw">${num(1, "time since your last break")}</span>${sleepBit}. ${cap(nx)},${atEnd ? ` so this ${c.kind === "walk" ? "walk" : "break"} can be your stopping point.` : ` so a ${c.kind === "walk" ? "walk" : "break"} fits.`}${S.rule && S.rule.late && c.kind === "break" ? " It's late, so the break is longer." : ""}`;
    return `<div class="status"><span>Halftime · session started ${dur(sessMin())} ago</span><span>${late || (c.snoozes ? "snoozed once" : "")}</span></div>
      <h2 class="q">${cueHead(c)}</h2><p class="subq">${sub}</p><p class="why">${why}</p>
      <p class="sure"><span class="tag">How sure</span><span>${sureLine()}</span></p>
      ${whyOpen ? sourceRows() : ""}
      <div class="acts">${night ? `<button type="button" class="a yes" data-s="stop-tonight">Stop for tonight</button><button type="button" class="a no" data-s="keep">Keep going</button>` : c.kind === "keep" ? `<button type="button" class="a yes" data-s="keep">OK</button><button type="button" class="a no" data-s="take-anyway">Break anyway</button>` : `<button type="button" class="a yes" data-s="take">Start ${c.kind === "walk" ? "walk" : "break"}</button><button type="button" class="a no" data-s="keep">Keep going</button>`}</div>
      <div class="links"><button type="button" data-s="why" aria-expanded="${whyOpen}">${whyOpen ? "Hide why" : "See why"}</button>${c.kind !== "keep" && c.snoozes < 1 && S.endMin - sessMin() - 10 >= c.breakMin + 2 ? `<button type="button" data-s="snooze">Snooze 10 min</button>` : ""}<button type="button" data-s="wrong-open">Looks wrong</button>${talk}</div>`;
  }
  // the live break score while studying, and when the next suggestion is due (S, F and H are fixed until re-rated)
  function scoreLine() {
    const c = S.cue, B = fx().score(sinceBreakMin(), S.bf.inp);
    // plain words while studying (2026-12-01 tour): when, not "break score 0.08 of 0.40"; the numbers live in See why
    if (!c || c.done) return "Halftime is done suggesting breaks for this session.";
    if (c.kind === "keep") return "You'll reach your planned end first, so that's your break.";
    const left = Math.max(1, Math.round(((c.at - Date.now()) * SPEED) / MIN));
    if (B >= S.bf.T) return `Halftime asks again at about ${clock(c.at)}.`;
    return `Your break comes at about ${clock(c.at)}, in about ${dur(left)} of study.`;
  }
  // "This session at a glance" (2026-12-05): live numbers from this session, worked out by code each second
  function statsHtml() {
    const now = Date.now(), sm = studyMin(now), dm = distractMin(now);
    // fixed timers keep no Halftime state (S.bf), so the stretch runs from the end of the last break, not from the start
    const lastEnd = S.bf ? 0 : (S.breaks || []).filter((b) => isBreak(b) && b.endAt && b.endAt <= now).reduce((a, b) => Math.max(a, b.endAt), 0);
    const real = S.bf ? realSince(now) : Math.max(0, sm - (lastEnd ? studyMin(lastEnd) : 0)), sinceBrk = S.bf ? !!S.bfFrom : !!lastEnd;
    const breakMin = (S.breaks || []).filter(isBreak).reduce((a, b) => a + Math.max(0, (Math.min(b.endAt || now, now) - b.startAt)), 0) * SPEED / MIN;
    const longest = (() => { let from = S.startAt, best = 0; for (const b of [...(S.breaks || [])].sort((a, z) => a.startAt - z.startAt)) { if (b.startAt > now) break; best = Math.max(best, b.startAt - from); from = Math.max(from, b.endAt || now); } return Math.max(best, now - from) * SPEED / MIN; })();
    const base0 = Math.max(1, S.planned - (S.extended || 0)); // N5: the starting plan, as on Done and in Week
    const pct = S.planned ? Math.min(100, Math.round((sm / base0) * 100)) : 0;
    let meter = "";
    if (S.bf) { const B = fx().score(sinceBreakMin(now), S.bf.inp), m = Math.min(100, Math.round((B / S.bf.T) * 100));
      // L11 (Ethan, day 4: "70% right after 25 minutes away"): say how much of it a break can't lower
      const base = Math.min(m, Math.round((fx().score(0, S.bf.inp) / S.bf.T) * 100));
      const note = base >= 10 ? `${base}% of it is last night's sleep, your tiredness and the day so far: a break doesn't lower that part. The rest fills as you study and drops after a break.` : "At 100% Halftime suggests a break. It fills as you study and drops after a break.";
      meter = `<div class="tile wide"><span class="tl">Break meter</span><b id="v-meter-n">${m}<small>%</small></b><span class="bar meter${m >= 80 ? " warm" : ""}"><i id="v-meter" style="width:${m}%"></i></span><span class="ts">${note}</span></div>`; }
    else if (S.pomo) meter = `<div class="tile wide"><span class="tl">Fixed timer</span><b>${PW()}/${PB()}</b><span class="ts">${PW()} min on, ${PB()} min off</span></div>`;
    const tile = (label, val, sub) => `<div class="tile"><span class="tl">${label}</span><b>${val}</b>${sub ? `<span class="ts">${sub}</span>` : ""}</div>`;
    return `<section class="stats" aria-label="This session at a glance" data-attn="v2-stats"><h2 class="sh">This session at a glance</h2><div class="tiles">
      ${meter}
      ${tile("Focus stretch", `${Math.round(real)}<small> min</small>`, `since ${sinceBrk ? "your last break" : "you started"} · longest ${Math.round(Math.max(longest, real))} min`)}
      ${tile("Of your plan", `${pct}<small>%</small>`, `${Math.round(sm)} of ${base0} min${S.extended ? ` (+${S.extended} added)` : ""}`)}
      ${(() => { const t = Math.round(todayActiveMin(now)); return tile("Studied today", t >= 60 ? `${Math.floor(t / 60)}<small> h</small>${t % 60 ? ` ${t % 60}<small> min</small>` : ""}` : `${t}<small> min</small>`, priorToday() ? `with ${hm(priorToday())} outside Halftime` : "all sessions today"); })()}
      ${tile("Breaks", `${(S.breaks || []).filter((b) => b.endAt && isBreak(b)).length}`, `${Math.round(breakMin)} min resting${distractOn() ? ` · ${Math.round(dm)} min in distractions${appsText(S, now) ? ` (${appsText(S, now)})` : ""}` : ""}`)}
    </div></section>`;
  }
  function feedbackHtml() {
    const f = S.fb, pick = (s, v, l, on) => `<button type="button" class="chip" data-s="${s}" data-v="${v}" aria-pressed="${on}">${l}</button>`;
    return `<section class="scard fb" role="region" aria-label="After your break" data-attn="v2-feedback">
      <div class="status"><span>After your break</span><span>2 taps · optional</span></div>
      <h2 class="q q2">Compared with before the break, your focus is…</h2>
      <div class="row">${[["better", "Better"], ["same", "Same"], ["worse", "Worse"]].map(([v, l]) => pick("fb-focus", v, l, f.focus === v)).join("")}</div>
      <p class="why">How tired is your mind now?</p>${rateRow("fb-rate", f.rating)}
      <p class="fine">${joined() ? "This helps the team check whether the break formula helps." : `Kept on ${here}, for your own record.`} It doesn't change this session's timing, except the tiredness answer.</p>
      <div class="acts">${f.focus || f.rating ? `<button type="button" class="a yes" data-s="fb-done">Save</button>` : `<span></span>`}<button type="button" class="a no" data-s="fb-skip">Skip</button></div></section>`;
  }
  function drawLive() {
    const c = S.cue, showing = c && c.shownAt && !c.done && cardOpen, pending = c && c.shownAt && !c.done && !cardOpen;
    const breaks = (S.breaks || []).filter((b) => b.endAt && isBreak(b)).length;
    const quiet = S.arm === "pomodoro" ? `<span id="v-pomo">${pomoLine()}</span>`
      : S.bf && (!c || c.done) ? (c && c.response === "take" ? "" : !c && S.endMin < 20 ? "This session is too short for a break suggestion. Halftime will stay quiet." : "Halftime is done suggesting breaks for this session.")
      : S.bf && !c.shownAt ? `<span id="v-score">${scoreLine()}</span>`
      : !S.cue ? "This session is too short for a break suggestion. Halftime will stay quiet."
      : c.done ? ({ take: "You took a break when Halftime suggested one.", keep: c.kind === "keep" ? "Halftime said to finish first. It's done for this session." : "You kept going. Halftime is done for this session.", wrong: "You flagged the suggestion. Thanks.", not_needed: "You already took a break, so Halftime will stay quiet.", ended: "" }[c.response] || "")
      : c.shownAt ? "Halftime has a suggestion for you." : "Halftime will speak up once, when a break would help.";
    return `<section class="hero${showing ? " dim" : ""}" aria-label="This session" data-attn="v2-clock">
        <p class="subj"><span>${esc(S.plan || "Study session")}</span><span>Started ${clock(S.startAt)}</span></p>
        <p class="clock" id="v-clock" role="button" tabindex="0" data-s="clock" aria-label="Where this session is">${clockHtml()}</p>
        <p class="since">${breaks ? `${plural(breaks, "break")} so far.` : "No break yet."} ${S.arm === "pomodoro" ? `Fixed ${PW()}/${PB()} timer.` : "Halftime's timing."}</p>
        <p class="fine quiet">${quiet}</p>
        ${pending ? btn("See the suggestion", "card-open", "ghost sm") : ""}
      </section>
      ${showing ? `<section class="scard" role="region" aria-label="Halftime's suggestion" aria-live="polite" data-attn="v2-card">${cardHtml()}</section>` : S.fb ? feedbackHtml() : lineHtml() + statsHtml()}
      ${showing || S.fb ? "" : `<section class="acts2">
        ${S.bf ? (rateOpen ? `<p class="ask">How tired is your mind right now?</p>${rateRow("rate-now", S.bf.rating)}<div class="row">${btn("Close", "rate-close", "ghost sm")}</div>`
          : `<p class="fine center">${S.bf.rating ? `Tiredness: ${S.bf.rating} of 5. ` : ""}<button type="button" class="link sm" data-s="rate-open">${S.bf.rating ? "Change it" : "How tired are you? Tap to rate"}</button></p>`) : ""}
        ${extendAsk ? `<p class="ask">Add time to this session?</p><div class="row">${btn("+15 min", "extend", "ghost", 15)}${btn("+30 min", "extend", "ghost", 30)}${btn("+60 min", "extend", "ghost", 60)}${btn("Cancel", "extend-cancel", "ghost")}</div>`
          : breakAsk ? `<p class="ask">How long a break?</p><div class="row">${btn("5 min", "break-5", "ghost")}${btn("15 min", "break-15", "ghost")}${btn("Cancel", "break-cancel", "ghost")}</div>`
          : endAsk ? `<p class="ask">End this session?</p><p class="fine">${studyMin() < 2 ? "Under 2 minutes in. You can discard it instead, and it won't count." : task().run ? (PHONE ? "Then three quick questions." : "Then two quick questions.") : (PHONE ? "Then two quick screens." : "Then one quick screen.")}</p><div class="row">${btn("End session", "end-yes", "")}${studyMin() < 2 ? btn("Discard", "end-discard", "ghost") : ""}${btn("Keep studying", "end-no", "ghost")}</div>`
          : `<div class="row two">${btn("Take a break", "break-ask", "ghost")}${btn("End session", "end-ask", "ghost")}</div><div class="row two">${btn("Pause", "pause", "ghost")}${btn("Extend", "extend-ask", "ghost")}</div>`}
        ${!COMPUTER && "wakeLock" in navigator && Push.state !== "on" ? `<button type="button" class="sw" role="switch" aria-checked="${wakeWanted}" data-s="wake"><span>Keep the screen on<br><small>So you see the suggestion on time without notifications</small></span><i></i></button>` : ""}
      </section>`}
      ${macNotifOff()}${ffHtml()}
      <p class="foot">${esc(deliveryLine())}${SPEED !== 1 ? ` Test speed ×${SPEED}.` : ""} <button type="button" class="link sm" data-s="report-open">Report a problem</button></p>`;
  }
  function drawBreak() {
    const b = S.brk;
    if (b.from === "pause") return `<section class="scard brk" role="region" aria-label="Paused" data-attn="v2-pause">
        <div class="status"><span>Paused</span><span>since ${clock(b.startAt)}</span></div>
        <p class="bleft" id="v-bleft" aria-live="off">0:00</p>
        <p class="why">The study clock is stopped. Resting 15 minutes or more resets it.</p>
        <div class="acts"><span></span><button type="button" class="a yes" data-s="break-end">Resume</button></div>
      </section>
      <section class="hero dim2" aria-label="This session"><p class="subj"><span>${esc(S.plan || "Study session")}</span><span>Started ${clock(S.startAt)}</span></p><p class="clock" id="v-clock">${clockHtml()}</p></section>
      ${lineHtml()}${ffHtml()}`;
    return `<section class="scard brk" role="region" aria-label="Break" data-attn="v2-break">
        <div class="status"><span>${b.from === "pomo" ? "Fixed timer · on a break" : b.from === "manual" ? "Your break" : "Halftime · on a break"}</span><span>back by ${clock(b.endAt)}</span></div>
        <p class="bleft" id="v-bleft" aria-live="off">0:00</p>
        <p class="why">Step away from the screen if you can. ${Push.state === "on" ? "You'll get a notification when it's over." : "Halftime will be here when you're back."}</p>
        <div class="acts">${b.from !== "pomo" && !b.plus ? `<button type="button" class="a no" data-s="plus5">+5 min</button>` : `<span></span>`}<button type="button" class="a yes" data-s="break-end">End break</button></div>
      </section>
      <section class="hero dim2" aria-label="This session"><p class="subj"><span>${esc(S.plan || "Study session")}</span><span>Started ${clock(S.startAt)}</span></p><p class="clock" id="v-clock">${clockHtml()}</p><p class="since">The study clock is paused while you're on a break.</p></section>
      ${lineHtml()}${ffHtml()}`;
  }
  function drawStale() {
    return `<h1 class="title">Still studying?</h1><p class="lead">This session started ${dur(sessMin())} ago, and ${S.awayLong ? `you left your Mac at ${clock(S.staleAt)}, ${dur(S.awayLong)} ago` : `Halftime was last open at ${clock(S.staleAt)}`}.</p>
      <div class="col">${btn("I stopped around " + clock(S.staleAt), "stale-stop", "big")}${btn("Still going", "stale-go", "ghost")}</div>`;
  }

  // ---------- check-in: 2 taps until the team picks the study task, then 3
  function drawCheckin() {
    const T = task(), c = checkin, total = (T.run ? 3 : 2) - (PHONE ? 0 : 1), n = (k) => (T.run ? k : k - 1);
    const head = (k, title) => `<p class="kick">Check-in · ${n(k)} of ${total}</p><h1 class="title">${title}</h1>`;
    if (c.step === "task") return `${head(1, esc(T.title))}<p class="lead">${esc(T.intro)}</p><div id="v-task"></div>
      <div class="col">${T.run ? btn("Start", "task-run", "big") + btn("Skip this", "task-skip", "ghost") : btn("Continue", "task-skip", "big")}</div>`;
    if (c.step === "place") {
      const fixed = S.arm === "pomodoro", noBreak = !fixed && !(S.cues > 0) && !(S.taken > 0), v = c.timing == null ? 0 : Math.round(c.timing * 100);
      const word = (x) => (x <= -60 ? "Too soon" : x <= -20 ? "A bit too soon" : x < 20 ? "Spot on" : x < 60 ? "A bit too late" : "Too late");
      const q2 = S.minutes < 10 ? "" : noBreak
        ? `<section class="card"><h2>No break was suggested. Should one have come?</h2><div class="row">${[["no", "No, I was fine"], ["yes", "Yes, I needed one"]].map(([k, l]) => `<button type="button" class="chip" data-s="needed" data-v="${k}" aria-pressed="${c.needed === k}">${l}</button>`).join("")}</div></section>`
        : `<section class="card"><h2>${fixed ? `Did the ${PW()}/${PB()} timer's breaks come at the right time?` : "Did the breaks come at the right time?"}</h2>
          <input id="v-timing" class="slider" type="range" min="-100" max="100" step="5" value="${v}" aria-label="Break timing, from too soon to too late" aria-valuetext="${word(v)}">
          <div class="sl-l"><span>Too soon</span><span>Spot on</span><span>Too late</span></div>
          <p class="fine" id="v-timing-w">${c.timing == null ? "Slide to answer, or leave it." : `${word(v)}. ${fixed ? "Thanks: it helps compare fixed timers with Halftime's timing." : word(v) === "Spot on" ? "Thanks. Your timing stays as it is." : "Halftime will adjust your breaks next time."}`}</p></section>`;
      return `${head(2, "How did this session go?")}
        <section class="card"><h2>Were you in a better place to study in this session?</h2><div class="row">${[["yes", "Yes"], ["no", "No"], ["unsure", "Can't say"]].map(([k, l]) => `<button type="button" class="chip" data-s="place" data-v="${k}" aria-pressed="${c.place === k}">${l}</button>`).join("")}</div>
          <p class="fine">Compared with how you usually study.</p></section>
        ${q2}
        <div class="col">${btn("Save", "ck-save", "big")}${btn("Skip", "ck-skip", "ghost")}</div>`;
    }
    return `${head(3, "How much did your phone pull you away?")}<p class="lead">Your honest guess. Halftime can't see other apps, so this is the part only you know.</p>
      <div class="col">${[["none", "Not at all"], ["little", "A little"], ["lot", "A lot"]].map(([v, l]) => `<button type="button" class="btn pick" data-s="pull" data-v="${v}">${l}</button>`).join("")}</div>`;
  }
  // ---------- insights after a session (C3): built in code; reworded by AI only if "AI session summary" is on
  // The inputs are derived numbers only (never the name, email, notes or app names): the same list /api/insight keeps.
  function insightInputs(s, place) {
    const n = nights().find((x) => x.date === L.dayOf(s.startAt)), u = L.usual(nights(), L.dayOf(s.startAt)), fb = (s.bf && s.bf.fb) || [];
    // L13: the plan they set at the start (Extend isn't a plan they missed), and only breaks they started (not time away or a pause)
    const o = { planned_min: Math.max(1, s.planned - (s.extended || 0)), studied_min: Math.min(s.minutes, 900), breaks: (s.breaks || []).filter((b) => b.endAt && isBreak(b) && b.from !== "away").length, suggested: s.cues || 0, taken: s.taken || 0,
      timing: s.arm === "pomodoro" ? "fixed" : "halftime", better_place: place || undefined };
    if (s.bf && s.bf.notNow) Object.assign(o, { busy: s.bf.notNow.busy, not_tired: s.bf.notNow.not_tired, skipped: s.bf.notNow.skip });
    if (s.distractMin != null && distractOn()) o.distraction_min = s.distractMin;
    // time away: the phone's out-of-view minutes, plus the Mac's away breaks (idle, lock, sleep), which live in breaks
    const awayBrk = Math.round((s.breaks || []).filter((b) => b.from === "away" && b.endAt).reduce((a, b) => a + ((b.endAt - b.startAt) * SPEED) / MIN, 0));
    if ((s.awayMin || 0) + awayBrk) o.away_min = Math.min(600, (s.awayMin || 0) + awayBrk);
    if (n && !(s.bf && s.bf.skip)) { o.sleep_min = Math.round(n.sleepMin); const own = ownUsual(L.dayOf(s.startAt), s.startAt); if (own != null || u.mid != null) o.usual_sleep_min = Math.round(own != null ? own : u.mid); }
    if (s.bf && s.bf.ratingStart) o.tired_start = s.bf.ratingStart;
    const last = fb.filter((f) => f.rating).pop(); if (last) o.tired_end = last.rating;
    if (fb.length) Object.assign(o, { focus_better: fb.filter((f) => f.focus === "better").length, focus_same: fb.filter((f) => f.focus === "same").length, focus_worse: fb.filter((f) => f.focus === "worse").length });
    if (priorToday()) o.studied_before_min = priorToday();
    for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
    return o;
  }
  async function askInsight(ins) {
    ins.busy = true;
    try {
      const r = await fetch("/api/insight", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-halftime": "1" }, body: JSON.stringify({ inputs: ins.inputs }) });
      const j = r.ok ? await r.json() : null;
      if (j && j.ok) { ins.text = { went_well: j.went_well, try_next: j.try_next }; ins.by = "ai"; }
      sev("insight", j && j.ok ? "ai" : "code", { why: j ? j.error || "" : String(r.status) }); // pass or fail only, never the text
    } catch { sev("insight", "code", { why: "offline" }); }
    ins.busy = false; if (view === "done") draw();
  }
  function insightHtml() {
    const t = insight && insight.text; if (!t) return "";
    return `<section class="card insights" data-attn="v2-insights"><h2>Insights</h2>
      <p class="il">What went well</p><ul class="ilist">${t.went_well.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <p class="il">To try next time</p><ul class="ilist">${t.try_next.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <p class="fine">${insight.busy ? "Writing your AI summary…" : insight.by === "ai" ? "Written by AI from this session's numbers only (never your name, email or notes), then checked in code." : "Built in code from this session's numbers."}</p></section>`;
  }
  // Done (2026-12-08, Heramb: "the done screen should show the full session summary"): this session against your
  // recent ones, in plain code. The median of up to 8 earlier sessions saved on this device (test-speed ones only
  // at test speed), at least 3 needed; each line names what it rests on. Neutral words: no praise, no blame, no cause.
  const DONE_N = 8, DONE_NEED = 3;
  const median = (a) => { const v = [...a].sort((x, z) => x - z), h = v.length >> 1; return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; };
  function recentCompare(e) {
    const prior = logList().filter((x) => x.id !== e.id && x.startAt < e.startAt && shownS(x) && (x.minutes || 0) > 0).slice(0, DONE_N);
    if (prior.length < DONE_NEED) return [{ na: true, t: `Not enough data yet: this needs ${DONE_NEED} earlier sessions (you have ${prior.length}).` }];
    const near = (a, b) => Math.abs(a - b) <= Math.max(2, b * 0.15); // minutes: within 15% (or 2 min) reads as "about your usual"
    const nearPct = (a, b) => Math.abs(a - b) <= 5; // share of the plan: within 5 points
    const basis = (n) => `median of your last ${plural(n, "session")} ${onHere}`;
    const out = [];
    { const u = Math.round(median(prior.map(planPct))), p = planPct(e);
      out.push({ t: nearPct(p, u) ? `You studied <b>${p}%</b> of your plan, about your usual (<b>${u}%</b>).` : `You studied <b>${p}%</b> of your plan; your usual is <b>${u}%</b>.`, b: basis(prior.length) }); }
    // distractions where the Mac was watching (both sides), else the longest stretch of study without a break
    const dp = prior.filter((x) => x.distractMin != null && (x.watch || (x.apps && x.apps.length)));
    if (e.distractMin != null && e.watch && dp.length >= DONE_NEED) {
      const u = Math.round(median(dp.map((x) => x.distractMin))), d = e.distractMin;
      out.push({ t: near(d, u) ? `<b>${dur(d)}</b> in distraction apps and sites, about your usual (<b>${dur(u)}</b>).` : `<b>${dur(d)}</b> in distraction apps and sites; your usual is <b>${dur(u)}</b>.`, b: basis(dp.length) });
    } else {
      const sp = prior.filter((x) => x.stretch > 0);
      if (e.stretch > 0 && sp.length >= DONE_NEED) { const u = Math.round(median(sp.map((x) => x.stretch)));
        out.push({ t: near(e.stretch, u) ? `Your longest stretch without a break, <b>${dur(e.stretch)}</b>, is about your usual (<b>${dur(u)}</b>).` : `Your longest stretch without a break was <b>${dur(e.stretch)}</b>; your usual is <b>${dur(u)}</b>.`, b: basis(sp.length) }); }
    }
    return out;
  }
  function compareHtml(e) {
    if (!e) return "";
    return `<section class="card" data-attn="v2-done-compare" id="v-compare"><h2>Compared with your recent sessions</h2>
      <ul class="pats">${recentCompare(e).map((p) => `<li><span class="pt${p.na ? " na" : ""}">${p.t}</span>${p.b ? `<span class="pb">${esc(p.b)}</span>` : ""}</li>`).join("")}</ul>
      <p class="fine">Worked out in plain code from sessions saved ${onHere}. A pattern to notice, not a cause.</p></section>`;
  }
  function drawDone() {
    const s = checkin.done; // the survey offer is gone (Heramb, 2026-12-01: "remove the survey offer")
    // the full summary (2026-12-08) is the session's own page (sessionCards, shared with Today ▸ Your sessions and
    // Week), read from the entry just saved in ht2-log, so Done and a past session look and count the same
    const e = logList().find((x) => x.id === s.id) || null;
    // N5 (Ethan's re-test): one plan number, the starting plan, as in Week and the insights; Extend shows beside it
    const ext = s.extended || 0, base = Math.max(1, (s.planned || 0) - ext);
    const pct = s.planned ? Math.round((Math.min(s.minutes, base) / base) * 100) : 0;
    const lk = L.compute({ nights: nights(), sessions: logList() }), tp = lk.pairs.find((p) => p.date === lk.today), tt = tp && dayTotals(tp);
    const dayLine = tp ? `<p class="fine">Today counts toward how your sleep affects your studying: after a ${tp.short ? "shorter" : "usual"} night (${sleepShort(tp.sleepMin)}), you've studied ${tt.kept} of ${tt.planned} planned min today. <button type="button" class="link sm" data-s="done-week">See your days ›</button></p>` : "";
    const timing = s.arm === "pomodoro" ? `fixed ${s.pomo ? `${s.pomo.work}/${s.pomo.brk}` : "25/5"} timer` : "Halftime's timing";
    const cards = e && typeof sessionCards === "function" ? sessionCards(e, { disExtra: reclassHtml(s, true) }) : "";
    return `<p class="kick">Session saved · ${esc(clock(s.startAt))} – ${esc(clock(s.endAt))} · ${timing}${s.plan ? ` · ${esc(s.plan)}` : ""}</p><h1 class="title">${s.minutes} of ${base} min studied${ext ? ` (+${ext} added)` : ""}</h1>
      <div class="keptbar" role="img" aria-label="${pct}% of your planned time kept"><i style="width:${pct}%"></i></div>
      ${cards ? `${s.minutes > s.planned || !joined() ? `<p class="fine">${s.minutes > s.planned ? `You went ${dur(s.minutes - s.planned)} past your plan. ` : ""}${joined() ? "" : "No session data was sent: you're not sharing."}</p>` : ""}`
        : `<p class="lead">${s.minutes > s.planned ? `You went ${dur(s.minutes - s.planned)} past your plan. ` : ""}${plural(s.breaks.filter(isBreak).length, "break")}${s.breaks.some((b) => !isBreak(b)) ? ` (and ${plural(s.breaks.filter((b) => !isBreak(b)).length, "pause")})` : ""}${s.distractMin ? `, ${dur(s.distractMin)} in distractions${appsText(s, s.endAt) ? ` (${appsText(s, s.endAt)})` : ""}, not counted as study` : ""}${s.awayN ? `, and ${dur(s.awayMin)} out of view (another app, or the screen locked)` : ""}. This session used <b>${timing}</b>.${joined() ? "" : " No session data was sent: you're not sharing."}</p>${reclassHtml(s)}`}
      ${s.ff ? `<p class="fine qa" data-attn="v2-done-ff">Fast-forwarded ${s.ff > 0 ? "+" : "−"}${dur(Math.abs(s.ff))} with the demo tools, so it's saved as a test.${s.bf && s.bf.Tafter != null ? ` Your threshold stays at ${s.bf.T.toFixed(2)}${s.bf.Tafter.toFixed(2) === s.bf.T.toFixed(2) ? " (this session's answers wouldn't have moved it)." : `; from this session's answers it would have moved to ${s.bf.Tafter.toFixed(2)}.`}` : ""}</p>` : ""}
      ${lapLine(s) ? `<p class="fine">${esc(lapLine(s))}</p>` : ""}
      ${cards}
      ${compareHtml(e)}
      ${dayLine}
      ${insightHtml()}
      <div class="col">${btn("Done", "done", "big")}</div>`;
  }
  // "That was for studying" (2026-12-06): Discord can be the study group. One tap per app or site moves its minutes in
  // this session back to study, on this device and in the server's total (a minutes-only event, never the name).
  // inCard: inside the Distractions card, which already says what was counted as study
  function reclassHtml(s, inCard) {
    const names = distractApps(s, s.endAt).filter(([a]) => a !== "Other");
    const moved = inCard ? [] : s.reclassed || [];
    if (!names.length && !moved.length) return "";
    return `<p class="fine" id="v-reclass">${moved.length ? `Counted as study: ${moved.map(([a, m]) => `${esc(a)} (${m} min)`).join(", ")}. ` : ""}${names.length ? `Was one of these part of your studying? ${names.map(([a, m]) => `<button type="button" class="link sm" data-s="reclass" data-v="${esc(a)}">${esc(a)} was for studying (${m} min)</button>`).join(" ")}` : ""}</p>`;
  }
  function reclass(name) {
    const s = checkin && checkin.done; if (!s || !name) return;
    const ms = (s.distract || []).filter((d) => d.app === name).reduce((a, d) => a + Math.max(0, (d.endAt || s.endAt) - d.startAt), 0);
    const exact = (ms * (s.speed || 1)) / MIN, min = Math.round(exact); if (!(ms > 0)) return;
    const endAt = s.endAt || Date.now();
    s.distract = (s.distract || []).filter((d) => d.app !== name);
    s.minutes += min; s.distractMin = Math.max(0, (s.distractMin || 0) - min);
    (s.reclassed = s.reclassed || []).push([name, min]);
    const log = logList(), e = log.find((x) => x.id === s.id);
    if (e) { e.minutes = s.minutes; e.distractMin = s.distractMin; if (e.apps) { e.apps = e.apps.filter(([a]) => a !== name); e.dis = (e.dis || []).filter((d) => d.app !== name); (e.studied = e.studied || []).push([name, min]); } store.set("ht2-log", log); }
    if (distractOn()) sev("study_reclass", s.arm, { study: s.id, arm: s.arm, min, distract_min: s.distractMin, minutes: s.minutes });
    if (MAC) Mac.post("apps-reclass", { app: name, min: exact, at: endAt }); // the exact minutes, so nothing is left behind (L8)
    if (insight && insight.by === "code") { insight.inputs = insightInputs(s, checkin.place); insight.text = window.HalftimeInsight ? HalftimeInsight.template(insight.inputs) : insight.text; }
    draw();
  }
  const SUS = ["I think that I would like to use Halftime frequently.", "I found Halftime unnecessarily complex.", "I thought Halftime was easy to use.", "I think that I would need the support of a technical person to be able to use Halftime.", "I found the various functions in Halftime were well integrated.", "I thought there was too much inconsistency in Halftime.", "I would imagine that most people would learn to use Halftime very quickly.", "I found Halftime very cumbersome to use.", "I felt very confident using Halftime.", "I needed to learn a lot of things before I could get going with Halftime."];
  function drawSus() {
    const i = susA.length;
    if (i >= SUS.length) return `<p class="kick">Survey done</p><h1 class="title">Thank you.</h1><p class="lead">That's everything. Your answers help the team decide what to fix first.</p><div class="col">${btn("Done", "done", "big")}</div>`;
    return `<p class="kick">About the app · ${i + 1} of ${SUS.length}</p><h1 class="title susq">${esc(SUS[i])}</h1>
      <div class="sus" role="group" aria-label="${esc(SUS[i])}">${[1, 2, 3, 4, 5].map((v) => `<button type="button" data-s="sus" data-v="${v}" aria-label="${v} of 5${v === 1 ? ", strongly disagree" : v === 5 ? ", strongly agree" : ""}">${v}</button>`).join("")}</div>
      <div class="susl"><span>Strongly disagree</span><span>Strongly agree</span></div>
      <div class="col">${i ? btn("Back", "sus-back", "ghost") : ""}${btn("Stop the survey", "done", "ghost")}</div>`;
  }
  function drawDelete() {
    return `<header class="sub">${delBusy ? "<span></span>" : `<button type="button" class="back" data-s="del-cancel">‹ Back</button>`}<span></span></header>
      <h1 class="title">Delete my data</h1>
      <p class="lead">This removes everything about you on the team's server: sessions, answers, usage data, your profile and your username and chat messages${MAC ? "" : ", and the push address"}. It also clears Halftime on ${here}, including your nights, turns sharing off and signs you out.</p>
      <p class="lead"><b>It can't be undone.</b></p><p class="fine" id="v-delmsg" role="alert"></p>
      <div class="col">${btn(delBusy ? "Deleting…" : "Delete everything", "del-yes", "big danger")}${delBusy ? "" : btn("Cancel", "del-cancel", "ghost")}</div>`;
  }

  // ---------- Settings (E, 2026-12-01): replaces the Sources & privacy sheet. Changes save on this device at once and
  // go to the profile row when signed in (syncPrefs).
  const distractOn = () => MAC && store.get("ht2-apps-n", 0) > 0;
  const pickedN = () => (apps || []).filter((x) => x.picked).length + (sites || []).filter((x) => x.picked).length; // apps and websites
  // Settings and first run: the websites (Mac app 2026-12-06+), and whether each browser lets Halftime see its front tab
  const ACCESS = { on: "allowed", ask: "not asked yet", denied: "refused (tap to open System Settings)", closed: "asks the first time it's open" };
  const siteRows = (role) => (sites || []).map((a) => `<button type="button" class="srow" role="${role}" aria-checked="${a.picked}" data-s="site-pick" data-v="${esc(a.id)}"><span><b>${esc(a.name)}</b><small>${role === "switch" ? (a.todayMin ? `${a.todayMin} min today during sessions` : esc(a.id)) : esc(a.id)}</small></span>${role === "switch" ? `<i class="tg"></i>` : `<i class="ck" aria-hidden="true">${a.picked ? "✓" : ""}</i>`}</button>`).join("");
  const siteAdd = () => `<p class="typed"><label for="v-site">Add a site</label> <input id="v-site" class="input" maxlength="100" autocomplete="off" autocapitalize="off" spellcheck="false" autocorrect="off" placeholder="e.g. espn.com" enterkeyhint="done" aria-label="A website that pulls you away"> <button type="button" class="btn ghost sm" data-s="site-add">Add</button></p>${siteErr ? `<p class="fine err" role="alert">${esc(siteErr)}</p>` : ""}`;
  const SITES_HOW = "Off until you tick one. During a session only, when Safari, Chrome, Arc, Brave, Edge or Vivaldi is in front, Halftime asks that browser for the front tab's address every few seconds, checks it against this list on this Mac and keeps nothing else. macOS asks you once per browser. Private windows are skipped in Chrome-family browsers; Safari doesn't say which windows are private. Firefox isn't covered.";
  function setPref(k, v) {
    store.set("ht2-prefs", { ...store.get("ht2-prefs", {}), [k]: v });
    Mac.post("prefs", prefs()); syncPrefs(); sev("setting", k, { on: v });
  }
  // The profile row (C6) exists only for people who agreed to share (consent v5): made or updated here, and removed when
  // they turn sharing off. Without sharing, settings stay on this device only.
  function syncPrefs() {
    if (!ME.signedIn || DEMO || !consent()) return;
    const { breakDefault, ...settings } = prefs(); // eslint-disable-line no-unused-vars
    const op = joined() ? "settings" : "unshare";
    fetch(`/api/me?op=${op}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-halftime": "1" }, body: JSON.stringify(joined() ? { settings, consent: consent() } : {}) }).catch(() => {});
  }
  // Check for updates (Settings → Halftime for Mac): the app compares its build with /mac/version.json and can swap
  // itself for the newer download (mac/Sources/Halftime/Updater.swift). An app built before this never answers.
  const UPD = { state: "", latest: "", note: "", timer: 0, ask: false, news: "", newsFor: "" };
  // U4 (Ethan, day 4): the one line of release notes mac/release.sh writes into version.json, shown as "What's new"
  function loadNews() {
    if (UPD.newsFor === UPD.latest) return;
    UPD.newsFor = UPD.latest;
    fetch("/mac/version.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j || String(j.build) !== UPD.latest || typeof j.notes !== "string") return;
      UPD.news = j.notes.slice(0, 200); if (sheet === "update") paintSheet(); if (view === "settings") draw();
    }).catch(() => {});
  }
  // A new build is out (the Mac app checks at launch, every 2 hours and when you come back to it): ask once, as a sheet,
  // never during a session (it waits for the session to end), and not again for 12 hours after "Later" (Heramb, 2026-12-06).
  function askUpdate(force) {
    if (!MAC || UPD.state !== "available" || !UPD.latest) return;
    if (S || ["signin", "consent", "checkin", "done", "live", "break"].includes(view)) return; // asked again from go() once that's over
    if (sheet && sheet !== "update") return;
    const later = store.get("ht2-upd-later", null);
    if (!force && later && later.build === UPD.latest && Date.now() < later.until) return;
    UPD.ask = false; sev("mac_update", "asked", { latest: UPD.latest, have: macBuild() });
    loadNews(); openSheet("update");
  }
  const macBuild = () => { try { return String((window.halftimeMac && window.halftimeMac.build) || ""); } catch { return ""; } };
  function updateRow(row) {
    const b = esc(macBuild()), l = esc(UPD.latest);
    if (UPD.state === "available") { loadNews(); return row("Update Halftime", `${UPD.news && UPD.newsFor === UPD.latest ? `${esc(UPD.news)} ` : ""}Build ${l} is ready. You have ${b}. Halftime closes and reopens by itself.`, "mac-update-install", "Update"); }
    const sub = { checking: "Checking…", current: `You have the latest (build ${b}).`, restarting: "Installing… Halftime will reopen in a few seconds.",
      installing: "Downloading the update…", error: esc(UPD.note || "That didn't work. Try again."),
      old: "This copy of Halftime can't update itself. Install the latest once with the line from the team's download page; after that, this button does it." }[UPD.state] || `Version ${esc((window.halftimeMac && window.halftimeMac.version) || "1.0")} (build ${b})`;
    return row("Check for updates", sub, "mac-update-check", UPD.state === "checking" || UPD.state === "installing" || UPD.state === "restarting" ? "…" : "");
  }
  // anchor: a sub-page ("privacy", "more"; "mac" is the updates row, under More) or nothing for the main page
  function openSettings(anchor) { if (sheet) closeSheet(); settingsFrom = view === "settings" ? settingsFrom : view; setPage = anchor === "mac" ? "more" : SET_PAGES[anchor] ? anchor : null; go("settings"); if (MAC) Mac.post("apps-list"); }
  // the two-column "where your data lives" summary (C1): the short form of the consent screen's lists
  const whereSummary = () => `<div class="where2 small"><div><p class="il">${joined() ? "Sent to the Halftime team's server" : "Sent to the team's server only if you turn sharing on"}</p><ul class="clist">
      <li>Sessions, breaks and your taps</li>${MAC ? "<li>When you were away from the Mac (5+ min)</li>" : ""}${MAC ? "<li>Distraction minutes (apps and websites), as one total</li>" : ""}
      <li>Your answers and typed sleep</li><li>How you use the app, and problems</li><li>Device and IP address (spam limits only)</li>
      <li>Your name, email, consent and settings (your profile)</li><li>Your username; your daily study minutes and points (leaderboard); your community messages</li>${prefs().ai ? "<li>Each session's numbers, to OpenAI for the AI summary</li>" : ""}${prefs().aiplan ? "<li>A few numbers when you set up a session, to OpenAI for the AI study planner</li>" : ""}</ul></div>
    <div><p class="il">Kept only on ${here}</p><ul class="clist"><li>"Working on" text</li><li>Tracker readings (sleep, HRV, heart rate)</li><li>Nights you typed or edited</li>${MAC ? "<li>Which apps and websites distract you, and minutes in each</li>" : ""}<li>Session insights</li></ul></div></div>`;
  // Settings, calmer (Heramb, 2026-12-08): one short main page, and the long lists one tap below it. Every control is
  // still here; Share with the team, Everything that's collected, Talk to someone and Delete my data stay on the main page.
  const SET_PAGES = { timing: "Break timing", distract: "Distractions", reminders: "Reminders", privacy: "Where your data lives", more: "More" };
  function drawSettings() {
    const c = consent(), b = band(), pf = prefs();
    const row = (title, sub, s, right, v) => `<button type="button" class="srow" data-s="${s}"${v != null ? ` data-v="${esc(v)}"` : ""}><span><b>${title}</b><small>${sub}</small></span><em>${right || "›"}</em></button>`;
    const offRow = (title, sub) => `<div class="srow off" aria-disabled="true"><span><b>${title}</b><small>${sub}</small></span><em>Off</em></div>`;
    const sw = (title, sub, k, on) => `<button type="button" class="srow" role="switch" aria-checked="${on}" data-s="pref" data-v="${k}"><span><b>${title}</b><small>${sub}</small></span><i class="tg"></i></button>`;
    const tm = (store.get("ht2-last", {}).timer) || "halftime", tmName = (TIMERS.find(([v]) => v === tm) || TIMERS[0])[1];
    if (setPage && SET_PAGES[setPage]) {
      const head = `<header class="sub"><button type="button" class="back" data-s="set-page" data-v="">‹ Settings</button><span></span></header>
      <h1 class="title">${SET_PAGES[setPage]}</h1>`;
      if (setPage === "timing") return `${head}
      <p class="fine">For new sessions. You can still change it when you start one.</p>
      <div class="card flat"><div class="row wrap">${TIMERS.map(([v, l]) => chip(l, "set-timer", tm === v, v)).join("")}</div>
        ${tm === "own" ? `<p class="ownrow"><label for="s-own">I usually focus for</label> <input id="s-own" class="input num" type="number" inputmode="numeric" min="10" max="120" step="5" value="${esc(String(store.get("ht2-last", {}).own || 40))}"> <span>min, then a break</span></p>` : ""}</div>
      <p class="sh-l">Studied already today, before Halftime</p>
      <div class="card flat"><div class="stepper"><button type="button" data-repeat data-s="sprior-dec" aria-label="30 minutes less">−</button><p class="val" aria-live="polite">${priorToday() ? hm(priorToday()) : "None"}</p><button type="button" data-repeat data-s="sprior-inc" aria-label="30 minutes more">+</button></div>
        <p class="fine">Lectures, a library session, homework. It brings the break a little sooner after a long day. Kept for today only.</p></div>`;
      if (setPage === "distract" && MAC) {
        const appRows = apps == null ? `<p class="fine">Asking the Mac app… If nothing shows, your Halftime for Mac is older than this feature: install the latest from the team's download link.</p>` : apps.length ? apps.map((a) => `<button type="button" class="srow" role="switch" aria-checked="${a.picked}" data-s="app-pick" data-v="${esc(a.id)}"><span><b>${esc(a.name)}</b><small>${a.todayMin ? `${a.todayMin} min today during sessions` : "Not used during a session today"}</small></span><i class="tg"></i></button>`).join("") : `<p class="fine">None of the common ones are installed. Add one below.</p>`;
        return `${head}
      <p class="fine">Minutes with one of these in front don't count as study, and they don't count as a break either. Names and minutes stay on this Mac; only a session's total is sent.</p>
      <div class="rows">${sw("Nudge me in a distraction", `After ${NUDGE_MIN} minutes in one of your distraction apps or sites, a quiet note: back to it, or make it your break? A break counts as rest, so the next one comes later.`, "nudge", pf.nudge)}</div>
      <p class="sh-l" id="set-apps">Distraction apps</p>
      <div class="rows">${appRows}${row("Add another app", "Pick any app in Applications", "app-add")}</div>
      ${sites ? `<p class="sh-l" id="set-sites">Distraction websites</p><p class="fine">${SITES_HOW}</p>
        <div class="rows">${siteRows("switch")}${sites.some((x) => x.picked) && browsers.length ? row("Browser access", browsers.map((b) => `${esc(b.name)}: ${ACCESS[b.access] || "unknown"}`).join(" · "), "sites-allow") : ""}</div>${siteAdd()}` : ""}`;
      }
      if (setPage === "reminders" && MAC) return `${head}
      <div class="rows">${sw("Bring Halftime to the front for a break", "When a break is suggested, show the window without taking your keyboard. Off: a notification, as now.", "front", pf.front)}
        ${sw("20-20-20 eye reminder", "Every 20 minutes of study, a quiet note to look about 20 feet away for 20 seconds. Not a break; it doesn't change your score.", "eye", pf.eye)}</div>`;
      if (setPage === "privacy") return `${head}
      ${whereSummary()}
      <div class="rows">${sw("AI session summary", "After a session, its numbers (never your name, email or notes) go to OpenAI to write your insights. Off: insights built in code.", "ai", pf.ai)}
        ${sw("AI study planner", "When you set up a session, a few numbers (last night's minutes, today's study minutes, your free time, the plans Halftime scored) go to OpenAI, which picks one plan and says why; code checks it. Never your name, email or notes. Off: Halftime picks the best-scoring plan in code.", "aiplan", pf.aiplan)}
        ${MAC ? `<div class="srow static"><span><b>Time away from this Mac</b><small>During a session only: seconds since your last keyboard or trackpad input, and screen lock or sleep. 5 minutes away is a break. Needs no permission.</small></span></div>` : ""}
        ${row("Everything that's collected", "The full list, as on the consent screen", "collected")}</div>`;
      if (setPage === "more") return `${head}
      <p class="sh-l" id="set-calendar">Calendar <span class="opt-t">coming soon</span></p>
      <p class="fine">Link a calendar so Halftime knows when your classes are and fits study and breaks around them. Your classes would also show on the leaderboard. Not switched on yet: nothing is read.</p>
      <div class="rows">${offRow("Google Calendar", "Your classes from Google Calendar")}${offRow("Mac Calendar", MAC ? "Your classes from the Calendar app on this Mac" : "In Halftime for Mac")}</div>
      ${MAC ? `<p class="sh-l" id="set-mac">Halftime for Mac</p><div class="rows">${updateRow(row)}</div>` : ""}`;
    }
    const remOn = [pf.front, pf.eye].filter(Boolean).length;
    return `<header class="sub"><button type="button" class="back" data-s="settings-back">‹ Back</button><span></span></header>
      <h1 class="title">Settings</h1>
      <div class="rows" id="set-account">${ME.signedIn && !DEMO ? row(esc(ME.name || "Signed in"), `${esc(ME.email)} · ${COMM.username ? `username ${esc(COMM.username)}` : "no username yet"}`, "name-open") : DEMO && REAL.signedIn ? `<a class="srow" href="/v2"><span><b>${esc(REAL.name || "Signed in")}</b><small>The sample doesn't use your account. See your account</small></span><em>›</em></a>` : row("Not signed in", "Sign in with Google", "signin")}</div>
 ${PHONEVIEW ? `<p class="sh-l">This phone</p>
      <div class="rows">${DEMO ? offRow("Your Mac's breaks on this phone", "The sample doesn't send notifications") : relayOn() ? row("Your Mac's breaks on this phone", "On: this phone buzzes when your Mac suggests a break and when it's over", "relay-off", "On") : row("Your Mac's breaks on this phone", Push.state === "install" ? "Add Halftime to your Home Screen first" : Push.state === "denied" ? "Notifications are off for Halftime in Settings" : "Off: tap to get them here too", "relay-on", "Off")}
        ${DEMO ? "" : row("Your sessions from your Mac", REMOTE.at ? `${plural(logList().length, "session")} · updated ${esc(syncedWhen(REMOTE.at))}` : "Not loaded yet", "remote-refresh", "↻")}</div>` : `<p class="sh-l">Sessions</p>
      <div class="rows">${row("Break timing", `${esc(tmName)}${priorToday() ? ` · ${hm(priorToday())} studied before Halftime today` : ""}`, "set-page", "", "timing")}
        ${MAC ? row("Distractions", pickedN() ? `${pickedN()} picked · minutes in them don't count as study` : "None picked · optional", "set-page", "", "distract") : ""}
        ${MAC ? row("Reminders", remOn ? `${remOn} on` : "Bring to the front, 20-20-20 eye rest · off", "set-page", "", "reminders") : ""}</div>
      <p class="sh-l">Connections</p>
      <div class="rows">${row("Sleep tracker", b && b !== "none" ? esc(bandName()) : "Not connected: needed to start a session", "band-change")}
        ${cloud() ? (cloudOn() ? row(`Disconnect ${cloud().name}`, `Stops Halftime reading it, and cancels the access at ${cloud().via}`, "cloud-disconnect", "") : row(`Connect ${cloud().name}`, cs().reason === "reconnect" ? `The connection expired. Sign in with ${cloud().via} again` : `Sign in with ${cloud().via} to read ${cloud().reads}`, "cloud-connect")) : ""}
        ${row("Notifications", esc(deliveryLine()), "notif", Push.state === "on" ? "On" : Push.state === "ask" ? "Off" : "")}</div>`}
      <p class="sh-l" id="set-privacy">Privacy</p>
      <div class="rows"><button type="button" class="srow" role="switch" aria-checked="${joined()}" data-s="share"><span><b>Share with the team</b><small>${joined() ? "On: what's listed under What's collected is sent" : c ? `Off: nothing leaves ${here}` : "Not chosen yet"}</small></span><i class="tg"></i></button>
        ${row("Everything that's collected", DEMO ? "The sample collects nothing. The full list" : c ? `You chose “${c.choice === "agree" ? "Agree and join" : "Use it without sharing"}” on ${esc(new Date(c.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }))} (consent version ${c.v || 1}${(c.v || 1) < CONSENT_V ? `; version ${CONSENT_V} is new` : ""})` : "The full list", "collected")}
        ${row("Where your data lives", `What's sent, what stays on ${here}${MAC ? ", what this Mac reads" : ""} · AI summary ${pf.ai ? "on" : "off"}`, "set-page", "", "privacy")}</div>
      <p class="sh-l" id="set-help">Help</p>
      <div class="rows">${row("Talk to someone", "Columbia's counseling line, 24/7, and 988", "tab", "", "support")}${row("Report a problem", "Something broke, looked wrong or confused you", "report-open")}
        ${row("More", MAC ? "Calendar (coming soon) · Check for updates" : "Calendar (coming soon)", "set-page", "", "more")}</div>
      <p class="sh-l">Account</p>
      <div class="rows">${ME.signedIn && !DEMO ? row("Sign out", `Of Halftime on ${here}`, "signout", "") : ""}
        ${row("Delete my data", `Everything about you on the team's server and on ${here}. Can't be undone.`, "delete", "")}</div>
      <p class="fine">How long the team keeps data isn't set yet. It's used for the BINF 4070 course report. A wellness tool, not medical advice.</p>`;
  }
  // which apps pull you away? (C7) Skippable, all unticked. Offered on Today after the first session (2026-12-08).
  function drawApps() {
    const list = apps == null ? `<p class="fine">Looking at this Mac's apps… If nothing shows, your Halftime for Mac is older than this feature: skip for now and install the latest.</p>` : `<div class="rows">${apps.map((a) => `<button type="button" class="srow" role="checkbox" aria-checked="${a.picked}" data-s="app-pick" data-v="${esc(a.id)}"><span><b>${esc(a.name)}</b></span><i class="ck" aria-hidden="true">${a.picked ? "✓" : ""}</i></button>`).join("")}<button type="button" class="srow" data-s="app-add"><span><b>Add another app</b><small>Pick any app in Applications</small></span><em>›</em></button></div>`;
    return `<header class="sub"><button type="button" class="back" data-s="apps-skip">Skip</button><span>Optional</span></header>
      <h1 class="title">Which apps pull you away?</h1>
      <p class="lead">Minutes with these in front won't count as study. Their names and your minutes in each stay on this Mac; only a session's total is sent.</p>
      ${list}
      ${sites ? `<p class="sh-l">Websites</p><p class="fine">${SITES_HOW}</p><div class="rows">${siteRows("checkbox")}</div>${siteAdd()}` : ""}
      <div class="stick">${btn("Done", "apps-done", "big")}</div>`;
  }
  // Week → tap a night (C5): set or change its sleep. An edited night wins over a tracker's and is marked "edited".
  function nightSheet() {
    const k = editNight.key, tr = trackerNight(k), ed = typedNights().find((n) => n.date === k);
    return `<h2 class="sh-t" id="sheet-title">${esc(k === todayKey() ? "Last night" : `The night before ${dayLabel(k)}`)}</h2>
      <p class="sh-p">${tr ? `Your ${esc(srcName(tr.src) || "tracker")} says ${sleepText(tr.sleepMin)}. ` : ""}Set what you really slept. It's marked “edited” in Week and in your data, so it's clear it was changed.</p>
      <div class="stepper big2"><button type="button" data-repeat data-s="en-dec" aria-label="15 minutes less">−</button><p class="val" data-val="v-en" aria-live="polite">${sleepText(editNight.min)}</p><button type="button" data-repeat data-s="en-inc" aria-label="15 minutes more">+</button></div>${sleepTyper("v-en", editNight.min)}
      <div class="col">${btn("Save", "en-save", "big")}${ed ? btn(tr ? `Use the ${esc(srcName(tr.src) || "tracker")}'s number again` : "Remove it", "en-del", "ghost") : ""}${!tr ? syncBtn("ghost") : ""}${btn("Cancel", "sheet-close", "ghost")}</div>`;
  }

  // ---------- community, leaderboard and human support (2026-12-05, Raghavan's system design; adr-007). The server
  // (/api/community) keeps usernames, the chat and the points; this page only shows them. Locally (no team database)
  // the server says "off" and these screens say so.
  const COMM = { known: false, off: false, username: store.get("ht2-username", ""), messages: null, board: null, text: "", busy: false, note: "", wait: 0, err: "", nameDraft: "" };
  const cfetch = async (op, body) => { const r = await fetch(`/api/community?op=${op}`, body ? { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-halftime": "1" }, body: JSON.stringify(body) } : { cache: "no-store", credentials: "same-origin" }); return r.json().catch(() => ({ ok: false, why: "server" })); };
  async function commMe() {
    if (DEMO || !ME.signedIn) return;
    try { const r = await cfetch("me"); COMM.known = true; COMM.off = !!r.off; if (r.ok) { COMM.username = r.username || ""; if (COMM.username) store.set("ht2-username", COMM.username); else store.del("ht2-username"); } } catch { COMM.known = true; }
  }
  // The username is asked after the first session, not before it (Heramb, 2026-12-08: a simpler sign-up). Sharing
  // doesn't wait for it; until there's one, you're not on the Board or in chat (the board joins on members), and the
  // sessions you shared before count once you pick one.
  const nameAsk = () => !DEMO && joined() && ME.signedIn && COMM.known && !COMM.off && !COMM.username && logList().length > 0 && !store.get("ht2-name-later", false);
  const NAME_WHY = { format: "Use 3 to 20 letters, numbers or _ (no spaces).", taken: "That one's taken. Try another.", not_allowed: "That name isn't allowed. Try another.", unchecked: "Couldn't check the name just now. Try again in a minute.", server: "That didn't save. Try again in a minute.", signin: "Sign in first." };
  function drawUsername() {
    return `<header class="sub"><button type="button" class="back" data-s="name-back">${backTo && backTo !== "today" ? "‹ Back" : "‹ Today"}</button><span>Username</span></header>
      <h1 class="title">Pick a username</h1>
      <p class="lead">It's how others see you on the leaderboard and in the community chat, instead of your name. You can change it later in Settings.</p>
      <label class="fl" for="v-name">Username</label>
      <input id="v-name" class="input" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="e.g. orgo_owl" value="${esc(COMM.nameDraft || COMM.username)}">
      <p class="fine">3 to 20 letters, numbers or _. Checked by AI so it's kind to everyone.</p>
      ${COMM.err ? `<p class="fine qa" role="alert">${esc(COMM.err)}</p>` : ""}
      <div class="stick">${btn(COMM.busy ? "Saving…" : "Save", "name-save", "big")}</div>`;
  }
  async function saveName() {
    const name = (COMM.nameDraft || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(name)) { COMM.err = NAME_WHY.format; return draw(); }
    COMM.busy = true; COMM.err = ""; draw();
    const r = await cfetch("username", { username: name }).catch(() => ({ ok: false, why: "server" }));
    COMM.busy = false;
    if (r.ok) { COMM.username = name; store.set("ht2-username", name); COMM.nameDraft = ""; sev("username", "set"); }
    if (r.ok || r.off) {
      if (r.off) COMM.off = true;
      if (r.ok) toast(`You're ${name}.`);
      if (view !== "username") return draw();
      const b = backTo; backTo = null; return go(b || "today");
    }
    COMM.err = NAME_WHY[r.why] || NAME_WHY.server; draw();
  }
  const ago2 = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  async function loadChat() { if (DEMO || !ME.signedIn) return; const r = await cfetch("chat").catch(() => null); if (r && r.off) COMM.off = true; if (r && r.ok) COMM.messages = r.messages; if (view === "community") { draw(); const c = document.querySelector(".chat"); if (c) c.scrollTop = c.scrollHeight; } }
  // the leaderboard is open to everyone (signed out or in the sample week: the sample players only); a GET sends nothing
  // Study stats (2026-12-10, Heramb): the study's totals for every signed-in tester (/api/community?op=stats). The team's /admin,
  // with names and per-person rows, stays private.
  const STATS = { data: null, err: false, signedOut: false, off: false };
  async function loadStats() {
    if (DEMO) return;
    const r = await fetch("/api/community?op=stats", { cache: "no-store", credentials: "same-origin" }).then((x) => x.json()).catch(() => null);
    STATS.err = !(r && (r.ok || r.signedOut || r.off)); STATS.signedOut = !!(r && r.signedOut); STATS.off = !!(r && r.off);
    if (r && r.ok) STATS.data = r.stats;
    if (view === "stats") draw();
  }
  async function loadBoard() { const r = await cfetch("board").catch(() => null); COMM.boardErr = !(r && r.ok); if (r && r.ok) COMM.board = r; if (view === "board") draw(); }
  const notShared = (what) => `<section class="note"><h2>For people who share with the team</h2><p>${what} uses what you share. You chose to use Halftime without sharing, so nothing about you leaves ${here}. To join, turn on <b>Share with the team</b> in Settings.</p><div class="row">${btn("Open Settings", "privacy", "ghost sm")}</div></section>`;
  const offNote = `<section class="note"><h2>Not connected here</h2><p>This copy of Halftime isn't connected to the team's database, so the community and leaderboard are empty.</p></section>`;
  // Leaderboard | Community (Raghavan, 2026-12-10: "add it to the Leaderboard section and keep two tabs there"): one
  // tab in the bar, two tabs at the top of the page
  const lbTabs = (on) => `<div class="seg" role="tablist" aria-label="Leaderboard, community or study stats">${[["board", "Leaderboard"], ["community", "Community"], ["stats", "Stats"]].map(([v, t]) => `<button type="button" role="tab" aria-selected="${on === v}" data-s="tab" data-v="${v}">${t}</button>`).join("")}</div>`;
  function drawCommunity() {
    const head = `${topbar("One room for everyone")}${lbTabs("community")}<h1 class="title">Community</h1>
      <p class="fine">One message an hour each. Messages stay. No notifications. Every message is checked by AI before it's posted, and an AI reviews the day's chat once a day; anything harmful is hidden.</p>`;
    if (DEMO) return head + `<p class="lead">The community is live for signed-in testers, not in the sample week.</p>`;
    if (!joined()) return head + notShared("The community");
    if (COMM.off) return head + offNote;
    if (!COMM.username) return head + `<section class="note"><h2>Pick a username first</h2><p>Others see your username, not your name.</p><div class="row">${btn("Pick a username", "name-open", "ghost sm")}</div></section>`;
    const list = COMM.messages == null ? `<p class="fine">Loading…</p>` : COMM.messages.length ? `<ul class="chat" aria-label="Messages">${COMM.messages.map((m) => `<li class="${m.username === COMM.username ? "me" : ""}"><div class="who"><span>${esc(m.username)}</span><time>${esc(ago2(m.at))}</time></div><p>${esc(m.body)}</p></li>`).join("")}</ul>` : `<p class="fine">No messages yet. Say hi.</p>`;
    const support = COMM.note === "support" ? `<section class="note care"><h2>That wasn't posted</h2><p>It sounded like you might be going through something hard. Columbia's counseling team answers any time: <a href="tel:2128542878">212-854-2878</a>. You can also call or text <a href="tel:988">988</a>.</p><div class="row">${btn("See support options", "tab", "ghost sm", "support")}</div></section>` : "";
    const why = { toxic: "That wasn't posted: the AI check found it unkind. Try saying it another way.", unchecked: "Couldn't check your message just now, so it wasn't posted. Try again in a minute.", length: "Messages can be up to 500 characters.", no_username: "Pick a username first.", server: "That didn't send. Try again in a minute." };
    const waitLine = COMM.wait > 0 ? `You can post again in about ${Math.ceil(COMM.wait / 60)} min.` : "";
    return `${head}${list}${support}
      <section class="compose card"><label class="sr" for="v-chat">Message</label><textarea id="v-chat" class="input" maxlength="500" placeholder="Say something to everyone (one message an hour)">${esc(COMM.text)}</textarea>
        ${COMM.note && COMM.note !== "support" ? `<p class="fine qa" role="alert">${esc(why[COMM.note] || why.server)}</p>` : ""}${waitLine ? `<p class="fine">${waitLine}</p>` : ""}
        <div class="row">${btn(COMM.busy ? "Checking…" : `Post as ${esc(COMM.username)}`, "chat-send", "")}</div></section>`;
  }
  async function sendChat() {
    const el = document.getElementById("v-chat"), text = ((el && el.value) || COMM.text).trim();
    if (!text || COMM.busy) return;
    COMM.text = text; COMM.busy = true; COMM.note = ""; draw();
    const r = await cfetch("chat", { text }).catch(() => ({ ok: false, why: "server" }));
    COMM.busy = false;
    if (r.ok) { COMM.text = ""; COMM.wait = 3600; sev("chat_post", "ok"); toast("Posted."); return loadChat(); }
    COMM.note = r.why === "wait" ? "" : r.why || "server"; if (r.wait) COMM.wait = r.wait;
    sev("chat_post", r.why || "server"); draw();
  }
  function drawBoard() {
    const head = `${topbar("Points for studying with Halftime")}${lbTabs("board")}<h1 class="title">Leaderboard</h1>`;
    const rules = `<details class="card"><summary><b>How points work</b></summary><ul class="clist">
      <li><b>1 point per 12 minutes</b> you study in a Halftime session, up to <b>10 a day</b> (2 hours). Study outside Halftime doesn't count.</li>
      <li><b>+2</b> on a day you take a break Halftime suggests.</li>
      <li><b>Streaks:</b> a day with 25+ minutes keeps your streak. Each day in a row adds 10% to that day's points, up to <b>double</b> from day 11. Missing a day ends the streak, not your points.</li>
      <li>Ranked by <b>this week</b> (Monday to Sunday). Only usernames are shown.</li></ul></details>`;
    const b = COMM.board;
    if (!b) return head + `<p class="fine">${COMM.boardErr ? "Couldn't load the leaderboard. Check the connection; it tries again in a minute." : "Loading…"}</p>` + rules;
    // real people only (Raghavan, 2026-12-10: the made-up sample players are gone)
    const notOn = DEMO && b.you ? `<p class="lead">The leaderboard isn't part of the sample: it's the real one, and these are your real points. Today and Week show made-up data. <a class="link" href="/v2">See your account</a></p>` : b.signedOut ? `<p class="lead">Sign in to see who's on the leaderboard this week.</p>` : !b.you ? `<p class="lead">${DEMO ? "This is the sample week, so you're not on the board." : joined() && !COMM.username && !COMM.off ? `Pick a username to show up on the board. Sessions you've already shared still count. ${btn("Pick a username", "name-open", "ghost sm")}` : joined() ? "Finish a Halftime session to get on the board." : "You're not on the board: you use Halftime without sharing. To join, turn on <b>Share with the team</b> in Settings."}</p>` : "";
    const you = b.you ? `<div class="tiles"><div class="tile"><span class="tl">Your rank</span><b>${b.you.rank}</b><span class="ts">of ${b.rows.length >= 50 ? "50+" : b.rows.length}</span></div><div class="tile"><span class="tl">This week</span><b>${b.you.week}</b><span class="ts">points since Monday</span></div><div class="tile"><span class="tl">Streak</span><b>${b.you.streak}<small> ${b.you.streak === 1 ? "day" : "days"}</small></b><span class="ts">${b.you.streak >= 2 ? `×${Math.min(2, 1 + 0.1 * (b.you.streak - 1)).toFixed(1)}${b.you.streak >= 11 ? " (the most)" : ""} on today's points` : "study 25+ min to keep it"}</span></div><div class="tile"><span class="tl">All time</span><b>${b.you.total}</b><span class="ts">points</span></div></div>` : "";
    // a ranked list, not a table: the table's "n" cells picked up the dark count-badge style and hid the numbers (2026-12-06)
    // a tap opens the player
    const row = (r) => `<li class="${r.rank <= 3 ? "r" + r.rank : ""}${r.you ? " me" : ""}"><button type="button" class="lbrow" data-s="player" data-v="${esc(r.username)}" aria-label="${esc(`Rank ${r.rank}, ${r.username}${r.you ? " (you)" : ""}, ${r.week} points this week. Show details`)}"><span class="rk" aria-hidden="true">${r.rank}</span><span class="who"><b><span class="nm">${esc(r.username)}${r.you ? " (you)" : ""}</span></b><small>${r.streak >= 1 ? `<em>${r.streak}-day streak</em> · ` : ""}${r.total} all time</small></span><span class="pts">${r.week}<small>this week</small></span><span class="chev" aria-hidden="true">›</span></button></li>`;
    const table = b.rows.length ? `<ol class="lb" aria-label="This week's ranking">${b.rows.map(row).join("")}</ol><p class="fine lbtap">Tap a player to see their week.</p>` : `<p class="fine">${b.signedOut ? "Nobody to show while you're signed out." : "Nobody has points yet this week."}</p>`;
    return DEMO && b.you ? `${head}${notOn}${you}<section class="card">${table}</section>${rules}` : `${head}${you}${notOn}<section class="card">${table}</section>${rules}`;
  }
  function drawStats() {
    const head = `${topbar("Everyone's study, added up")}${lbTabs("stats")}<h1 class="title">Study stats</h1>
      <p class="lead">Everyone's numbers added together. No names, and any group of fewer than 3 people is hidden.</p>`;
    if (DEMO) return head + `<p class="fine">The sample week has no study stats. Sign in to see everyone's.</p>`;
    if (STATS.signedOut) return head + `<p class="fine">Sign in to see the study's numbers.</p>`;
    if (STATS.off) return head + `<p class="fine">Study stats need the team database, which this copy isn't connected to.</p>`;
    const d = STATS.data;
    if (!d) return head + `<p class="fine">${STATS.err ? "Couldn't load the stats. Check the connection and open this tab again." : "Loading…"}</p>`;
    const n = (x) => Number(x || 0).toLocaleString("en-US"), ppl = (k) => `${k} ${k === 1 ? "person" : "people"}`;
    const hrs = Math.round((d.minutes || 0) / 6) / 10;
    const tiles = `<div class="tiles"><div class="tile"><span class="tl">Testers</span><b>${n(d.people)}</b><span class="ts">studied with Halftime</span></div><div class="tile"><span class="tl">Sessions</span><b>${n(d.sessions)}</b><span class="ts">${ppl(d.people)}</span></div><div class="tile"><span class="tl">Studied</span><b>${hrs}<small> h</small></b><span class="ts">${n(d.minutes)} min in all</span></div><div class="tile"><span class="tl">Breaks taken</span><b>${n(d.breaks_taken)}</b><span class="ts">that Halftime suggested</span></div></div>`;
    const days = d.days || [], max = Math.max(1, ...days.map((x) => x[1]));
    const label = (k) => new Date(k + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const chart = days.length ? `<section class="card"><h2>Sessions a day, last 4 weeks</h2>
      <div class="spark" role="img" aria-label="${esc(`Sessions a day from ${label(days[0][0])} to ${label(days[days.length - 1][0])}: ${days.reduce((a, x) => a + x[1], 0)} in all, at most ${max} in a day`)}">${days.map((x) => `<i style="height:${x[1] ? Math.max(4, Math.round((x[1] / max) * 100)) : 0}%" title="${esc(`${label(x[0])}: ${plural(x[1], "session")}, ${x[2]} min`)}"></i>`).join("")}</div>
      <p class="fine spk"><span>${label(days[0][0])}</span><span>Today</span></p></section>` : "";
    const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "–");
    const arm = (a) => {
      const name = a.arm === "halftime" ? "Halftime's timing" : "Fixed 25/5 timer";
      if (a.hidden) return `<div class="arm"><h3>${name}</h3><p class="fine">Fewer than 3 people so far, so it's hidden.</p></div>`;
      return `<div class="arm"><h3>${name}</h3><ul class="clist">
        <li><b>${plural(a.sessions, "session")}</b> by ${ppl(a.people)}; typical session <b>${a.median_min} min</b></li>
        ${a.suggested ? `<li>Took <b>${pct(a.taken, a.suggested)}</b> of suggested breaks (${a.taken} of ${a.suggested})</li>` : ""}
        ${a.checkins ? `<li>Finished what they planned: <b>${pct(a.fin_yes, a.checkins)}</b> yes, ${pct(a.fin_mostly, a.checkins)} mostly, ${pct(a.fin_no, a.checkins)} no (${plural(a.checkins, "answer")})</li>` : ""}
        ${a.place_n ? `<li>"In a better place to study?" <b>${pct(a.place_yes, a.place_n)}</b> said yes (${plural(a.place_n, "answer")})</li>` : ""}
        ${a.timing_n ? `<li>Break timing: ${a.timing_soon} too soon, ${a.timing_spot} about right, ${a.timing_late} too late</li>` : ""}</ul></div>`;
    };
    const arms = d.arms || [], both = arms.filter((a) => !a.hidden).length === 2;
    const compare = arms.length ? `<section class="card"><h2>Halftime vs a fixed timer</h2>${arms.map(arm).join("")}
      <p class="fine">${both ? "Small groups: treat any difference as a hint, not a result." : "Not enough data yet to compare the two."} "Pick for me" gives a session one or the other at random.</p></section>` : "";
    const devs = (d.devices || []).map((x) => `${x[0] === "unknown" ? "other" : x[0]} ${n(x[1])}`).join(" · ");
    const more = `<section class="card"><h2>Who's here</h2><ul class="clist"><li><b>${n(d.signed_up)}</b> signed up · <b>${n(d.visitors)}</b> opened the site</li>${devs ? `<li>Devices: ${esc(devs)}</li>` : ""}${d.sus ? `<li>Ease of use (SUS): <b>${d.sus.avg}</b> out of 100 from ${plural(d.sus.n, "answer")}</li>` : ""}</ul></section>`;
    return `${head}${tiles}${chart}${compare}${more}<p class="fine">Test and team QA sessions are left out. Updated every minute${d.since ? `; counting since ${label(d.since)}` : ""}.</p>`;
  }
  // Human support (2026-12-05): Columbia's Counseling and Psychological Services. Number and hours checked on
  // health.columbia.edu/content/hours-and-locations on 2026-12-05.
  function drawSupport() {
    return `${supportBack ? `<header class="sub"><button type="button" class="back" data-s="support-back">‹ Settings</button><span></span></header>` : topbar("Talk to a person")}<h1 class="title">Support</h1>
      <p class="lead">Halftime is a study timer, not a counselor. If stress, low mood or tiredness keep coming back, talking to a person helps more than any app.</p>
      <section class="card"><h2>Columbia's mental health team</h2>
        <p class="fine">Counseling and Psychological Services (CPS) is Columbia's own counseling team for students. Calling connects you to them. It's answered <b>24 hours a day, 7 days a week</b>, and there's no charge to call.</p>
        <a class="callbig" href="tel:2128542878">212-854-2878</a>
        <ul class="clist"><li><b>In person:</b> Lerner Hall, 8th floor. Monday–Thursday 8 a.m.–7 p.m., Friday 8 a.m.–5 p.m.</li>
          <li><b>Urgent drop-in:</b> Lerner 502, Monday–Thursday 5:30–8 p.m.</li></ul></section>
      <section class="card"><h2>In a crisis</h2><ul class="clist"><li><b>Call or text <a href="tel:988">988</a></b>: the Suicide &amp; Crisis Lifeline, any time.</li><li><b>Emergency:</b> call <a href="tel:911">911</a>.</li></ul></section>
      <p class="fine">Halftime never contacts anyone for you. A wellness tool, not medical advice.</p>`;
  }

  // ---------- sheets: last night's sleep, a past night, Report a problem, Done for tonight
  // a player on the board (2026-12-08, Heramb): only the totals the board already lists, never their days.
  function playerSheet() {
    const r = COMM.board && COMM.board.rows.find((x) => x.username === playerSel);
    if (!r) return `<h2 class="sh-t" id="sheet-title">Not on the board now</h2><p class="sh-p">The board changed since you opened it.</p><div class="col">${btn("Close", "sheet-close", "big")}</div>`;
    const tiles = `<div class="tiles"><div class="tile"><span class="tl">Rank</span><b>${r.rank}</b><span class="ts">this week</span></div><div class="tile"><span class="tl">This week</span><b>${r.week}</b><span class="ts">points since Monday</span></div><div class="tile"><span class="tl">Streak</span><b>${r.streak}<small> ${r.streak === 1 ? "day" : "days"}</small></b><span class="ts">${r.streak >= 2 ? `×${Math.min(2, 1 + 0.1 * (r.streak - 1)).toFixed(1)}${r.streak >= 11 ? " (the most)" : ""} on a day's points` : "25+ min a day keeps it"}</span></div><div class="tile"><span class="tl">All time</span><b>${r.total}</b><span class="ts">points</span></div></div>`;
    const title = `<h2 class="sh-t" id="sheet-title">${esc(r.username)}${r.you ? " (you)" : ""}</h2>`;
    return `${title}${tiles}
      <p class="sh-p">${r.you ? "This is you." : "A Halftime tester."} Today: ${r.today} points · ${plural(r.days, "study day")} on the board.</p>
      <p class="sh-p fine">Halftime shows other people only these totals and their username, never their days, sleep or what they study.</p>
      <div class="col">${btn("Close", "sheet-close", "big")}</div>`;
  }
  function sheetHtml() {
    if (sheet === "player") return playerSheet();
    if (sheet === "night" && editNight) return nightSheet();
    if (sheet === "tonight") {
      const done = todayActiveMin(), run = shortRun();
      return `<h2 class="sh-t" id="sheet-title">Done for tonight</h2>
        <p class="sh-p">Good call. ${done >= 1 ? `You studied ${hm(done)} today. ` : ""}Sleep helps today's studying stick, and a longer night moves tomorrow's first break later.</p>
        ${bedtime() ? `<p class="sh-p">${esc(bedLine(bedtime()))}</p>` : ""}
        ${run ? `<p class="sh-p">${run.short} of your last ${run.of} nights were under 6 hours.</p>` : ""}
        <div class="col">${btn("Close", "sheet-close", "big")}</div>`;
    }
    if (sheet === "report") return reportSent
      ? `<h2 class="sh-t" id="sheet-title">Thanks, it's sent</h2>
        <p class="sh-p">The team reads every report and marks it fixed when it's fixed.</p>
        <div class="col">${btn("Close", "sheet-close", "big")}</div>`
      : `<h2 class="sh-t" id="sheet-title">Report a problem</h2>
        <p class="sh-p">What happened, and what did you expect? The team gets your words, the screen you were on and your device. Nothing else, and not what you're studying.</p>
        <label class="sr" for="report-text">What happened</label><textarea id="report-text" class="input" rows="5" maxlength="1000" style="min-height:120px;resize:vertical;font:inherit" placeholder="For example: the break came 5 minutes after I started"></textarea>
        <div class="col">${btn("Send", "report-send", "big")}${btn("Cancel", "sheet-close", "ghost")}</div>`;
    if (sheet === "disconnect" && cloud()) {
      const p = cloud();
      return `<h2 class="sh-t" id="sheet-title">Disconnect ${esc(p.name)}?</h2>
        <p class="sh-p">Halftime stops reading your ${esc(p.name)} and cancels its access at ${esc(p.via)}. The nights it read are removed from ${here}; nights you typed stay. Without a tracker, Halftime can't time your breaks until you connect again.</p>
        <div class="col">${btn("Disconnect", "cloud-disconnect-yes", "big")}${btn("Cancel", "sheet-close", "ghost")}</div>`;
    }
    // the Halftime name in the header (2026-12-07): about, check for updates, and the usual app-menu items
    if (sheet === "about") {
      const st = UPD.state, b = esc(macBuild());
      const status = !MAC ? "The web app updates itself: reload the page to get the newest version."
        : { checking: "Checking for updates…", current: `You have the latest (build ${b}).`, available: `Build ${esc(UPD.latest)} is ready (you have ${b}).`, installing: "Downloading the update…", restarting: "Installing… Halftime will reopen in a few seconds.",
          error: esc(UPD.note || "That didn't work. Try again."), old: "This copy of Halftime can't update itself. Install the latest once with the line from the team's download page." }[st] || `Version ${esc((window.halftimeMac && window.halftimeMac.version) || "1.0")} (build ${b}).`;
      const upd = !MAC ? btn("Reload", "app-reload", "big") : st === "available" ? btn("Update now", "mac-update-install", "big")
        : btn(st === "checking" || st === "installing" || st === "restarting" ? "Checking…" : "Check for updates", "mac-update-check", "big");
      return `<h2 class="sh-t" id="sheet-title">Halftime${MAC ? " for Mac" : ""}</h2>
        <p class="sh-p">Suggests study breaks from your sleep and study time, with its reasons. A BINF 4070 class project; a wellness tool, not medical advice.</p>
        <p class="sh-p" aria-live="polite">${status}</p>
        <div class="col">${upd}${btn("Settings", "privacy", "ghost")}${btn("What's collected", "collected", "ghost")}${btn("Talk to someone", "about-support", "ghost")}${btn("Close", "sheet-close", "ghost")}</div>`;
    }
    if (sheet === "update") {
      const st = UPD.state;
      if (st === "installing" || st === "restarting") return `<h2 class="sh-t" id="sheet-title">Updating Halftime…</h2><p class="sh-p">${st === "restarting" ? "Done. Halftime is reopening." : "Downloading and checking the new version. This takes a few seconds; Halftime closes and reopens by itself."}</p>`;
      if (st === "error") return `<h2 class="sh-t" id="sheet-title">The update didn't work</h2><p class="sh-p">${esc(UPD.note || "Try again in a minute.")}</p><div class="col">${btn("Try again", "mac-update-install", "big")}${btn("Close", "sheet-close", "ghost")}</div>`;
      return `<h2 class="sh-t" id="sheet-title">A new version of Halftime is ready</h2>
        ${UPD.news && UPD.newsFor === UPD.latest ? `<p class="sh-p"><b>What's new:</b> ${esc(UPD.news)}</p>` : ""}<p class="sh-p">Build ${esc(UPD.latest)} (you have ${esc(macBuild())}). Updating takes a few seconds: Halftime closes and reopens by itself. Your sessions, nights and settings stay.</p>
        <div class="col">${btn("Update now", "mac-update-install", "big")}${btn("Later", "upd-later", "ghost")}</div>`;
    }
    if (sheet === "sleep") {
      const from = bandName() && band() !== "none" ? `from your ${esc(bandName())} app` : "";
      return `<h2 class="sh-t" id="sheet-title">Last night's sleep</h2>
        <p class="sh-p">${from ? `Type it ${from}.` : "A rough guess is fine."} It's kept on ${here} for Today and Week.</p>
        <div class="stepper big2"><button type="button" data-repeat data-s="sl-dec" aria-label="15 minutes less">−</button><p class="val" data-val="v-sl" aria-live="polite">${sleepText(sleepDraft)}</p><button type="button" data-repeat data-s="sl-inc" aria-label="15 minutes more">+</button></div>${sleepTyper("v-sl", sleepDraft)}
        <div class="col">${btn("Save", "sl-save", "big")}${nightFor(todayKey()) && nightFor(todayKey()).src === "typed" ? btn("Remove it", "sl-del", "ghost") : ""}${btn("Cancel", "sheet-close", "ghost")}</div>`;
    }
    return "";
  }
  let sheetFrom = null; // the button that opened the sheet, for focus on close
  function paintSheet() {
    const sc = document.getElementById("scrim"), sh = document.getElementById("sheet");
    if (!sc || !sh) return;
    const open = !!sheet;
    // focus can't stay inside a sheet that's being hidden (the browser blocks aria-hidden over a focused button): let go
    // of it first, then hand it back to what opened the sheet once the page behind is usable again
    const hadFocus = !open && sh.contains(document.activeElement);
    if (hadFocus) document.activeElement.blur();
    sc.classList.toggle("on", open); sh.classList.toggle("on", open); sh.setAttribute("aria-hidden", open ? "false" : "true");
    if (open) { sh.innerHTML = `<div class="grab" aria-hidden="true"></div>${sheetHtml()}`; sh.setAttribute("aria-labelledby", "sheet-title"); }
    document.body.classList.toggle("locked", open);
    root.inert = open; const tb = document.getElementById("tabs"); if (tb) tb.inert = open;
    if (hadFocus && sheetFrom && sheetFrom.isConnected) sheetFrom.focus({ preventScroll: true });
    if (!open) sheetFrom = null;
  }
  function openSheet(name) { if (!sheet) { const a = document.activeElement; sheetFrom = a && a !== document.body && !document.getElementById("sheet")?.contains(a) ? a : null; } sheet = name; if (name === "sleep") { const n = nightFor(todayKey()); sleepDraft = n ? n.sleepMin : lastTyped(); } paintSheet(); screen("sheet_" + name); const f = document.querySelector("#sheet button"); if (f) f.focus({ preventScroll: true }); }
  function closeSheet() { sheet = null; paintSheet(); }

  // ---------- draw
  const VIEWS = { maconly: drawMacOnly, signin: drawSignin, today: drawToday, week: drawWeek, consent: drawConsent, band: drawBand, setup: drawSetup, settings: drawSettings, apps: drawApps, notif: drawNotif, username: drawUsername, community: drawCommunity, board: drawBoard, stats: drawStats, support: drawSupport, live: drawLive, break: drawBreak, stale: drawStale, checkin: drawCheckin, done: drawDone, sess: drawSession, day: drawDay, sus: drawSus, delete: drawDelete };
  // a redraw that lands between a finger going down and coming up would swallow the tap: wait for the finger
  let fingerDown = false, drawLater = false;
  function draw() {
    if (!root || taskRunning || dead) return;
    if (fingerDown) { drawLater = true; return; }
    // a background redraw while someone types would rebuild the field under their fingers (slow keys in the Mac app,
    // 2026-12-01): it waits until they pause. A tap clears this first, so what they tap still draws at once.
    if (Date.now() < typingUntil) { drawLater = true; clearTimeout(draw.t); draw.t = setTimeout(() => { if (drawLater) draw(); }, typingUntil - Date.now() + 50); return; }
    drawLater = false;
    const keep = document.activeElement && document.activeElement.id && root.contains(document.activeElement) ? document.activeElement.id : null;
    root.innerHTML = (DEMO ? `<p class="demo">Sample fortnight · synthetic data, not yours · nothing is saved or sent · <a class="link sm" href="/v2">${REAL.signedIn ? "See your account" : "Leave the sample"}</a></p>` : "") + VIEWS[view]();
    root.dataset.view = view;
    const tb = document.getElementById("tabs");
    if (tb) { tb.hidden = !tabView(); tb.querySelectorAll("[data-tab]").forEach((b) => { b.setAttribute("aria-current", b.dataset.tab === (view === "community" || view === "stats" ? "board" : view) ? "page" : "false"); if (SHARE_TABS.includes(b.dataset.tab)) b.hidden = !joined() && !DEMO; }); }
    document.body.dataset.view = view;
    if (!(view === "live" || view === "break")) document.title = view === "week" ? "Week · Halftime" : "Halftime";
    if (keep) { const el = document.getElementById(keep); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(el.value.length, el.value.length); } catch {} } }
    if (view === "live" || view === "break") paintClock();
    if (sheet) paintSheet();
    document.body.classList.toggle("has-stick", !!root.querySelector(".stick"));
    if (window.HT && HT.watch) HT.watch(root);
    Mac.report();
  }
  function go(v, keepScroll) {
    const changed = view !== v; view = v;
    if (!FLOW_VIEWS.includes(v)) flowOn = false;
    if (v === "week" && changed && MAC) Mac.post("apps-week");
    if (UPD.ask && changed && !S) setTimeout(() => askUpdate(false), 600); // a session (or sign-in) held the update prompt back: ask now // the Mac's own per-app minutes, for the card below
    if (v === "live" || v === "break") { if (!tickT) tickT = setInterval(tick, 1000); } else if (!S || S.phase === "checkin") { clearInterval(tickT); tickT = null; }
    draw();
    if (changed || v === "live") screen(v + (v === "live" && S && S.cue && S.cue.shownAt && !S.cue.done && cardOpen ? "_suggest" : ""));
    if (!keepScroll || cardOpen) scrollTo(0, 0);
  }
  function setSharing(yes) {
    store.set("ht2-consent", { choice: yes ? "agree" : "decline", at: Date.now(), v: CONSENT_V });
    if (DEMO) return;
    syncPrefs(); // the consent version and choice go to the profile row (signed in)
    if (yes) { if (window.HT) HT.optIn(); sev("consent_study", "agree", { v: CONSENT_V }); sflush(); }
    else if (window.HT && HT.isRecording()) { HT.event("consent_study", { value: "decline", extra: { v: CONSENT_V, app: "v2" } }); HT.optOut(); }
    if (!yes && (Push.sub || store.get("ht-push-saved", ""))) Push.off(); else Push.refresh();
  }
  // after a sharing choice: back to wherever it was asked from
  function afterShare(next, yes) {
    if (next === "start") return startFlow();
    // U3 (Ethan, day 4): opened from Settings, so both answers go back there
    if (next === "settings") { toast(yes ? "Sharing on. Thanks." : `OK. Nothing is shared from ${here}.`); return go("settings"); }
    if (next === "push") { go(home()); if (yes) return turnOnPush(); toast(`OK. Nothing is shared from ${here}, so notifications stay off.`); return; }
    if (next === "relay") { go("today"); if (yes) return turnOnRelay(); toast("OK. Nothing is shared from this phone, so your Mac's breaks can't reach it."); return; }
    toast(yes ? "Thanks for joining." : `OK. Nothing is shared from ${here}.`);
    return go(home());
  }
  // "Step 1 of 3" on the screens before a session (Heramb, 2026-12-08), so the end is in sight. The list is kept
  // across a tracker's sign-in (the page reloads) and shrinks as steps are done.
  const FLOW_VIEWS = ["consent", "band", "notif"];
  let flowOn = false;
  const flowNeed = () => [!consent() || consentOld() ? "consent" : "", !trackerOk() ? "band" : "", !notifOk() ? "notif" : ""].filter(Boolean);
  const stepTag = (v, other) => { const all = store.get("ht2-steps", []), i = all.indexOf(v); return flowOn && i >= 0 && all.length > 1 ? `Step ${i + 1} of ${all.length}` : other; };
  // where the first run goes next: consent → band → (Mac) notifications → setup
  function startFlow() {
    if (DEMO) { toast("This is the sample fortnight, so nothing is saved. Tap Leave the sample at the top to study for real."); return; }
    if (S) return go(home());
    const need = flowNeed(), had = store.get("ht2-steps", []);
    if (!need.length) store.del("ht2-steps"); else if (!need.every((x) => had.includes(x))) store.set("ht2-steps", need);
    flowOn = need.length > 0;
    if (!consent() || consentOld()) { afterConsent = "start"; return go("consent"); }
    if (!trackerOk()) return go("band");
    if (!notifOk()) {
      Mac.post("notif-ask"); notifWait = true;
      if (Mac.perm === "not_asked") setTimeout(() => { if (view === "notif" && Mac.perm === "not_asked" && notifWait) { notifOldApp = true; notifWait = false; startFlow(); } }, 3000);
      return go("notif");
    }
    draft = newDraft(); go("setup");
  }

  // Required before a session (Raghavan, 2026-12-05): a connected tracker, and notifications on the Mac. Test speed
  // (?speed=N, the self-test) skips both. An older Mac app that can't report its notification setting isn't blocked.
  const trackerOk = () => SPEED !== 1 || (CLOUD[band()] && (cloudOn() || !!cloudCache(band()))) || whoopNights().length > 0;
  // an older Mac app can't answer "notif-ask"; it still asks when the first session starts, so it isn't blocked
  let notifOldApp = false;
  const notifOk = () => SPEED !== 1 || !MAC || !Mac.perm || Mac.perm === "on" || Mac.perm === "quiet" || (notifOldApp && Mac.perm === "not_asked");
  function drawNotif() {
    const off = Mac.perm === "off";
    return `<header class="sub"><button type="button" class="back" data-s="notif-back">‹ Today</button><span>${stepTag("notif", "Notifications")}</span></header>
      <h1 class="title">Turn on notifications</h1>
      <p class="lead">Halftime tells you when to take a break while you work in other apps. Without notifications it can't reach you, so it needs them on.</p>
      ${off ? `<section class="note"><h2>They're off for Halftime</h2><p>Open System Settings → Notifications → Halftime and turn on <b>Allow notifications</b>. Then come back here.</p></section>`
        : `<section class="note"><h2>Your Mac will ask</h2><p>Choose <b>Allow</b> when your Mac asks whether Halftime may send notifications.</p></section>`}
      <div class="stick">${off ? btn("Open notification settings", "notif", "big") : btn(notifWait ? "Waiting for your answer…" : "Ask again", "notif-ask", "big")}${btn("Check again", "notif-check", "ghost")}</div>`;
  }

  // ---------- taps
  function onClick(e) {
    fingerDown = false; typingUntil = 0; // the tap is over: what it changes draws at once (only background redraws wait for a finger)
    const b = e.target.closest("[data-s]"); if (!b) return;
    const inSheet = b.closest("#sheet"), inTabs = b.closest("#tabs");
    if (!inSheet && !inTabs && !root.contains(b)) return;
    const k = b.dataset.s, v = b.dataset.v;
    if (Date.now() - drawnAt < 280 && /^(break-ask|end-ask|sus|sus-start|fin|pull|task-skip|start|done|take|keep|band|consent-yes|consent-no|begin)$/.test(lastKey)) return; // the second half of a double tap
    drawnAt = Date.now(); lastKey = k;
    // tabs and sheets
    if (k === "look") return Look.flip();
    if (k === "support-back") { supportBack = false; return go("settings"); }
    if (k === "tab") { if (!tabView() && v !== "support") return; supportBack = v === "support" && view === "settings"; howOpen = false; COMM.note = ""; if (v === "community") loadChat(); if (v === "board") loadBoard(); if (v === "stats") loadStats(); return go(v); }
    if (k === "about") return openSheet("about");
    if (k === "sess-open") { if (!logList().some((x) => x.id === v)) return; if (view !== "sess") sessFrom = view === "week" || view === "day" ? view : "today"; sessSel = v; return go("sess"); }
    if (k === "day-open") { if (!/^\d{4}-\d\d-\d\d$/.test(v || "")) return; daySel = v; return go("day"); }
    if (k === "day-back") return go("week");
    if (k === "rp-play") return rpPlay();
    if (k === "rp-prev" || k === "rp-next") return rpJump(k === "rp-next" ? 1 : -1);
    if (k === "sess-back") { rpStop(); rp.id = ""; } // the replay starts at minute 0 next time
    if (k === "sess-back") return go(sessFrom === "day" && daySel ? "day" : sessFrom === "week" ? "week" : "today");
    if (k === "sess-all") { sessAll = !sessAll; return draw(); }
    if (k === "days-all") { daysAll = !daysAll; return draw(); }
    if (k === "about-support") { closeSheet(); return go("support"); }
    if (k === "app-reload") { location.reload(); return; }
    if (k === "rq-tracker") { REQ.tracker = v; return draw(); }
    if (k === "rq-send") return sendRequest(MAC ? "app" : "signin");
    if (k === "rq-again") { store.del("ht2-requested"); return draw(); }
    if (k === "rq-open") { REQ.open = true; draw(); const e = document.getElementById("rq-email"); if (e) { e.focus({ preventScroll: true }); e.scrollIntoView({ block: "center" }); } return; }
    if (k === "rq-jump") { const f = document.getElementById("request"), e = document.getElementById("rq-email"); if (f) f.scrollIntoView({ block: "start", behavior: "smooth" }); if (e) e.focus({ preventScroll: true }); return; }
    if (k === "signin") { sev("signin", "start"); sflush(); location.href = "/api/me?op=start"; return; }
    if (k === "signout") {
      if (S) { closeSheet(); return toast("Finish this session first."); }
      // a linked phone stops getting this account's breaks first (the unlink needs the sign-in), then signs out
      closeSheet(); (store.get("ht2-relay", false) ? relayLink(false) : Promise.resolve()).finally(() => fetch("/api/me?op=signout", { method: "POST", credentials: "same-origin" }).catch(() => {}));
      store.del("ht2-me"); forgetRemote(); Object.assign(ME, { signedIn: false, name: "", email: "" }); COMM.board = null; sev("signin", "signout"); toast("Signed out of Halftime."); return go("signin");
    }
    if (k === "privacy") return openSettings();
    if (k === "set-page") { setPage = SET_PAGES[v] ? v : null; if (setPage === "distract") Mac.post("apps-list"); draw(); scrollTo(0, 0); screen("settings" + (setPage ? "_" + setPage : "")); return; }
    if (k === "settings-back") { setPage = null; const to = settingsFrom && settingsFrom !== "settings" && VIEWS[settingsFrom] ? settingsFrom : S ? home() : "today"; settingsFrom = null; return go(to); }
    if (k === "pref") { setPref(v, !prefs()[v]); toast(prefs()[v] ? "On." : "Off."); return draw(); }
    if (k === "app-pick") { if (apps) { const a = apps.find((x) => x.id === v); if (a) a.picked = !a.picked; } Mac.post("apps-pick", { id: v }); store.set("ht2-apps-n", pickedN()); store.set("ht2-apps-asked", true); return draw(); }
    if (k === "app-add") return Mac.post("apps-add");
    if (k === "site-pick") { if (sites) { const a = sites.find((x) => x.id === v); if (a) a.picked = !a.picked; } Mac.post("sites-pick", { id: v }); store.set("ht2-apps-n", pickedN()); store.set("ht2-apps-asked", true); return draw(); }
    if (k === "site-add") { const el = document.getElementById("v-site"), t = el ? el.value.trim() : ""; if (!t) { siteErr = "Type a website first, like youtube.com."; return draw(); } Mac.post("sites-add", { site: t.slice(0, 100) }); if (el) el.value = ""; return; }
    if (k === "sites-allow") return Mac.post("sites-allow");
    if (k === "mac-update-check") { if (UPD.state === "checking" || UPD.state === "installing" || UPD.state === "restarting") return; UPD.state = "checking"; if (sheet === "about") paintSheet(); else draw(); Mac.post("update-check");
      clearTimeout(UPD.timer); UPD.timer = setTimeout(() => { if (UPD.state === "checking") { UPD.state = "old"; if (sheet === "about") paintSheet(); if (view === "settings") draw(); } }, 15000); return; }
    if (k === "mac-update-install") { if (S && S.phase === "live") return toast("Finish your session first, then update."); UPD.state = "installing"; sev("mac_update", "install", { latest: UPD.latest, have: macBuild(), from: sheet === "update" ? "prompt" : "settings" }); if (sheet === "update" || sheet === "about") paintSheet(); draw(); Mac.post("update-install"); return; }
    if (k === "upd-later") { store.set("ht2-upd-later", { build: UPD.latest, until: Date.now() + 12 * 3600 * 1000 }); sev("mac_update", "later", { latest: UPD.latest }); return closeSheet(); }
    if (k === "apps-open") { Mac.post("apps-list"); return go("apps"); }
    if (k === "apps-later") { store.set("ht2-apps-asked", true); sev("apps_step", "later"); return draw(); }
    if (k === "apps-done" || k === "apps-skip") { store.set("ht2-apps-asked", true); sev("apps_step", k === "apps-done" ? "done" : "skip", { picked: (apps || []).filter((x) => x.picked).length, sites: (sites || []).filter((x) => x.picked).length }); return go("today"); }
    if (k === "sprior-inc" || k === "sprior-dec") { setPrior(priorToday() + (k === "sprior-inc" ? 30 : -30)); if (S && S.bf && isTimed()) { S.bf.inp = bfInputs(S.bf.rating); snapBf(); replan(); save(); } return draw(); }
    if (k === "set-timer") { store.set("ht2-last", { ...store.get("ht2-last", {}), timer: v }); return draw(); }
    if (k === "night-edit") { const n = nights().find((x) => x.date === v); editNight = { key: v, min: n ? Math.round(n.sleepMin) : lastTyped() }; return openSheet("night"); }
    if (k === "en-inc" || k === "en-dec") { editNight.min = clampN(editNight.min + (k === "en-inc" ? 15 : -15), 0, 840); return paintSheet(); }
    if (k === "en-save") { saveTyped(editNight.key, editNight.min, true); sev("night_edit", "save", { tracker: !!trackerNight(editNight.key), days_ago: Math.round((Date.parse(todayKey()) - Date.parse(editNight.key)) / 864e5) }); closeSheet(); toast("Saved. It's marked edited."); return draw(); }
    if (k === "en-del") { saveTyped(editNight.key, null); sev("night_edit", "remove", {}); closeSheet(); toast(trackerNight(editNight.key) ? "Back to your tracker's number." : "Removed."); return draw(); }
    if (k === "tonight") { sev("stop_tonight", "home", { today_min: Math.round(todayActiveMin()) }); sflush(); return openSheet("tonight"); }
    if (k === "sheet-close") return closeSheet();
    if (k === "player") { playerSel = v || ""; return openSheet("player"); }
    if (k === "report-open") { reportSent = false; return openSheet("report"); }
    if (k === "report-send") {
      const el = document.getElementById("report-text"), text = el ? el.value.trim() : "";
      if (!text) { if (el) el.focus(); return toast("Write a few words first."); }
      const ctx = { app: "v2", view, session: S && S.phase === "live" ? { arm: S.arm, min: Math.round(sessMin()) } : null, consent: joined() };
      if (!window.HT || !HT.report) return toast("Couldn't send it. Try again in a minute.");
      HT.report(text, ctx).then((ok) => { if (ok) { reportSent = true; paintSheet(); } else toast("Couldn't send it. Check the connection and try again."); });
      return;
    }
    if (k === "sleep-open") return openSheet("sleep");
    if (k === "sl-inc" || k === "sl-dec") { sleepDraft = clampN(sleepDraft + (k === "sl-inc" ? 15 : -15), 0, 840); return paintSheet(); }
    if (k === "sl-save") { saveTyped(todayKey(), sleepDraft); closeSheet(); toast("Saved for today."); return draw(); }
    if (k === "sl-del") { saveTyped(todayKey(), null); closeSheet(); toast("Removed."); return draw(); }
    if (k === "share" && !consent()) { closeSheet(); afterConsent = view === "settings" ? "settings" : "back"; return go("consent"); }
    if (k === "share") { const yes = !joined(); setSharing(yes); toast(yes ? "Sharing on. Thanks." : `Sharing off. Nothing leaves ${here}.`); return draw(); }
    if (k === "notif") {
      if (MAC) return Mac.post("notification-settings");
      if (Push.state === "on") { Push.off().then(() => { toast("Notifications off."); draw(); }); return; }
      if (Push.state === "ask" && !consent()) { closeSheet(); afterConsent = "push"; return go("consent"); }
      if (Push.state === "ask") { Push.enable().then((ok) => { toast(pushMsg(ok)); draw(); }); return; }
      if (Push.state === "install") { closeSheet(); hintOpen = true; store.del("ht2-install-hide"); if (!S) go("today"); return; }
      return toast(deliveryLine());
    }
    if (k === "band-change") { if (S) return toast("Finish this session first."); backTo = view === "settings" ? "settings" : null; closeSheet(); afterConsent = null; return go("band"); }
    if (k === "collected") { closeSheet(); afterConsent = view === "settings" ? "settings" : "back"; return go("consent"); }
    if (k === "delete") { if (taskRunning) return; backTo = view === "settings" ? "settings" : null; closeSheet(); delBusy = false; return go("delete"); }
    if (k === "push-on") { if (!consent()) { afterConsent = "push"; return go("consent"); } return turnOnPush(); }
    if (k === "relay-on") { closeSheet(); return void turnOnRelay(); }
    if (k === "relay-off") { relayLink(false).then((ok) => { toast(ok ? "Off. Your Mac's breaks stay on your Mac." : "That didn't go through. Try again in a minute."); draw(); }); return; }
    if (k === "push-test") return void Push.test();
    if (k === "remote-refresh") { loadRemote(true); return; }
    if (k === "hint") { hintOpen = !hintOpen; return draw(); }
    if (k === "install-hide") { store.set("ht2-install-hide", true); return draw(); }
    if (k === "how") { howOpen = !howOpen; return draw(); }
    if (k === "plan-how") { planHow = !planHow; return draw(); }
    // first run
    if (k === "start") { if (PHONEVIEW && !DEMO) return toast("Start a session on your Mac. It shows here when it's done."); return startFlow(); }
    if (k === "consent-back") { const a = afterConsent; afterConsent = null; return a === "settings" ? go("settings") : go(a === "back" && S ? home() : "today"); }
    if (k === "consent-yes" || k === "consent-no") {
      const yes = k === "consent-yes";
      setSharing(yes);
      const next = afterConsent; afterConsent = null;
      return afterShare(next, yes);
    }
    if (k === "band-back") { const b = backTo; backTo = null; return go(b || "today"); }
    if (k === "name-back") {
      const b = backTo; backTo = null; return go(b || "today");
    }
    if (k === "name-open") { COMM.err = ""; backTo = VIEWS[view] && view !== "username" ? view : null; return go("username"); }
    if (k === "name-later") { store.set("ht2-name-later", true); sev("username", "later"); return draw(); }
    if (k === "name-save") return void saveName();
    if (k === "chat-send") return void sendChat();
    if (k === "notif-back") { notifWait = false; return go("today"); }
    if (k === "notif-ask") { notifWait = true; Mac.post("notif-ask"); return draw(); }
    if (k === "notif-check") { notifWait = false; if (notifOk()) return startFlow(); Mac.post("notif-status"); return toast("Still off. Turn them on in System Settings, then check again."); }
    if (k === "band") {
      const was = band(); store.set("ht2-band", v); sev("band", v);
      if (CLOUD[was] && was !== v && cloudCache(was)) disconnectCloud(was);
      if (CLOUD[v] && CS[v].state !== "connected" && !S) { store.set("ht2-resume-start", Date.now()); return connectCloud(v); } // to Google or WHOOP and back to /v2?fitbit=… or ?whoop=…, then on to setup
      if (S) return go(home()); return startFlow();
    }
    if (k === "cloud-sync") return syncNow();
    if (k === "cloud-connect") { if (S) return toast("Finish this session first."); if (!cloud()) return; closeSheet(); return connectCloud(band()); }
    if (k === "cloud-disconnect") { if (!cloud()) return; return openSheet("disconnect"); }
    if (k === "cloud-disconnect-yes") { const kk = band(), nm = cloud() && cloud().name; if (!CLOUD[kk]) return; closeSheet(); disconnectCloud(kk).then(() => { toast(`${nm} disconnected. Halftime can't read it any more.`); draw(); }); return; }
    // setup
    if (k === "cancel-setup") { if (starting) return; draft = null; return go("today"); }
    if (k === "len") { draft.planned = +v; return draw(); }
    if (k === "plan-use") { const c = planCtx(draft), p = c && c.plans.find((x) => x.id === v); if (p && p.kind === "now") { draft.planned = p.length; sev("plan_use", planAsk.pick && planAsk.pick.plan_id === v ? "ai" : "code", { len: p.length }); } return draw(); }
    if (k === "plan-rest") { sev("plan_use", "rest"); draft = null; toast("Rest well. Halftime will be here tomorrow."); return go("today"); }
    if (k === "free-clear") { draft.freeUntil = ""; return draw(); }
    if (k === "setup-more" && draft) { const el = document.getElementById("setup-more"); draft.more = !!(el && el.hidden); return draw(); }
    if (k === "rate" && draft) { draft.rating = draft.rating === +v ? null : +v; return draw(); }
    if (k === "sleep-inc" || k === "sleep-dec") { draft.sleepMin = clampN(draft.sleepMin + (k === "sleep-inc" ? 15 : -15), 0, 840); draft.sleepEdit = true; draft.sleepSrc = "typed"; draft.sleepTouched = true; return draw(); }
    if (k === "sleep-edit") { draft.sleepEdit = true; draft.sleepSrc = "typed"; return draw(); }
    if (k === "sleep-type") { draft.sleepEdit = true; draft.sleepSrc = "typed"; draft.sleepTouched = true; return draw(); }
    if (k === "sleep-skip") { draft.sleepSkip = true; return draw(); }
    if ((k === "prior-inc" || k === "prior-dec") && draft) { draft.prior = clampN((draft.prior || 0) + (k === "prior-inc" ? 30 : -30), 0, 900) || null; return draw(); }
    if (k === "sleep-unskip") { draft.sleepSkip = false; return draw(); }
    if (k === "begin") { b.disabled = true; b.textContent = "Starting…"; return begin(); }
    if (k === "hist-hide" || k === "hist-week") { store.set("ht2-hist-seen", true); return k === "hist-week" ? go("week") : draw(); }
    if (k === "timer" && draft) { draft.timer = v; return draw(); }
    if (k === "reclass") return reclass(v); // the summary, after the session ended (S is gone by then)
    if (!S && !["done", "done-week", "sus", "sus-back", "sus-start", "del-yes", "del-cancel"].includes(k)) return;
    // session
    if (k === "card-open") { cardOpen = true; return go("live"); }
    if (k === "rate-open") { rateOpen = true; return draw(); }
    if (k === "rate-close") { rateOpen = false; return draw(); }
    if (k === "rate-now") { rateOpen = false; setRating(+v, "during"); toast(S.cue && !S.cue.done && !S.cue.shownAt && S.cue.kind === "consider" ? `Got it. Next break suggestion: about ${clock(S.cue.at)}.` : "Got it."); return draw(); }
    if (k === "fb-focus" && S.fb) { S.fb.focus = S.fb.focus === v ? null : v; if (S.fb.focus && S.fb.rating != null) return finishFeedback(false); save(); return draw(); }
    if (k === "fb-rate" && S.fb) { S.fb.rating = S.fb.rating === +v ? null : +v; if (S.fb.focus && S.fb.rating != null) return finishFeedback(false); save(); return draw(); }
    if (k === "fb-done") return finishFeedback(false);
    if (k === "fb-skip") return finishFeedback(true);
    if (k === "clock" && S) { // testers tap the big clock: say where the session is and what comes next
      const sm = Math.round(studyMin()), c = S.cue, next = c && !c.shownAt && !c.done && c.at > Date.now() ? ` Halftime checks in at about ${clock(c.at)}.` : "";
      return toast(`${sm} of ${Math.max(1, S.planned - (S.extended || 0))} min${S.extended ? ` (+${S.extended} added)` : ""} studied${S.arm === "pomodoro" ? ` · fixed ${PW()}/${PB()} timer` : ""}.${next}`);
    }
    if (k === "why") { whyOpen = !whyOpen; sev("study_why", whyOpen ? "open" : "close", { study: S.id, arm: S.arm }); return draw(); }
    if (k === "wrong-open") { wrongOpen = true; notNowAsk = false; return draw(); }
    if (k === "wrong-back") { wrongOpen = false; return draw(); }
    if (k === "wrong" && v === "reason" && S && S.cue && S.cue.kind === "consider") { wrongOpen = "which"; return draw(); }
    if (k === "wrong-which") return respond("wrong", "reason:" + (["minutes", "sleep", "tired", "hrv", "other"].includes(v) ? v : "other"));
    if (k === "wrong") return respond("wrong", v);
    if (k === "take") return respond("take");
    if (k === "take-anyway") { respond("keep"); return startBreak(5, "manual"); }
    if (k === "stop-tonight") { if (!S || S.phase !== "live") return; sev("stop_tonight", "card", { study: S.id, today_min: Math.round(todayActiveMin()) }); respond("stop"); return endSession("user"); }
    if (k === "keep") { // break-v2: one optional tap on why (Busy / Not tired yet / skip) before it's closed
      if (S.cue && S.cue.kind === "consider" && isV2() && !notNowAsk) { notNowAsk = true; return draw(); }
      return respond("keep");
    }
    if (k === "notnow") return respond("keep", v);
    if (k === "len-pick" && S.cue && !S.cue.done) { S.cue.breakMin = +v; S.cue.lenPicked = true; sev("study_len_pick", v, { study: S.id, suggested: S.cue.lenBy }); save(); return draw(); }
    if (k === "snooze") return respond("snooze");
    if (k === "break-ask") { breakAsk = true; endAsk = false; extendAsk = false; return draw(); }
    if (k === "pause") return startPause();
    if (k === "ff") return fastForward(+v);
    if (k === "ff-tools") { store.set("ht2-ff", !ffOn()); sev("ff_tools", ffOn() ? "on" : "off"); return draw(); }
    if (k === "ff-go") { const el = document.getElementById("v-ffn"), n = parseInt(String(el ? el.value : "").replace(/[−–]/g, "-").replace(/[^\d-]/g, ""), 10); if (!Number.isFinite(n) || !n) { if (el) el.focus(); return toast("Type a number of minutes, like +21 or -10."); } return fastForward(n); }
    if (k === "extend-ask") { extendAsk = true; breakAsk = false; endAsk = false; return draw(); }
    if (k === "extend-cancel") { extendAsk = false; return draw(); }
    if (k === "extend") return extend(+v);
    if (k === "break-cancel") { breakAsk = false; return draw(); }
    if (k === "break-5" || k === "break-15") return startBreak(k === "break-5" ? 5 : 15, "manual");
    if (k === "plus5") { if (!S.brk) return; S.brk.plus = 5; S.brk.endAt += (5 * MIN) / SPEED; sev("study_break", "plus5", { study: S.id, arm: S.arm }); Push.cancel(["break_over"]).then(() => S && S.brk && Push.schedule([{ kind: "break_over", at: new Date(S.brk.endAt).toISOString(), m: 0 }], false)); save(); toast(`Added 5 minutes. Back by ${clock(S.brk.endAt)}.`); return draw(); }
    if (k === "break-end") return endBreak("user");
    if (k === "end-ask") { endAsk = true; breakAsk = false; extendAsk = false; return draw(); }
    if (k === "end-no") { endAsk = false; return draw(); }
    if (k === "end-yes") return endSession("user");
    if (k === "end-discard") return endSession("discard");
    if (k === "wake") { setWake(!wakeWanted).then(draw); return; }
    if (k === "stale-stop") return endSession("stale", S.staleAt);
    if (k === "stale-go") { // "Still going" after an hour away from the Mac: it was study (on paper, reading), so it counts
      if (S.awayLong) { const i = S.breaks.map((x) => x.from).lastIndexOf("away"); if (i >= 0) S.breaks.splice(i, 1); S.awayLong = 0; sev("study_break", "away_was_study", { study: S.id, arm: S.arm }); }
      S.seenAt = Date.now(); S.hidAt = 0; save(); if (!tickT) tickT = setInterval(tick, 1000); return go(home()); }
    // check-in
    if (k === "task-skip") { checkin.step = "place"; save(); return go("checkin"); }
    if (k === "task-run") { const T = task(), el = root.querySelector("#v-task"), mine = checkin; root.querySelector(".col").hidden = true; taskRunning = true;
      return Promise.resolve().then(() => T.run(el)).catch(() => null).then((r) => { taskRunning = false; if (checkin !== mine) return; checkin.task = r ? r : { id: T.id, score: null, skipped: true }; checkin.step = "place"; save(); go("checkin"); }); }
    if (k === "place") { checkin.place = checkin.place === v ? null : v; save(); return draw(); }
    if (k === "needed") { checkin.timing = v === "yes" ? 0.6 : 0; checkin.needed = v; save(); return draw(); } // no break came: "yes, I needed one" counts as a bit too late
    if (k === "ck-save" || k === "ck-skip") { if (k === "ck-skip") { checkin.place = checkin.place || null; checkin.timing = null; } if (!PHONE) return finishCheckin(); checkin.step = "pull"; save(); return go("checkin"); }
    if (k === "pull") { checkin.pull = v; return finishCheckin(); }
    if (k === "sus-start") { susA = []; return go("sus"); }
    if (k === "sus") { if (!susA) return; susA.push(+v); if (susA.length === SUS.length) { store.set("ht2-sus-done", true); sev("study_sus", String(susScore(susA)), { answers: susA, sessions: logList().length }); sflush(); } return go("sus"); }
    if (k === "sus-back") { susA.pop(); return go("sus"); }
    if (k === "done") { checkin = null; susA = null; return go("today"); }
    if (k === "done-week") { checkin = null; susA = null; return go("week"); }
    if (k === "del-cancel") { if (delBusy) return; const b = backTo; backTo = null; return go(b && !S ? b : home()); }
    if (k === "del-yes") return forget();
  }
  let freeT = 0;
  function onInput(e) {
    const id = e.target.id;
    if (id === "v-plan" && draft) draft.plan = e.target.value;
    else if (id === "v-free" && draft) { draft.freeUntil = e.target.value; clearTimeout(freeT); freeT = setTimeout(() => { if (view !== "setup") return; draw(); const f = document.getElementById("v-free"); if (f) f.focus(); }, 700); }
    else if (id === "v-name") COMM.nameDraft = e.target.value;
    else if (id === "v-timing" && checkin) {
      const x = +e.target.value; checkin.timing = x / 100;
      const word = x <= -60 ? "Too soon" : x <= -20 ? "A bit too soon" : x < 20 ? "Spot on" : x < 60 ? "A bit too late" : "Too late";
      e.target.setAttribute("aria-valuetext", word); const w = document.getElementById("v-timing-w"); if (w) w.textContent = `${word}. ${S && S.arm === "pomodoro" ? "Thanks: it helps compare fixed timers with Halftime's timing." : word === "Spot on" ? "Thanks. Your timing stays as it is." : "Halftime will adjust your breaks next time."}`;
    }
    else if (id === "v-chat") COMM.text = e.target.value;
    else if (id === "v-ff") { const x = +e.target.value, w = x ? `${x > 0 ? "+" : "−"}${Math.abs(x)} min` : "0 min"; e.target.setAttribute("aria-valuetext", w); const n = document.getElementById("v-ff-n"); if (n) n.textContent = x ? `${w}, let go to move` : "drag to move"; }
    else if (id === "v-own" && draft) draft.own = clampN(Math.round(+e.target.value || 40), 10, 120);
    else if (id === "v-rp") { rpStop(); rpSet(+e.target.value); }
    else if (id === "s-own") store.set("ht2-last", { ...store.get("ht2-last", {}), own: clampN(Math.round(+e.target.value || 40), 10, 120) });
    else if (/^v-(sleep|sl|en)-[hm]$/.test(id)) { // typed sleep: keep the number, show it, no redraw while typing
      const pre = id.slice(0, -2), min = typedMin(pre), v = document.querySelector(`[data-val="${pre}"]`);
      if (pre === "v-sleep" && draft) { draft.sleepMin = min; draft.sleepEdit = true; draft.sleepSrc = "typed"; draft.sleepTouched = true; }
      else if (pre === "v-sl") sleepDraft = min; else if (pre === "v-en" && editNight) editNight.min = min;
      if (v) v.textContent = sleepText(min).replace(/\u00a0/g, " ");
    }
    else if (id === "rq-email") REQ.email = e.target.value; else if (id === "rq-temail") REQ.temail = e.target.value; else if (id === "rq-note") REQ.note = e.target.value;
  }

  // ---------- delete my data: the server's rows for this visitor id, then this phone's copy
  async function forget() {
    if (delBusy || DEMO) return; delBusy = true; draw();
    const v = visitor(), wasOn = !!(window.HT && HT.isRecording());
    const call = () => fetch("/api/forget", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: v }) });
    try {
      if (window.HT && HT.forget) HT.forget();
      if (v.length >= 16) { const r = await call(); if (!r.ok) throw new Error(String(r.status)); }
      try { if (Push.sub) await Push.sub.unsubscribe(); } catch {}
      for (const kk of Object.keys(CLOUD)) if (cloudCache(kk) || band() === kk) await disconnectCloud(kk); // cancels Halftime's access at Google or WHOOP too
      if (v.length >= 16) { await new Promise((res) => setTimeout(res, 1500)); await call().catch(() => {}); }
      clearInterval(tickT); tickT = null; S = null;
      if (window.HalftimeNight) await HalftimeNight.forget().catch(() => {});
      // the Google sign-in ends too, or /api/me would bring the name and username straight back after "Delete everything"
      await fetch("/api/me?op=signout", { method: "POST", credentials: "same-origin" }).catch(() => {});
      Object.assign(ME, { signedIn: false, name: "", email: "" });
      Mac.report(); // N18: the menu bar stops offering Start Studying once you're signed out
      if (MAC) Mac.post("apps-forget"); // the Mac app's own copy: picked apps and websites, and two weeks of minutes in each
      try { Object.keys(localStorage).filter((k) => k.startsWith("ht") && k !== "ht-optout").forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); } catch {}
      dead = true; const tb = document.getElementById("tabs"); if (tb) tb.hidden = true;
      root.innerHTML = `<h1 class="title">Deleted.</h1><p class="lead">Everything saved for ${here} is gone from the server, and Halftime on ${here} is cleared. Sharing is off, and you're signed out.</p><div class="col"><a class="btn big" href="/v2">Start over</a></div>`;
    } catch (e) {
      if (wasOn) { try { localStorage.removeItem("ht-optout"); } catch {} }
      delBusy = false; draw(); const m = root.querySelector("#v-delmsg"); if (m) m.textContent = `The server couldn't delete it just now, so nothing was deleted and nothing changed on ${here}. Please try again later.`;
    }
  }

  // ---------- the synthetic fortnight for ?demo=week (seeded, labelled; never saved or sent)
  function seedDemo() {
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const t = L.dayOf(Date.now()), ns = [], log = [];
    for (let i = 20; i >= 0; i--) {
      const k = L.addDays(t, -i), short = rnd() < 0.3, sleep = Math.round(short ? 330 + rnd() * 40 : 415 + rnd() * 45);
      ns.push({ date: k, sleepMin: sleep, src: "typed" });
      if (i > 0 && rnd() < 0.8) { const [y, m, d] = k.split("-").map(Number), at = new Date(y, m - 1, d, 14 + Math.floor(rnd() * 5), Math.floor(rnd() * 60)).getTime(), planned = [45, 50, 60][Math.floor(rnd() * 3)];
        const kept = Math.round(planned * (short ? 0.72 + rnd() * 0.12 : 0.88 + rnd() * 0.1)), aw = short ? 4 + Math.floor(rnd() * 4) : 1 + Math.floor(rnd() * 3);
        log.unshift({ id: "demo" + i, n: 0, arm: rnd() < 0.5 ? "halftime" : "pomodoro", startAt: at, minutes: kept, planned, plan: "", breaks: 1, awayN: aw, awayMin: aw * 2, cue: null, cues: 1, taken: 1, finished: "mostly", pull: short ? "little" : "none", qa: false }); }
    }
    log.sort((a, b) => b.startAt - a.startAt);
    // each sample session's own detail (2026-12-08): breaks, distraction stretches, answers. A second seed, so the
    // fortnight's numbers above stay as they were. Made up, like everything in the sample.
    let s2 = 11; const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(r2() * a.length)];
    for (let w = 0; w < 6; w++) r2(); // a small seed starts near 0: skip the first few
    const PLANS = ["Orgo problem set", "Read ch. 7 for bio", "Calc practice exam", "Lab report draft", "Pharm flashcards", ""];
    for (const e of log) {
      if (r2() < 0.35) e.startAt += 4 * 60 * MIN; // some sample evenings, so the time-of-day line has two sides
      const ht = e.arm === "halftime", at1 = Math.round(e.minutes * (0.5 + r2() * 0.2)), len = ht ? pick([10, 10, 15]) : 10;
      const over = r2() < 0.25 ? 2 + Math.floor(r2() * 5) : 0, early = !over && r2() < 0.2 ? 3 : 0, blen = len + over - early;
      Object.assign(e, { plan: pick(PLANS), speed: 1, watch: true, extended: 0, stretch: Math.max(at1, e.minutes - at1), offers: 1, cues: 1, taken: 1, pomo: ht ? undefined : [50, 10],
        brk: [{ at: at1, len: blen, from: ht ? "suggest" : "pomo", plan: len, how: early ? "user" : "time", ...(over ? { over } : {}) }], dis: [], cueLog: [] });
      for (let k = Math.floor(r2() * 4); k > 0; k--) { const r = r2(), app = r < 0.45 ? "Discord" : r < 0.75 ? "YouTube" : "Instagram", first = r2() < 0.5;
        e.dis.push({ at: Math.round(first ? 3 + r2() * Math.max(1, at1 - 9) : at1 + blen + 2 + r2() * Math.max(1, e.minutes - at1 - 8)), len: 1 + Math.floor(r2() * 5), app }); }
      e.dis.sort((a, z) => a.at - z.at);
      const per = new Map(); for (const d of e.dis) per.set(d.app, (per.get(d.app) || 0) + d.len);
      e.apps = [...per].sort((a, z) => z[1] - a[1]); e.distractMin = e.dis.reduce((x, d) => x + d.len, 0);
      e.endAt = e.startAt + (e.minutes + blen + e.distractMin) * MIN;
      if (ht) { const nn = r2() < 0.3 ? 1 : 0; e.offers += nn; e.cues += nn; if (nn) e.cueLog.push({ at: Math.max(5, at1 - 10), k: "consider", r: "keep", d: "busy" });
        e.bf = { v: "break-v2.1", T: 0.6, notNow: nn, answers: { busy: nn, not_tired: 0, skip: 0 }, ratingStart: 2 + Math.floor(r2() * 3), fb: [{ focus: r2() < 0.65 ? "better" : r2() < 0.7 ? "same" : "worse", rating: 1 + Math.floor(r2() * 3), skipped: false }] }; }
      e.place = pick(["yes", "yes", "no", "unsure"]); e.timing = r2() < 0.8 ? Math.round((r2() - 0.5) * 16) / 20 : null;
    }
    store.set("ht2-nights", ns); store.set("ht2-log", log); store.set("ht2-consent", { choice: "decline", at: Date.now(), v: CONSENT_V }); store.set("ht2-band", "none");
  }

  // ---------- boot
  function init() {
    root = document.getElementById("v2"); if (!root) return;
    if (DEMO) seedDemo();
    document.addEventListener("click", onClick);
    const up = () => { if (!fingerDown) return; fingerDown = false; if (drawLater) setTimeout(() => { if (!fingerDown && drawLater) draw(); }, 350); }; // after the click that follows has landed
    document.addEventListener("pointerdown", () => { fingerDown = true; setTimeout(up, 1500); }, true); // never stuck: a lost pointerup lets go after 1.5 s
    document.addEventListener("pointerup", up, true); document.addEventListener("pointercancel", up, true);
    root.addEventListener("input", onInput);
    // the replay bar (2026-12-11, Heramb: "the study scroll is not working"): Safari and the Mac app (WebKit) only drag a
    // range input from its thumb, and here the thumb is invisible. So a press, drag or finger anywhere on the bar sets the
    // minute under it, and a sideways two-finger trackpad swipe steps through the minutes (an up-down one still scrolls
    // the page). The input stays for the keyboard (arrows, Home, End) and screen readers.
    let rpDrag = null, rpWheel = 0;
    const rpAt = (e) => { const h = e.target && e.target.closest && e.target.closest(".rphit"), inp = h && document.getElementById("v-rp"); if (!inp) return null;
      const b = h.getBoundingClientRect(); return { h, inp, m: Math.round(clampN((e.clientX - b.left) / (b.width || 1), 0, 1) * (+inp.max || 0)) }; };
    root.addEventListener("pointerdown", (e) => { if (e.button) return; const a = rpAt(e); if (!a) return; e.preventDefault(); rpDrag = e.pointerId;
      try { a.h.setPointerCapture(e.pointerId); } catch {} try { a.inp.focus({ preventScroll: true }); } catch {} rpStop(); rpSet(a.m); });
    root.addEventListener("pointermove", (e) => { if (rpDrag !== e.pointerId) return; const a = rpAt(e); if (a) rpSet(a.m); });
    const rpEnd = (e) => { if (rpDrag === e.pointerId) rpDrag = null; };
    root.addEventListener("pointerup", rpEnd); root.addEventListener("pointercancel", rpEnd);
    root.addEventListener("wheel", (e) => { const a = rpAt(e); if (!a || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault();
      rpWheel += e.deltaX; const step = Math.trunc(rpWheel / 12); if (step) { rpWheel -= step * 12; rpStop(); rpSet(rp.m + step); } }, { passive: false });
    root.addEventListener("change", (e) => { if (e.target && e.target.id === "v-ff" && +e.target.value) fastForward(+e.target.value); });
    root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target && e.target.id === "v-ffn") { e.preventDefault(); const b = root.querySelector('[data-s="ff-go"]'); if (b) b.click(); } });
    document.getElementById("sheet").addEventListener("input", onInput); // the sheets (Week → a night, last night's sleep) sit outside root
    document.getElementById("scrim").addEventListener("click", closeSheet);
    addEventListener("keydown", (e) => { if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.key !== "Enter") typingUntil = Date.now() + 1200; if (e.key === "Escape" && sheet) closeSheet(); else if ((e.key === "Enter" || e.key === " ") && e.target && e.target.id === "v-clock") { e.preventDefault(); e.target.click(); } });
    S = DEMO ? null : store.get("ht2-session", null);
    if (S && S.speed && S.speed !== SPEED) { Push.cancel(null); S = null; save(); }
    if (S && S.hidAt) { // the app was closed or reloaded mid-session: that time was out of view, unless it was left overnight (the stale screen asks)
      const now = Date.now(), stale = (now - S.seenAt) * SPEED > 45 * MIN && sessMin(now) > S.planned + 90;
      closeAway(stale ? Math.max(S.hidAt, S.seenAt) : now); save(); }
    if (S && S.phase === "checkin") { checkin = S.ck || { step: "place", task: null, place: null, timing: null, pull: null }; if (checkin.step === "finished") checkin.step = "place"; S.ck = checkin; view = "checkin"; }
    else if (S) { view = home(); cardOpen = !!(S.cue && S.cue.shownAt && !S.cue.done); }
    const t = Qs.get("tab"); if (!S && t === "week") view = "week";
    // the phone (2026-12-08): the read-only view, from the last copy of your sessions until the server answers
    if (PHONEVIEW && !DEMO) { const c = store.get("ht2-remote", null); if (c && Array.isArray(c.sessions)) Object.assign(REMOTE, { sessions: c.sessions, at: c.at || 0, state: "cached" }); if (S) { S = null; view = "today"; } }
    if (!BROWSER && !MAC && !DEMO) { view = "maconly"; booted = true; draw(); screen(view); return; } // the Mac app only
    Mac.listen();
    const wanted = view; if (!DEMO) { const c = meCache(); if (c) Object.assign(ME, { known: true, signedIn: true, name: c.name, email: c.email }); else view = "signin"; }
    booted = true;
    // back from "Sign in with Google" (/api/fitbit-callback → /v2?signin=…)
    const si = Qs.get("signin");
    if (si && !DEMO) {
      try { const u = new URL(location.href); u.searchParams.delete("signin"); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch {}
      sev("signin", si);
    }
    checkMe().then(() => {
      if (!ME.signedIn) { if (view !== "signin") { clearInterval(tickT); tickT = null; } view = "signin"; draw(); }
      else if (view === "signin") { view = wanted === "signin" ? "today" : wanted; draw(); if (S && (view === "live" || view === "break") && !tickT) { tickT = setInterval(tick, 1000); tick(); } }
      const msg = { ok: ME.signedIn ? `Signed in${firstName() ? ` as ${firstName()}` : ""}.` : "", denied: "You didn't sign in.", needed: "Sign in first, then connect your tracker.", error: "Sign-in didn't work. Please try again.", off: "Sign-in isn't switched on here yet." }[si] || "";
      if (msg) toast(msg);
      if (ME.signedIn) { cloudSync(false); loadRemote(false); commMe().then(() => { if (tabView()) draw(); }); }
    });
    if (S && (view === "live" || view === "break")) { tickT = setInterval(tick, 1000); tick(); } // (not while the sign-in screen is up)
    pushOpen = false;
    draw();
    screen(view);
    // route A: time out of view during a session (another app, or the screen locked). Breaks don't count.
    document.addEventListener("visibilitychange", () => {
      const now = Date.now();
      if (document.visibilityState === "hidden") { if (PHONE && S && S.phase === "live" && !S.brk && !S.hidAt) { S.hidAt = now; save(); } else if (S) save(); }
      else {
        if (S) { tick(); if (view !== "stale") closeAway(now); save(); } // left running overnight: the stale screen asks first, and the night isn't "out of view"
        if (wakeWanted && !wake) setWake(true); Push.refresh(); cloudSync(false); loadRemote(false); if (tabView()) draw();
      }
    });
    addEventListener("pagehide", () => { if (S) save(); });
    if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "push_open" && S) { pushOpen = /^(suggest|pomo_break)/.test(e.data.kind || ""); tick(); pushOpen = false; } });
    // a WHOOP sync in this browser (laptop): Today and setup follow it
    addEventListener("halftime:night", () => { if (tabView() || view === "setup") draw(); });
    Push.init();
    setInterval(() => { if (document.visibilityState !== "visible") return; if (view === "community") loadChat(); else if (view === "board") loadBoard(); }, 60000); // no notifications: only while you look
    // back from Google or WHOOP (/api/fitbit-callback → /v2?fitbit=…, /api/whoop-callback → /v2?whoop=…): say what happened,
    // read the nights, tidy the address bar
    let justConnected = false;
    for (const k of Object.keys(CLOUD)) {
      const r = Qs.get(k); if (!r || DEMO) continue;
      const nm = CLOUD[k].name;
      const msg = { connected: `${nm} connected. Halftime reads your ${CLOUD[k].reads}.`, denied: `${nm} wasn't connected: access wasn't allowed.`, no_sleep: `Halftime needs the sleep permission. Connect ${nm} again and allow sleep.`, off: `${nm} sign-in isn't switched on here yet.`, signed_out: `Sign in to Halftime first, then connect ${nm}.`, error: `${nm} couldn't connect. Please try again.` }[r] || "";
      if (r === "connected") { store.set("ht2-band", k); justConnected = true; }
      sev(CLOUD[k].src + "_connect", r); if (msg) setTimeout(() => toast(msg), 300);
      try { const u = new URL(location.href); u.searchParams.delete(k); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch {}
    }
    // connected from Start studying: back to the setup screen, once the first nights are in (Anika, day 1: she landed
    // on Today and had to press Start studying again)
    const resume = store.get("ht2-resume-start", 0); if (resume) store.del("ht2-resume-start");
    const goOn = justConnected && resume && Date.now() - resume < 15 * MIN && !S;
    if (ME.signedIn) { const sy = cloudSync(justConnected); if (goOn) Promise.resolve(sy).then(() => { if (!S && view === "today") startFlow(); }); }
    if (standalone() && !sget("ht-pwa-seen")) { sset("ht-pwa-seen", "1"); if (window.HT && !DEMO) HT.event("pwa", { value: "standalone_open", extra: { app: "v2" } }); }
  }
  window.V2 = { init, link: () => L.compute({ nights: nights(), sessions: logList() }), view: () => view };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
