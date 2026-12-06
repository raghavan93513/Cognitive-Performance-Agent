# Halftime (Cognitive Performance Agent)

Halftime answers one question for students and athletes: **"Should I keep going, or take a break?"** It times your study on your Mac, reads last night's sleep from your WHOOP or Fitbit, and suggests a break with its reasons. Plain code makes every decision; an optional AI only explains. A BINF 4070 project, Columbia, fall 2026. A wellness tool, not medical advice.

## System design

```mermaid
flowchart TD
    subgraph IN["1. Inputs"]
        WATCH["Sleep tracker<br/>WHOOP or Fitbit"]
        MAC["Mac signals<br/>time away · distraction apps"]
        TAPS["Your taps<br/>tiredness · Busy / Not tired · focus after"]
        TYPED["Typed by you<br/>study outside Halftime · edited nights"]
    end

    subgraph APPS["2. Apps"]
        MACAPP["Halftime for Mac<br/>menu bar · notifications"]
        WEBAPP["Halftime screens /v2<br/>Today · Week · Community · Board · Support"]
        CHROME["Halftime for Chrome<br/>optional, off by default"]
    end

    subgraph ENGINE["3. Decision engine (on your Mac, plain code)"]
        SIGNAL["Signal<br/>break-v2.1 score"]
        POLICY["Policy engine<br/>when, how long, how often"]
        EVIDENCE["Evidence<br/>See why"]
    end

    subgraph AI["4. AI layer (checked by code)"]
        INSIGHT["Session summary writer<br/>opt-in"]
        CHECK["Answer checker"]
        MOD["Chat moderation"]
    end

    subgraph LOOP["5. Feedback loop"]
        CARD["Break card"]
        CHOICE["Your choice"]
        OUTCOME["After-break check"]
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
    CARD --> CHOICE --> OUTCOME --> LEARN --> POLICY
    CHOICE -->|session saved| INSIGHT --> CHECK --> WEBAPP
    WEBAPP <--> API
    AUTH -.-> API
    API <--> DB
    COMMUNITY --> MOD --> API
    DB --> POINTS
    WEBAPP --> SUPPORT
    MOD -.->|sounds like self-harm| SUPPORT
    DB --> ADMIN
```

### What each box does

**1. Inputs**
- **Sleep tracker:** last night's sleep, wake time and overnight HRV from a connected WHOOP or Fitbit. Required to start a session. Readings stay on your device; the server only passes them through.
- **Mac signals:** how long since your last keyboard or trackpad input, screen lock and sleep (5+ minutes away is a break), and minutes with an app you marked as distracting in front. Never keys, screens or websites.
- **Your taps:** a 1–5 tiredness rating, "Busy right now / Not tired yet" after Not now, and focus and tiredness after a suggested break.
- **Typed by you:** study done outside Halftime today, and corrections to past nights (marked "edited").

**2. Apps**
- **Halftime for Mac:** a native wrapper with the menu bar clock, notifications (required), break reminders, the away and distraction-app watchers, and Pause / Resume.
- **Halftime screens (`/v2`):** every screen, shown inside the Mac app: Today, the live session (with a colour key and live stats), Week, Settings, Community, Board and Support.
- **Halftime for Chrome:** splits browser time into social, video and chat for the "laptop minutes" team test. Off unless turned on.

**3. Decision engine** (plain code in `site/assets/break.js` and `site/assets/v2.js`; no AI)
- **Signal:** the break score B = 0.60 × study clock + 0.15 × sleep pressure + 0.10 × tiredness + 0.10 × studied today + 0.05 × HRV drop (formula `break-v2.1`; evidence in the wiki).
- **Policy engine:** turns the score into action. Suggest a break when B reaches your threshold, never before 15 minutes, ask again once, "Busy" asks in 10 minutes, Stop for tonight late at night, length 10, 15 or 20 minutes, and time away rests less than a real break.
- **Evidence agent** (`site/assets/evidence.js`, plain code): adds "Why it helps" to the card: one research finding for the card's main reason, with a link to the study, taken from a fixed list checked against the wiki's evidence page, so it can never invent a source. It also adds your own history ("2 of 3 times after a suggested break, your focus was better") once there are at least 2 answers. "See why" still lists every input, its value and what it adds.

**4. AI layer** (OpenAI; always checked by code before anyone sees it)
- **Session summary writer:** opt-in. Gets a session's numbers only (never your name, email or notes) and writes "what went well / what to try".
- **Answer checker:** rejects the summary if any number isn't from the session, if it uses medical words, or if it mentions anything not sent. The code-built summary shows instead.
- **Chat moderation:** every community message and username is checked for toxicity first. Self-harm wording isn't posted, and you're shown support instead.

**5. Feedback loop**
- **Break card:** "Consider a break?", with the length, its reason and See why.
- **Your choice:** Start break, Not now (Busy or Not tired yet), or Looks wrong.
- **After-break check:** two optional taps: focus better, same or worse, and tiredness now.
- **Threshold learns:** between sessions, "Not tired yet" moves your threshold up, and a break you take early moves it down (±0.02, within 0.25–0.60).

**6. Backend**
- **Server functions (`site/api`, on Vercel):** sign-in, tracker connections, analytics, the AI summary, community and leaderboard, Delete my data.
- **Google sign-in:** invite only. Your name and email are kept in a profile only if you agree to share.
- **Supabase:** events, profiles, usernames, chat messages and issues. The tables are locked; only server functions holding a server key can read or write them.

**7. Student features**
- **Human support:** Columbia's Counseling and Psychological Services, **212-854-2878, answered 24/7**, plus in-person hours, 988 and 911.
- **Community:** one global chat, kept forever, one message per hour, no notifications, AI-checked. For people who share.
- **Points / Leaderboard:** 1 point per 12 minutes of Halftime study, up to 10 a day; +2 for taking a suggested break; streaks add 10% a day up to double. Ranked weekly by username.

**8. Developer view (`/admin`):** people, sessions, issues, the study comparison, installs and access requests, for admins only. It counts someone as active while their session runs.

## Privacy, in short
Plain code decides breaks. Nothing is shared unless you tap "Agree and join". With sharing on, sessions, taps, your profile, username, daily points and chat messages go to the team's server. Tracker readings, your notes and which apps distract you stay on your Mac. No location, keystrokes, screens or websites, ever. Delete my data removes everything, including your messages. The full list is on the consent screen (version 6).

## Run it
```bash
cd mac && ./build.sh --app-only && open dist/Halftime.app   # the Mac app
node tools/site/serve.mjs 3007                              # the site, locally
```
Tests: `node tools/qa/break-test.mjs`, `insight-test.mjs`, `community-test.mjs`, `night-test.mjs`, `study-rule-test.mjs`, `native-auth-test.mjs`, `link-test.mjs`, and `cd mac && ./test.sh` for the whole Mac app. Setup, environment variables and the database migrations are in [tools/site/README.md](tools/site/README.md).

## Where things are
- `mac/`: Halftime for Mac (Swift). `chrome/`: Halftime for Chrome. `site/`: the screens, the landing page and the server functions.
- `tools/site/supabase.sql`: the database. `tools/qa/`: tests.
- `Wiki/Cognitive Perf Agent Wiki/`: research, decisions (`20-decisions/`), the break formula's evidence and Algorithm Card.

Team: Heramb Chaudhari · Raghavan Vaidhyaraman · Alexa Kafka · Yulee Kang.
