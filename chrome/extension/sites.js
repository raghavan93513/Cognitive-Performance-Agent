// The sites a student can pick, each in one category. Halftime only ever learns the category minutes, never the site.
// Every domain here must also be in manifest.json "optional_host_permissions": Chrome shows the extension a tab's
// address only on sites the student granted, so it can't see any other site at all.
// Adding a site = one line here + its pattern(s) in the manifest + reload the extension.
export const CATEGORIES = [
  { id: "social", label: "Social" },
  { id: "video", label: "Video" },
  { id: "chat", label: "Chat" },
];

export const SITES = [
  { label: "Instagram", cat: "social", domains: ["instagram.com"] },
  { label: "TikTok", cat: "social", domains: ["tiktok.com"] },
  { label: "X (Twitter)", cat: "social", domains: ["x.com", "twitter.com"] },
  { label: "Reddit", cat: "social", domains: ["reddit.com"] },
  { label: "Facebook", cat: "social", domains: ["facebook.com"] },
  { label: "Snapchat", cat: "social", domains: ["snapchat.com"] },
  { label: "Pinterest", cat: "social", domains: ["pinterest.com"] },
  { label: "YouTube", cat: "video", domains: ["youtube.com"] },
  { label: "Netflix", cat: "video", domains: ["netflix.com"] },
  { label: "Twitch", cat: "video", domains: ["twitch.tv"] },
  { label: "Discord", cat: "chat", domains: ["discord.com"] },
  { label: "WhatsApp Web", cat: "chat", domains: ["web.whatsapp.com"] },
  { label: "Messenger", cat: "chat", domains: ["messenger.com"] },
];

// "*.instagram.com" also matches instagram.com itself; "*://" means http and https only.
export const originsFor = (site) => site.domains.map((d) => `*://*.${d}/*`);
// The category of a picked domain (picks are domains from SITES).
export const catOf = (domain) => (SITES.find((s) => s.domains.includes(domain)) || {}).cat || null;

// A site the student types in ("Add your own site"): returns a bare lowercase hostname or null.
// Accepts "example.com", "www.example.com", "https://example.com/some/page"; keeps only the hostname (the path is
// dropped before anything is stored). Refuses IP addresses, single words and anything with a port or a login.
export function validDomain(input) {
  let h = String(input || "").trim().toLowerCase();
  if (!h || h.length > 253) return null;
  if (!/^[a-z]+:\/\//.test(h)) h = "https://" + h;
  let u;
  try { u = new URL(h); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password) return null;
  h = u.hostname.replace(/\.$/, "").replace(/^www\./, "");
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(h)) return null;
  if (SHARED.has(h)) return null; // a shared suffix would cover thousands of unrelated sites
  return h;
}
export const originsForDomain = (d) => [`*://*.${d}/*`];
// Suffixes many unrelated sites share: refused as "your own site" (not a full public-suffix list, the common ones).
const SHARED = new Set(["co.uk", "ac.uk", "org.uk", "com.au", "co.in", "co.jp", "com.br", "co.nz", "edu.au", "github.io",
  "gitlab.io", "vercel.app", "netlify.app", "pages.dev", "web.app", "firebaseapp.com", "herokuapp.com", "blogspot.com",
  "wordpress.com", "substack.com", "tumblr.com", "notion.site", "glitch.me", "repl.co", "azurewebsites.net",
  "cloudfront.net", "s3.amazonaws.com", "appspot.com", "edu", "com", "org", "net"]);
