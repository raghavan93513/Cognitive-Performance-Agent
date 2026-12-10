---
title: "ADR-010 — The Plan Agent: an AI agent that picks among plans code scored"
category: 20-decisions
tags: [decision, agent, llm, guardrails]
status: accepted
decided_on: 2026-12-10
deciders: [Raghavan Vaidhyaraman]
sources: ["README.md (System design)", "site/assets/plan.js", "site/api/_agent.js", "site/api/_guard.js"]
summary: Add a tool-using Plan Agent that picks one of 2–4 code-scored session plans and says why; a code guardrail checks every pick. Opt-in. Team to confirm.
base_confidence: 0.7
lifecycle: active
lifecycle_changed: 2026-12-10
tier: supporting
created: 2026-12-10T22:00:00Z
updated: 2026-12-10T22:00:00Z
---

# ADR-010 — The Plan Agent: an AI agent that picks among plans code scored

## Context

Until now Halftime was a workflow: fixed steps in code, with AI only explaining (the session summary) or moderating. Raghavan asked how to add a real agent, with examples like "does it make sense to start a session now, given my calendar?" and "should the break come in the last 5 minutes?". The second already had a rule: a break never lands in the last 10 minutes, where the planned end is the break. The first is a judgement across several inputs, which suits an agent.

## Options considered

| Option | For | Against |
|---|---|---|
| Do nothing (workflow only) | Simplest; nothing new to check | No agent, which the course asks about; no planning help |
| LLM computes the plan or score | Flexible | Breaks ground rule 3; numbers can't be trusted |
| **Code builds and scores plans; an agent with tools picks one and says why; code checks the pick** | Rule 3 holds; the agent decides what to look up; every output is checked | More code; one more opt-in AI call |

## Decision

The third option (Raghavan, 2026-12-10, approving the design in chat). Code (`site/assets/plan.js`) builds 2–4 plans and scores each with break-v2.1. The Plan Agent (`site/api/_agent.js`, through `/api/insight?op=plan`) calls tools over derived numbers (sleep, today, free time, history, plans) and finishes with `choose_plan`. The guardrail (`site/api/_guard.js guardPlan`) requires a real plan within 15 points of the best, chosen after seeing the plans; reasons may use only numbers and topics from tools it called; no medical words or links; moderation must pass. Off by default ("AI study planner" in Settings); off, offline or rejected, the best-scoring plan shows with reasons built in code.

Calendar: for now the agent's calendar is "Free until", typed on the setup screen. Reading Google Calendar (free/busy only, never titles) needs a new Google scope and a consent update (v7), so it waits for the team.

## Consequences

- Ground rule 3 now reads: the LLM never computes a score; it may explain, or choose among options code built and scored.
- One more opt-in that sends derived numbers to OpenAI; Settings and "Where your data goes" say so.
- Tests: `tools/qa/agent-test.mjs` (plans, the tool loop with a scripted model, 15 guardrail cases).

## Revisit when

The team decides on Google Calendar (free/busy), or the agent's pass rate in the logs (`plan: pass/fail`) shows the checks reject most answers.
