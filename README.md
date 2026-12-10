# Halftime (Cognitive Performance Agent)

Halftime answers one question for students and athletes: **"Should I keep going, or take a break?"** It times your study on your Mac, reads last night's sleep from your WHOOP or Fitbit, plans the session with you, and suggests breaks with their reasons. Plain code computes every score; four AI agents choose, explain and moderate, and a boundary guardrail in code checks everything they produce before anyone sees it. A BINF 4070 project, Columbia, fall 2026. A wellness tool, not medical advice.

## System design

```mermaid
flowchart TD
    subgraph IN["1. Inputs"]
        WATCH["Sleep tracker<br/>WHOOP or Fitbit · Sync button"]
        MAC["Mac signals<br/>time away · distraction apps"]
        TAPS["Your taps<br/>tiredness · Busy / Not tired · check-in"]
        TYPED["Typed by you<br/>free until · study outside Halftime · edited nights"]
    end

    subgraph APPS["2. Apps"]
        MACAPP["Halftime for Mac<br/>menu bar · notifications · one copy at a time"]
        WEBAPP["Halftime screens /v2<br/>Today · Week · Leaderboard"]
        CHROME["Halftime for Chrome<br/>optional, off by default"]
    end

    subgraph DECIDE["3. Decision engine (plain code, on your Mac)"]
        PLANNER["Session planner<br/>plain code · builds and scores 2–4 plans"]
        SIGNAL["Break score<br/>plain code · formula break-v2.1"]
        POLICY["Break rules<br/>plain code · when, how long, how often"]
        EVIDENCE["Evidence finder<br/>plain code · research + your history"]
    end

    subgraph AI["4. AI agents"]
        PLANAGENT["🤖 Plan Agent<br/>AI agent with tools · picks the plan, opt-in"]
        INSIGHT["🤖 Insight Agent<br/>AI agent · session summary, opt-in"]
        MOD["🤖 Moderation Agent<br/>AI agent · checks each chat message"]
        REVIEW["🤖 Daily Review Agent<br/>AI agent · reads the day's chat, acts"]
    end

    GUARD["Boundary guardrail<br/>plain code · checks every AI output, fails closed"]

    subgraph LOOP["5. Feedback loop"]
        CARD["Break card"]
        CHOICE["Your choice"]
        CHECKIN["After-session check-in"]
        LEARN["Threshold learns"]
    end

    subgraph BACK["6. Backend"]
        API["Server functions<br/>Vercel /api"]
        AUTH["Google sign-in<br/>invite only"]
        DB[("Supabase<br/>events · profiles · chat")]
    end

    subgraph STUDENT["7. Student features"]
        SUPPORT["Human support<br/>Columbia CPS 24/7"]
        LB["Leaderboard | Community<br/>points · chat"]
    end

    ADMIN["8. Developer view /admin"]

    WATCH --> API --> WEBAPP
    MAC --> MACAPP --> WEBAPP
    CHROME -.-> MACAPP
    TAPS --> WEBAPP
    TYPED --> WEBAPP
    WEBAPP --> PLANNER
    SIGNAL --> PLANNER
    PLANNER -->|scored plans| PLANAGENT --> GUARD
    PLANNER -->|AI off or check failed: best score| WEBAPP
    WEBAPP --> SIGNAL --> POLICY --> CARD
    EVIDENCE --> CARD
    CARD --> CHOICE --> CHECKIN --> LEARN --> POLICY
    CHECKIN -->|session saved| INSIGHT --> GUARD
    GUARD --> WEBAPP
    WEBAPP <--> API
    AUTH -.-> API
    API <--> DB
    LB --> MOD --> GUARD
    DB --> REVIEW --> GUARD --> ADMIN
    DB --> LB
    WEBAPP --> SUPPORT
    MOD -.->|sounds like self-harm| SUPPORT
    DB --> ADMIN

    classDef agent fill:#EDE4FF,stroke:#6B3FD4,stroke-width:2px,color:#2A1260
    classDef code fill:#E3F4EC,stroke:#0F5E46,stroke-width:2px,color:#0B3A2C
    class PLANAGENT,INSIGHT,MOD,REVIEW agent
    class PLANNER,SIGNAL,POLICY,EVIDENCE,GUARD code
```

**Key:** purple boxes are **AI agents** (they use a language model). Green boxes are **plain code** that computes, decides or checks (no AI). Everything else is an input, an app, storage or a feature.

**Workflow and agent.** Most of Halftime is a workflow: fixed steps in code (inputs → break score → break rules → card). The **Plan Agent** is the one part that acts as an agent: when you open New session it decides which tools to call (your sleep, today so far, your free time, your last two weeks, the scored plans), then picks a plan and says why. It never computes a score (CLAUDE.md rule 3): code builds and scores the plans, the agent chooses among them, and the guardrail checks the choice.

### What each box does

**1. Inputs**
- **Sleep tracker:** last night's sleep, wake time and overnight HRV from a connected WHOOP or Fitbit. **Sync** (on Today, Week, the setup screen and a night's sheet) fetches it now and replaces a night you typed with the tracker's.
- **Mac signals:** time since your last keyboard or trackpad input, screen lock and sleep (5+ minutes away is a break), and minutes with an app you marked as distracting in front. Never keys, screens or websites.
- **Your taps:** a 1–5 tiredness rating, "Busy right now / Not tired yet" after Not now, focus after a break, and the after-session check-in.
- **Typed by you:** "Free until" on the setup screen (when your next thing starts; the planner's calendar until a calendar is connected), study done outside Halftime today, and corrections to past nights (marked "edited").

**2. Apps**
- **Halftime for Mac:** the menu bar clock, notifications, Pause / Resume, and the away and distraction-app watchers. Only one copy runs: a second launch (for example from a notification click) hands the click to the running one and quits.
- **Halftime screens (`/v2`):** every screen, inside the Mac app: Today, the setup screen with the suggested plan, the live session, Week, Leaderboard (with a Community tab) and Settings. Support (Columbia counseling, 988) is one tap away from the Halftime menu and Settings.
- **Halftime for Chrome:** splits browser time into social, video and chat for a team test. Off unless turned on.

**3. Decision engine (plain code, on your Mac)** (`site/assets/plan.js`, `break.js`, `v2.js` and `evidence.js`)
- **Session planner:** builds 2–4 plans (lengths that fit before your next thing, your usual length, a shorter one; "start after your next thing" when the time is too short; "stop for tonight" late after a short night or a long day). It simulates each one minute by minute with the break formula and scores it 0–100: minutes count less when you're tired or past your usual length; break time, study past the break point, minutes after 11 pm, a day past 4 hours of study and a tight fit cost points.
- **Break score:** 0.60 × study clock + 0.15 × sleep pressure + 0.10 × tiredness + 0.10 × studied today + 0.05 × HRV drop (formula `break-v2.1`, from the research in the wiki).
- **Break rules:** suggest a break when the score reaches your threshold, never before 15 minutes and never in the last 10 minutes (the planned end is the break), ask again once, "Busy" asks in 10 minutes, Stop for tonight late at night, length 10, 15 or 20 minutes, and time away rests less than a real break.
- **Evidence finder:** adds "Why it helps" to the card from a checked list of studies (it can't invent a source), plus your own history. "See why" lists every input and what it adds.

**4. AI agents** (OpenAI; each one's output goes through the guardrail)
- **Plan Agent:** opt-in ("AI study planner" in Settings). Gets derived numbers only (last night's minutes, today's study minutes, hours awake, your 1–5 rating, minutes free, your usual session length, break counts, the scored plans), never a name, email, notes or an event's title. It calls tools to look them up, then `choose_plan`. At most 6 turns. Off, offline or rejected: the best-scoring plan with reasons written in code.
- **Insight Agent:** opt-in. Gets a session's numbers only and writes "what went well / what to try".
- **Moderation Agent:** checks every community message and username before it appears. Self-harm wording isn't posted; you're shown support instead.
- **Daily Review Agent:** once a day, reads the last 24 hours of chat as a conversation. It hides targeting and spam (never deletes) and reports to the team in `/admin`.

**Boundary guardrail** (plain code, `site/api/_guard.js`; adversarial tests in `tools/qa/guard-test.mjs` and `agent-test.mjs`). Not an instruction to the model: code that runs on every answer and drops it if any check fails, or if a check can't run.
- **Plan Agent:** the pick must be one of the plans, within 15 points of the best, chosen after looking at them. Every number in its reasons must come from a tool it actually called; it may mention sleep, free time, tiredness or history only if it looked them up; no medical words, links or heart rate; the moderation model must pass the text.
- **Insight Agent:** every number from the session, nothing medical or off-topic, no links, then moderation.
- **Daily Review Agent:** only real message ids and allowed actions; its notes for `/admin` lose links, emails, phone numbers and medical words.

**5. Feedback loop**
- **Break card:** "Consider a break?", with the length, its reason, the evidence and See why.
- **Your choice:** Start break, Not now (Busy or Not tired yet), or Looks wrong.
- **After-session check-in:** "Were you in a better place to study in this session?" and "Did the breaks come at the right time?" (Too soon … Spot on … Too late).
- **Threshold learns:** the timing answer moves your threshold by up to ±0.04 within 0.25–0.60; "Not now" taps and early breaks nudge it if you skip it. The planner scores with the same threshold, so it learns too.

**6. Backend**
- **Server functions (`site/api`, on Vercel, 12 at most):** sign-in, tracker connections, analytics, the AI agents (`insight.js` runs the Insight and Plan agents), community and leaderboard, Delete my data.
- **Google sign-in:** invite only. Your name and email are kept in a profile only if you agree to share.
- **Supabase:** events, profiles, usernames, chat and issues. The tables are locked; only server functions holding a server key can use them.

**7. Student features**
- **Human support:** Columbia's Counseling and Psychological Services, **212-854-2878, answered 24/7**, plus in-person hours, 988 and 911.
- **Leaderboard | Community:** one tab with two tabs at the top. Points: 1 per 12 minutes of Halftime study, up to 10 a day; +2 for taking a suggested break; streaks add 10% a day up to double; ranked weekly by username, real testers only. Community: one global chat, one message an hour, no notifications, guarded by the Moderation and Daily Review agents. For people who share.

**8. Developer view (`/admin`):** people, sessions, issues, the daily chat review, the study comparison, installs and access requests, for admins only.

Team: Heramb Chaudhari · Raghavan Vaidhyaraman · Alexa Kafka · Yulee Kang.
