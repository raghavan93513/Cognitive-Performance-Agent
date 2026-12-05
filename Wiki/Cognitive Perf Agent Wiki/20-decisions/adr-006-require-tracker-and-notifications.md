---
title: "ADR-006 — Require a connected tracker and Mac notifications"
category: 20-decisions
tags: [decision, wearables]
status: accepted
decided_on: 2026-12-05
deciders: [Raghavan Vaidhyaraman]
sources: ["site/assets/v2.js"]
summary: "A session can start only with a WHOOP or Fitbit connected and Mac notifications allowed; without them the break can't be timed or delivered."
base_confidence: 0.6
lifecycle: draft
lifecycle_changed: 2026-12-05
tier: supporting
created: 2026-12-05T18:00:00Z
updated: 2026-12-05T18:00:00Z
---

# ADR-006 — Require a connected tracker and Mac notifications

**Decided by:** Raghavan · **Team:** to confirm.

## Context

Raghavan, 2026-12-05: "Force app notifications, or else the app is useless" and "Force connecting watch, or else the app is useless". Without notifications the break card only shows inside a window you aren't looking at; without a tracker, sleep (the strongest input, [[12-research/break-v2-evidence]]) is a guess.

## Options considered

| Option | For | Against |
|---|---|---|
| Keep both optional (before) | Anyone can try it, including people with no wearable (ICP_4) | Breaks arrive unseen; typed sleep is rough |
| Require both | The product works as designed for everyone who uses it | Excludes people without a WHOOP or Fitbit; one more step at the start |

## Decision

Require both before a session starts. "No tracker" is no longer offered; a night can still be corrected by hand in Week. On the Mac, the app asks for notifications before the first session and won't start one while they're off (it shows how to turn them on). Test speed (`?speed=N`, the self-test) skips both. An older Mac app that can't report its setting isn't blocked.

## Consequences

People without a WHOOP or Fitbit can't use Halftime. The landing page and the tracker question now say so.

## Revisit when

A tester without a supported tracker asks to join, or another tracker (Apple Health, Oura) becomes readable.

*Related:* [[20-decisions/20-decisions|Decisions]] · [[20-decisions/adr-005-distraction-apps|ADR-005]]
