# Halftime (Cognitive Performance Agent)

Halftime answers one question for students and athletes: **"Should I keep going, or take a break?"** It times your study on your Mac, reads last night's sleep from your WHOOP or Fitbit, and suggests a break with its reasons. Plain code makes every decision; three AI agents explain and moderate, and code checks what they produce. A BINF 4070 project, Columbia, fall 2026. A wellness tool, not medical advice.

## System design

```mermaid
flowchart TD
    subgraph IN["1. Inputs"]
        WATCH["Sleep tracker<br/>WHOOP or Fitbit"]
        MAC["Mac signals<br/>time away · distraction apps"]
        TAPS["Your taps<br/>tiredness · Busy / Not tired · check-in"]
        TYPED["Typed by you<br/>study outside Halftime · edited nights"]
    end

    subgraph APPS["2. Apps"]
        MACAPP["Halftime for Mac<br/>menu bar · notifications"]
        WEBAPP["Halftime screens /v2<br/>Today · Week · Board"]
        CHROME["Halftime for Chrome<br/>optional, off by default"]
    end

    subgraph DECIDE["3. Decision engine (plain code, on your Mac)"]
        SIGNAL["Break score<br/>plain code · formula break-v2.1"]
        POLICY["Break rules<br/>plain code · when, how long, how often"]
        EVIDENCE["Evidence finder<br/>plain code · research + your history"]
    end

    subgraph AI["4. AI agents, and the code that checks them"]
        INSIGHT["🤖 Insight Agent<br/>AI agent · session summary, opt-in"]
        VALID["Answer checker<br/>plain code · every number and word"]
        MOD["🤖 Moderation Agent<br/>AI agent · checks each chat message"]
        REVIEW["🤖 Daily Review Agent<br/>AI agent · reads the day's chat, acts"]
    end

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
        COMMUNITY["Community chat"]
        POINTS["Points / Leaderboard"]
    end

    ADMIN["8. Developer view /admin"]

    WATCH --> API --> WEBAPP
    MAC --> MACAPP --> WEBAPP
    CHROME -.-> MACAPP
    TAPS --> WEBAPP
    TYPED --> WEBAPP
    WEBAPP --> SIGNAL --> POLICY --> CARD
    EVIDENCE --> CARD
    CARD --> CHOICE --> CHECKIN --> LEARN --> POLICY
    CHECKIN -->|session saved| INSIGHT --> VALID --> WEBAPP
    WEBAPP <--> API
    AUTH -.-> API
    API <--> DB
    COMMUNITY --> MOD --> API
    DB --> REVIEW --> ADMIN
    DB --> POINTS
    WEBAPP --> SUPPORT
    MOD -.->|sounds like self-harm| SUPPORT
    DB --> ADMIN

    classDef agent fill:#EDE4FF,stroke:#6B3FD4,stroke-width:2px,color:#2A1260
    classDef code fill:#E3F4EC,stroke:#0F5E46,stroke-width:2px,color:#0B3A2C
    class INSIGHT,MOD,REVIEW agent
    class SIGNAL,POLICY,EVIDENCE,VALID code
```

**Key:** purple boxes are **AI agents** (they use a language model and act on their own). Green boxes are **plain code** that decides or checks (no AI). Everything else is an input, an app, storage or a feature.

### What each box does

**1. Inputs**
- **Sleep tracker:** last night's sleep, wake time and overnight HRV from a connected WHOOP or Fitbit. Required to start a session.
- **Mac signals:** time since your last keyboard or trackpad input, screen lock and sleep (5+ minutes away is a break), and minutes with an app you marked as distracting in front. Never keys, screens or websites.
- **Your taps:** a 1–5 tiredness rating, "Busy right now / Not tired yet" after Not now, focus after a break, and the after-session check-in.
- **Typed by you:** study done outside Halftime today, and corrections to past nights (marked "edited").

**2. Apps**
- **Halftime for Mac:** the menu bar clock, notifications, Pause / Resume, and the away and distraction-app watchers.
- **Halftime screens (`/v2`):** every screen, inside the Mac app: Today, the live session with a colour key and live stats, Week, Settings and Board. Support (Columbia counseling, 988) is one tap away from the Halftime menu and Settings → Talk to someone; the community chat is no longer in the tab bar (2026-12-07).
- **Halftime for Chrome:** splits browser time into social, video and chat for a team test. Off unless turned on.

**3. Decision engine (plain code, on your Mac)** (in `site/assets/break.js`, `v2.js` and `evidence.js`; no AI decides anything)
- **Break score:** turns your inputs into one break score: 0.60 × study clock + 0.15 × sleep pressure + 0.10 × tiredness + 0.10 × studied today + 0.05 × HRV drop (formula `break-v2.1`, from the research in the wiki).
- **Break rules:** turn the score into action. Suggest a break when the score reaches your threshold, never before 15 minutes, ask again once, "Busy" asks in 10 minutes, Stop for tonight late at night, length 10, 15 or 20 minutes, and time away rests less than a real break.
- **Evidence finder:** adds "Why it helps" to the card: one research finding for the card's main reason, linked to the study and taken from a checked list (it can't invent a source), plus your own history ("2 of 3 times after a suggested break, your focus was better"). "See why" lists every input and what it adds.

**4. AI agents, and the code that checks them** (OpenAI; plain code checks their output before anyone sees it)
- **Insight Agent:** opt-in. Gets a session's numbers only (never your name, email or notes) and writes "what went well / what to try".
- **Answer checker** (plain code, not an agent): rejects the Insight Agent's text if any number isn't from the session, if it uses medical words, or if it mentions anything not sent. A code-built summary shows instead.
- **Moderation Agent:** checks every community message and username before it appears. Self-harm wording isn't posted; you're shown support instead.
- **Daily Review Agent:** once a day, reads the last 24 hours of chat as a conversation. It hides targeting and spam (never deletes) and reports to the team in `/admin`.

**5. Feedback loop**
- **Break card:** "Consider a break?", with the length, its reason, the evidence and See why.
- **Your choice:** Start break, Not now (Busy or Not tired yet), or Looks wrong.
- **After-session check-in:** two questions. "Were you in a better place to study in this session?" (Yes / No / Can't say), and "Did the breaks come at the right time?" on a slider from Too soon through Spot on to Too late. If no break came, it asks whether one should have.
- **Threshold learns:** the timing slider moves your threshold directly. Too soon makes breaks come later next time, too late makes them sooner, by up to ±0.04 within 0.25–0.60. If you skip it, "Not now" taps and early breaks nudge it instead.

**6. Backend**
- **Server functions (`site/api`, on Vercel):** sign-in, tracker connections, analytics, the AI agents, community and leaderboard, Delete my data.
- **Google sign-in:** invite only. Your name and email are kept in a profile only if you agree to share.
- **Supabase:** events, profiles, usernames, chat and issues. The tables are locked; only server functions holding a server key can use them.

**7. Student features**
- **Human support:** Columbia's Counseling and Psychological Services, **212-854-2878, answered 24/7**, plus in-person hours, 988 and 911.
- **Community chat:** one global chat, kept forever, one message per hour, no notifications, guarded by the Moderation and Daily Review agents. For people who share.
- **Points / Leaderboard:** 1 point per 12 minutes of Halftime study, up to 10 a day; +2 for taking a suggested break; streaks add 10% a day up to double. Ranked weekly by username. Real testers only (the made-up sample players were removed on 2026-12-10). The Leaderboard tab has two tabs at the top: Leaderboard and Community (the chat).
- **AI guardrails:** every AI agent's output passes plain-code checks before anyone sees it (`site/api/_guard.js`); adversarial cases in `tools/qa/guard-test.mjs`.

**8. Developer view (`/admin`):** people, sessions, issues, the daily chat review, the study comparison, installs and access requests, for admins only.

Team: Heramb Chaudhari · Raghavan Vaidhyaraman · Alexa Kafka · Yulee Kang.
