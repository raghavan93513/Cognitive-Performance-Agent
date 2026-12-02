---
title: "ADR-002 — Stop collecting location"
category: 20-decisions
tags: [decision, privacy]
status: accepted
decided_on: 2026-12-01
deciders: [Raghavan Vaidhyaraman, Heramb Chaudhari, Alexa Kafka, Yulee Kang]
sources: ["tools/site/supabase.sql", "site/api/collect.js"]
summary: "Halftime no longer stores city, region or country; the IP address stays only for spam and abuse limits."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: supporting
created: 2026-12-01T22:00:00Z
updated: 2026-12-01T22:00:00Z
---

# ADR-002 — Stop collecting location

**Decided by:** Raghavan · **Team:** confirmed (Heramb, Alexa and Yulee agreed, 2026-12-01, as Raghavan reported).

## Context

`/api/collect` stored an approximate place from Vercel's headers, used only for the `/admin` Places card. Raghavan's feedback (2026-12-01): location isn't needed for the study and adds risk.

## Options considered

| Option | For | Against |
|---|---|---|
| Keep it | A map in /admin | Not needed for any decision; more personal data in a public-repo project |
| Drop location, keep IP for abuse limits | Minimal data; rate limits keep working | IP is still personal data |
| Drop both | Least data | No spam or abuse protection on Request access |

## Decision

Drop location: `/api/collect` doesn't read the place headers; the migration empties the old columns and a trigger keeps them empty. The IP address is kept, and the consent screen says it's used only for spam and abuse limits. `/admin` loses its Places card and place columns.

## Consequences

Consent v5 and every privacy sentence updated. Older rows lose their place.

## Revisit when

If an abuse case shows the IP isn't enough, or the team needs region for the writeup (then ask again with consent).

*Related:* [[20-decisions/20-decisions|Decisions]] · [[12-research/break-v2-evidence|break-v2 evidence]] · [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]]
