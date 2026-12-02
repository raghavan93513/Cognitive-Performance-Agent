import { SITES, CATEGORIES, originsFor, validDomain, originsForDomain, catOf } from "./sites.js";

const list = document.getElementById("sites"), msg = document.getElementById("msg");
const getPicks = async () => (await chrome.storage.local.get("picks")).picks || [];
const getCustom = async () => (await chrome.storage.local.get("custom")).custom || [];

// A pick counts only while Chrome still grants the site (the student can take access away in Chrome's settings).
async function reconcile() {
  const picks = await getPicks(), keep = [];
  for (const d of picks) if (await chrome.permissions.contains({ origins: originsForDomain(d) })) keep.push(d);
  if (keep.length !== picks.length) await chrome.storage.local.set({ picks: keep });
  const all = await getCustom(), custom = all.filter((c) => keep.includes(c.domain));
  if (custom.length !== all.length) await chrome.storage.local.set({ custom }); // write only when something changed
  return { picks: keep, custom };
}

const button = (text, pressed, label, onClick) => {
  const li = document.createElement("li"), b = document.createElement("button");
  b.type = "button"; b.className = "site"; b.textContent = text; b.setAttribute("aria-pressed", String(pressed));
  b.dataset.label = label; b.addEventListener("click", onClick);
  li.append(b); return li;
};

async function draw() {
  const { picks, custom } = await reconcile();
  list.innerHTML = "";
  for (const cat of CATEGORIES) {
    const h = document.createElement("h2"), ul = document.createElement("ul");
    h.className = "cat"; h.textContent = cat.label; ul.className = "sites";
    for (const site of SITES.filter((x) => x.cat === cat.id)) {
      const on = site.domains.every((d) => picks.includes(d));
      ul.append(button(site.label, on, site.label, () => toggle(site, !on)));
    }
    for (const c of custom.filter((x) => x.cat === cat.id)) {
      const li = button(`${c.domain} ×`, true, c.domain, () => removeOwn(c.domain));
      li.firstChild.title = "Your own site. Click to remove it.";
      ul.append(li);
    }
    list.append(h, ul);
  }
}

async function toggle(site, on) {
  const origins = originsFor(site);
  // ask first, straight from the click with no await before it: Chrome shows its "allow" prompt only for a user gesture
  const granted = on ? await chrome.permissions.request({ origins }).catch(() => false) : false;
  let picks = await getPicks();
  if (on) {
    if (!granted) { msg.textContent = `Not added: Chrome didn't get your OK for ${site.label}.`; return draw(); }
    picks = [...new Set([...picks, ...site.domains])];
    msg.textContent = `${site.label} added.`;
  } else {
    await chrome.permissions.remove({ origins }).catch(() => false);
    picks = picks.filter((d) => !site.domains.includes(d));
    msg.textContent = `${site.label} removed. The extension can no longer see when you're on it.`;
  }
  await chrome.storage.local.set({ picks });
  draw();
}

// "Add your own site": one site, the category the student chooses. Only the hostname is kept, only on this computer.
document.getElementById("own").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("ownSite"), cat = document.getElementById("ownCat").value;
  const d = validDomain(input.value);
  if (!d) { msg.textContent = "That doesn't look like a website. Try something like example.com."; return; }
  if (catOf(d)) { msg.textContent = "That one is already in the list above: tap its button instead."; return; }
  if (!CATEGORIES.some((c) => c.id === cat)) return;
  // request first, straight from the click (no awaits before it), or Chrome refuses to show its prompt
  chrome.permissions.request({ origins: originsForDomain(d) }).catch(() => false).then(async (granted) => {
    if (!granted) { msg.textContent = `Not added: Chrome didn't get your OK for ${d}.`; return; }
    const picks = [...new Set([...(await getPicks()), d])];
    const custom = [...(await getCustom()).filter((c) => c.domain !== d), { domain: d, cat }];
    await chrome.storage.local.set({ picks, custom });
    input.value = "";
    msg.textContent = `${d} added as ${CATEGORIES.find((c) => c.id === cat).label}.`;
    draw();
  });
});

async function removeOwn(d) {
  await chrome.permissions.remove({ origins: originsForDomain(d) }).catch(() => false);
  await chrome.storage.local.set({ picks: (await getPicks()).filter((x) => x !== d), custom: (await getCustom()).filter((c) => c.domain !== d) });
  msg.textContent = `${d} removed. The extension can no longer see when you're on it.`;
  draw();
}

document.getElementById("forget").addEventListener("click", async () => {
  for (const d of await getPicks()) await chrome.permissions.remove({ origins: originsForDomain(d) }).catch(() => false);
  await chrome.storage.local.clear();
  msg.textContent = "Forgotten. Nothing is stored now.";
  draw();
});

draw();
