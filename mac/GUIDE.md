# Halftime for Mac: install and use

Halftime tells you when to take a study break, and why. It looks at how long you've been studying on your Mac and how you slept.

This guide is also online at **[halftime-study.vercel.app/mac/guide](https://halftime-study.vercel.app/mac/guide)**: send that link to friends.

You need a Mac with macOS 13 or newer, and a Google account that's in the test. The test is open to anyone who'd like to try it: step 1 gets you in.

## 1. Ask to join (1 minute, once)

1. Go to **[halftime-study.vercel.app](https://halftime-study.vercel.app)** and click **Request access**.
2. Type **your Google email**: the one you'll sign in with. If you have a Fitbit, use the Google account your Fitbit is on.
3. Pick your sleep tracker: **WHOOP**, **Fitbit** or **None**. With WHOOP, add the email on your WHOOP account if it's a different one.
4. Click **Request access**.

The team adds you and emails you when you're in, usually within a day. You can install Halftime while you wait. (The same form is on Halftime's sign-in screen, under *"Not in yet? Ask to join."*)

## 2. Install (10 seconds, once)

Open **Terminal** (press ⌘ Space, type `Terminal`, press Return). Paste this line and press Return:

```bash
curl -fsSL https://halftime-study.vercel.app/mac/install.sh | bash
```

That's it. Halftime downloads, goes into your Applications folder, and opens. No Xcode, no git, nothing else to install.

## 3. Sign in (once, after you're in)

1. Click **Sign in with Google**.
2. macOS asks to let Halftime use halftime-study.vercel.app to sign in. Click **Continue**.
3. Pick your Google account.

If you see *"That Google account isn't in the test yet"*, or Google says *"Access blocked"*, that account hasn't been added yet. Check you picked the account you asked to join with, or ask to join with this one (step 1), and wait for the email.

## 4. Connect your sleep (once)

Click **Start studying**. The first time, Halftime asks two things.

1. **What's saved.** Read it, then click **Agree and join** (it shares your sessions with the class project) or **Use it without sharing**.
2. **Do you wear a sleep tracker?** Pick one:

| You have | Do this |
|---|---|
| **WHOOP** | Click **WHOOP** and sign in to WHOOP. Leave **sleep** ticked and click **Grant**. Your WHOOP membership must be active. |
| **Fitbit** | Click **Fitbit** and choose the Google account your Fitbit uses. If Google says *"Google hasn't verified this app"*, click **Continue**. Tick both boxes (sleep, and heart rate & HRV), then click **Continue**. |
| **Neither yet** | Halftime needs a WHOOP or a Fitbit to time your breaks, so connect one before your first session. Sleep you type can fill in a night your tracker missed. |

When it works, you'll see *"WHOOP connected"* or *"Fitbit connected"*.

## 5. Use it

1. **Open Halftime.** The big number tells you when your first break comes, for example *"First break after about 50 min of study"*. The lines under it say why.
2. **Click Start studying.** Pick how long you plan to study. Optionally, tap how tired you are (1–5). Then click **Start the timer**.
3. **Study.** The clock in the menu bar (top right) shows how long you've been studying. You can close or hide the window.
4. **When it's time, you get a notification: "Consider a break?"** Click **Start break**, or **Not now** and it asks once more later (15 minutes, or 10 if you said you're busy). The first time, macOS asks to allow notifications: click **Allow**.
5. **Walking away counts.** Away from the keyboard for 5 minutes, or screen locked, counts as a break, and Halftime says *"Welcome back"*. If you're gone an hour or more, it asks whether you were still studying.
6. **When you're done,** click **End session**. It asks whether you finished what you planned, whether you were in a better place to study than usual, and whether the breaks came at the right time. Each can be skipped.
7. **Late or tired?** Halftime shows **Stop for tonight**. Late in the evening it asks "Time to stop for tonight?" instead of offering more time and, once it knows when you usually wake, says when you'd need to be in bed.

The **Week** tab puts your nights next to your study days. After about a week, it tells you whether short nights cost you study time.

## What it can see

- How many seconds since you last touched the keyboard or trackpad, and when the screen locks. Only while a session is running.
- Your sleep, from your WHOOP or Fitbit, or the number you type.
- **Only if you turn them on:** the app in front during a session, so minutes in apps you ticked don't count as study (names and minutes stay on your Mac; only a session's total is sent); the front tab's address in Safari, Chrome, Arc, Brave, Edge or Vivaldi, checked against websites you ticked and not kept; the **AI session summary** (each session's numbers, never your name, email or notes, go to OpenAI; your break itself is always plain code); and, if you share, community chat messages, checked by OpenAI's moderation model before they're shown.
- **Never** the keys you type, your screen, your files, your camera or your microphone.

The installer tells the team it ran: your macOS version, Apple or Intel chip, and whether it worked. No name or email. To skip that, paste `curl -fsSL https://halftime-study.vercel.app/mac/install.sh | HALFTIME_NO_COUNT=1 bash` instead.

To change any of this, open **Settings** (top right of the window). You can turn sharing off, change your tracker, apps and websites, the AI summary, sign out, or delete everything. **Everything that's collected** there has the full list.

## If something's off

| You see | Do this |
|---|---|
| *"That Google account isn't in the test yet"* or Google's *"Access blocked"* | Ask to join with that account (step 1) and wait for the email, or sign in with the account you asked to join with. |
| *"Too many requests from here"* | Try the request again in an hour. |
| *"Halftime needs the sleep permission"* | Connect again (Settings → Sleep tracker) and leave sleep ticked. |
| *"WHOOP couldn't connect"* or *"Fitbit couldn't connect"* | Try again. For WHOOP, check that your membership is active. |
| No notifications | System Settings → Notifications → Halftime → turn on **Allow notifications**. |
| *"Can't reach Halftime"* | Check your internet. Halftime reopens by itself when you're back online. |
| *"Couldn't download Halftime"* | Check your internet and paste the line again. |

**Update:** the screens update by themselves. If the team asks you to update the app, open Settings → **Check for updates** and press Update. A copy installed before December 6 can't do that yet: paste the install line again once.

**Remove:** quit Halftime (click the menu-bar icon → **Quit Halftime**), then drag Halftime from Applications to the Trash.

*A class project (BINF 4070). A wellness tool, not medical advice.*
