---
title: "ADR-005 — Count minutes in picked distraction apps (Mac)"
category: 20-decisions
tags: [decision, privacy]
status: accepted
decided_on: 2026-12-01
deciders: [Raghavan Vaidhyaraman, Heramb Chaudhari, Alexa Kafka, Yulee Kang]
sources: ["mac/Sources/Halftime/Distraction.swift", "mac/Sources/Halftime/Sites.swift"]
summary: "On the Mac, minutes with a picked distraction app in front don't count as study; app names stay on the Mac, only a session total is sent."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: supporting
created: 2026-12-01T22:00:00Z
updated: 2026-12-06T20:00:00Z
---

# ADR-005 — Count minutes in picked distraction apps (Mac)

**Decided by:** Raghavan · **Team:** confirmed (Heramb, Alexa and Yulee agreed, 2026-12-01, as Raghavan reported).

## Context

Raghavan's feedback: let people pick the apps that pull them away; detect them on the Mac; those minutes shouldn't count as study. Before, the Mac app knew only idle time and never which app.

## Options considered

| Option | For | Against |
|---|---|---|
| Don't measure apps | Simplest; strongest privacy line | Study minutes include time in Discord or Netflix |
| Frontmost app, picked apps only, names stay on the Mac | No permission needed; only totals leave | Apps, not websites (Netflix in a browser is missed) |
| Browser extension for websites too | Covers sites | More permissions; the spike isn't production-ready |

## Decision

Frontmost app only (`NSWorkspace`, no permission). A skippable first-run checklist, all unticked; Settings to edit it. Names and per-app minutes stay in the Mac's own storage; `/v2` hears only start/stop and sends `distract_min` per session. No separate score term (the evidence is correlational).

## Consequences

Consent text changed from "never which app" to exactly this. Websites are out of scope this round, and the UI says so.

## Update 2026-12-06: websites, a grace period, and more (Heramb)

**Decided by:** Heramb (asked for items 1–8 of the distraction review, 2026-12-06). **Team:** websites change what the Mac app reads, so they need the team's OK before anyone outside the team uses them; raise it at the next meeting. Recorded per CLAUDE.md ("record who decided").

- **A glance isn't a distraction.** A picked app or site has to stay in front 30 s before it counts, then counts from when it came to the front (the same spirit as "pauses under 5 min still count").
- **More apps.** iPhone Mirroring (your phone on the Mac), Telegram, Signal, Prime Video, Games, News and Roblox, each bundle id checked on an installed copy or a published listing. Not Minecraft: the game runs as Java, not as its launcher.
- **Websites (the revisit condition above).** Opt-in: nothing is read until the person ticks a site (13 offered, the same as Halftime for Chrome, plus their own). Then, during a session only and only while Safari, Chrome, Arc, Brave, Edge or Vivaldi is the front app, the Mac app asks that browser (Apple Events; macOS asks once per browser) for the front tab's address every 5 s, keeps only the host name long enough to compare it with the list on this Mac, and drops it. Chrome-family private windows are skipped; Safari doesn't tell scripts which windows are private (said in Settings). Firefox isn't covered. Site names and minutes stay on the Mac like app names; `/v2` hears only the name picked; the server still gets only `distract_min`. This reads an address on the device, which CLAUDE.md's default-deny list names, so it is **opt-in, local-only, not kept**, and needs the team's confirmation.
- **"That was for studying".** The session summary offers each app or site by name; a tap moves its minutes back to study on the device and sends `study_reclass` (minutes only, never the name).
- **Nudge (opt-in, both arms).** After 5 min in a distraction, a quiet Mac note: "Back to it, or make this your break?" Making it a break counts the stretch as rest from when it started. Both arms get it, so distraction minutes stay comparable between arms; it's off by default.
- **Week on the Mac.** The last 7 days of minutes per app or site, shown on this Mac only ("a pattern, not a cause").
- **Admin.** Distraction minutes by arm (sessions that measured them, any minutes, average, share of study + distraction, minutes moved back), to answer the revisit condition below.
- **Delete my data** now clears the Mac app's picks and minutes too (before, it said "cleared" but left them).

Still no score term.

## Revisit when

If testers want websites (then revisit the laptop-use extension spike), or if the totals don't change any session.

*Related:* [[20-decisions/20-decisions|Decisions]] · [[12-research/break-v2-evidence|break-v2 evidence]] · [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]]
