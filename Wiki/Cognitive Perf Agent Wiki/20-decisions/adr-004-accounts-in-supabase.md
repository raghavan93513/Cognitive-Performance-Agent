---
title: "ADR-004 — Keep a profile (name and email) for signed-in people"
category: 20-decisions
tags: [decision, privacy]
status: accepted
decided_on: 2026-12-01
deciders: [Raghavan Vaidhyaraman, Heramb Chaudhari, Alexa Kafka, Yulee Kang]
sources: ["tools/site/supabase.sql", "site/api/_profile.js", "site/api/me.js"]
summary: "Signed-in people who share get a profile row (coded id, name, email, consent, settings) that only Halftime's server functions can read; Delete my data removes it."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: supporting
created: 2026-12-01T22:00:00Z
updated: 2026-12-01T22:00:00Z
---

# ADR-004 — Keep a profile (name and email) for signed-in people

**Decided by:** Raghavan · **Team:** confirmed (Heramb, Alexa and Yulee agreed, 2026-12-01, as Raghavan reported).

## Context

Until now the server kept only a coded id, never the name or email. Raghavan's feedback: store accounts in Supabase through server APIs, so the team can see who is who in /admin and settings follow a person.

## Options considered

| Option | For | Against |
|---|---|---|
| Coded id only (as before) | Least personal data | Admins can't tell testers apart; settings don't follow a person |
| Profile with name and email, server-only | Admin can see who; settings sync | Reverses a consent promise; more personal data |

## Decision

`halftime.profiles` with row-level security and no policies; written and read only by `halftime_profile_save` / `_get`, which check a server key (`HALFTIME_DB_KEY`, in Vercel). `/api/me` creates the row after sign-in, only for people who agreed to share on the v5 consent screen, and deletes it if they turn sharing off. `/admin` shows names and emails. Delete my data deletes the row.

## Consequences

The consent promise "Halftime's server doesn't keep [your name and email]" is withdrawn everywhere; consent v5 asks again. Someone must run the migration and set the key.

## Revisit when

If the project ends or the class report doesn't need names: delete the table.

*Related:* [[20-decisions/20-decisions|Decisions]] · [[12-research/break-v2-evidence|break-v2 evidence]] · [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]]
