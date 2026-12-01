# Halftime for Mac: install and use

Halftime tells you when to take a study break, and why. It looks at how long you've been studying on your Mac and how you slept.

You need a Mac with macOS 13 or newer, and a Google account that the team has added to Halftime's test list. If you're not on the list yet, ask Heramb.

## 1. Install (about 5 minutes, once)

Open **Terminal** (press ⌘ Space, type "Terminal", press Return) and run these one at a time.

1. Install Apple's developer tools. Skip this if you've done it before. A window pops up: click **Install** and wait for it to finish.
   ```bash
   xcode-select --install
   ```
2. Download Halftime.
   ```bash
   git clone -b heramb-setup+context https://github.com/raghavan93513/Cognitive-Performance-Agent.git
   ```
3. Build it and put it in your Applications folder. It opens by itself when it's done (about a minute).
   ```bash
   cd Cognitive-Performance-Agent/mac && ./build.sh
   ```

Halftime is now in Applications. Drag it to your Dock if you like.

## 2. Sign in (once)

1. Click **Sign in with Google**.
2. macOS asks to let Halftime use halftime-study.vercel.app to sign in. Click **Continue**.
3. Pick your Google account.

If you see *"That Google account isn't on Halftime's test list"*, ask Heramb to add the account you picked, then try again.

## 3. Connect your sleep (once)

Click **Start studying**. The first time, Halftime asks two things.

1. **What's saved.** Read it, then click **Agree and join** (it shares your sessions with the class project) or **Use it without sharing**.
2. **Do you wear a sleep tracker?** Pick one:

| You have | Do this |
|---|---|
| **WHOOP** | Click **WHOOP** and sign in to WHOOP. Leave **sleep** ticked and click **Grant**. Your WHOOP membership must be active. |
| **Fitbit** | Click **Fitbit** and choose the Google account your Fitbit uses. If Google says *"Google hasn't verified this app"*, click **Continue**. Tick both boxes (sleep, and heart rate & HRV), then click **Continue**. |
| **Neither** | Click **No tracker**. You'll type roughly how long you slept when you start a session. |

When it works, you'll see *"WHOOP connected"* or *"Fitbit connected"*.

## 4. Use it

1. **Open Halftime.** The big number tells you when your first break comes, for example *"First break after about 50 min of study"*. The lines under it say why.
2. **Click Start studying.** Pick how long you plan to study. Optionally, tap how tired you are (1–5). Then click **Start the timer**.
3. **Study.** The clock in the menu bar (top right) shows how long you've been studying. You can close or hide the window.
4. **When it's time, you get a notification: "Consider a break?"** Click **Start break**, or **Not now** and it asks again in 15 minutes. The first time, macOS asks to allow notifications: click **Allow**.
5. **Walking away counts.** Away from the keyboard for 5 minutes, or screen locked, counts as a break, and Halftime says *"Welcome back"*. If you're gone an hour or more, it asks whether you were still studying.
6. **When you're done,** click **End session** and answer one question: did you finish what you planned?
7. **Tired evening?** Halftime shows **Stop for tonight** next to Start studying. Sometimes that's the better call.

The **Week** tab puts your nights next to your study days. After about a week, it tells you whether short nights cost you study time.

## What it can see

- How many seconds since you last touched the keyboard or trackpad, and when the screen locks. Only while a session is running.
- Your sleep, from your WHOOP or Fitbit, or the number you type.
- **Never** which apps, websites or keys you use, your screen, your files, your camera or your microphone. No AI reads your data.

To change any of this, open **Sources & privacy** (top right of the window). You can turn sharing off, disconnect your tracker, sign out, or delete everything.

## If something's off

| You see | Do this |
|---|---|
| *"That Google account isn't on Halftime's test list"* | Ask Heramb to add your Google account. |
| *"Halftime needs the sleep permission"* | Connect again (Sources & privacy → Sleep tracker) and leave sleep ticked. |
| *"WHOOP couldn't connect"* or *"Fitbit couldn't connect"* | Try again. For WHOOP, check that your membership is active. |
| No notifications | System Settings → Notifications → Halftime → turn on **Allow notifications**. |
| *"Can't reach Halftime"* | Check your internet. Halftime reopens by itself when you're back online. |
| `./build.sh` says "xcrun: error" | Run `xcode-select --install` and try again. |

**Update:** the screens update by themselves. If the team asks you to rebuild, run `cd Cognitive-Performance-Agent && git pull && cd mac && ./build.sh`.

**Remove:** quit Halftime (click the menu-bar icon → **Quit Halftime**), then drag Halftime from Applications to the Trash.

*A class project (BINF 4070). A wellness tool, not medical advice.*
