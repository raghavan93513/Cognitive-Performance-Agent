---
title: "ADR-007 — Usernames, community chat, leaderboard and human support"
category: 20-decisions
tags: [decision, privacy, students]
status: accepted
decided_on: 2026-12-05
deciders: [Raghavan Vaidhyaraman]
sources: ["site/api/community.js", "site/api/_points.js", "site/api/_moderate.js", "https://www.health.columbia.edu/content/hours-and-locations"]
summary: "Everyone picks a username; people who share get a points leaderboard and a moderated global chat (1 message/hour, kept, no notifications); a Support tab links Columbia CPS 24/7."
base_confidence: 0.55
lifecycle: draft
lifecycle_changed: 2026-12-05
tier: supporting
created: 2026-12-05T22:00:00Z
updated: 2026-12-09T18:30:00Z
---

# ADR-007 — Usernames, community chat, leaderboard and human support

**Decided by:** Raghavan · **Team:** to confirm.

## Context

Raghavan's system design (2026-12-05) adds three boxes: **Human support** (Columbia's mental health team), **Community** (a global chat) and **Points / Leaderboard**. All need a username.

## Options considered

| Option | For | Against |
|---|---|---|
| No social features | Least data, least moderation work | No motivation or peer support |
| Leaderboard and chat for everyone | Simple to explain | Breaks "Use it without sharing: nothing leaves this Mac" |
| Leaderboard and chat only for people who share (chosen) | Keeps the consent promise | Non-sharers see an explanation, not the board |

## Decision

- **Username** for everyone, chosen before the first session (3–20 of a–z, 0–9, _; unique; checked by AI moderation). Kept on the server so it stays unique.
- **Leaderboard** (people who share): points from Halftime sessions only. 1 point per 12 min, at most 10 a day (2 h); +2 on a day you take a suggested break; a streak (25+ min a day) adds 10% a day up to double from day 11; ranked by this week. Computed in code (`site/api/_points.js`) from `study_end` events. Our variant of Raghavan's "doubles the points": it rewards consistency without a cliff when a day is missed, and the break bonus rewards rest rather than grinding. ^[inferred]
- **Community chat** (people who share): one global room; messages kept; one message per hour (enforced in the database); no notifications; every message checked by OpenAI's moderation model first. Toxic → refused; self-harm → not posted, Columbia CPS and 988 shown instead; if the check can't run → refused. Delete my data removes your messages and username.
- **Support tab:** Columbia Counseling and Psychological Services, 212-854-2878, answered 24/7 (checked on health.columbia.edu, 2026-12-05); Lerner Hall 8th floor; urgent drop-in; 988; 911. This brings back "Talk to someone", which Heramb removed on 2026-12-01, as a full tab.

## Consequences

Consent v6 asks everyone again. Usernames, daily minutes, points and messages are visible to other users. Chat text goes to OpenAI moderation (CLAUDE.md rule 5 names this exception). Nobody moderates by hand yet: the team should check the chat in Supabase now and then.

## Amended 2026-12-09: the way into Community (Heramb)
- Community left the tab bar on 2026-12-07 (Heramb) and then had no way in.
- It's back as one quiet row at the bottom of Board, under "How points work": "Community chat · One room for everyone in the test ›". It opens the Community page, which now has "‹ Board" at the top.
- The chat itself, its rules and what it collects are unchanged (consent v6). This changes what users see, so it's flagged for the team.

## Revisit when

The first report of an unkind message that got through, a tester who feels pressured by the leaderboard, or CPS asks for different wording.

*Related:* [[20-decisions/20-decisions|Decisions]] · [[20-decisions/adr-003-ai-session-summary|ADR-003]] · [[20-decisions/adr-006-require-tracker-and-notifications|ADR-006]]
