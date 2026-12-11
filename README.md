# Halftime (Cognitive Performance Agent)

**Halftime answers one question for students and athletes: "Should I keep going, or take a break?"**

It times your study on your Mac, reads last night's sleep from your WHOOP or Fitbit, helps you plan the session, and suggests breaks with the reason and the research behind each one. When it doesn't know enough, it says "not enough data yet" instead of guessing.

A BINF 4070 project (Columbia, fall 2026). A wellness tool, not medical advice.

- **Live site:** https://halftime-study.vercel.app (open sign-up with Google)
- **Try it with made-up data, no sign-in:** https://halftime-study.vercel.app/v2?demo=week (a sample fortnight, labelled synthetic)
- **Mac app:** `curl -fsSL https://halftime-study.vercel.app/mac/install.sh | bash` (see [mac/GUIDE.md](mac/GUIDE.md))

---

## In one picture

```mermaid
flowchart TD
    subgraph IN["1. What goes in"]
        WATCH["Sleep tracker<br/>WHOOP or Fitbit · Sync button"]
        MAC["Mac signals<br/>time away · distraction apps"]
        TAPS["Your taps<br/>how tired · Busy / Not tired · check-in"]
        TYPED["Typed by you<br/>free until · other study · fixed nights"]
    end

    subgraph APPS["2. Where you use it"]
        MACAPP["Halftime for Mac<br/>menu bar · notifications"]
        WEBAPP["Halftime screens<br/>Today · Week · Leaderboard"]
    end

    subgraph DECIDE["3. Decision engine: plain code, no AI"]
        PLANNER["Session planner<br/>builds and scores 2–4 plans"]
        SIGNAL["Break score<br/>formula break-v2.1"]
        POLICY["Break rules<br/>when, how long, how often"]
        EVIDENCE["Evidence finder<br/>research + your own history"]
    end

    PLANAGENT["🧭 Plan Agent<br/>THE AI AGENT · uses tools, picks the plan"]

    subgraph AIHELP["4. AI helpers: one AI step inside a fixed workflow"]
        WRITER["AI summary writer<br/>after a session"]
        SCREEN["AI message screener<br/>each chat message"]
        REVIEWER["AI chat reviewer<br/>once a day"]
    end

    GUARD["🛡️ Guardrail<br/>plain code · checks every AI answer · blocks if unsure"]

    subgraph LOOP["5. Feedback loop"]
        CARD["Break card"]
        CHOICE["Your choice"]
        CHECKIN["Check-in after the session"]
        LEARN["Your threshold adjusts"]
    end

    subgraph BACK["6. Backend"]
        API["Server functions<br/>Vercel"]
        DB[("Database<br/>Supabase")]
    end

    subgraph STUDENT["7. For students"]
        SUPPORT["Talk to a person<br/>Columbia CPS 24/7"]
        LB["Leaderboard | Community"]
    end

    ADMIN["8. Team view /admin"]

    WATCH --> API --> WEBAPP
    MAC --> MACAPP --> WEBAPP
    TAPS --> WEBAPP
    TYPED --> WEBAPP
    WEBAPP --> PLANNER
    SIGNAL --> PLANNER
    PLANNER -->|scored plans| PLANAGENT --> GUARD
    PLANNER -->|AI off or blocked: best score wins| WEBAPP
    WEBAPP --> SIGNAL --> POLICY --> CARD
    EVIDENCE --> CARD
    CARD --> CHOICE --> CHECKIN --> LEARN --> POLICY
    CHECKIN --> WRITER --> GUARD
    LB --> SCREEN --> GUARD
    DB --> REVIEWER --> GUARD
    GUARD --> WEBAPP
    GUARD --> ADMIN
    WEBAPP <--> API <--> DB
    DB --> LB
    WEBAPP --> SUPPORT
    SCREEN -.->|sounds like self-harm| SUPPORT

    classDef agent fill:#FFE8C7,stroke:#C25E00,stroke-width:4px,color:#4A2300
    classDef aihelp fill:#EDE4FF,stroke:#6B3FD4,stroke-width:2px,color:#2A1260
    classDef code fill:#E3F4EC,stroke:#0F5E46,stroke-width:2px,color:#0B3A2C
    classDef guard fill:#FDE2E2,stroke:#B42318,stroke-width:3px,color:#5A0E0A
    class PLANAGENT agent
    class WRITER,SCREEN,REVIEWER aihelp
    class PLANNER,SIGNAL,POLICY,EVIDENCE code
    class GUARD guard
```

**Colour key**

| Colour | What it is |
|---|---|
| 🟧 **Orange, thick border** | **The AI agent.** The Plan Agent decides for itself which information to look up, then makes a choice. |
| 🟪 **Purple** | **AI helpers.** One AI step at a fixed point in a workflow. They write, screen or review; they don't decide what to do next, so we don't call them agents. |
| 🟩 **Green** | **Plain code.** All maths and every rule. No AI. |
| 🟥 **Red** | **The guardrail.** Plain code that checks every AI answer before anyone sees it. |
| ⬜ Others | Inputs, apps, storage and features. |

---

## The AI agent vs the AI helpers

Most of Halftime is a **workflow**: the same fixed steps every time (inputs → break score → break rules → card). An **agent** is different: it chooses its own steps.

### 🧭 The Plan Agent (the one AI agent)

When you tap **Start studying**, the setup screen shows a **Suggested plan**, for example *"1 h 30 min, a break around minute 34 · 100 of 100"*.

1. **Code builds the options.** `site/assets/plan.js` makes 2–4 plans (for example 90 min, 60 min, "start after your next thing", or "stop for tonight"). It runs each one minute by minute through the break formula and gives it a score out of 100.
2. **The agent looks things up and chooses.** It has six tools: `get_sleep`, `get_today`, `get_calendar` (your "Free until" time), `get_history` (your last 2 weeks), `get_plans` and `choose_plan`. It decides which of the first four to call, must call `get_plans`, and finishes by calling `choose_plan` with one plan and 1–3 reasons. It gets at most 6 turns.
3. **The guardrail checks the choice** (see below). If anything fails, you get the best-scoring plan with reasons written by code.

The agent **never computes a score or invents a plan**. Code makes the numbers; the agent only picks among them and explains. It's opt-in: **Settings → AI study planner**, off by default.

### 🟪 The AI helpers (not agents)

| Name | What it does | Why it's not an agent |
|---|---|---|
| **AI summary writer** | After a session (opt-in), turns that session's numbers into "what went well / what to try next". | One fixed call; it only writes text. |
| **AI message screener** | Checks every community message and username with OpenAI's moderation model before it appears. | A classifier: it labels text, and code decides what happens. |
| **AI chat reviewer** | Once a day, reads the last 24 hours of chat together, flags targeting, spam or someone who may be struggling. Code hides flagged messages (never deletes) and reports to the team. | Runs on a timer with a fixed job; code acts on its labels. |

### 🛡️ The guardrail (`site/api/_guard.js`)

The guardrail isn't an instruction to the AI ("please be safe"). It's code that runs on every answer and throws the answer away if any check fails, or if a check can't run.

- **Plan Agent:**
  - The pick must be a real plan, within 15 points of the best, chosen after looking at the plans.
  - Every number must come from a tool it actually called.
  - It may mention sleep, free time, tiredness or history only if it looked them up.
- **AI summary writer:** every number must come from that session, it can't mention anything it wasn't sent, and it can't use medical words.
- **AI chat reviewer:** only real message ids and allowed actions; its notes for the team lose links, emails, phone numbers and medical words.
- **All of them:** no medical words, no links, and the text must pass the moderation model.

---

## How a break is suggested (plain code)

**Break score** (formula `break-v2.1`, in `site/assets/break.js`):

> score = 0.60 × study clock + 0.15 × sleep pressure + 0.10 × how tired you say you are + 0.10 × studied today + 0.05 × HRV drop

Each part goes from 0 (no sign of tiredness) to 1. The **study clock** runs faster after a short night or late at night. When the score reaches **your threshold** (it starts at 0.40), Halftime suggests a break. Each weight comes from the research summarised in the wiki (`Wiki/…/12-research/break-decision-formula.md`).

**Break rules** (`site/assets/v2.js`):
- Never a break before 15 minutes.
- Never a break in the last 10 minutes: the planned end is your break.
- "Not now" asks once more, 15 minutes later; "Busy" asks again in 10.
- Breaks last 10, 15 or 20 minutes, longer when you're more tired.
- Late at night, "Stop for tonight" replaces "take a break".
- 5+ minutes away from the Mac counts as a break, but rests you less than a real one.

**Evidence finder** (`site/assets/evidence.js`): each card says *why*. It shows one research finding picked from a fixed, checked list (so it can't invent a study) with its link, plus your own history ("2 of 3 times after a suggested break, your focus was better"). **See why** lists every input and how much it added.

**Learning:** after each session you say whether the breaks came too soon, spot on or too late. Your threshold moves by up to 0.04 within 0.25–0.60. The planner uses the same threshold, so it learns too.

---

## Data

### Real or simulated?

| | Where it comes from |
|---|---|
| **Real** | Sleep, wake time and overnight HRV from WHOOP (WHOOP API) or Fitbit (Google Health API); your study minutes; Mac idle time and screen lock; your taps and check-ins. |
| **Simulated, always labelled** | The sample fortnight (`/v2?demo=week`) and the "Try Halftime" card on the landing page. Both say "synthetic". |
| **Typed** | "Free until" stands in for a calendar for now. Reading Google Calendar is planned but needs a team decision and a consent update. |

### What we collect, and what we never collect

- **Kept on your Mac:** your sessions, nights and settings.
- **Sent to the team, only if you agree when you join:** events (counts and minutes), your username, daily study minutes for the leaderboard, and community messages.
- **Sent to OpenAI:**
  - Only if you turn on an AI feature: derived numbers such as "330 min sleep, 60 min studied today, 50 min free".
  - Also chat text, for screening, if you post in the community.
- **Never collected:** keystrokes, screenshots, websites, message contents from other apps, or location.
- **Never sent to OpenAI:** your name, email or notes.

**Delete my data** in Settings removes everything the team holds about you.

---

## Safety

- **Wellness, not medicine:** no diagnosis words anywhere (the guardrail blocks them in AI text too).
- **Honest uncertainty:** with too little data it says "not enough data yet" (for example, patterns need 3 sessions, and Week's usual night needs 7 nights) instead of guessing.
- **A human when it matters:**
  - **Support** puts Columbia's counseling line (212-854-2878, 24/7), 988 and 911 one tap away.
  - Chat that sounds like self-harm isn't posted; you're shown support instead.
- **Privacy by design:** the database tables are locked; only server functions holding a server key can read them. Anyone can sign up with Google (open since 2026-12-10, Heramb); an account only keeps derived numbers.

### Where Halftime may be wrong

- The weights in the break formula are design choices from the research, not fitted to our users yet.
- Sleep comes from consumer trackers. They estimate sleep, they don't measure it like a sleep lab.
- Being away from the Mac isn't always rest (a phone call isn't a break), and studying on paper looks like being away.
- The planner's scores compare plans with each other; "100" means "best of these options now", not "perfect".
- The AI picks only among code-made plans, and is checked. If you turn the AI off, everything still works.

---

## Evaluation

- **Automated tests (run them yourself, below):**
  - About 330 logic checks: the break formula's worked examples, the planner, the Plan Agent's tool loop with a scripted model, and 22 + 15 adversarial guardrail cases (invented numbers, diagnoses, links, prompt-injected output, toxic wording, moderation down).
  - The Mac app's self-test: 215 checks of every screen.
- **Halftime vs a fixed timer:** "Pick for me" randomly gives a session Halftime's timing or a fixed 25/5 timer, so the team can compare focus and finishing rates in `/admin`.
- **Your feedback:** after each session, "Were you in a better place to study?" and "Did the breaks come at the right time?" (that answer also tunes your threshold).
- **Synthetic testers:** six personas (pre-med, D1 athlete, privacy-minded grad student, student with ADHD, thesis writer, rower with a WHOOP) tested every major screen (`ICP testing/`).
- **AI pass rate:** the server logs only pass/fail and the reason for each AI answer (never the text), so we can see how often the guardrail blocks the AI.

---

## A demo task to try

1. Open the sample: https://halftime-study.vercel.app/v2?demo=week.
2. **Today** shows when your first break will come and why (for example "46 min, sooner because of sleep debt"). Tap **How it's worked out** to see every input.
3. **Week:** an outlined bar is a shorter night (45+ min under your usual). Tap a day to see its night, its sessions and how it went; "How your sleep affects your studying" compares days after shorter and usual nights.
4. On the landing page's **Try Halftime** card, change "Your last 3 nights" from "About my usual" to "2 h less": the break comes sooner and the reason changes.
5. Signed in on the Mac: **Start studying** → see the **Suggested plan** → set **Free until** to 40 minutes from now, and the plans shrink to fit.

---

## Run it yourself

**Needs:** Node 18+; macOS with the Xcode Command Line Tools for the Mac app.

```bash
# 1. Every logic test (no accounts or network needed)
bash tools/qa/run-all.sh

# 2. The site and screens locally, with the same security headers as production
node tools/site/serve.mjs 3007          # then open http://127.0.0.1:3007/v2?demo=week

# 3. The Mac app from source, and its self-test (215 checks)
cd mac && ./build.sh                    # builds, signs ad hoc, installs, opens
cd mac && ./test.sh
```

**Server settings** (Vercel environment variables; names only, never commit values):
- `OPENAI_API_KEY` and `OPENAI_MODEL` (AI features)
- `SUPABASE_URL`, `SUPABASE_KEY` and `HALFTIME_DB_KEY` (database)
- `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` (sign-in)
- `WHOOP_CLIENT_ID` and `WHOOP_CLIENT_SECRET`, plus the `GOOGLE_HEALTH_*` variables (trackers)
- `VAPID_*` (notifications)
- `CRON_SECRET` (daily chat review)
- `ALLOWED_EMAILS` is no longer used: sign-in is open to anyone (2026-12-10). Google's OAuth app must be published (Google Auth Platform → Audience → Publish app) or only its test users can sign in.

The database schema is `tools/site/supabase.sql`. Deploying: [tools/site/README.md](tools/site/README.md).

### Where things are

| Path | What's there |
|---|---|
| `site/assets/break.js` | The break formula |
| `site/assets/plan.js` | The session planner (plans and scores) |
| `site/assets/evidence.js` | The evidence finder |
| `site/assets/replay.js` | Replays a past session minute by minute (read only, on your own device) |
| `site/assets/v2.js` | Every screen and the break rules |
| `site/api/_agent.js` | The Plan Agent: tools and loop |
| `site/api/_guard.js` | The guardrail |
| `site/api/insight.js` | AI endpoint (Plan Agent + AI summary writer) |
| `site/api/review.js` | AI chat reviewer |
| `site/api/_moderate.js` | AI message screener |
| `site/api/community.js` | Leaderboard and chat |
| `site/api/_stats.js` | Study stats for every signed-in tester (`/api/community?op=stats`): totals only, groups under 3 people hidden |
| `mac/` | The Mac app (Swift) |
| `tools/qa/` | Tests |
| `Wiki/` | Research, decisions (ADRs) and the project log |

Team: Heramb Chaudhari · Raghavan Vaidhyaraman · Alexa Kafka · Yulee Kang.
