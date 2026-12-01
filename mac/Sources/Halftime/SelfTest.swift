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
        let img: NSImage? = await withCheckedContinuation { c in web.takeSnapshot(with: nil) { i, _ in c.resume(returning: i) } }
        guard let img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { return }
        try? png.write(to: out.appendingPathComponent("\(name).png"))
    }

    @MainActor private func click(_ text: String) async -> Bool {
        (await js("(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === \(jsString(text))); if (!b) return false; b.click(); return true; })()") as? Bool) == true
    }

    private var state: String { app.session.state }

    @MainActor private func runAll() async {
        let t0 = Date()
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
        _ = await js("localStorage.setItem('ht2-consent', JSON.stringify({ choice: 'decline', at: Date.now(), v: 3 })); localStorage.setItem('ht2-band', JSON.stringify('none')); localStorage.setItem('ht2-arms', JSON.stringify(Array(12).fill('halftime'))); localStorage.setItem('ht2-T', '0.25'); true")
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
        check("menu bar: no session, no clock", app.statusTitle.isEmpty, app.statusTitle)

        // a session, from the menu
        app.startStudying()
        check("File ▸ Start Studying opens the setup", await waitFor("window.V2.view() === 'setup'", 5))
        _ = await click("2 h")
        _ = await click("Start the timer")
        check("the session starts and the app hears it", await until(6) { self.state == "live" }, state)
        check("break-v1 runs the session", (await js("(JSON.parse(localStorage.getItem('ht2-session')) || {}).bf.v") as? String) == "break-v1")
        check("menu bar shows the study clock", app.statusTitle.range(of: "^\\d+:\\d\\d$", options: .regularExpression) != nil, app.statusTitle)
        check("the away watcher is on during a session", app.away.active)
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
        check("v1 wound the clock back", ((await js("JSON.parse(localStorage.getItem('ht2-session')).bfT0") as? NSNumber)?.doubleValue ?? -1) >= 0)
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
        check("the suggestion comes up with the window hidden", card, state)
        check("it arrives as a notification", app.notificationLog.contains { $0.title == "Consider a break?" }, app.notificationLog.map { $0.title })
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

        // sign-in routing: all three through the system sheet, links out to the browser
        let base = Config.base.absoluteString
        check("Sign in with Google goes to the sheet", MainWindowController.route(URL(string: base + "/api/me?op=start")!, mainFrame: true, link: false) == .signIn(kind: "login"))
        check("Connect WHOOP goes to the sheet", MainWindowController.route(URL(string: base + "/api/whoop?op=start")!, mainFrame: true, link: false) == .signIn(kind: "whoop"))
        check("Connect Fitbit goes to the sheet", MainWindowController.route(URL(string: base + "/api/fitbit?op=start")!, mainFrame: true, link: false) == .signIn(kind: "fitbit"))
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
