import AppKit
import UserNotifications
import UniformTypeIdentifiers

/// What /v2 last said about the session ("session" message, site/assets/v2.js Mac.report). The menu bar works out the
/// running clock from studyMin + at, so the page doesn't have to speak every second.
struct Session {
    var state = "none"          // none · live · card · break · away
    var id = ""                 // the session's id (laptop minutes, behind LaptopMinutes)
    var signedIn = false
    var at = Date()
    var speed: Double = 1
    var startAt = Date.distantPast
    var studyMin: Double = 0
    var plan = ""
    var breaks = 0
    var B: Double?
    var T: Double?
    var cueAt: Date?
    var cueId = ""
    var cueTitle = ""
    var cueBody = ""
    var cardTitle = ""
    var cardBody = ""
    var cardBreakMin = 0
    var cardKind = ""           // "keep" late at night: "Time to stop for tonight?" (no break to start)
    var breakEndAt: Date?
    var paused = false          // a pause (no set end), not a break (2026-12-05)
    var todayMin = 0

    init() {}
    init(_ b: [String: Any]) {
        func num(_ k: String) -> Double? { (b[k] as? NSNumber)?.doubleValue }
        func date(_ k: String) -> Date? { num(k).flatMap { $0 > 0 ? Date(timeIntervalSince1970: $0 / 1000) : nil } }
        state = b["state"] as? String ?? "none"
        id = String((b["id"] as? String ?? "").prefix(64))
        signedIn = b["signedIn"] as? Bool ?? false
        at = date("at") ?? Date()
        speed = max(1, num("speed") ?? 1)
        startAt = date("startAt") ?? .distantPast
        studyMin = num("studyMin") ?? 0
        plan = String((b["plan"] as? String ?? "").prefix(60))
        breaks = Int(num("breaks") ?? 0)
        B = num("B"); T = num("T")
        cueAt = date("cueAt")
        if let c = b["cue"] as? [String: Any] { cueId = c["id"] as? String ?? ""; cueTitle = c["title"] as? String ?? ""; cueBody = c["body"] as? String ?? "" }
        if let c = b["card"] as? [String: Any] { cardTitle = c["title"] as? String ?? ""; cardBody = String((c["body"] as? String ?? "").prefix(300)); cardBreakMin = Int((c["breakMin"] as? NSNumber)?.doubleValue ?? 0); cardKind = c["kind"] as? String ?? "" }
        breakEndAt = date("breakEndAt")
        paused = b["paused"] as? Bool ?? false
        todayMin = Int(num("todayMin") ?? 0)
    }

    var running: Bool { state != "none" }
    /// study minutes now, while the clock runs (it stops on a break and while away)
    func studyNow(_ now: Date = Date()) -> Double {
        state == "live" || state == "card" ? studyMin + now.timeIntervalSince(at) / 60 * speed : studyMin
    }
    func breakLeft(_ now: Date = Date()) -> Int {
        guard let e = breakEndAt else { return 0 }
        return max(0, Int((e.timeIntervalSince(now) / 60 * speed).rounded(.up)))
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate, NSMenuItemValidation, UNUserNotificationCenterDelegate {
    private(set) var main: MainWindowController!
    let updater = Updater()
    private(set) var status: NSStatusItem!
    let statusMenu = NSMenu()
    private(set) var session = Session()
    private(set) var away: AwayWatcher!
    private(set) var distraction: DistractionWatcher!
    /// The page's opt-in settings (Settings → Reminders & AI): "front" brings the window forward for a break, "eye" is
    /// the 20-20-20 reminder (the page asks for each one). Off until the person turns them on.
    private(set) var prefs: [String: Bool] = [:]
    let laptop = LaptopMeter() // off unless `defaults write study.halftime.mac LaptopMinutes -bool YES` (Laptop.swift)
    private var clockTimer: Timer?
    private var cueTimer: Timer?
    private var breakTimer: Timer?
    private var notifiedCue = ""
    private var askedNotifications = UserDefaults.standard.bool(forKey: "AskedNotifications")
    var selfTest: SelfTest?
    var liveCheck: LiveCheck?
    var scenario: Scenario?
    var tour: Tour?
    private var rehearsal: Bool { selfTest != nil || scenario != nil || tour != nil }
    /// The self-test records notifications here instead of showing them.
    var notificationLog: [(id: String, title: String, body: String)] = []

    func applicationDidFinishLaunching(_ notification: Notification) {
        let testing = CommandLine.arguments.contains("--selftest") || CommandLine.arguments.contains("--scenario") || CommandLine.arguments.contains("--tour")
        main = MainWindowController()
        main.onMessage = { [weak self] type, body in self?.message(type, body) }
        away = AwayWatcher(idle: testing ? FakeIdle() : SystemIdle())
        away.onStart = { [weak self] from, why in self?.main.run("awayStart", ["from": from.timeIntervalSince1970 * 1000, "why": why]) }
        away.onEnd = { [weak self] to in self?.main.run("awayEnd", ["to": to.timeIntervalSince1970 * 1000]) }
        // distraction apps (C7): the self-test uses its own fake front app and its own defaults, so a real setup is untouched
        distraction = DistractionWatcher(source: testing ? FakeFrontmost() : SystemFrontmost(), sites: testing ? FakeSites() : SystemSites(), defaults: testing ? (UserDefaults(suiteName: "HalftimeSelfTest") ?? .standard) : .standard)
        distraction.onStart = { [weak self] from, name in self?.main.run("distractStart", ["from": from.timeIntervalSince1970 * 1000, "app": name]) }
        distraction.onEnd = { [weak self] to in self?.main.run("distractEnd", ["to": to.timeIntervalSince1970 * 1000]) }
        laptop.report = { [weak self] cmd, arg in self?.main.run(cmd, arg) }
        if !testing { laptop.setUp() }
        NSApp.mainMenu = buildMainMenu()
        buildStatusItem()
        UNUserNotificationCenter.current().delegate = self
        if !testing { // a click that a second launch of Halftime received instead of us (SingleInstance.swift)
            DistributedNotificationCenter.default().addObserver(forName: SingleInstance.clickName, object: nil, queue: .main) { [weak self] n in
                guard let self, let a = n.userInfo?["action"] as? String, SingleInstance.actions.contains(a) else { return }
                self.notificationClicked(a, category: n.userInfo?["category"] as? String ?? "")
            }
        }
        registerCategories()
        if !testing { reportPermission(asked: false) } // /v2 says plainly when notifications are off (2026-12-01)

        if let i = CommandLine.arguments.firstIndex(of: "--selftest") {
            let out = CommandLine.arguments.indices.contains(i + 1) ? CommandLine.arguments[i + 1] : NSTemporaryDirectory()
            main.quiet = true
            main.window?.setFrameAutosaveName("HalftimeSelfTest")
            selfTest = SelfTest(app: self, outDir: URL(fileURLWithPath: out))
            selfTest?.start()
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--tour") {
            let out = CommandLine.arguments.indices.contains(i + 1) ? CommandLine.arguments[i + 1] : NSTemporaryDirectory()
            main.quiet = true
            main.window?.setFrameAutosaveName("HalftimeSelfTest")
            tour = Tour(app: self, outDir: URL(fileURLWithPath: out))
            tour?.start()
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--scenario") {
            let out = CommandLine.arguments.indices.contains(i + 1) ? CommandLine.arguments[i + 1] : NSTemporaryDirectory()
            main.quiet = true
            main.window?.setFrameAutosaveName("HalftimeSelfTest")
            scenario = Scenario(app: self, outDir: URL(fileURLWithPath: out))
            scenario?.start()
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--livecheck") {
            let out = CommandLine.arguments.indices.contains(i + 1) ? CommandLine.arguments[i + 1] : NSTemporaryDirectory()
            main.quiet = true
            liveCheck = LiveCheck(app: self, outDir: URL(fileURLWithPath: out))
            liveCheck?.start()
            return
        }
        main.show()
        startUpdateChecks()
    }

    // MARK: Updates without asking (Heramb, 2026-12-06): every copy looks for a new build by itself, and /v2 asks
    // "Update now / Later" (never during a session; then it asks when the session ends). Two small files, nothing sent.
    private var updateTimer: Timer?
    private var lastUpdateCheck = Date.distantPast
    private(set) var updateReady: String? // a newer build is waiting: the menu bar offers it too

    private func startUpdateChecks() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.autoCheck() } // the page is loaded by then
        let t = Timer(timeInterval: 2 * 3600, repeats: true) { [weak self] _ in self?.autoCheck() }
        t.tolerance = 600
        RunLoop.main.add(t, forMode: .common)
        updateTimer = t
    }

    /// Ask the site; if a newer build is out, tell /v2 (`auto`, so it can open the prompt) and remember it for the menu.
    func autoCheck() {
        if rehearsal { return }
        lastUpdateCheck = Date()
        updater.check { [weak self] r in
            guard let self else { return }
            if r["state"] as? String == "available" {
                self.updateReady = r["latest"] as? String
                var a = r; a["auto"] = true
                self.main.run("update", a)
            } else if r["state"] as? String == "current" { self.updateReady = nil }
        }
    }

    @objc func updateFromMenu() { main.show(); main.run("updatePrompt") }
    /// Halftime ▸ Check for Updates…: the page's Halftime menu opens and asks /mac/version.json (Updater.swift).
    @objc func checkForUpdates() { main.show(); main.run("checkUpdates") }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { main.show() }
        return true
    }

    // MARK: From /v2

    private func message(_ type: String, _ body: [String: Any]) {
        selfTest?.message(type, body)
        switch type {
        case "session":
            let before = session
            session = Session(body)
            sessionChanged(from: before)
        case "appearance":
            // the button in /v2's title strip: light or dark, kept on this Mac (View ▸ Appearance also has Match Mac)
            if let to = body["to"] as? String, let look = Config.Look(rawValue: to), look != .system { main.setLook(look) }
        case "prefs":
            prefs = ["front": body["front"] as? Bool ?? false, "eye": body["eye"] as? Bool ?? false, "nudge": body["nudge"] as? Bool ?? false]
        case "eye":
            // 20-20-20 (C8): a quiet note, never a break; only when the person turned it on and isn't away
            if prefs["eye"] == true && session.state == "live" && away.awaySince == nil {
                notify(id: "eye-\(Int(Date().timeIntervalSince1970))", title: body["title"] as? String ?? "Eye rest", body: body["body"] as? String ?? "", category: "", kind: "eye", sound: false)
            }
        case "nudge":
            // a few minutes in a distraction app or site (opt-in): back to it, or make it the break. Quiet, no sound.
            if prefs["nudge"] == true && session.state == "live" && away.awaySince == nil {
                notify(id: "nudge-\(Int(Date().timeIntervalSince1970))", title: body["title"] as? String ?? "In a distraction", body: body["body"] as? String ?? "", category: "nudge", kind: "nudge", sound: false)
            }
        case "planned-end":
            // the planned end arrived (D1): one quiet notice, only when the window isn't in view and the person isn't away
            if session.state == "live" && away.awaySince == nil && !main.isSeen {
                notify(id: "end-\(session.id)-\(Int(Date().timeIntervalSince1970))", title: body["title"] as? String ?? "Planned end", body: body["body"] as? String ?? "", category: "", kind: "end", sound: false)
            }
        case "notif-ask":
            // the page asks before the first session (notifications are required, 2026-12-05): ask, or say how it stands
            if rehearsal { break }
            UNUserNotificationCenter.current().getNotificationSettings { [weak self] st in
                if st.authorizationStatus == .notDetermined {
                    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in self?.reportPermission(asked: true) }
                } else { self?.reportPermission(asked: false) }
            }
        case "notif-status":
            reportPermission(asked: false)
        case "apps-list":
            sendApps()
        case "apps-pick":
            if let id = body["id"] as? String, !id.isEmpty {
                var p = distraction.picked
                if p[id] != nil { p[id] = nil } else { p[id] = distraction.checklist().first { $0.id == id }?.name ?? id }
                distraction.picked = p
            }
            sendApps()
        case "apps-add":
            addApp()
        case "sites-pick": // a website in the list, ticked or unticked
            if let id = body["id"] as? String, !id.isEmpty {
                var p = distraction.pickedSites
                if p[id] != nil { p[id] = nil } else if let a = distraction.siteList().first(where: { $0.id == id }) { p[id] = a.name }
                let first = distraction.pickedSites.isEmpty && !p.isEmpty
                distraction.pickedSites = p
                if first { askSiteAccess() } // the first site: macOS asks for each open browser now, not mid-session
            }
            sendApps()
        case "sites-add": // a site the person typed: kept only as a bare host name
            if let raw = body["site"] as? String, let h = Browsers.validSite(raw) {
                var p = distraction.pickedSites
                let first = p.isEmpty
                p[h] = h
                distraction.pickedSites = p
                if first { askSiteAccess() }
                sendApps()
            } else { main.run("apps", ["error": "That doesn't look like a website. Try something like youtube.com."]) }
        case "apps-reclass": // "That was for studying" on the summary: the Mac's per-app minutes follow
            if let name = body["app"] as? String, let min = body["min"] as? Double, min > 0, min < 1000 {
                distraction.reclass(name: name, minutes: min, at: (body["at"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) } ?? Date())
            }
        case "apps-week": // Week: the last seven days per app or site, names on this Mac only
            let w = distraction.week()
            main.run("appsWeek", ["total": Int(w.reduce(0) { $0 + $1.min }.rounded()), "items": w.prefix(8).map { ["name": $0.name, "min": Int($0.min.rounded())] }])
        case "apps-forget": // Delete my data: the picks and the minutes kept on this Mac go too
            distraction.forget()
            sendApps()
        case "sites-allow": // Settings → Browser access
            askSiteAccess(openSettings: true)
        case "notification-settings":
            let id = Bundle.main.bundleIdentifier ?? "study.halftime.mac"
            if let url = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=\(id)") { NSWorkspace.shared.open(url) }
        case "update-check": // Settings → Halftime for Mac (Updater.swift)
            updater.check { [weak self] r in
                if r["state"] as? String == "available" { self?.updateReady = r["latest"] as? String } else if r["state"] as? String == "current" { self?.updateReady = nil }
                self?.main.run("update", r)
            }
        case "update-install":
            if ["live", "away", "card", "break", "stale"].contains(session.state) { main.run("update", ["state": "error", "note": "Finish your session first, then update."]); break }
            updater.install { [weak self] r in self?.main.run("update", r) }
        case "laptop": // /v2 discarded the session: its laptop minutes are forgotten
            if body["op"] as? String == "discard", body["id"] as? String == laptop.sessionId { laptop.finish(false) }
            else if body["op"] as? String == "status" { laptop.status() }
        default:
            break
        }
    }

    private func sessionChanged(from before: Session) {
        let s = session
        rememberCueBody(before)
        rememberCueBody(s)
        // away detection: only while studying (not on a break, not after the session)
        away.speed = s.speed
        away.active = s.state == "live" || s.state == "card" || s.state == "away"
        distraction.speed = s.speed
        distraction.active = s.state == "live" || s.state == "card" // not on a break, and not while away
        if !s.running || s.state == "break" { if away.awaySince != nil { away.reset() } }
        if before.state == "break" && (s.state == "live" || s.state == "card") { away.breakRanOut(end: before.breakEndAt) } // L4: still away when it ended? (from the break's end)
        // laptop minutes (off unless turned on): counted from the session's start to its end, never outside one
        if s.running && !s.id.isEmpty && s.state != "stale" { laptop.start(id: s.id, speed: s.speed); laptop.setState(s.state) }
        else if before.running && !s.running { laptop.finish(true) }
        // notifications: asked once, when the first session starts (the moment it's obviously useful)
        if s.running && !before.running && !askedNotifications && !rehearsal {
            askedNotifications = true
            UserDefaults.standard.set(true, forKey: "AskedNotifications")
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { [weak self] _, _ in self?.reportPermission(asked: true) }
        }
        // the card came up while you weren't looking at Halftime: tell you, once per suggestion
        if s.state == "card" && before.state != "card" {
            let id = before.cueId.isEmpty ? "card-\(Int(Date().timeIntervalSince1970))" : before.cueId
            if notifiedCue != id && !main.isSeen && away.awaySince == nil && prefs["front"] == true && !rehearsal {
                // "Bring Halftime to the front for a break" (C8, opt-in): the window comes forward without taking the
                // keyboard from what you're typing, instead of the banner
                notifiedCue = id
                main.showQuietly()
                main.run("notified", ["kind": "cue", "sent": false, "why": "front"])
            } else if notifiedCue != id && !main.isSeen && away.awaySince == nil {
                notifiedCue = id
                // the card's own words, worked out when it came up: a re-ask or a card after your own break never
                // repeats old minutes (Anika's week, 2026-12-01). The words sent ahead are the fallback.
                let body = !s.cardBody.isEmpty ? s.cardBody : !before.cueBody.isEmpty ? before.cueBody : "Open Halftime to see why."
                notify(id: id, title: s.cardTitle.isEmpty ? "Consider a break?" : s.cardTitle, body: body, category: s.cardKind == "keep" ? "" : "cue", kind: "cue")
            } else if notifiedCue != id && !rehearsal {
                // no banner for this one: say why, so the team can tell "not sent" from "not seen" (2026-12-01)
                notifiedCue = id
                main.run("notified", ["kind": "cue", "sent": false, "why": main.isSeen ? "window_open" : "away"])
            }
        }
        // a break that ran out while you weren't looking
        if before.state == "break", s.state != "break", let end = before.breakEndAt, abs(Date().timeIntervalSince(end)) < 30, !main.isSeen {
            notify(id: "break-over-\(Int(end.timeIntervalSince1970))", title: "Break's over", body: "Back to \(s.plan.isEmpty ? "your session" : s.plan) when you're ready. The study clock starts again when you do.", category: "")
        }
        // /v2's own timers slow down in a hidden window: the app wakes it when the suggestion or the break end is due
        schedule(&cueTimer, at: s.state == "live" ? s.cueAt : nil)
        schedule(&breakTimer, at: s.state == "break" ? s.breakEndAt : nil)
        updateStatus()
        startClock()
    }

    private func schedule(_ timer: inout Timer?, at: Date?) {
        if let t = timer, let at, abs(t.fireDate.timeIntervalSince(at)) < 1 { return }
        timer?.invalidate(); timer = nil
        guard let at else { return }
        let t = Timer(fire: max(at, Date().addingTimeInterval(0.2)), interval: 0, repeats: false) { [weak self] _ in self?.main.run("tick") }
        t.tolerance = 2
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    // MARK: Distraction apps (C7): the checklist goes to /v2 (names stay on this Mac; the page never sends them on)

    private func sendApps() {
        let picked = distraction.picked, sitesPicked = distraction.pickedSites, mins = distraction.todayMinutes()
        let list: [[String: Any]] = distraction.checklist().map { ["id": $0.id, "name": $0.name, "picked": picked[$0.id] != nil, "todayMin": Int((mins[$0.id] ?? 0).rounded())] }
        let sites: [[String: Any]] = distraction.siteList().map { ["id": $0.id, "name": $0.name, "picked": sitesPicked[$0.id] != nil, "todayMin": Int((mins["site:" + $0.id] ?? 0).rounded())] }
        let browsers: [[String: Any]] = Browsers.installed().map { ["name": Browsers.name($0), "access": distraction.sites.access(of: $0, prompt: false)] }
        main.run("apps", ["apps": list, "sites": sites, "browsers": browsers])
    }

    /// Ask macOS for permission to read the front tab, for each supported browser that's open (macOS can only ask a
    /// running app; a closed one is asked the first time it's in front with a site picked). Off the main thread: the
    /// call waits while the person answers. A browser already refused is only changeable in System Settings.
    private func askSiteAccess(openSettings: Bool = false) {
        if rehearsal { return }
        let open = Set(NSWorkspace.shared.runningApplications.compactMap(\.bundleIdentifier))
        let ids = Browsers.installed().filter { open.contains($0) }
        let sites = distraction.sites
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let states = ids.map { sites.access(of: $0, prompt: true) }
            DispatchQueue.main.async {
                if openSettings, states.contains("denied") || ids.isEmpty,
                   let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation") { NSWorkspace.shared.open(url) }
                self?.sendApps()
            }
        }
    }

    private func addApp() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.application]
        panel.directoryURL = URL(fileURLWithPath: "/Applications")
        panel.allowsMultipleSelection = false
        panel.prompt = "Add"
        panel.message = "Pick an app that pulls you away. Halftime only checks whether it's in front during a session."
        guard let window = main.window else { return }
        panel.beginSheetModal(for: window) { [weak self] r in
            guard let self, r == .OK, let url = panel.url, let id = Bundle(url: url)?.bundleIdentifier else { return }
            var p = self.distraction.picked
            p[id] = FileManager.default.displayName(atPath: url.path).replacingOccurrences(of: ".app", with: "")
            self.distraction.picked = p
            self.sendApps()
        }
    }

    // MARK: Notifications (UserNotifications), with Start break / Not now on the suggestion

    private func registerCategories() {
        let take = UNNotificationAction(identifier: "take", title: "Start break", options: [])
        let keep = UNNotificationAction(identifier: "keep", title: "Not now", options: [])
        let brk = UNNotificationAction(identifier: "nudge-break", title: "Make it my break", options: [])
        let back = UNNotificationAction(identifier: "nudge-back", title: "Back to studying", options: [])
        UNUserNotificationCenter.current().setNotificationCategories([UNNotificationCategory(identifier: "cue", actions: [take, keep], intentIdentifiers: [], options: []),
                                                                     UNNotificationCategory(identifier: "nudge", actions: [brk, back], intentIdentifiers: [], options: [])])
    }

    func notify(id: String, title: String, body: String, category: String, kind kindIn: String? = nil, sound: Bool = true) {
        if rehearsal { notificationLog.append((id, title, body)); return }
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = body
        if sound { c.sound = .default }
        c.categoryIdentifier = category
        let center = UNUserNotificationCenter.current(), kind = kindIn ?? (category == "cue" ? "cue" : "break_over")
        center.add(UNNotificationRequest(identifier: id, content: c, trigger: nil)) { error in
            // tell /v2 it went out, with the Mac's notification setting (a banner can't show when it's off)
            center.getNotificationSettings { st in
                let perm = Self.permWord(st.authorizationStatus)
                DispatchQueue.main.async { self.main.run("notified", ["kind": kind, "sent": error == nil, "why": error == nil ? "" : "error", "perm": perm]) }
            }
        }
    }

    static func permWord(_ s: UNAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "on"
        case .provisional: return "quiet"
        case .denied: return "off"
        case .notDetermined: return "not_asked"
        default: return "other"
        }
    }

    /// The Mac's notification setting for Halftime, to /v2: at launch, when the app comes to the front (back from
    /// System Settings), and right after the one-time question (`asked`, so /v2 can record the answer).
    func reportPermission(asked: Bool) {
        if rehearsal { return }
        UNUserNotificationCenter.current().getNotificationSettings { [weak self] st in
            let perm = Self.permWord(st.authorizationStatus)
            DispatchQueue.main.async { self?.main.run("notifPerm", ["perm": perm, "asked": asked]) }
        }
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        guard main != nil else { return }
        reportPermission(asked: false)
        if updateTimer != nil, Date().timeIntervalSince(lastUpdateCheck) > 30 * 60 { autoCheck() } // back to Halftime: look again, at most every 30 min
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        notificationClicked(response.actionIdentifier == UNNotificationDefaultActionIdentifier ? "open" : response.actionIdentifier,
                            category: response.notification.request.content.categoryIdentifier)
        done()
    }

    /// A notification click: our own, or one a second launch of Halftime passed on (SingleInstance.swift).
    func notificationClicked(_ a: String, category cat: String) {
        main.run("notifyClick", ["action": ["take", "keep", "nudge-break", "nudge-back", "open"].contains(a) ? a : "other",
                                 "kind": cat == "cue" || cat == "nudge" ? cat : "break_over"])
        handleNotificationAction(a)
    }

    func handleNotificationAction(_ action: String) {
        switch action {
        case "take": main.run("take")
        case "keep": main.run("keep")
        case "nudge-break": main.run("nudgeBreak")
        case "nudge-back": main.run("nudgeBack")
        default: main.show(); main.run("go")
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .sound])
    }

    // MARK: Menus

    private func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.keyEquivalentModifierMask = mods
        i.target = (action.map { self.responds(to: $0) } ?? false) ? self : nil
        return i
    }

    private func buildMainMenu() -> NSMenu {
        let bar = NSMenu()
        let appMenu = NSMenu(title: "Halftime")
        appMenu.addItem(item("About Halftime", #selector(about)))
        appMenu.addItem(item("Check for Updates…", #selector(checkForUpdates))) // like other Mac apps (2026-12-07)
        appMenu.addItem(.separator())
        appMenu.addItem(item("Settings…", #selector(openSettings), ","))
        appMenu.addItem(.separator())
        let services = NSMenuItem(title: "Services", action: nil, keyEquivalent: "")
        services.submenu = NSMenu(title: "Services")
        NSApp.servicesMenu = services.submenu
        appMenu.addItem(services)
        appMenu.addItem(.separator())
        appMenu.addItem(NSMenuItem(title: "Hide Halftime", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"))
        let hideOthers = NSMenuItem(title: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(hideOthers)
        appMenu.addItem(NSMenuItem(title: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: ""))
        appMenu.addItem(.separator())
        appMenu.addItem(NSMenuItem(title: "Quit Halftime", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        add(appMenu, to: bar)

        let file = NSMenu(title: "File")
        file.addItem(item("Start Studying…", #selector(startStudying), "n"))
        file.addItem(item("Take a 5-Minute Break", #selector(break5), "b"))
        file.addItem(item("Take a 15-Minute Break", #selector(break15), "b", [.command, .shift]))
        file.addItem(item("End Session…", #selector(endSession), "e"))
        file.addItem(.separator())
        file.addItem(NSMenuItem(title: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w"))
        add(file, to: bar)

        let edit = NSMenu(title: "Edit")
        edit.addItem(NSMenuItem(title: "Undo", action: Selector(("undo:")), keyEquivalent: "z"))
        let redo = NSMenuItem(title: "Redo", action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(redo)
        edit.addItem(.separator())
        edit.addItem(NSMenuItem(title: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x"))
        edit.addItem(NSMenuItem(title: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"))
        edit.addItem(NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v"))
        edit.addItem(NSMenuItem(title: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"))
        add(edit, to: bar)

        let view = NSMenu(title: "View")
        view.addItem(item("Today", #selector(goToday), "1"))
        view.addItem(item("Week", #selector(goWeek), "2"))
        view.addItem(.separator())
        view.addItem(item("Actual Size", #selector(zoomReset), "0"))
        view.addItem(item("Zoom In", #selector(zoomIn), "+"))
        let zoomInAlt = item("Zoom In", #selector(zoomIn), "=")
        zoomInAlt.isHidden = true
        zoomInAlt.allowsKeyEquivalentWhenHidden = true
        view.addItem(zoomInAlt)
        view.addItem(item("Zoom Out", #selector(zoomOut), "-"))
        view.addItem(.separator())
        view.addItem(item("Reload", #selector(reload), "r"))
        view.addItem(.separator())
        let looks = NSMenu(title: "Appearance")
        for look in Config.Look.allCases {
            let i = item(look.title, #selector(pickLook(_:)))
            i.representedObject = look.rawValue
            looks.addItem(i)
            if look == .system { looks.addItem(.separator()) }
        }
        let appearance = NSMenuItem(title: "Appearance", action: nil, keyEquivalent: "")
        appearance.submenu = looks
        view.addItem(appearance)
        view.addItem(.separator())
        let fs = NSMenuItem(title: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        view.addItem(fs)
        add(view, to: bar)

        let window = NSMenu(title: "Window")
        window.addItem(NSMenuItem(title: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"))
        window.addItem(NSMenuItem(title: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: ""))
        window.addItem(.separator())
        window.addItem(item("Halftime", #selector(openWindow), "0", [.command, .option]))
        window.addItem(.separator())
        window.addItem(NSMenuItem(title: "Bring All to Front", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: ""))
        add(window, to: bar)
        NSApp.windowsMenu = window

        let help = NSMenu(title: "Help")
        help.addItem(item("What Halftime Reads", #selector(whatItReads)))
        add(help, to: bar)
        NSApp.helpMenu = help
        return bar
    }

    private func add(_ menu: NSMenu, to bar: NSMenu) {
        let holder = NSMenuItem(title: menu.title, action: nil, keyEquivalent: "")
        holder.submenu = menu
        bar.addItem(holder)
    }

    // Each command brings the window forward when it needs it, so it works from the menu bar and the Dock too.
    @objc func startStudying() { main.show(); main.run("start") }
    @objc func break5() { main.run("break", 5) }
    @objc func break15() { main.run("break", 15) }
    @objc func endSession() { main.show(); main.run("end") }
    @objc func takeSuggested() { main.run("take") }
    @objc func notNow() { main.run("keep") }
    @objc func seeWhy() { main.show(); main.run("why") }
    @objc func plus5() { main.run("plus5") }
    @objc func endBreak() { main.run("breakEnd") }
    @objc func goToday() { main.show(); main.run("go", "today") }
    @objc func goWeek() { main.show(); main.run("go", "week") }
    @objc func openSettings() { main.show(); main.run("settings") }
    @objc func whatItReads() { main.show(); main.run("reads") }
    @objc func openWindow() { main.show() }
    @objc func reload() { main.webView.reload() }
    @objc func zoomIn() { main.zoom(by: 0.1) }
    @objc func zoomOut() { main.zoom(by: -0.1) }
    @objc func zoomReset() { main.zoom(by: nil) }

    @objc func about() {
        NSApp.activate(ignoringOtherApps: true)
        NSApp.orderFrontStandardAboutPanel(options: [
            .applicationName: "Halftime",
            .credits: NSAttributedString(string: "A class project (BINF 4070). Halftime suggests study breaks, with its reasons. A wellness tool, not medical advice.\nOn this Mac it reads only how long since your last keyboard or trackpad input, and when the screen locks.",
                                         attributes: [.font: NSFont.systemFont(ofSize: 11), .foregroundColor: NSColor.secondaryLabelColor]),
        ])
    }

    @objc func pickLook(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String, let look = Config.Look(rawValue: raw) else { return }
        main.setLook(look)
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        let s = session
        switch menuItem.action {
        case #selector(pickLook(_:)):
            menuItem.state = (menuItem.representedObject as? String) == Config.look.rawValue ? .on : .off
            return true
        case #selector(startStudying): return !s.running && s.signedIn
        case #selector(break5), #selector(break15): return s.state == "live" || s.state == "card"
        case #selector(endSession): return s.running
        default: return true
        }
    }

    // MARK: The menu bar: the mark and the study clock (mockup 2)

    private func buildStatusItem() {
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        status.button?.imagePosition = .imageLeading
        status.button?.font = NSFont.monospacedDigitSystemFont(ofSize: NSFont.systemFontSize, weight: .regular)
        status.button?.setAccessibilityLabel("Halftime")
        statusMenu.delegate = self
        status.menu = statusMenu
        updateStatus()
    }

    /// The pill with its dot: a template image the system tints, or the full-colour logo while a suggestion waits. The
    /// logo gets a light rim so the black pill holds on a dark menu bar (on a light bar the rim melts in; 2026-12-08).
    static func mark(alert: Bool) -> NSImage {
        let img = NSImage(size: NSSize(width: 22, height: 12), flipped: false) { r in
            let pill = NSBezierPath(roundedRect: r.insetBy(dx: alert ? 0.7 : 1, dy: alert ? 0.7 : 1), xRadius: alert ? 5.3 : 5, yRadius: alert ? 5.3 : 5)
            if alert {
                Config.ink.setFill(); pill.fill()
                pill.lineWidth = 1.4; Config.rim.setStroke(); pill.stroke()
                Config.mint.setFill(); NSBezierPath(ovalIn: NSRect(x: 3, y: 3, width: 6, height: 6)).fill()
            } else {
                pill.lineWidth = 1.4; NSColor.black.setStroke(); pill.stroke()
                NSColor.black.setFill(); NSBezierPath(ovalIn: NSRect(x: 3.6, y: 3.6, width: 4.8, height: 4.8)).fill()
            }
            return true
        }
        img.isTemplate = !alert
        return img
    }

    static func clock(_ min: Double) -> String {
        let m = max(0, Int(min.rounded(.down)))
        return "\(m / 60):\(String(format: "%02d", m % 60))"
    }

    /// The text beside the mark: the study clock, "Break?" while a suggestion waits, the minutes left on a break.
    var statusTitle: String {
        switch session.state {
        case "live", "away": return Self.clock(session.studyNow())
        case "card": return "Break?"
        case "break": return session.paused ? "Paused" : "Break \(session.breakLeft()) min"
        case "stale": return "Still studying?"
        default: return ""
        }
    }

    func updateStatus() {
        guard let b = status?.button else { return }
        b.image = Self.mark(alert: session.state == "card")
        b.title = statusTitle.isEmpty ? "" : " " + statusTitle
        b.setAccessibilityValue(statusTitle)
    }

    /// One update a minute while a session runs, on the minute (with slack so macOS can batch the wake-up). Nothing
    /// runs when there's no session.
    /// While a session runs, a signal to /v2 each minute, so /admin counts someone studying in another app as active
    /// (the page's own heartbeat stops while its window is hidden). 2026-12-05.
    private var aliveTimer: Timer?
    private func startAlive() {
        guard session.running else { aliveTimer?.invalidate(); aliveTimer = nil; return }
        guard aliveTimer == nil else { return }
        let t = Timer(timeInterval: 60, repeats: true) { [weak self] _ in self?.main.run("hb") }
        t.tolerance = 10
        RunLoop.main.add(t, forMode: .common)
        aliveTimer = t
    }

    private func startClock() {
        startAlive()
        clockTimer?.invalidate(); clockTimer = nil
        guard session.running else { return }
        let every = 60 / session.speed
        let t = Timer(fire: Date().addingTimeInterval(min(every, max(0.5, every - Date().timeIntervalSince1970.truncatingRemainder(dividingBy: every)))), interval: every, repeats: true) { [weak self] _ in self?.updateStatus() }
        t.tolerance = min(5, every / 4)
        RunLoop.main.add(t, forMode: .common)
        clockTimer = t
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let s = session
        func info(_ t: String, big: Bool = false, dim: Bool = false) {
            let i = NSMenuItem(title: t, action: nil, keyEquivalent: "")
            i.isEnabled = false
            i.attributedTitle = NSAttributedString(string: t, attributes: [
                .font: big ? NSFont.monospacedDigitSystemFont(ofSize: 15, weight: .semibold) : NSFont.menuFont(ofSize: dim ? 12 : 0),
                .foregroundColor: dim ? NSColor.secondaryLabelColor : NSColor.labelColor])
            menu.addItem(i)
        }
        func act(_ t: String, _ sel: Selector, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) {
            let i = NSMenuItem(title: t, action: sel, keyEquivalent: key)
            i.keyEquivalentModifierMask = mods
            i.target = self
            menu.addItem(i)
        }
        let score = s.B.flatMap { b in s.T.flatMap { $0 > 0 ? "Break meter \(min(100, Int((b / $0 * 100).rounded())))%" : nil } } // N18: as the page says it
        switch s.state {
        case "card":
            menu.addItem(header("Halftime suggests"))
            info(s.cardTitle.isEmpty ? "Consider a break?" : s.cardTitle, big: true)
            if !notifiedBody.isEmpty { info(notifiedBody, dim: true) }
            menu.addItem(.separator())
            if s.cardKind == "keep" { act("Open Halftime", #selector(seeWhy)) } else {
                act(s.cardBreakMin > 0 ? "Start \(s.cardBreakMin)-Minute Break" : "Start Break", #selector(takeSuggested))
                act("Not Now", #selector(notNow))
                act("See Why in Halftime", #selector(seeWhy))
            }
            menu.addItem(.separator())
            act("End Session…", #selector(endSession), "e")
        case "break" where s.paused:
            menu.addItem(header("Paused"))
            info("Study clock stopped at \(Self.clock(s.studyMin))", big: true)
            menu.addItem(.separator())
            act("Resume", #selector(endBreak))
            menu.addItem(.separator())
            act("End Session…", #selector(endSession), "e")
        case "break":
            menu.addItem(header("On a break" + (s.breakEndAt.map { " · back by " + Self.time($0) } ?? "")))
            info("\(s.breakLeft()) min left", big: true)
            info("Study clock paused at \(Self.clock(s.studyMin))", dim: true)
            menu.addItem(.separator())
            act("Add 5 Minutes", #selector(plus5))
            act("End Break", #selector(endBreak))
            menu.addItem(.separator())
            act("End Session…", #selector(endSession), "e")
        case "stale":
            menu.addItem(header("A session was left running"))
            info("Open Halftime to say when you stopped", dim: true)
        case "live", "away":
            menu.addItem(header("Studying" + (s.plan.isEmpty ? "" : " · \(s.plan)")))
            info("\(Self.clock(s.studyNow())) · \(s.breaks == 0 ? "no break yet" : s.breaks == 1 ? "1 break" : "\(s.breaks) breaks")", big: true)
            if let score { info(score, dim: true) }
            if let at = s.cueAt { info("A break suggestion at about \(Self.time(at))", dim: true) }
            // laptop minutes on (team test): the apps by name, here only. Only you see this (never sent, never saved)
            if let a = laptop.appLine() { menu.addItem(.separator()); info("This session on this Mac: \(a.text)", dim: true); info("Only you see this.", dim: true) }
            menu.addItem(.separator())
            let take = NSMenuItem(title: "Take a Break", action: nil, keyEquivalent: "")
            let sub = NSMenu(title: "Take a Break")
            let b5 = NSMenuItem(title: "5 Minutes", action: #selector(break5), keyEquivalent: "b"); b5.target = self; sub.addItem(b5)
            let b15 = NSMenuItem(title: "15 Minutes", action: #selector(break15), keyEquivalent: "b"); b15.keyEquivalentModifierMask = [.command, .shift]; b15.target = self; sub.addItem(b15)
            take.submenu = sub
            menu.addItem(take)
            act("End Session…", #selector(endSession), "e")
            menu.addItem(.separator())
            info("Away from the Mac for 5 min counts as a break", dim: true)
        default:
            if s.todayMin > 0 { menu.addItem(header("Today")); info("\(s.todayMin) min studied", dim: true); menu.addItem(.separator()) }
            if let a = laptop.appLine(), !a.now { info("Last session on this Mac: \(a.text)", dim: true); info("Only you see this.", dim: true); menu.addItem(.separator()) }
            if s.signedIn { act("Start Studying…", #selector(startStudying), "n") }
        }
        if let last = menu.items.last, !last.isSeparatorItem { menu.addItem(.separator()) } // N18: no separator at the top
        if let b = updateReady, !["live", "away", "card", "break", "stale"].contains(s.state) { act("Update Halftime (build \(b))…", #selector(updateFromMenu)) }
        act("Open Halftime", #selector(openWindow), "0", [.command, .option])
        act("What Halftime Reads…", #selector(whatItReads))
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Halftime", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    }

    /// The suggestion's reason in one line, from the last "session" message that carried it
    private var notifiedBody: String { lastCueBody }
    private var lastCueBody = ""
    func menuWillOpen(_ menu: NSMenu) {}

    private func header(_ s: String) -> NSMenuItem {
        if #available(macOS 14.0, *) { return NSMenuItem.sectionHeader(title: s) }
        let i = NSMenuItem(title: s, action: nil, keyEquivalent: "")
        i.isEnabled = false
        return i
    }

    static func time(_ d: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "h:mm a"
        f.amSymbol = "am"; f.pmSymbol = "pm"
        return f.string(from: d)
    }

    /// Keeps the suggestion's words for the menu once the card is up (the card's message no longer carries them).
    func rememberCueBody(_ s: Session) { if !s.cueBody.isEmpty { lastCueBody = s.cueBody } }
}
