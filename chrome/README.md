# Halftime for Chrome

Splits a Halftime for Mac study session into minutes on the student's own picked **Social / Video / Chat** sites,
other Chrome tabs, other apps and away. Halftime gets category minutes only, never sites, web addresses, titles, page
content or screenshots. Built 2026-12-01 from the Nov 15 spike (`tools/spikes/laptop-use/`), for **internal (team)
testing**. Not committed, not on the Web Store, and not to be used with anyone outside the team until the team decides
(ADR) and consent v5 is in.

| Folder | What |
|---|---|
| `extension/` | The MV3 extension: `background.js` (counting + native port), `tally.js` (pure counting), `sites.js` (the 13 built-in sites, their category, and checks for a student's own site), `options.*` (site picker), `popup.*` (the student's own view) |
| `host/main.swift` | `halftime-chrome-host`, the native-messaging relay to the app, with allow-lists both ways |
| `PROTOCOL.md` | The messages, and what the Mac app has to build |
| `dev/` | Internal testing before the Mac app speaks the protocol |
| `test/` | `tally.test.mjs` (34), `host.test.mjs` (11), `run.mjs` (23 headless; `--headed` adds a real-focus check against macOS) |

## How it can't see what you see

- Permissions: `storage`, `idle`, `alarms`, `nativeMessaging`. No `tabs`, `history`, `webNavigation`, `scripting`,
  content scripts or network access. Private windows are not allowed.
- Chrome shows the extension a tab's address **only on sites the student picked** (one "allow" prompt per site). On
  every other tab the address and title are `undefined` to it; the end-to-end test checks this.
- On a picked site it keeps only the hostname, to look up the category. Per-site minutes stay in the popup on this Mac.
- The relay forwards only whole-number totals in the six buckets; anything else is dropped (tested).

## Test

```bash
chrome/build.sh
```
```bash
node chrome/test/tally.test.mjs && node chrome/test/host.test.mjs && node chrome/test/run.mjs
```

`run.mjs` uses a throwaway Chrome for Testing profile (from `~/.cache/puppeteer/chrome/`) and local synthetic pages.
Add `--headed` on a Mac to watch it (it opens a Chrome window).

## Try it in your own Chrome (team only, before the Mac app is wired)

1. `chrome/dev/install-host.sh`: copies the relay to `~/Library/Application Support/Halftime/` and registers it with
   Google Chrome for your user. Undo with `--remove`.
2. Chrome → `chrome://extensions` → Developer mode on → **Load unpacked** → choose `chrome/extension`. Pin it.
3. Toolbar button → **Pick sites** → pick a few → Allow.
4. `node chrome/dev/fake-app.mjs 15` stands in for Halftime for Mac: it starts a 15-minute session and prints exactly
   what Halftime would receive. Browse normally; press `p` to peek, `e` to end, `q` to quit.
5. Check the toolbar popup: the same totals, plus your per-site minutes (yours only).

## What the student can do

- **Pick sites** (13 built in) and **add your own site** with a category of their choosing. Chrome asks before each
  one; only the bare hostname is stored, on this computer.
- **Pause 30 min** from the toolbar popup. Paused time is its own bucket ("not measured"), then counting resumes.
- **For class this session**: tick a picked site in the popup and it counts as "other tabs" until the session ends.
- See this session's minutes and switches per category, and their per-site minutes (theirs only).

Halftime gets, per session: minutes in 7 buckets (`social, video, chat, other, outside, away, paused`) and how many
times the student switched into Social, Video and Chat. Protocol v4, see PROTOCOL.md.

Browsers: the extension loads unpacked in Chrome, Edge, Brave, Arc, Vivaldi and Chromium (same ID);
`dev/install-host.sh` registers the relay with each of them that has been used on this Mac.

Idle: after 5 minutes with no keyboard or mouse input the time counts as away, back-dated to the last input; Video
keeps counting for up to 30 minutes of no input (watching = not touching).

Known limits: Chromium browsers only (no Safari or Firefox); Arc, Edge, Brave and Vivaldi are registered but not yet tried by hand; a gap of under 5 minutes without input
(a quick look at your phone) still counts as whatever tab is in front; a video in picture-in-picture or on a second screen doesn't count.
