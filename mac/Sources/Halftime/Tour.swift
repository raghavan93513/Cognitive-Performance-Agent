import AppKit
import WebKit

/// `Halftime --tour <dir> --signin <url>` (mac/tour.sh): a brand-new student, start to finish, in the real app on a local
/// copy of the site at test speed with a fake idle source and synthetic data only. Every feature in order: first run,
/// sign-in, consent, the tracker question, setup, a session (tiredness, stepping away, the suggestion and all its links,
/// Not now, a break, the after-break taps), the check-in, a fixed-timer session, the survey, Week, Settings,
/// Delete my data (cancelled), a session left running overnight, Stop for tonight, offline. Each step: what the screen
/// said, whether the control did what it should, a picture, and the menu bar.
final class Tour {
    private unowned let app: AppDelegate
    private let out: URL
    private var steps: [[String: Any]] = []
    private var n = 0

    init(app: AppDelegate, outDir: URL) {
        self.app = app
        out = outDir
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
    }
    private var web: WKWebView { app.main.webView }
    private var fake: FakeIdle { app.away.idle as! FakeIdle }
    private var state: String { app.session.state }
    private func sleep(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }
    @MainActor private func js(_ code: String) async -> Any? { await withCheckedContinuation { c in web.evaluateJavaScript(code) { r, _ in c.resume(returning: r) } } }
    @MainActor private func waitFor(_ cond: String, _ t: Double = 6) async -> Bool {
        let end = Date().addingTimeInterval(t)
        while Date() < end { if (await js("!!(\(cond))") as? Bool) == true { return true }; await sleep(0.2) }
        return false
    }
    @MainActor private func until(_ t: Double, _ cond: () -> Bool) async -> Bool {
        let end = Date().addingTimeInterval(t)
        while Date() < end { if cond() { return true }; await sleep(0.2) }
        return cond()
    }
    @MainActor private func tap(_ s: String, _ v: String? = nil) async -> Bool {
        let sel = "[data-s=\"\(s)\"]" + (v.map { "[data-v=\"\($0)\"]" } ?? "")
        let ok = (await js("(() => { const b = document.querySelector(\(jsString(sel))); if (!b) return false; b.click(); return true; })()") as? Bool) == true
        await sleep(0.45)
        return ok
    }
    @MainActor private func view() async -> String { await js("window.V2 ? window.V2.view() : (document.getElementById('go') ? 'firstrun' : location.href)") as? String ?? "" }

    /// One step of the journey: a picture, the visible text, what was expected and whether it happened.
    @MainActor private func step(_ name: String, ok: Bool = true, expect: String = "", sheet: Bool = false) async {
        n += 1
        await sleep(0.6)
        let file = String(format: "%02d-%@.png", n, name)
        let img: NSImage? = await withCheckedContinuation { c in web.takeSnapshot(with: nil) { i, _ in c.resume(returning: i) } }
        if let img, let t = img.tiffRepresentation, let r = NSBitmapImageRep(data: t), let png = r.representation(using: .png, properties: [:]) { try? png.write(to: out.appendingPathComponent(file)) }
        let text = await js("(() => { const s = document.getElementById('sheet'); const t = document.getElementById('toast'); return [(document.querySelector('main') || document.body).innerText, s && s.classList.contains('on') ? '[sheet] ' + s.innerText : '', t && t.classList.contains('on') ? '[toast] ' + t.textContent : ''].filter(Boolean).join('\\n'); })()") as? String ?? ""
        app.menuNeedsUpdate(app.statusMenu)
        steps.append(["n": n, "name": name, "file": file, "ok": ok, "expect": expect, "view": await view(), "text": text,
                      "menuBar": app.statusTitle, "menu": app.statusMenu.items.map { $0.title }.filter { !$0.isEmpty }])
    }

    func start() {
        Task { @MainActor in
            await self.run()
            let report: [String: Any] = ["steps": self.steps, "notifications": self.app.notificationLog.map { ["title": $0.title, "body": $0.body] },
                                         "failed": self.steps.filter { $0["ok"] as? Bool != true }.map { $0["name"] as? String ?? "" }]
            if let d = try? JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys]) { try? d.write(to: self.out.appendingPathComponent("report.json")) }
            NSApp.terminate(nil)
        }
    }

    @MainActor private func run() async {
        let store = WKWebsiteDataStore.default()
        let recs = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: recs.filter { ["127.0.0.1", "localhost"].contains($0.displayName) })
        app.main.show()

        // 1. first run, then sign-in (a test code stands in for Google's sheet)
        app.main.showFirstRun()
        _ = await waitFor("document.getElementById('go')", 6)
        await step("first-run", expect: "says what the app reads; Sign in with Google")
        if let i = CommandLine.arguments.firstIndex(of: "--signin"), let s = CommandLine.arguments[safe: i + 1], let u = URL(string: s) {
            web.load(URLRequest(url: u))
            _ = await waitFor("location.pathname === '/v2'", 15)
        }
        // every session Halftime's timing except the second (the fixed timer), so both arms are seen
        _ = await js("localStorage.setItem('ht2-arms', JSON.stringify(['halftime', 'pomodoro', 'halftime', 'halftime', 'halftime', 'halftime'])); true")
        app.main.loadHome("/v2?speed=60")
        _ = await until(15) { self.app.main.pageReady }
        await step("today-new-user", ok: app.session.signedIn, expect: "signed in; Today for someone with no data")

        // 2. first session: consent, tracker question, setup
        app.startStudying()
        let consent = await waitFor("window.V2.view() === 'consent'", 4)
        await step("consent", ok: consent, expect: "what's collected before the first session")
        _ = await tap("consent-yes")
        let band = await waitFor("window.V2.view() === 'band'", 4)
        await step("tracker-question", ok: band, expect: "WHOOP, Fitbit or no tracker")
        _ = await tap("band", "none")
        let appsStep = await waitFor("window.V2.view() === 'apps'", 4)
        await step("distraction-apps", ok: appsStep, expect: "which apps pull you away, all unticked, skippable")
        _ = await tap("apps-skip")
        let setup = await waitFor("window.V2.view() === 'setup'", 4)
        _ = await tap("len", "120")
        _ = await tap("sleep-dec"); _ = await tap("sleep-dec"); _ = await tap("sleep-dec"); _ = await tap("sleep-dec") // 7 h → 6 h
        _ = await tap("rate", "3")
        _ = await js("(() => { const i = document.getElementById('v-plan'); i.value = 'Orgo problem set 7'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()")
        await step("setup", ok: setup, expect: "length, last night's sleep, tiredness, what you're working on")
        _ = await tap("begin")
        let live = await until(5) { self.state == "live" }
        await step("session-live", ok: live, expect: "the study clock, when the break comes, the menu bar clock")

        // 3. during the session: re-rate, step away, come back
        _ = await tap("rate-open")
        await step("rate-tiredness", ok: await waitFor("document.querySelector('[data-s=\"rate-now\"]')", 2), expect: "rate tiredness any time")
        _ = await tap("rate-close")
        await sleep(8)
        fake.seconds = 8; app.away.check()
        let away = await until(4) { self.state == "away" }
        await sleep(3)
        fake.seconds = 0; app.away.check()
        let welcomed = await waitFor("/Welcome back/.test(document.getElementById('toast').textContent)", 3)
        await step("back-from-away", ok: away && welcomed, expect: "8+ min away counted as a break, said plainly")

        // 4. the suggestion, with the window hidden: notification, card, every link
        app.main.window?.orderOut(nil)
        let card = await until(120) { self.state == "card" }
        app.main.show()
        await step("suggestion-card", ok: card, expect: "Consider a break? with its reasons; a notification while hidden")
        _ = await tap("why")
        await step("see-why", ok: await waitFor("document.querySelector('.evs')", 2), expect: "each input, its weight and the sum")
        _ = await tap("why"); _ = await tap("wrong-open")
        await step("looks-wrong", ok: await waitFor("document.querySelectorAll('[data-s=\"wrong\"]').length === 3", 2), expect: "three ways it can be wrong")
        _ = await tap("wrong-back"); _ = await tap("talk")
        await step("talk-to-someone", ok: await waitFor("document.getElementById('sheet').classList.contains('on')", 2), expect: "who to talk to, 988")
        _ = await tap("sheet-close"); _ = await tap("keep")
        await step("not-now", ok: await waitFor("/ask again/.test(document.getElementById('toast').textContent)", 3), expect: "asks again in about 15 min")
        let again = await until(40) { self.state == "card" }
        _ = await tap("take")
        let brk = await until(4) { self.state == "break" }
        await step("on-a-break", ok: again && brk, expect: "the break counts down; the study clock waits")
        _ = await tap("plus5")
        let back = await until(25) { self.state == "live" }
        let taps = await waitFor("document.querySelector('[data-s=\"fb-focus\"]')", 3)
        await step("after-break-taps", ok: back && taps, expect: "two optional taps: focus, tiredness")
        _ = await tap("fb-focus", "better"); _ = await tap("fb-rate", "2"); _ = await tap("fb-done")

        // 5. end and check in
        _ = await tap("end-ask")
        await step("end-ask", ok: await waitFor("document.querySelector('[data-s=\"end-yes\"]')", 2), expect: "asks before ending")
        _ = await tap("end-yes")
        await step("check-in", ok: await waitFor("window.V2.view() === 'checkin'", 3), expect: "did you finish what you planned?")
        _ = await tap("fin", "mostly")
        await step("session-saved", ok: await waitFor("window.V2.view() === 'done'", 3), expect: "what was kept, breaks, which timer")
        _ = await tap("done")
        await step("today-after-one-session", expect: "Today with a session and a typed night")

        // 6. a fixed-timer session (the comparison arm)
        app.startStudying(); _ = await waitFor("window.V2.view() === 'setup'", 4)
        _ = await tap("len", "60"); _ = await tap("begin")
        _ = await until(5) { self.state == "live" }
        await step("fixed-timer-session", expect: "says it's the fixed 25/5 timer")
        let pomo = await until(40) { self.state == "card" }
        await step("fixed-timer-card", ok: pomo, expect: "25 minutes done. Take 5?")
        _ = await tap("keep"); app.endSession(); _ = await tap("end-yes"); _ = await tap("fin", "yes")
        _ = await waitFor("window.V2.view() === 'done'", 3); _ = await tap("done")

        // 7. a third session, so the survey comes up
        app.startStudying(); _ = await waitFor("window.V2.view() === 'setup'", 4)
        _ = await tap("len", "30"); _ = await tap("begin"); await sleep(4)
        app.endSession(); _ = await tap("end-yes"); _ = await tap("fin", "yes")
        let sus = await waitFor("document.querySelector('[data-s=\"sus-start\"]')", 4)
        await step("survey-offer", ok: sus, expect: "after 3 sessions: 10 quick questions, optional")
        _ = await tap("sus-start")
        await step("survey-question", ok: await waitFor("window.V2.view() === 'sus'", 3), expect: "one question at a time, 1 to 5")
        for _ in 0..<10 { _ = await tap("sus", "4") }
        await step("survey-done", ok: await waitFor("/Thank you/.test(document.querySelector('main').textContent)", 3), expect: "thanks, done")
        _ = await tap("done")

        // 8. Week, Settings, Delete my data (cancelled)
        app.goWeek()
        await step("week", ok: await waitFor("window.V2.view() === 'week'", 3), expect: "seven nights beside seven days of study, the comparison, sessions")
        app.goToday(); _ = await tap("privacy")
        await step("settings", ok: await waitFor("window.V2.view() === 'settings'", 2), expect: "account, where data lives (server vs this Mac), permissions")
        _ = await js("window.scrollTo(0, 99999); true")
        await step("settings-bottom", expect: "distraction apps, reminders and AI (all off), study, help")
        _ = await tap("delete")
        await step("delete-my-data", ok: await waitFor("window.V2.view() === 'delete'", 3), expect: "says what goes, asks first")
        _ = await tap("del-cancel")

        // 9. a session left running overnight
        app.startStudying(); _ = await waitFor("window.V2.view() === 'setup'", 4); _ = await tap("begin")
        _ = await until(5) { self.state == "live" }
        // leave /v2 first (it saves the session as it goes), then age the session from another page of the same site
        web.load(URLRequest(url: Config.url("/robots.txt"))); await sleep(1.5)
        _ = await js("(() => { const S = JSON.parse(localStorage.getItem('ht2-session')); S.startAt -= 4 * 3600000; S.seenAt -= 2 * 3600000; localStorage.setItem('ht2-session', JSON.stringify(S)); return true; })()")
        app.main.loadHome("/v2?speed=60"); _ = await until(10) { self.app.main.pageReady }; await sleep(1)
        await step("left-running", ok: await waitFor("window.V2.view() === 'stale'", 4), expect: "Still studying? asks instead of counting the night")
        _ = await tap("stale-stop"); _ = await tap("fin", "no"); _ = await tap("done")

        // 10. Stop for tonight, as a tired evening (sleep typed short, hours studied)
        _ = await js("(() => { const k = new Date(); k.setHours(12); const key = k.toLocaleDateString('en-CA'); const n = JSON.parse(localStorage.getItem('ht2-nights') || '[]').filter((x) => x.date !== key); n.push({ date: key, sleepMin: 280 }); localStorage.setItem('ht2-nights', JSON.stringify(n)); return true; })()")
        app.main.loadHome("/v2?speed=60"); _ = await until(10) { self.app.main.pageReady }; await sleep(1)
        let stop = await waitFor("[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Stop for tonight')", 2)
        await step("tired-evening-today", ok: true, expect: stop ? "Stop for tonight offered" : "Stop for tonight not offered (it's only after 7 pm, on a real tired evening)")
        if stop { _ = await tap("tonight"); await step("done-for-tonight", expect: "a calm sheet, what you studied, sleep") ; _ = await tap("sheet-close") }

        // 11. an hour away from the Mac mid-session: it asks instead of counting a long break; "Still going" keeps the time
        app.startStudying(); _ = await waitFor("window.V2.view() === 'setup'", 4); _ = await tap("begin")
        _ = await until(5) { self.state == "live" }
        await sleep(3); fake.seconds = 6; app.away.check()      // gone (6 study min without input), then 64 more away
        _ = await until(4) { self.state == "away" }
        fake.seconds = 600; await sleep(64); fake.seconds = 0; app.away.check()
        let asked = await waitFor("window.V2.view() === 'stale' && /you left your Mac/.test(document.querySelector('main').textContent)", 4)
        await step("an-hour-away", ok: asked, expect: "Still studying? you left your Mac at … (not a 70-min break)")
        _ = await tap("stale-go")
        let kept = await waitFor("window.V2.view() === 'live' && !(JSON.parse(localStorage.getItem('ht2-session')).breaks || []).some((b) => b.from === 'away')", 3)
        await step("still-going", ok: kept, expect: "the hour counts as study (on paper), no away break")
        app.endSession(); _ = await tap("end-yes"); _ = await tap("fin", "yes"); _ = await tap("done")

        // 12. offline
        app.main.showOffline(from: Config.url("/v2")) // what the app shows when it can't reach the site
        await sleep(1.5)
        await step("offline", ok: await waitFor("/Can't reach Halftime/.test(document.body.innerText)", 3), expect: "a quiet page that reopens by itself")
    }
}
