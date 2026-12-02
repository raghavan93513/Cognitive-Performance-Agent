// Accounts (C6, 2026-12-01): one profile row per signed-in person who agreed to share, in Supabase (halftime.profiles,
// tools/site/supabase.sql): the coded id (_person.js), display name, email, created date, consent version and choice,
// and the opt-in settings. Only Halftime's server writes or reads it: the database functions check HALFTIME_DB_KEY,
// which lives only in Vercel. Without that key (a local run, or before it's set up) nothing is stored and the app
// works as before. Never logs a name or email.
import { rpc, configured } from "./_db.js";
import { personFor } from "./_person.js";

const KEY = () => process.env.HALFTIME_DB_KEY || "";
export const profilesOn = () => configured() && KEY().length >= 32;

// the settings a person can change (Settings page); anything else is dropped
const BOOL = ["ai", "front", "eye"];
export function cleanSettings(s) {
  const o = {};
  if (!s || typeof s !== "object") return o;
  for (const k of BOOL) if (typeof s[k] === "boolean") o[k] = s[k];
  if (Number.isFinite(s.breakDefault) && [5, 10, 15, 20].includes(s.breakDefault)) o.breakDefault = s.breakDefault;
  return o;
}

export async function saveProfile(user, extra = {}) {
  if (!profilesOn() || !user || !user.email) return { ok: false, off: true };
  const person = personFor(user.email);
  if (!person) return { ok: false, off: true };
  const p = { person, name: String(user.name || "").slice(0, 120), email: String(user.email).slice(0, 200) };
  if (extra.consent && typeof extra.consent === "object") {
    const c = extra.consent;
    if (c.choice === "agree" || c.choice === "decline") p.consent = c.choice;
    if (Number.isInteger(c.v) && c.v > 0 && c.v < 100) p.consent_v = c.v;
    if (Number.isFinite(c.at)) p.consent_at = new Date(c.at).toISOString();
  }
  if (extra.settings) p.settings = cleanSettings(extra.settings);
  try { return (await rpc("halftime_profile_save", { p_key: KEY(), p }, { timeout: 4000 })) || { ok: false }; }
  catch (e) { console.error("profile save failed", String(e).slice(0, 120)); return { ok: false }; }
}

export async function deleteProfile(user) {
  if (!profilesOn() || !user || !user.email) return { ok: false, off: true };
  try { return (await rpc("halftime_profile_delete", { p_key: KEY(), p_person: personFor(user.email) }, { timeout: 4000 })) || { ok: false }; }
  catch (e) { console.error("profile delete failed", String(e).slice(0, 120)); return { ok: false }; }
}

export async function getProfile(user) {
  if (!profilesOn() || !user || !user.email) return null;
  try { const r = await rpc("halftime_profile_get", { p_key: KEY(), p_person: personFor(user.email) }, { timeout: 4000 }); return r && r.ok && !r.missing ? r : null; }
  catch { return null; }
}
