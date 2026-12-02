---
title: "ADR-005 — Count minutes in picked distraction apps (Mac)"
category: 20-decisions
tags: [decision, privacy]
status: accepted
decided_on: 2026-12-01
deciders: [Raghavan Vaidhyaraman, Heramb Chaudhari, Alexa Kafka, Yulee Kang]
sources: ["mac/Sources/Halftime/Distraction.swift"]
summary: "On the Mac, minutes with a picked distraction app in front don't count as study; app names stay on the Mac, only a session total is sent."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: supporting
created: 2026-12-01T22:00:00Z
updated: 2026-12-01T22:00:00Z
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

## Revisit when

If testers want websites (then revisit the laptop-use extension spike), or if the totals don't change any session.

*Related:* [[20-decisions/20-decisions|Decisions]] · [[12-research/break-v2-evidence|break-v2 evidence]] · [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]]
