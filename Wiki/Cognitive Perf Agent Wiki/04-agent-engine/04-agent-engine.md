---
title: "04 · Agent Engine"
category: 04-agent-engine
tags: [moc, agents]
summary: "Hub for agent engine — the core ip: from signals to a trustworthy suggestion."
sources: []
base_confidence: 0.54
lifecycle: draft
lifecycle_changed: 2026-10-26
tier: core
created: 2026-10-26T20:00:00Z
updated: 2026-12-01T22:00:00Z
---

# 04 · Agent Engine

> **Answers:** The core IP: from signals to a trustworthy suggestion.

**Status (2026-10-26):** Specified in both designs; nothing built.

## Pages

- [[32-wearlab/heart-signal-pipelines|Heart-signal pipelines (WearLab)]] — how HR, HRV, SpO₂ and ECG numbers are made and fail
- [[32-wearlab/motion-sleep-recovery-pipelines|Motion, sleep and recovery pipelines (WearLab)]] — steps, sleep staging, recovery, temperature baselines
- [[04-agent-engine/performance-model|Performance model]] — Rules, then a regularized model; estimate + uncertainty or abstain
- [[04-agent-engine/multi-agent-decision|Multi agent decision]] — Signal / Evidence / Action agents and the deterministic policy engine
- [[04-agent-engine/night-calculator|Night calculator (night-v1)]] — last night's sleep, resting HR and HRV from a WHOOP 4.0, against your usual (2026-11-14)
- [[04-agent-engine/algorithm-book|Algorithm Book]] — index of Algorithm Cards written with `/algo`
- [[04-agent-engine/alg-01-break-v2|ALG-01 break-v2]] — when to suggest a break and for how long, with the v1-vs-v2 simulation (2026-12-01)

## Planned pages

*Not written yet. Create them from `_meta/templates/` when the work starts.*

- Feature definitions
- Policy engine rules (allowlist, quiet hours, rate limits)
- Prompts and tool schemas
- Agent evaluation harness
- Escalation rules (when to point to a human)

## Related

- [[index|Wiki index]] · [[30-course/30-course|Course hub]]
