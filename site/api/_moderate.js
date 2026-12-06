// AI review of what people write in the community chat and in usernames (2026-12-05). OpenAI's moderation model
// (free to use; OPENAI_API_KEY). Only the text itself is sent: never a name, email or id.
//   { ok: true }                 fine to post
//   { ok: false, why: "toxic" }   harassment, hate, sexual, violence…: refused
//   { ok: false, why: "support" } it reads like self-harm: not posted; the app shows who to talk to instead
//   { ok: false, why: "unchecked" } no key, no network or a timeout: refused, never posted unchecked
const SELF_HARM = ["self-harm", "self-harm/intent", "self-harm/instructions"];

export async function moderate(text, { fetchImpl = fetch, key = process.env.OPENAI_API_KEY || "", timeout = 6000 } = {}) {
  if (!key) return { ok: false, why: "unchecked" };
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeout);
  try {
    const r = await fetchImpl("https://api.openai.com/v1/moderations", {
      method: "POST", signal: ac.signal, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "omni-moderation-latest", input: String(text).slice(0, 2000) }),
    });
    if (!r.ok) return { ok: false, why: "unchecked" };
    const j = await r.json(), res = j && j.results && j.results[0];
    if (!res) return { ok: false, why: "unchecked" };
    const cats = res.categories || {};
    if (SELF_HARM.some((c) => cats[c])) return { ok: false, why: "support" };
    if (res.flagged) return { ok: false, why: "toxic" };
    return { ok: true };
  } catch { return { ok: false, why: "unchecked" }; }
  finally { clearTimeout(timer); }
}
