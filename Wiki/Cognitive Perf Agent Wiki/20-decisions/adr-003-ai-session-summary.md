---
title: "ADR-003 — An opt-in AI session summary, checked in code"
category: 20-decisions
tags: [decision, privacy]
status: accepted
decided_on: 2026-12-01
deciders: [Raghavan Vaidhyaraman, Heramb Chaudhari, Alexa Kafka, Yulee Kang]
sources: ["site/api/insight.js", "site/api/_insight.js", "site/assets/insight.js"]
summary: "After a session, an optional AI summary of that session's numbers; code computes everything, checks the AI's words, and falls back to a code-built summary."
base_confidence: 0.65
lifecycle: draft
lifecycle_changed: 2026-12-01
tier: supporting
created: 2026-12-01T22:00:00Z
updated: 2026-12-01T22:00:00Z
---

# ADR-003 — An opt-in AI session summary, checked in code

**Decided by:** Raghavan · **Team:** confirmed (Heramb, Alexa and Yulee agreed, 2026-12-01, as Raghavan reported).

## Context

Raghavan's feedback asked for end-of-session insights (good things first, then what to improve) written by an AI agent, with a validation agent, while keeping CLAUDE.md rule 3 (the LLM never computes the score).

## Options considered

| Option | For | Against |
|---|---|---|
| Code-built summary only | No third party; predictable | Less natural words |
| AI summary, opt-in, derived numbers only, checked in code | Better words; nothing personal leaves; failures fall back | A third party (OpenAI) gets session numbers when turned on |
| AI summary on by default | More people see it | Breaks opt-in; more data to a third party |

## Decision

Insights after every session, built in code (`site/assets/insight.js`). With **AI session summary** turned on in Settings (off by default), `/api/insight` sends only a fixed list of derived numbers (`site/api/_insight.js`) to OpenAI; a strict code check (every number must match the inputs, no medical words, nothing not sent) decides whether the AI's text is shown. Otherwise the code-built one shows. Pass/fail is logged, never the text.

## Consequences

`OPENAI_API_KEY` in Vercel. CLAUDE.md rule 3 and 5 now name this exception. Every "No AI reads your data" sentence was replaced with: plain code computes your break; if you turn on AI summaries, a session's numbers (never your name, email or notes) are sent to OpenAI.

## Revisit when

If the check fails often (see `/admin` events `insight`), or if testers find the code-built summary just as useful.

*Related:* [[20-decisions/20-decisions|Decisions]] · [[12-research/break-v2-evidence|break-v2 evidence]] · [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]]
