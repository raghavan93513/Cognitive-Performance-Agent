import { SITES } from "./sites.js";

const $ = (id) => document.getElementById(id);
$("pick").addEventListener("click", () => chrome.runtime.openOptionsPage());

const { picks = [] } = await chrome.storage.local.get("picks");
const labelOf = (d) => (SITES.find((s) => s.domains.includes(d)) || { label: d }).label;
const names = [...new Set(picks.map(labelOf))];
$("picks").textContent = names.length ? `Your sites: ${names.join(", ")}` : "No sites picked yet, so nothing counts as Social, Video or Chat.";

const ask = (msg) => chrome.runtime.sendMessage(msg);
let st = await ask({ type: "status" });
const n = (ms) => Math.round(ms / st.unitMs);
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// Minutes per picked site, merged by label (x.com + twitter.com = X). Shown here only; Halftime never gets it.
function perSite(sites, toMin) {
  const by = {};
  for (const [d, v] of Object.entries(sites || {})) by[labelOf(d)] = (by[labelOf(d)] || 0) + toMin(v);
  return Object.entries(by).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
}
function draw(title, b, sw, sites) {
  const rows = [["Social", b.social, sw.social], ["Video", b.video, sw.video], ["Chat", b.chat, sw.chat], ["Other tabs", b.other], ["Outside Chrome", b.outside],
    ["Away (locked, or idle 5+ min)", b.away], ["Paused", b.paused || 0]];
  $("title").textContent = title;
  $("buckets").innerHTML = rows.map(([k, v, x]) => `<tr><th scope="row">${k}${x ? ` <span class="muted">· ${x}×</span>` : ""}</th><td>${v} min</td></tr>`).join("");
  $("sites").innerHTML = sites.length ? sites.map(([k, v]) => `<li>${k} <span>${v} min</span></li>`).join("") : "";
  $("sitesNote").hidden = !sites.length;
  $("report").hidden = false;
}

function controls() {
  $("controls").hidden = !st.running;
  if (!st.running) return;
  const paused = st.pausedUntil && st.pausedUntil > Date.now();
  $("pause").textContent = paused ? "Resume counting" : "Pause 30 min";
  $("pausedNote").textContent = paused ? `Paused until ${time(st.pausedUntil)}. Halftime sees it as not measured.` : "";
  // one row per picked site (X counts once): ticking it makes it "other" for the rest of this session only
  const box = $("exempt"); box.innerHTML = "";
  const seen = new Set();
  for (const d of picks) {
    const label = labelOf(d); if (seen.has(label)) continue; seen.add(label);
    const domains = picks.filter((x) => labelOf(x) === label);
    const row = document.createElement("label"), cb = document.createElement("input");
    row.className = "ex"; row.textContent = label; cb.type = "checkbox"; cb.dataset.label = label;
    cb.checked = domains.every((x) => st.exempt.includes(x));
    cb.addEventListener("change", async () => { for (const x of domains) st = await ask({ type: "exempt", domain: x, on: cb.checked }); render(); });
    row.append(cb); box.append(row);
  }
  if (!picks.length) box.innerHTML = `<p class="muted">Pick sites first.</p>`;
}
$("pause").addEventListener("click", async () => {
  st = await ask({ type: st.pausedUntil && st.pausedUntil > Date.now() ? "resume" : "pause" });
  render();
});

function render() {
  $("state").textContent = "";
  $("link").textContent = st.connected ? "Linked to Halftime for Mac." : "Not linked to Halftime for Mac yet. Open Halftime, or reinstall it if this stays.";
  if (st.running) {
    const { ms, sites } = st.now;
    const b = Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, n(v)]));
    draw("This session so far", b, st.now.switches || {}, perSite(sites, n));
  } else if (st.last) {
    draw("Last session", st.last, st.last.switches || {}, perSite(st.last.sites, (m) => m));
    $("state").textContent = "No session running.";
  } else $("state").textContent = "No session running. Counting starts when you press Start in Halftime for Mac.";
  controls();
}
render();
