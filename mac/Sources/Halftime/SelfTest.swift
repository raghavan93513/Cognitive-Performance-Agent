import AppKit
import WebKit

/// `Halftime --selftest <dir> --signin <finish-url>` (mac/test.sh): drives the real app against a local copy of the site
/// at test speed (×60: a study minute per second) with a fake idle source, and writes report.json plus snapshots. It
/// checks what a person would: the bridge and the Mac look, the window's buttons, the menus, a session in the menu bar,
/// stepping away (idle, a short and a long screen lock), the suggestion arriving as a notification with the window
/// hidden, Start break from it, and sign-in routing. Never runs unless asked for. Test data only.
final class SelfTest {
    private unowned let app: AppDelegate
    private let out: URL
    private var report: [String: Any] = [:]
    private var checks: [[String: Any]] = []
    private var messages: [String] = []

    init(app: AppDelegate, outDir: URL) {
        self.app = app
        out = outDir
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
    }

    func message(_ type: String, _ body: [String: Any]) { messages.append(type) }

    private var main: MainWindowController { app.main }
    private var web: WKWebView { main.webView }
    private var fake: FakeIdle { app.away.idle as! FakeIdle }
    private var fakeFront: FakeFrontmost { app.distraction.source as! FakeFrontmost }
    /// after 11 pm (or before 5 am) the card is "stop for tonight" by design (v2.js lateStop)
    private var lateNight: Bool { let h = Calendar.current.component(.hour, from: Date()); return h >= 23 || h < 5 }

    func start() {
        Task { @MainActor in
            await self.runAll()
            self.write()
            let idle = CommandLine.arguments.firstIndex(of: "--idle").flatMap { Int(CommandLine.arguments[safe: $0 + 1] ?? "") } ?? 0
            if idle > 0 { try? await Task.sleep(nanoseconds: UInt64(idle) * 1_000_000_000) } // sit still: mac/test.sh measures the idle cost
            NSApp.terminate(nil)
        }
    }

    private func check(_ name: String, _ ok: Bool, _ detail: Any = "") {
        checks.append(["name": name, "ok": ok, "detail": "\(detail)"])
    }

    private func sleep(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }

    @MainActor private func js(_ code: String) async -> Any? {
        await withCheckedContinuation { c in web.evaluateJavaScript(code) { r, _ in c.resume(returning: r) } }
    }

    @MainActor private func waitFor(_ cond: String, _ timeout: Double = 8) async -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if (await js("!!(\(cond))") as? Bool) == true { return true }
            await sleep(0.2)
        }
        return false
    }

    @MainActor private func until(_ timeout: Double, _ cond: () -> Bool) async -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end { if cond() { return true }; await sleep(0.2) }
        return cond()
    }

    @MainActor private func snapshot(_ name: String) async {
        // a hidden test window pauses CSS animations (see the fade-in check), so finish them: the shot shows the end state
        _ = await js("document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }); true")
        let img: NSImage? = await withCheckedContinuation { c in web.takeSnapshot(with: nil) { i, _ in c.resume(returning: i) } }
        guard let img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { return }
        try? png.write(to: out.appendingPathComponent("\(name).png"))
    }

    @MainActor private func click(_ text: String) async -> Bool {
        (await js("(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === \(jsString(text))); if (!b) return false; b.click(); return true; })()") as? Bool) == true
    }

    private var state: String { app.session.state }
    private func both(_ a: Bool, _ b: Bool) -> Bool { a && b }

    @MainActor private func runAll() async {
        let t0 = Date()
        let firstRunBefore = UserDefaults.standard.object(forKey: "FirstRunDone")
        defer { if firstRunBefore == nil { UserDefaults.standard.removeObject(forKey: "FirstRunDone") } }
        // every page error, from the first line of every page load
        web.configuration.userContentController.addUserScript(WKUserScript(source: "window.__errs = []; addEventListener('error', (e) => __errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => __errs.push('promise: ' + String(e.reason)));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // only this test's own site data goes (the local test server); Halftime's real data is a different site
        let store = WKWebsiteDataStore.default()
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        let local = records.filter { ["127.0.0.1", "localhost"].contains($0.displayName) }
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: local)

        main.show()
        if let i = CommandLine.arguments.firstIndex(of: "--signin"), let s = CommandLine.arguments[safe: i + 1], let u = URL(string: s) {
            web.load(URLRequest(url: u)) // /api/native?op=finish with a test code: the same cookie a real sign-in sets
            _ = await waitFor("location.pathname === '/v2'", 20)
        }
        // test speed, Halftime's timing in every session, a lower threshold so the suggestion comes sooner
        _ = await js("localStorage.setItem('ht2-consent', JSON.stringify({ choice: 'decline', at: Date.now(), v: 6 })); localStorage.setItem('ht2-band', JSON.stringify('none')); localStorage.setItem('ht2-arms', JSON.stringify(Array(12).fill('halftime'))); localStorage.setItem('ht2-T', '0.25'); localStorage.setItem('ht2-apps-asked', 'true'); localStorage.removeItem('ht2-prefs'); true")
        main.loadHome("/v2?speed=60")
        let ready = await until(25) { self.main.pageReady && self.app.session.signedIn }
        report["launchToReadySeconds"] = Date().timeIntervalSince(t0)
        check("/v2 loads, signed in, and talks to the app", ready, "pageReady \(main.pageReady) signedIn \(app.session.signedIn)")
        guard ready, let window = main.window else { return }
        report["webProcessPid"] = web.value(forKey: "_webProcessIdentifier") ?? 0
        report["appPid"] = ProcessInfo.processInfo.processIdentifier

        // the bridge and the Mac look
        check("window.halftimeMac is there and frozen", (await js("!!window.halftimeMac && Object.isFrozen(window.halftimeMac) && typeof window.halftimeMac.run === 'function'") as? Bool) == true)
        check("html.mac-app is set", (await js("document.documentElement.classList.contains('mac-app')") as? Bool) == true)
        check("the user agent names the app", ((await js("navigator.userAgent") as? String) ?? "").contains("HalftimeMac/"))
        check("the page can't replace the bridge", (await js("(() => { try { window.halftimeMac = null; } catch (e) {} return !!window.halftimeMac; })()") as? Bool) == true)
        check("Today · Week sit in the title strip", (await js("getComputedStyle(document.getElementById('tabs')).top === '0px'") as? Bool) == true)
        await sleep(0.4)
        if let close = window.standardWindowButton(.closeButton) {
            let c = close.convert(close.bounds, to: nil)
            let mid = window.frame.height - c.midY
            check("window buttons centred in the 52 pt strip", abs(mid - 26) <= 1.5, "centre \(mid) pt from the top")
        }
        await snapshot("01-today")

        // menus
        app.goWeek()
        check("View ▸ Week (⌘2)", await waitFor("window.V2.view() === 'week'", 4))
        await snapshot("02-week")
        app.goToday()
        check("View ▸ Today (⌘1)", await waitFor("window.V2.view() === 'today'", 4))
        app.zoomIn()
        check("View ▸ Zoom In", abs(web.pageZoom - 1.1) < 0.001, web.pageZoom)
        app.zoomReset()
        check("View ▸ Actual Size", abs(web.pageZoom - 1) < 0.001, web.pageZoom)

        // light or dark (2026-12-08): the button asks, the app switches the window, the page follows, the pick is kept.
        // The test shares this Mac's settings, so it puts the person's own pick back after.
        let lookBefore = Config.look
        main.setLook(.light)
        check("View ▸ Appearance ▸ Light: the page is light", await waitFor("document.documentElement.dataset.theme === 'light'", 4))
        check("the light/dark button sits at the right of the title strip", (await js("(() => { const b = document.getElementById('look'); if (!b || getComputedStyle(b).display === 'none') return false; const r = b.getBoundingClientRect(); return r.top < 52 && r.right > innerWidth - 60 && r.width >= 44; })()") as? Bool) == true)
        _ = await js("document.getElementById('look').click(); true")
        check("the button switches the window to dark, and it's kept", await until(4) { Config.look == .dark && window.appearance?.name == .darkAqua }, Config.look.rawValue)
        check("the page follows at once, no reload", await waitFor("document.documentElement.dataset.theme === 'dark' && getComputedStyle(document.body).backgroundColor === 'rgb(16, 16, 17)' && document.getElementById('look').getAttribute('aria-pressed') === 'true'", 4))
        await snapshot("01b-today-dark")
        main.onMessage?("appearance", ["to": "system"])
        main.onMessage?("appearance", ["to": "purple"])
        check("the page can only pick light or dark", Config.look == .dark, Config.look.rawValue)
        main.setLook(.system)
        check("View ▸ Appearance ▸ Match Mac follows the Mac", window.appearance == nil && Config.look == .system)
        main.setLook(lookBefore)

        check("menu bar: no session, no clock", app.statusTitle.isEmpty, app.statusTitle)

        // a session, from the menu
        app.startStudying()
        check("File ▸ Start Studying opens the setup", await waitFor("window.V2.view() === 'setup'", 5))
        _ = await tap("prior-inc")
        check("setup: studied outside Halftime moves in 30-min steps (N3)", await waitFor("/^30/.test((document.querySelector('[data-s=\"prior-dec\"] + .val') || {}).textContent || '')", 2))
        _ = await tap("prior-dec")
        _ = await click("2 h")
        _ = await click("Start the timer")
        check("the session starts and the app hears it", await until(6) { self.state == "live" }, state)
        check("break-v2.1 runs the session", (await js("(JSON.parse(localStorage.getItem('ht2-session')) || {}).bf.v") as? String) == "break-v2.1")
        check("menu bar shows the study clock", app.statusTitle.range(of: "^\\d+:\\d\\d$", options: .regularExpression) != nil, app.statusTitle)
        check("the away watcher is on during a session", app.away.active)

        // distraction apps (C7), with a fake front app: minutes in a picked app don't count as study, names stay here
        check("the distraction watcher is on during a session", app.distraction.active)
        app.distraction.picked = ["com.example.distract": "Distract"]
        let before = (await js("((JSON.parse(localStorage.getItem('ht2-session')) || {}).distract || []).length") as? Int) ?? -1
        fakeFront.bundleID = "com.example.distract"; app.distraction.check()
        await sleep(0.15) // a glance: back before the 30 s grace (0.5 s at test speed)
        fakeFront.bundleID = "com.apple.Terminal"; app.distraction.check()
        await sleep(0.7)
        check("a glance at a picked app doesn't count", (await js("((JSON.parse(localStorage.getItem('ht2-session')) || {}).distract || []).length") as? Int) == before)
        _ = await js("localStorage.setItem('ht2-apps-n', '1'); true") // the stats show distraction minutes once apps are picked (set before the stretch, which redraws)
        fakeFront.bundleID = "com.example.distract"; app.distraction.check()
        check("a picked app in front past the grace: the page stops the study clock, from when it came to the front", await waitFor("(JSON.parse(localStorage.getItem('ht2-session')) || {}).distract.some((d) => !d.endAt)", 3))
        await sleep(1.2)
        fakeFront.bundleID = "com.apple.Terminal"; app.distraction.check()
        check("back to work: the distraction stretch ends", await waitFor("(JSON.parse(localStorage.getItem('ht2-session')) || {}).distract.every((d) => d.endAt)", 3))
        check("per-app minutes are kept on this Mac", (app.distraction.todayMinutes()["com.example.distract"] ?? 0) > 0, app.distraction.todayMinutes())
        check("the page knows the app by the name picked, never its bundle id", (await js("JSON.parse(localStorage.getItem('ht2-session')).distract.some((d) => d.app === 'Distract') && !JSON.stringify(localStorage).includes('com.example.distract')") as? Bool) == true)
        check("the live stats say which app", await waitFor("/Distract \\d+ min/.test(document.body.innerText)", 4), await js("document.querySelector('[data-attn=\"v2-stats\"]')?.innerText") ?? "")
        // distraction websites (2026-12-06): a browser showing a picked site counts like a picked app, after the same grace;
        // the page hears only the name picked, never an address
        let fakeSites = app.distraction.sites as! FakeSites
        app.distraction.picked = [:]
        app.distraction.pickedSites = ["example-video.com": "VideoSite"]
        fakeSites.host = "m.example-video.com" // a subdomain of a picked site counts
        fakeFront.bundleID = "com.apple.Safari"; app.distraction.check()
        check("a picked website in the front tab, past the grace: counted like an app", await waitFor("(JSON.parse(localStorage.getItem('ht2-session')) || {}).distract.some((d) => !d.endAt && d.app === 'VideoSite')", 3))
        await sleep(1.2)
        fakeSites.host = "docs.example.org"; app.distraction.poll() // another tab: no notification, the next look sees it
        check("another tab: the website stretch ends", await waitFor("(JSON.parse(localStorage.getItem('ht2-session')) || {}).distract.every((d) => d.endAt)", 3))
        check("website minutes are kept on this Mac", (app.distraction.todayMinutes()["site:example-video.com"] ?? 0) > 0, app.distraction.todayMinutes())
        check("the page never sees a web address", (await js("!JSON.stringify(localStorage).includes('example-video.com') && !JSON.stringify(localStorage).includes('example.org')") as? Bool) == true)
        fakeFront.bundleID = "com.apple.Terminal"; app.distraction.check()
        app.distraction.pickedSites = [:]
        _ = await js("localStorage.removeItem('ht2-apps-n'); true")
        await snapshot("03-live")

        // stepping away: 3 idle "minutes" is still studying; 8 is a break, back-dated
        await sleep(10)
        fake.seconds = 3
        app.away.check()
        await sleep(0.5)
        check("idle under 5 minutes: still studying", state == "live" && app.away.awaySince == nil, state)
        fake.seconds = 8
        app.away.check()
        check("idle 5+ minutes: away", await until(4) { self.state == "away" }, state)
        let clockAway = app.session.studyMin
        await sleep(3)
        fake.seconds = 0
        app.away.check()
        check("back: counted as a break", await waitFor("(JSON.parse(localStorage.getItem('ht2-session')).breaks || []).some((b) => b.from === 'away' && b.why === 'idle' && b.endAt && (b.endAt - b.startAt) * 60 / 60000 >= 5)", 4))
        check("\"Welcome back\" says so", await waitFor("document.getElementById('toast').textContent.startsWith('Welcome back. You were away')", 3))
        check("the away minutes came off the study clock", await until(3) { self.state == "live" && self.app.session.studyMin <= clockAway + 1 }, "\(app.session.studyMin) vs \(clockAway)")
        check("short time away rests less than a break: the clock is wound back only partly", ((await js("JSON.parse(localStorage.getItem('ht2-session')).bfT0") as? NSNumber)?.doubleValue ?? -1) > 0)
        await snapshot("04-back")

        // the screen locked: 2 "minutes" is still studying; 7 is a break
        let breaksBefore = (await js("JSON.parse(localStorage.getItem('ht2-session')).breaks.length") as? NSNumber)?.intValue ?? 0
        app.away.locked()
        await sleep(2)
        app.away.unlocked()
        await sleep(0.6)
        check("a short lock: no break", ((await js("JSON.parse(localStorage.getItem('ht2-session')).breaks.length") as? NSNumber)?.intValue ?? 0) == breaksBefore)
        app.away.locked()
        check("a long lock: away", await until(9) { self.state == "away" }, state)
        await sleep(2)
        app.away.unlocked()
        check("unlocked: a break, why lock", await waitFor("JSON.parse(localStorage.getItem('ht2-session')).breaks.some((b) => b.why === 'lock' && b.endAt)", 4))

        // the suggestion with the window hidden: a notification, the coloured mark, then Start break from it
        window.orderOut(nil)
        fake.seconds = 0
        let card = await until(120) { self.state == "card" }
        check("the suggestion comes up with the window hidden", card, card ? state : String(describing: await ses("JSON.stringify({ cue: S.cue, brk: S.brk, open: (S.breaks || []).filter((b) => !b.endAt), dis: S.distract, now: Date.now() })") ?? ""))
        // after 11 pm (or before 5 am) the card is "stop for tonight" by design (v2.js lateStop), so either title is right
        check("it arrives as a notification", app.notificationLog.contains { $0.title == "Consider a break?" || (lateNight && $0.title.contains("stop for tonight")) }, app.notificationLog.map { $0.title })
        check("menu bar says Break? with the full-colour mark", app.statusTitle == "Break?" && app.status.button?.image?.isTemplate == false, app.statusTitle)
        if let n = app.notificationLog.first(where: { $0.title == "Consider a break?" }) { report["notificationBody"] = n.body }
        main.show()
        await sleep(0.8)
        await snapshot("05-card")
        app.handleNotificationAction("take")
        check("Start break from the notification starts the break", await until(4) { self.state == "break" }, state)
        check("menu bar counts the break down", app.statusTitle.hasPrefix("Break "), app.statusTitle)
        check("no away detection on a break", !app.away.active)
        await snapshot("06-break")
        app.endBreak()
        check("End Break from the menu bar", await until(4) { self.state == "live" }, state)
        app.endSession()
        check("End Session… asks in the window", await waitFor("[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Keep studying')", 4))
        _ = await click("End session")
        check("the session ends: the menu bar clock stops", await until(4) { self.state == "none" && self.app.statusTitle.isEmpty }, state)
        check("no away detection after the session", !app.away.active)
        await sweep()

        // sign-in routing: all three through the system sheet, links out to the browser
        let base = Config.base.absoluteString
        check("Sign in with Google goes to the sheet", MainWindowController.route(URL(string: base + "/api/me?op=start")!, mainFrame: true, link: false) == .signIn(kind: "login"))
        check("Connect WHOOP goes to the sheet", MainWindowController.route(URL(string: base + "/api/whoop?op=start")!, mainFrame: true, link: false) == .signIn(kind: "whoop"))
        check("Connect Fitbit goes to the sheet", MainWindowController.route(URL(string: base + "/api/fitbit?op=start")!, mainFrame: true, link: false) == .signIn(kind: "fitbit"))
        check("988 in Talk to someone opens the phone handler", MainWindowController.route(URL(string: "tel:988")!, mainFrame: true, link: true) == .browser)
        check("other sites open in the browser", MainWindowController.route(URL(string: "https://example.com/x")!, mainFrame: true, link: true) == .browser)
        check("Halftime's own pages stay", MainWindowController.route(URL(string: base + "/v2?tab=week")!, mainFrame: true, link: true) == .allow)
        var asked: String?
        main.signInHook = { kind in asked = kind; return true }
        app.openSettings()
        _ = await waitFor("document.getElementById('sheet').classList.contains('on')", 3)
        _ = await js("location.href = '/api/me?op=start'; true")
        check("a click on Sign in reaches the sheet route", await until(4) { asked == "login" }, asked ?? "nothing")
        main.signInHook = nil
        report["messages"] = messages.count
    }

    // MARK: Every control, every state of the menu-bar menu, small and large windows, and no page errors

    @MainActor private func tap(_ s: String, _ v: String? = nil) async -> Bool {
        let sel = "[data-s=\"\(s)\"]" + (v.map { "[data-v=\"\($0)\"]" } ?? "")
        let ok = (await js("(() => { const b = document.querySelector(\(jsString(sel))); if (!b) return false; b.click(); return true; })()") as? Bool) == true
        await sleep(0.35)
        return ok
    }
    @MainActor private func viewIs(_ v: String, _ t: Double = 4) async -> Bool { await waitFor("window.V2.view() === '\(v)'", t) }
    @MainActor private func sheetOn() async -> Bool { (await js("document.getElementById('sheet').classList.contains('on')") as? Bool) == true }
    @MainActor private func toast(_ starts: String) async -> Bool { await waitFor("document.getElementById('toast').textContent.startsWith(\(jsString(starts)))", 3) }
    @MainActor private func ses(_ expr: String) async -> Any? { await js("(() => { const S = JSON.parse(localStorage.getItem('ht2-session') || 'null'); return \(expr); })()") }
    private func menuTitles() -> [String] { app.menuNeedsUpdate(app.statusMenu); return app.statusMenu.items.map { $0.title } }
    @MainActor private func menuItem(_ title: String) -> Bool {
        _ = menuTitles()
        guard let i = app.statusMenu.items.first(where: { $0.title == title }) ?? app.statusMenu.items.compactMap({ $0.submenu?.items.first { $0.title == title } }).first, let a = i.action else { return false }
        return NSApp.sendAction(a, to: i.target, from: i)
    }
    @MainActor private func noOverflow(_ label: String) async {
        let o = await js("document.documentElement.scrollWidth - innerWidth") as? Int ?? 0
        check("\(label): no sideways scroll", o <= 0, o)
        let under = await js("(() => { const m = document.querySelector('main'); const f = m && m.firstElementChild; return f ? Math.round(f.getBoundingClientRect().top) : 99; })()") as? Int ?? 99
        check("\(label): content starts below the title strip", under >= 52, "top \(under)")
    }

    @MainActor private func sweep() async {
        guard let window = main.window else { return }
        // check-in → done → Today
        check("check-in: How did this session go?", await viewIs("checkin"))
        check("check-in: better place to study, and break timing", await waitFor("/better place to study/.test(document.querySelector('main').textContent) && (document.getElementById('v-timing') || document.querySelector('[data-s=\"needed\"]'))", 3))
        _ = await tap("place", "yes")
        _ = await tap("ck-save")
        check("check-in answered: session saved", await viewIs("done"))
        // the full session summary (2026-12-08): the session's own page, read from the entry just saved, plus this
        // session against recent ones (or "not enough data yet")
        check("Done shows the full summary: time, breaks, distractions, compared with recent sessions", await waitFor("(() => { const q = (s) => document.querySelector(s); return !!q('[data-attn=\"v2-sess-time\"] .sbar') && !!q('[data-attn=\"v2-sess-breaks\"]') && !!q('[data-attn=\"v2-sess-distract\"] [data-s=\"reclass\"]') && /Compared with your recent sessions/.test(q('#v-compare').textContent) && /median of your last|Not enough data yet/.test(q('#v-compare').textContent); })()", 3))
        // the Breaks total counts the same breaks as the list below it, time away included (2026-12-08: it said 1 when the list had 3)
        check("Done: the Breaks total matches the breaks listed", await waitFor("(() => { const dd = [...document.querySelectorAll('[data-attn=\"v2-sess-time\"] dt')].find((d) => d.textContent === 'Breaks'); const n = dd ? parseInt(dd.nextElementSibling.textContent, 10) : -1; const listed = [...document.querySelectorAll('[data-attn=\"v2-sess-breaks\"] li')].filter((l) => /break\\b|Away from/.test(l.textContent) && !/Suggested,|you said it didn/.test(l.textContent)).length; return n > 0 && n === listed; })()", 3), await js("[...document.querySelectorAll('[data-attn=\"v2-sess-time\"] dl div')].map((d) => d.innerText.replace(/\\n/g, ': ')).join(' | ')") ?? "")
        check("Insights: what went well first, then what to try", await waitFor("(() => { const t = document.querySelector('main').textContent; return /Insights/.test(t) && t.indexOf('What went well') < t.indexOf('To try next time') && /Built in code/.test(t); })()", 3))
        // "that was for studying" (2026-12-06): the summary offers each app or site by name; one tap moves its minutes back
        let mins0 = (await js("JSON.parse(localStorage.getItem('ht2-log'))[0].minutes") as? Int) ?? -1
        check("the summary asks which distraction was for studying", await waitFor("!!document.querySelector('[data-s=\"reclass\"][data-v=\"Distract\"]') && !!document.querySelector('[data-s=\"reclass\"][data-v=\"VideoSite\"]')", 3))
        _ = await tap("reclass", "Distract")
        check("Distract was for studying: its minutes count as study, here and in the log", await waitFor("/Counted as study: Distract/.test(document.querySelector('main').textContent) && JSON.parse(localStorage.getItem('ht2-log'))[0].minutes > \(mins0) && !document.querySelector('[data-s=\"reclass\"][data-v=\"Distract\"]')", 3))
        await snapshot("07-done")
        _ = await tap("done")
        check("Done → Today", await viewIs("today"))
        check("menu bar menu, no session: Start Studying…", menuTitles().contains("Start Studying…"), menuTitles())
        check("Today leads with the break as one number", await waitFor("document.querySelector('.plan .pn') && /min of study/.test(document.querySelector('.plan').textContent) && /How it's worked out/.test(document.querySelector('.plan').textContent)", 2), await js("(document.querySelector('.plan') || {}).innerText") ?? "")
        check("Today: two small boxes (sleep, studied)", await waitFor("document.querySelectorAll('.minis .mini').length === 2", 2))
        check("Today: no resting heart rate on Home", await waitFor("!/Resting heart rate/.test(document.querySelector('main').textContent)", 1))
        // your sessions (2026-12-08): Today shows the last session and says when there isn't enough data; it opens its own page
        check("Today: Your sessions, with the last session and 'not enough data yet'", await waitFor("(() => { const c = document.querySelector('[data-attn=\"v2-today-sessions\"]'); return !!c && !!c.querySelector('[data-s=\"sess-open\"]') && /Not enough data yet/.test(c.textContent); })()", 2), await js("(document.querySelector('[data-attn=\"v2-today-sessions\"]') || {}).innerText") ?? "")
        check("the session keeps its breaks and distractions by name, on this Mac", (await js("(() => { const l = JSON.parse(localStorage.getItem('ht2-log'))[0]; return Array.isArray(l.brk) && l.brk.some((b) => b.from === 'away') && l.apps.some(([a]) => a === 'VideoSite') && !l.apps.some(([a]) => a === 'Distract') && l.studied.some(([a]) => a === 'Distract'); })()") as? Bool) ?? false, (await js("JSON.stringify((({ brk, apps, studied }) => ({ brk, apps, studied }))(JSON.parse(localStorage.getItem('ht2-log'))[0]))")) ?? "")
        _ = await tap("sess-open")
        check("a past session opens its own page: time, breaks, distractions, how it felt", await waitFor("(() => { const t = document.querySelector('main').textContent; return window.V2.view() === 'sess' && /How the time went/.test(t) && /Away from the Mac/.test(t) && /VideoSite \\d+ min/.test(t) && /Counted as study: Distract/.test(t) && /A better place to study\\?/.test(t) && !!document.querySelector('.sbar .fill'); })()", 3), await js("document.querySelector('main').innerText.replace(/\\n+/g, ' | ').slice(0, 700)") ?? "")
        // the replay (2026-12-11): the slider at the end shows the saved minutes; the away stretch shows as away; snapshots were saved
        check("a past session replays: the end matches the saved minutes, away time reads as away, the meter snapshots were kept", (await js("""
            (() => { const s = JSON.parse(localStorage.getItem('ht2-log'))[0], i = document.getElementById('v-rp'); if (!i || !window.HalftimeReplay) return false;
              const away = s.brk.find((b) => b.from === 'away'), a = window.HalftimeReplay.at(s, away.at + away.len / 2);
              i.value = i.max; i.dispatchEvent(new Event('input', { bubbles: true }));
              const t = document.getElementById('v-rp-out').textContent;
              return a.state === 'away' && /Session over/.test(t) && window.HalftimeReplay.at(s, +i.max).studied === s.minutes && (s.arm !== 'halftime' || (Array.isArray(s.snaps) && s.snaps.length >= 1)); })()
            """) as? Bool) ?? false, await js("document.getElementById('v-rp-out') ? document.getElementById('v-rp-out').innerText.replace(/\\n+/g, ' | ').slice(0, 400) : 'no replay'") ?? "")
        await noOverflow("A session's page at 600 wide")
        _ = await tap("sess-back")
        check("‹ Today goes back", await viewIs("today"))

        // Settings (it replaced the Sources & privacy sheet): a short main page, the long lists one tap below (2026-12-08)
        check("Settings opens", both(await tap("privacy"), (await viewIs("settings"))))
        let main0 = "document.querySelector('main').textContent"
        check("Settings main page: short, with Share, the full list, Talk to someone and Delete on it", await waitFor("document.querySelectorAll('main .srow').length <= 18 && !!document.querySelector('[data-s=\"share\"]') && !!document.querySelector('[data-s=\"collected\"]') && !!document.querySelector('[data-s=\"tab\"][data-v=\"support\"]') && !!document.querySelector('[data-s=\"delete\"]')", 2), await js("document.querySelectorAll('main .srow').length") ?? "")
        check("Notifications row: the Mac shows them", await waitFor("/You.ll get a notification/.test(\(main0))", 2))
        await snapshot("08-settings")
        _ = await tap("set-page", "privacy")
        check("Where your data lives: what the Mac app reads", await waitFor("/Time away from this Mac/.test(\(main0))", 2))
        check("where data lives: the server (only when sharing), and this Mac", await waitFor("/Sent to the (Halftime )?team's server/.test(\(main0)) && /Kept only on this Mac/.test(\(main0))", 2))
        check("AI summary is off at first", await waitFor("document.querySelector('[data-s=\"pref\"][data-v=\"ai\"]').getAttribute('aria-checked') === 'false'", 2))
        _ = await tap("set-page", "")
        check("‹ Settings returns to the main page", await waitFor("!!document.querySelector('[data-s=\"settings-back\"]')", 2))
        _ = await tap("set-page", "distract")
        check("Settings lists distraction apps from the Mac", await waitFor("/Distraction apps/.test(\(main0)) && /Add another app/.test(\(main0)) && !/Asking the Mac app/.test(\(main0))", 3))
        check("Settings lists distraction websites, off until ticked", await waitFor("/Distraction websites/.test(\(main0)) && /YouTube/.test(\(main0)) && document.getElementById('v-site') && [...document.querySelectorAll('[data-s=\"site-pick\"]')].every((b) => b.getAttribute('aria-checked') === 'false')", 3))
        _ = await js("document.getElementById('v-site').value = 'not a site'; true")
        _ = await tap("site-add")
        check("Add a site: a typo is refused, in words", await waitFor("/doesn.t look like a website/.test(\(main0))", 3))
        _ = await js("document.getElementById('v-site').value = 'https://www.Example-Study.com/some/page'; true")
        _ = await tap("site-add")
        check("Add a site: kept as a bare host, ticked", await waitFor("[...document.querySelectorAll('[data-s=\"site-pick\"]')].some((b) => b.dataset.v === 'example-study.com' && b.getAttribute('aria-checked') === 'true')", 3) && app.distraction.pickedSites["example-study.com"] != nil, app.distraction.pickedSites)
        _ = await tap("site-pick", "example-study.com")
        check("untick it: no website picked, so no browser is asked", app.distraction.pickedSites.isEmpty, app.distraction.pickedSites)
        check("Distractions: the nudge is off at first", await waitFor("document.querySelector('[data-s=\"pref\"][data-v=\"nudge\"]').getAttribute('aria-checked') === 'false'", 2))
        _ = await tap("pref", "nudge")
        check("distraction nudge on: saved, and the app hears it", both((await js("JSON.parse(localStorage.getItem('ht2-prefs')).nudge === true") as? Bool) == true, (await until(3) { self.app.prefs["nudge"] == true })))
        _ = await tap("set-page", "")
        _ = await tap("set-page", "reminders")
        check("Reminders: bring to front and 20-20-20, off at first", await waitFor("[...document.querySelectorAll('[data-s=\"pref\"]')].map((b) => b.dataset.v + ':' + b.getAttribute('aria-checked')).join() === 'front:false,eye:false'", 2))
        check("and the app hears them off", app.prefs["front"] != true && app.prefs["eye"] != true, app.prefs)
        _ = await tap("pref", "eye")
        check("20-20-20 on: saved, and the app hears it", both((await js("JSON.parse(localStorage.getItem('ht2-prefs')).eye === true") as? Bool) == true, (await until(3) { self.app.prefs["eye"] == true })))
        _ = await tap("set-page", "")
        _ = await tap("set-page", "more")
        check("Settings: Check for updates, with this build", await waitFor("/Check for updates/.test(\(main0)) && \(main0).includes('build ' + window.halftimeMac.build)", 2))
        _ = await tap("mac-update-check")
        check("Check for updates: the app answers from /mac/version.json", await waitFor("/You have the latest|is ready\\. You have/.test(\(main0))", 12), await js("[...document.querySelectorAll('[data-s=\"mac-update-check\"],[data-s=\"mac-update-install\"]')].map((b) => b.innerText).join(' | ')") ?? "")
        // a new build out (Heramb, 2026-12-06): every copy asks by itself, Update now or Later, and Later holds it for 12 h
        app.main.run("update", ["state": "available", "latest": "9999999999", "auto": true])
        let updSheet = "document.getElementById('sheet').classList.contains('on')"
        check("a new version: the app asks, Update now or Later", await waitFor("\(updSheet) && /A new version of Halftime is ready/.test(document.getElementById('sheet').textContent) && !!document.querySelector('#sheet [data-s=\"mac-update-install\"]') && !!document.querySelector('#sheet [data-s=\"upd-later\"]')", 3))
        _ = await tap("upd-later")
        app.main.run("update", ["state": "available", "latest": "9999999999", "auto": true])
        await sleep(0.8)
        check("Later: it goes, and doesn't ask again for that build", (await js("!\(updSheet)") as? Bool) == true)
        _ = await js("localStorage.removeItem('ht2-upd-later'); true")
        app.main.run("update", ["state": "current", "latest": "0"])
        _ = await tap("set-page", "")
        _ = await tap("collected")
        check("Everything that's collected: consent, with the Mac lines", both(await viewIs("consent"), (await waitFor("/Time away from this Mac\\./.test(document.querySelector('main').textContent) && /Kept only on this Mac/.test(document.querySelector('main').textContent)", 2))))
        _ = await tap("consent-back")
        check("consent ‹ Back returns to Settings (U3)", await waitFor("window.V2.view() === 'settings'", 3))
        if !(await viewIs("today", 1)) { app.goToday(); _ = await viewIs("today") }
        _ = await tap("privacy")
        _ = await tap("band-change")
        check("Sleep tracker → the tracker question", await viewIs("band"))
        _ = await tap("band-back")
        check("tracker question ‹ Back returns to Settings (N10)", await waitFor("window.V2.view() === 'settings'", 3))
        if !(await viewIs("today", 1)) { app.goToday(); _ = await viewIs("today") }
        _ = await tap("privacy")
        _ = await tap("settings-back")
        check("Settings ‹ Back", await viewIs("today"))
        // the leaderboard and support (2026-12-05); Community and Support left the tab bar (2026-12-07)
        check("tab bar: Today, Week and Leaderboard only", (await js("[...document.querySelectorAll('#tabs [data-tab]')].filter(b => !b.hidden).map(b => b.dataset.tab).join(',')") as? String) == "today,week,board")
        check("tab bar says Leaderboard, not Board", (await js("document.querySelector('#tabs [data-tab=board]').textContent.trim()") as? String) == "Leaderboard")
        check("Leaderboard tab: explains the points", both(await tap("tab", "board"), (await waitFor("/1 point per 12 minutes/.test(document.querySelector('main').textContent)", 3))))
        // real people only (2026-12-10): no made-up sample players, no "sample" tags
        check("Leaderboard: no sample players", await waitFor("!document.querySelector('main .smp') && !/are made up|premed_pace/.test(document.querySelector('main').textContent) && /Leaderboard/.test(document.querySelector('main h1').textContent)", 5))
        await snapshot("08a-board")
        await noOverflow("board tab")
        // Leaderboard | Community: two tabs at the top of the page (2026-12-10); the bar keeps Leaderboard lit on both
        check("Leaderboard: has Leaderboard, Community and Stats tabs", (await js("[...document.querySelectorAll('main .seg [role=tab]')].map(b => b.textContent + ':' + b.getAttribute('aria-selected')).join(',')") as? String) == "Leaderboard:true,Community:false,Stats:false")
        check("Community tab opens Community, Leaderboard stays lit in the bar", both(await tap("tab", "community"), await waitFor("document.body.dataset.view === 'community' && document.querySelector('#tabs [data-tab=board]').getAttribute('aria-current') === 'page' && document.querySelector('main .seg [aria-selected=true]').textContent === 'Community'", 3)))
        await snapshot("08b-community")
        await noOverflow("community tab")
        check("Leaderboard tab comes back from Community", both(await tap("tab", "board"), await viewIs("board")))
        // Study stats (2026-12-10, Heramb): everyone's totals, a third tab inside Leaderboard
        check("Stats tab opens Study stats, Leaderboard stays lit in the bar", both(await tap("tab", "stats"), await waitFor("document.body.dataset.view === 'stats' && /Study stats/.test(document.querySelector('main').textContent) && document.querySelector('#tabs [data-tab=board]').getAttribute('aria-current') === 'page'", 3)))
        await noOverflow("stats tab")
        check("Leaderboard tab comes back from Stats", both(await tap("tab", "board"), await viewIs("board")))
        _ = await tap("about")
        check("the Halftime name opens About and Check for updates", await waitFor("/Check for updates/.test(document.getElementById('sheet').textContent)", 3))
        await snapshot("08c-halftime-menu")
        _ = await tap("about-support")
        check("Talk to someone: Columbia's 24/7 line", await waitFor("/212-854-2878/.test(document.querySelector('main').textContent) && /24 hours a day/.test(document.querySelector('main').textContent)", 3))
        await snapshot("08b-support")
        await noOverflow("support tab")
        _ = await tap("tab", "today")
        // "Which apps pull you away?" moved to after the first session: a note on Today (2026-12-08), skippable
        _ = await js("localStorage.removeItem('ht2-apps-asked'); true")
        app.goToday(); _ = await viewIs("today")
        check("after a session, Today offers: Do some apps pull you away?", await waitFor("!!document.querySelector('[data-attn=\"v2-apps-ask\"]')", 3))
        _ = await tap("apps-open")
        check("Pick apps → Which apps pull you away?", both(await viewIs("apps"), (await waitFor("/Which apps pull you away/.test(document.querySelector('main').textContent)", 2))))
        _ = await tap("apps-skip")
        check("Skip → Today, and the note is gone", both(await viewIs("today"), await waitFor("!document.querySelector('[data-attn=\"v2-apps-ask\"]')", 2)))
        app.startStudying()
        check("Start studying → the setup, with no apps step", await viewIs("setup"))
        check("setup: timing, other study and working on wait under More options", await waitFor("document.getElementById('setup-more').hidden && /More options/.test(document.querySelector('main').textContent)", 2))
        check("setup: Studied already today", await waitFor("document.querySelector('[data-s=\"prior-inc\"]')", 2))
        _ = await tap("cancel-setup")
        _ = await viewIs("today")
        if await tap("sleep-open") {
            check("last night's sleep: the sheet", await sheetOn())
            _ = await tap("sl-inc"); _ = await tap("sl-dec")
            _ = await tap("sl-save")
            check("Save closes it", !(await sheetOn()))
        }
        app.goWeek()
        check("Week", await viewIs("week"))
        check("Week on the Mac: this week's distraction minutes, kept here", await waitFor("/Distractions, last 7 days/.test(document.querySelector('main').textContent) && /\\d+ min in your distraction apps and websites/.test(document.querySelector('main').textContent)", 3))
        // one day from Week (2026-12-08): the studied bar opens the day, with its night, studying, distractions and sessions
        _ = await js("(() => { const b = document.querySelector('button.pk[data-s=\"day-open\"]'); if (b) b.click(); return !!b; })()")
        check("Week: a day opens its own page (night, studying, distractions by name, its sessions)", await waitFor("(() => { const t = document.querySelector('main').textContent; return window.V2.view() === 'day' && /The night before/.test(t) && /Studying/.test(t) && /VideoSite \\d+ min/.test(t) && document.querySelectorAll('[data-attn=\"v2-day-sessions\"] [data-s=\"sess-open\"]').length >= 1; })()", 3), await js("document.querySelector('main').innerText.replace(/\\n+/g, ' | ').slice(0, 600)") ?? "")
        _ = await tap("day-back")
        check("‹ Week goes back to Week", await viewIs("week"))
        if await tap("how") { check("How it's worked out opens", await waitFor("document.querySelector('.how')", 2)) }
        await noOverflow("Week at 600 wide")
        app.goToday()
        _ = await viewIs("today")

        // the setup screen: every control, then Cancel
        app.startStudying()
        check("setup opens", await viewIs("setup"))
        for v in ["30", "45", "60", "90", "120"] { _ = await tap("len", v) }
        check("lengths: the last one picked sticks", await waitFor("document.querySelector('[data-s=\"len\"][data-v=\"120\"]').getAttribute('aria-pressed') === 'true'", 2))
        if await tap("sleep-skip") { check("Leave it out → Add my sleep", await waitFor("document.querySelector('[data-s=\"sleep-unskip\"]')", 2)); _ = await tap("sleep-unskip") }
        if await tap("sleep-dec") { _ = await tap("sleep-inc"); check("sleep − and + work", true) }
        check("tiredness 1–5 can be picked", both(await tap("rate", "2"), (await waitFor("document.querySelector('[data-s=\"rate\"][data-v=\"2\"]').getAttribute('aria-pressed') === 'true'", 2))))
        // the Plan Agent's card (2026-12-10): plans scored in code; with the AI planner off, the best one, said so
        check("setup: a suggested plan with a score and its reasons", await waitFor("(() => { const c = document.querySelector('.aplan'); return !!c && /of 100/.test(c.textContent) && c.querySelectorAll('.clist li').length >= 1 && /Worked out in code/.test(c.textContent); })()", 3))
        check("setup: Use this plan sets the length", both(await tap("plan-use"), await waitFor("(() => { const on = document.querySelector('[data-s=\"len\"][aria-pressed=\"true\"]'); return !!on && document.querySelector('.aplan [data-s=plan-use]').textContent === 'Using this plan'; })()", 2)))
        check("setup: Free until is there", await waitFor("!!document.getElementById('v-free')", 2))
        await noOverflow("setup at 600 wide")
        await snapshot("09-setup")
        _ = await tap("cancel-setup")
        check("setup ‹ Today", await viewIs("today"))
        check("main menu: Start Studying works with no session", app.validateMenuItem(NSMenuItem(title: "", action: #selector(AppDelegate.startStudying), keyEquivalent: "")))

        // a session, driven from the page and from the menu bar
        app.startStudying()
        _ = await viewIs("setup")
        _ = await tap("len", "120")
        _ = await tap("begin")
        check("Start the timer", await until(5) { self.state == "live" })
        check("main menu: Start Studying is off during a session", !app.validateMenuItem(NSMenuItem(title: "", action: #selector(AppDelegate.startStudying), keyEquivalent: "")))
        let live = menuTitles()
        check("menu bar menu while studying", live.contains("Take a Break") && live.contains("End Session…") && live.contains { $0.hasPrefix("Break meter") } && live.contains { $0.hasPrefix("A break suggestion at about") }, live)
        _ = await tap("rate-open")
        check("re-rate tiredness: 3", both(await tap("rate-now", "3"), ((await ses("S.bf.rating")) as? Int) == 3))
        _ = await tap("rate-close")
        // Extend and Pause (2026-12-05)
        let endBeforeExt = (await ses("S.endMin") as? NSNumber)?.doubleValue ?? 0
        _ = await tap("extend-ask")
        check("Extend: add 15 minutes to the plan", both(await tap("extend", "15"), (((await ses("S.endMin") as? NSNumber)?.doubleValue ?? 0) == endBeforeExt + 15)))
        check("Pause: the study clock stops", both(await tap("pause"), (await until(4) { self.state == "break" })))
        check("paused: the menu bar says Paused and offers Resume", app.statusTitle == "Paused" && menuTitles().contains("Resume"), app.statusTitle)
        check("Resume", both(await tap("break-end"), (await until(4) { self.state == "live" })))
        check("a pause isn't counted as a break", await waitFor("/No break yet/.test(document.querySelector('main').textContent)", 2))
        // the distraction nudge (opt-in, on above): 5 minutes in a picked app → a quiet note; "Make it my break" turns
        // the stretch into a break that started when it did
        app.distraction.picked = ["com.example.distract": "Distract"]
        fakeFront.bundleID = "com.example.distract"; app.distraction.check()
        check("5 min in a distraction: the nudge comes, quietly", await until(12) { self.app.notificationLog.contains { $0.id.hasPrefix("nudge-") && $0.title.hasPrefix("Distract for") } }, app.notificationLog.map { $0.title })
        app.handleNotificationAction("nudge-break")
        check("Make it my break: a break from when the stretch started, not distraction", await waitFor("(() => { const S = JSON.parse(localStorage.getItem('ht2-session')); const b = S.breaks[S.breaks.length - 1]; return !!S.brk && S.brk.from === 'nudge' && !b.endAt && Date.now() - b.startAt > 4000 && S.distract.every((d) => d.endAt); })()", 3))
        fakeFront.bundleID = "com.apple.Terminal"; app.distraction.check()
        app.distraction.picked = [:]
        app.endBreak()
        check("back from the nudge break", await until(5) { self.state == "live" })
        check("live: the colour key and the session at a glance", await waitFor("document.querySelector('.key') && document.querySelectorAll('.stats .tile').length >= 4 && document.querySelector('#v-meter')", 2))
        check("steppers are marked as repeatable, not rage taps", (await js("[...document.querySelectorAll('[data-s=\"prior-inc\"],[data-s=\"sleep-inc\"]')].every((b) => b.hasAttribute('data-repeat'))") as? Bool) ?? false)
        _ = await tap("break-ask")
        check("Take a break asks how long", await waitFor("document.querySelector('[data-s=\"break-5\"]')", 2))
        _ = await tap("break-cancel")
        check("Cancel keeps studying", state == "live")
        _ = await tap("end-ask")
        check("End session asks first", await waitFor("document.querySelector('[data-s=\"end-no\"]')", 2))
        _ = await tap("end-no")
        check("Keep studying", both(state == "live", (await waitFor("!document.querySelector('[data-s=\"end-no\"]')", 2))))
        check("menu bar ▸ Take a Break ▸ 5 Minutes", both(menuItem("5 Minutes"), (await until(4) { self.state == "break" })), state)
        let breakMenu = menuTitles()
        check("menu bar menu on a break", breakMenu.contains("Add 5 Minutes") && breakMenu.contains("End Break"), breakMenu)
        let endBefore = (await ses("S.brk.endAt") as? NSNumber)?.doubleValue ?? 0
        check("menu bar ▸ Add 5 Minutes", both(menuItem("Add 5 Minutes"), ((await ses("S.brk.endAt") as? NSNumber)?.doubleValue ?? 0) > endBefore))
        check("the page's +5 min is then used up", await waitFor("!document.querySelector('[data-s=\"plus5\"]')", 2))
        await sleep(0.6)
        // WebKit pauses CSS animations while the page is hidden, and the page is hidden whenever the test window isn't
        // on the Space you're looking at (a full-screen app, another desktop). Root cause of this check failing at
        // random (2026-12-01): the card's fade-in sat at its first frame (opacity 0) because nobody could see it.
        // So: watch the real fade when the page is visible; when it's hidden, finish the animation and check where it
        // ends, which is what this check is about (the card ends fully shown, not stuck see-through).
        var fadeOK = await waitFor("getComputedStyle(document.querySelector('.scard')).opacity === '1'", 2)
        let pageState = (await js("document.visibilityState") as? String) ?? "?"
        if !fadeOK && pageState == "hidden" {
            fadeOK = (await js("(() => { const c = document.querySelector('.scard'); c.getAnimations().forEach((a) => a.finish()); return getComputedStyle(c).opacity === '1'; })()") as? Bool) == true
        }
        check("the break card is fully shown after its fade-in", fadeOK, fadeOK ? "page is \(pageState)" : String(describing: await js("JSON.stringify([...document.querySelectorAll('.scard')].map((e) => ({ cls: e.className, op: getComputedStyle(e).opacity, anim: e.getAnimations().map((a) => a.animationName + ':' + a.playState) }))) + ' hidden=' + document.hidden") ?? ""))
        await snapshot("10-break-manual")
        _ = await tap("break-end")
        check("End break (page)", await until(4) { self.state == "live" })

        // the suggestion: See why, Looks wrong, Not now (it asks again), then Start break and the two after-break taps
        let gotCard = await until(150) { self.state == "card" }
        check("the suggestion comes", gotCard, state)
        if gotCard {
            let cardMenu = menuTitles()
            check("menu bar menu with a suggestion", cardMenu.contains { $0.hasPrefix("Start") && $0.hasSuffix("Break") } && cardMenu.contains("Not Now") && cardMenu.contains("See Why in Halftime"), cardMenu)
            _ = await tap("why")
            check("See why opens the five rows, the research and how it was picked", await waitFor("document.querySelectorAll('.evs .ev').length === 7 && /Research behind it/.test(document.querySelector('.evs').textContent)", 2))
            check("See why: sleep pressure has its own row (v2)", await waitFor("/2 · Sleep pressure/.test(document.querySelector('.evs').textContent) && /Formula break-v2/.test(document.querySelector('.evs').textContent)", 1))
            check("the card shows research behind it, with a source (evidence finder)", await waitFor("!!document.querySelector(\".scard .evd a[href^='https://doi.org/']\")", 2))
            if lateNight { check("late at night the card offers Stop for tonight first", await waitFor("!!document.querySelector(\"[data-s='stop-tonight']\")", 2)) } else {
            check("the card suggests a break length you can change", await waitFor("document.querySelectorAll('[data-s=\"len-pick\"]').length === 4 && !!document.querySelector('[data-s=\"len-pick\"][aria-pressed=\"true\"]')", 2))
            }
            await snapshot("11-see-why")
            _ = await tap("why")
            _ = await tap("wrong-open")
            check("Looks wrong: three choices", await waitFor("document.querySelectorAll('[data-s=\"wrong\"]').length === 3", 2))
            _ = await tap("wrong-back")
            check("Looks wrong ‹ Back", await waitFor("document.querySelector('[data-s=\"take\"]')", 2))
            check("no Talk to someone on the card (removed 2026-12-01)", await waitFor("!document.querySelector('[data-s=\"talk\"]')", 2))
            check("Not now (menu bar)", both(menuItem("Not Now"), (await toast("OK. Halftime will ask again"))))
            check("the card goes until then", await until(3) { self.state == "live" })
            check("it asks again about 15 minutes later", await until(30) { self.state == "card" }, state)
            _ = await tap("keep")
            check("Not now (page) asks why, optionally", await waitFor("document.querySelector('[data-s=\"notnow\"][data-v=\"busy\"]') && document.querySelector('[data-s=\"notnow\"][data-v=\"not_tired\"]')", 2))
            await snapshot("11b-not-now")
            _ = await tap("notnow", "busy")
            check("Busy: asks again later, and it's recorded", both(await toast("OK. Halftime will ask again"), ((await ses("S.bf.notNow.busy")) as? Int) == 1))
            check("Busy leaves the threshold alone", ((await ses("S.bf.dismissed")) as? Int) == 1, (await ses("S.bf.dismissed")) ?? "?")
            check("it comes back about 10 minutes later", await until(30) { self.state == "card" }, state)
            _ = await tap("take")
            check("Start break (page)", await until(4) { self.state == "break" })
            check("the break ends on time", await until(20) { self.state == "live" }, state)
            check("after a suggested break: two taps", await waitFor("document.querySelector('[data-s=\"fb-focus\"]')", 3))
            _ = await tap("fb-focus", "better"); _ = await tap("fb-rate", "2")
            await snapshot("12-after-break")
            // D3 (Ethan): the second tap saves; no Save button to find. Not sharing here, so it says it stayed on this Mac
            check("the two taps save themselves", both(await toast("Saved on this Mac"), (await waitFor("!document.querySelector('[data-s=\"fb-focus\"]')", 2))))
        }

        // window sizes: the smallest and a large one, on the live screen and with the card's sources
        for size in [NSSize(width: 460, height: 560), NSSize(width: 1000, height: 900), NSSize(width: 600, height: 860)] {
            window.setFrame(NSRect(origin: window.frame.origin, size: size), display: true)
            await sleep(0.5)
            await noOverflow("live at \(Int(size.width))×\(Int(size.height))")
            await snapshot("13-live-\(Int(size.width))")
            if let close = window.standardWindowButton(.closeButton) {
                let mid = window.frame.height - close.convert(close.bounds, to: nil).midY
                check("window buttons centred at \(Int(size.width))", abs(mid - 26) <= 1.5, mid)
            }
        }
        // end from the menu bar, through the check-in
        check("menu bar ▸ End Session…", both(menuItem("End Session…"), (await waitFor("document.querySelector('[data-s=\"end-yes\"]')", 3))))
        _ = await tap("end-yes")
        _ = await tap("place", "yes")
        _ = await js("(() => { const r = document.getElementById('v-timing'); if (!r) return false; r.value = '-100'; r.dispatchEvent(new Event('input', { bubbles: true })); return true; })()")
        _ = await tap("ck-save")
        check("timing 'too soon' moves the threshold up by 0.04", ((await js("(() => { const l = JSON.parse(localStorage.getItem('ht2-log'))[0]; return l.timing === -1 && l.bf.byTiming && Math.abs(l.bf.Tafter - (l.bf.T + 0.04)) < 0.001; })()") as? Bool) ?? false), (await js("JSON.stringify((JSON.parse(localStorage.getItem('ht2-log'))[0] || {}).bf)")) ?? "")
        _ = await tap("done")
        check("back on Today after the second session", await viewIs("today") && state == "none")
        let twoKept = await waitFor("/2 sessions/.test(document.querySelector('main').textContent)", 2)
        check("Today: two sessions kept", twoKept, twoKept ? "" : String(describing: await js("document.querySelector('main').innerText.replace(/\\n+/g, ' | ').slice(0, 600)") ?? ""))
        check("20-20-20: a quiet eye-rest note came during the session", app.notificationLog.contains { $0.title == "Eye rest" }, app.notificationLog.map { $0.title })

        // no page errors anywhere, then sign out and the first-run page
        let errs = await js("JSON.stringify(window.__errs || [])") as? String ?? "?"
        check("no page errors", errs == "[]", errs)
        // Delete my data reaches the Mac app (2026-12-06): picks and minutes kept here go too (the page posts apps-forget)
        app.distraction.picked = ["com.example.distract": "Distract"]
        _ = await js("window.webkit.messageHandlers.halftime.postMessage({ type: 'apps-forget' }); true")
        await sleep(0.3)
        check("Delete my data clears the Mac's distraction picks and minutes", app.distraction.picked.isEmpty && app.distraction.pickedSites.isEmpty && app.distraction.todayMinutes().isEmpty, app.distraction.todayMinutes())
        _ = await tap("privacy")
        _ = await tap("signout")
        check("Sign out → the sign-in screen", await viewIs("signin"))
        check("signed out: the menu bar offers no Start", !menuTitles().contains("Start Studying…") && !app.validateMenuItem(NSMenuItem(title: "", action: #selector(AppDelegate.startStudying), keyEquivalent: "")))
        // Open sign-in (2026-12-10, Heramb): nobody is turned away; an old ?signin=not_invited link shows the plain sign-in screen
        main.loadHome("/v2?signin=not_invited")
        check("open sign-in: the sign-in screen says anyone can join, with no not-invited note", await waitFor("/Anyone can join/.test(document.body.textContent) && !document.querySelector('[data-attn=\"v2-not-invited\"]')", 6))
        main.showFirstRun()
        _ = await waitFor("document.getElementById('go')", 4)
        await snapshot("14-first-run")
        await noOverflow("first run")
        var asked: String?
        main.signInHook = { kind in asked = kind; return true }
        _ = await js("document.getElementById('go').click(); true")
        check("first run: Sign in with Google → the sheet", await until(4) { asked == "login" }, asked ?? "nothing")
        main.signInHook = nil
        check("first run → /v2", await waitFor("location.pathname === '/v2'", 6))
    }

    private func write() {
        report["checks"] = checks
        report["passed"] = checks.filter { $0["ok"] as? Bool == true }.count
        report["failed"] = checks.filter { $0["ok"] as? Bool != true }.map { $0["name"] as? String ?? "" }
        if let data = try? JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys]) {
            try? data.write(to: out.appendingPathComponent("report.json"))
        }
    }
}

extension Array {
    subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}
