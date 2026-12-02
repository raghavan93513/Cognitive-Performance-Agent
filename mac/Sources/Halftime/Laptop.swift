import AppKit
import Foundation

// Laptop minutes (team test, 2026-12-01; Heramb: "let's build it, test internally first").
// OFF unless turned on: `defaults write study.halftime.mac LaptopMinutes -bool YES`. Until the team's decision (ADR) and
// consent v5, /v2 stores what this measures as test data only.
//
// During a study session only, it notes which kind of app is in front: social, video, chat, other, or a browser it
// can't look inside. Bundle ids are mapped to a kind HERE, on the Mac; no app name, site, title or address ever leaves
// this file. When Chrome is in front and the Halftime for Chrome extension is set up, the extension's own split of
// Chrome tabs (social / video / chat / other) is used instead (chrome/PROTOCOL.md: the app listens on a Unix socket and
// the extension's relay connects). Away (locked, or 5+ minutes without input) is the same rule as the rest of the app.
// Once a minute it tells /v2 how much of the last 10 study minutes went to social, video and chat apps and sites.

enum AppKind: String, CaseIterable { case social, video, chat, other, browser }

enum AppCategories {
    // Exact bundle ids. Anything not listed is "other": never guessed from a name.
    static let social: Set<String> = ["com.atebits.Tweetie2", "com.twitter.twitter-mac", "com.burbn.instagram", "com.facebook.Facebook",
                                      "com.reddit.Reddit", "com.linkedin.LinkedIn", "com.pinterest.Pinterest", "com.zhiliaoapp.musically",
                                      "com.toyopagroup.picaboo", "com.bluesky.bluesky", "com.tumblr.tumblr"]
    static let video: Set<String> = ["com.netflix.Netflix", "com.apple.TV", "com.google.ios.youtube", "com.amazon.aiv.AIVApp",
                                     "com.disney.disneyplus", "com.hulu.plus", "tv.twitch.TwitchApp", "com.wbd.hbomax", "com.apple.QuickTimePlayerX",
                                     "org.videolan.vlc", "com.plexapp.plexmediaplayer", "com.crunchyroll.crunchyroll"]
    static let chat: Set<String> = ["com.hnc.Discord", "net.whatsapp.WhatsApp", "desktop.WhatsApp", "com.apple.MobileSMS", "com.facebook.archon",
                                    "com.tinyspeck.slackmacgap", "ru.keepcoder.Telegram", "org.telegram.desktop", "com.microsoft.teams2",
                                    "com.microsoft.teams", "org.whispersystems.signal-desktop", "jp.naver.line.mac", "com.tencent.xinWeChat",
                                    "com.facebook.Messenger", "us.zoom.xos", "com.skype.skype", "com.apple.FaceTime"]
    // browsers other than Chrome: counted as "browser", not split (Halftime can't see their tabs)
    static let browsers: Set<String> = ["com.apple.Safari", "org.mozilla.firefox", "company.thebrowser.Browser", "com.microsoft.edgemac",
                                        "com.brave.Browser", "com.operasoftware.Opera", "com.vivaldi.Vivaldi", "com.kagi.kagimacOS",
                                        "com.google.Chrome.beta", "com.google.Chrome.canary", "org.chromium.Chromium", "app.zen-browser.zen"]
    static let chrome = "com.google.Chrome"

    static func kind(_ bundle: String?) -> AppKind {
        guard let b = bundle else { return .other }
        if social.contains(b) { return .social }
        if video.contains(b) { return .video }
        if chat.contains(b) { return .chat }
        if browsers.contains(b) || b == chrome { return .browser }
        return .other
    }
}

/// The app's end of chrome/PROTOCOL.md: listen on ~/Library/Application Support/Halftime/chrome.sock (folder 0700,
/// socket 0600), one JSON object per line. Replies are checked with the same allow-list as the relay.
final class ChromeLink {
    static let buckets: Set<String> = ["social", "video", "chat", "other", "outside", "away", "paused"] // protocol v4
    static let cats: Set<String> = ["social", "video", "chat"]
    let path: String
    private var listenFD: Int32 = -1
    private var clientFD: Int32 = -1
    private var acceptSource: DispatchSourceRead?
    private var readSource: DispatchSourceRead?
    private var buffer = Data()
    private var waiting: [String: ([String: Any]?) -> Void] = [:]
    private var counter = 0
    private(set) var ready = false
    private(set) var browser: String?                   // the relay's browser (v5 hello), nil until it says
    var connected: Bool { clientFD >= 0 }
    var onChange: (() -> Void)?

    init() {
        let dir = (ProcessInfo.processInfo.environment["HALFTIME_CHROME_SOCK"].map { ($0 as NSString).deletingLastPathComponent })
            ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Halftime").path
        path = ProcessInfo.processInfo.environment["HALFTIME_CHROME_SOCK"] ?? (dir as NSString).appendingPathComponent("chrome.sock")
    }

    func listen() {
        guard listenFD < 0 else { return }
        let dir = (path as NSString).deletingLastPathComponent
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        chmod(dir, 0o700)
        unlink(path) // a stale socket from an earlier run
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return }
        var addr = sockaddr_un(); addr.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8)
        guard bytes.count < MemoryLayout.size(ofValue: addr.sun_path) else { close(fd); return }
        withUnsafeMutableBytes(of: &addr.sun_path) { raw in raw.copyBytes(from: bytes); raw[bytes.count] = 0 }
        let ok = withUnsafePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) } }
        guard ok == 0, Darwin.listen(fd, 2) == 0 else { close(fd); return }
        chmod(path, 0o600)
        _ = fcntl(fd, F_SETFL, O_NONBLOCK)
        listenFD = fd
        let src = DispatchSource.makeReadSource(fileDescriptor: fd, queue: .main)
        src.setEventHandler { [weak self] in self?.acceptOne() }
        src.resume(); acceptSource = src
    }

    func stop() {
        dropClient()
        acceptSource?.cancel(); acceptSource = nil
        if listenFD >= 0 { close(listenFD); listenFD = -1 }
        unlink(path)
    }

    private func acceptOne() {
        let fd = accept(listenFD, nil, nil)
        guard fd >= 0 else { return }
        dropClient() // one relay per Chrome: a new connection replaces the old one
        _ = fcntl(fd, F_SETFL, O_NONBLOCK)
        var on: Int32 = 1; setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
        clientFD = fd
        let src = DispatchSource.makeReadSource(fileDescriptor: fd, queue: .main)
        src.setEventHandler { [weak self] in self?.readMore() }
        src.resume(); readSource = src
        send(["type": "hello"]) { _ in }
        onChange?()
    }

    private func dropClient() {
        readSource?.cancel(); readSource = nil
        if clientFD >= 0 { close(clientFD); clientFD = -1 }
        buffer.removeAll(); ready = false; browser = nil
        let w = waiting; waiting = [:]; w.values.forEach { $0(nil) }
        onChange?()
    }

    private func readMore() {
        var chunk = [UInt8](repeating: 0, count: 4096)
        let n = read(clientFD, &chunk, chunk.count)
        if n <= 0 { if n == 0 || (errno != EAGAIN && errno != EINTR) { dropClient() }; return }
        buffer.append(contentsOf: chunk[0..<n])
        while let nl = buffer.firstIndex(of: 10) {
            let line = buffer[buffer.startIndex..<nl]; buffer.removeSubrange(buffer.startIndex...nl)
            guard line.count <= 4096, let o = (try? JSONSerialization.jsonObject(with: line)) as? [String: Any], let clean = Self.fromExtension(o) else { continue }
            if let r = clean["ready"] as? Bool { ready = r }
            if clean["type"] as? String == "hello", let b = clean["browser"] as? String { browser = b }
            if clean["type"] as? String == "hello" { onChange?(); continue }
            if let rid = clean["rid"] as? String, let done = waiting.removeValue(forKey: rid) { done(clean) }
        }
        if buffer.count > 8192 { buffer.removeAll() } // a line that never ends
    }

    /// Send a request; `done` gets the checked reply, or nil (not connected, refused, or no answer in 3 seconds).
    func send(_ msg: [String: Any], done: @escaping ([String: Any]?) -> Void) {
        guard clientFD >= 0 else { done(nil); return }
        counter += 1
        let rid = "r\(counter)"
        var m = msg; m["rid"] = rid
        guard var data = try? JSONSerialization.data(withJSONObject: m) else { done(nil); return }
        data.append(10)
        let wrote = data.withUnsafeBytes { write(clientFD, $0.baseAddress, data.count) }
        guard wrote == data.count else { dropClient(); done(nil); return }
        waiting[rid] = done
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in if let d = self?.waiting.removeValue(forKey: rid) { d(nil) } }
    }

    // the same allow-list as chrome/host/main.swift (fromExtension): never trust a reply blindly
    static func fromExtension(_ o: [String: Any]) -> [String: Any]? {
        func isBool(_ v: Any?) -> Bool { (v as? NSNumber).map { CFGetTypeID($0) == CFBooleanGetTypeID() } ?? false }
        func isCount(_ v: Any?) -> Bool { guard let n = v as? NSNumber, !isBool(n) else { return false }; let d = n.doubleValue; return d >= 0 && d <= 1e7 && d == d.rounded() }
        func isTotals(_ v: Any?) -> Bool { guard let d = v as? [String: Any], Set(d.keys) == buckets else { return false }; return d.values.allSatisfy(isCount) }
        func isBundleId(_ v: Any?) -> Bool { (v as? String).map { !$0.isEmpty && $0.count <= 128 && $0.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "." || $0 == "-" || $0 == "_") } } ?? false }
        func isRid(_ v: Any?) -> Bool { (v as? String).map { !$0.isEmpty && $0.count <= 64 && $0.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") } } ?? false }
        switch o["type"] as? String {
        case "hello": // v5: the relay adds `browser`, the bundle id of the browser that launched it (absent if it can't tell)
            guard Set(o.keys).isSubset(of: ["type", "v", "ready", "browser"]), isCount(o["v"]), isBool(o["ready"]) else { return nil }
            if o["browser"] != nil && !isBundleId(o["browser"]) { return nil }
            return o
        case "reply":
            guard Set(o.keys).isSubset(of: ["type", "rid", "ok", "v", "ready", "running", "sec", "min", "switches"]), isBool(o["ok"]), isRid(o["rid"]) else { return nil }
            if o["v"] != nil && !isCount(o["v"]) { return nil }
            for k in ["ready", "running"] where o[k] != nil && !isBool(o[k]) { return nil }
            for k in ["sec", "min"] where o[k] != nil && !isTotals(o[k]) { return nil }
            if let sw = o["switches"] { guard let d = sw as? [String: Any], Set(d.keys) == cats, d.values.allSatisfy(isCount) else { return nil } }
            return o
        default: return nil
        }
    }
}

/// Counts a session's laptop minutes and reports them to /v2.
final class LaptopMeter {
    // HALFTIME_LAPTOP=1 turns it on for one test run without touching the installed app's settings
    static var enabled: Bool { UserDefaults.standard.bool(forKey: "LaptopMinutes") || ProcessInfo.processInfo.environment["HALFTIME_LAPTOP"] == "1" }
    let link = ChromeLink()
    var report: ((String, [String: Any]) -> Void)?

    private(set) var sessionId = ""
    private var speed: Double = 1
    private var startedAt = Date()
    private var tally: [String: Double] = [:]          // study seconds per bucket, apps side (Chrome tabs come from the extension)
    private var chromeTotals: [String: Double] = [:]   // the extension's Chrome-tab seconds, from its peeks
    private var lastPeek: [String: Double]?            // the extension's cumulative seconds at the last peek
    private var current: String?                        // the bucket now: social / video / chat / other / browser / chrome / away
    private var since = Date()
    private var pause = ""                             // "away" (counted as away) or "break" (not counted): not studying
    private var chromeMeasured = false                  // the extension answered start with ready: Chrome tabs are split
    private var minuteTimer: Timer?
    private var minutes: [[String: Double]] = []        // per session minute: study seconds per distracting bucket
    private var minuteStart: [String: Double] = [:]
    private var observer: NSObjectProtocol?
    // Which apps, by name, for the menu bar menu ONLY (Heramb: "name the apps that are being used on the mac"). In memory,
    // this session and the last one; never sent to /v2, never in an event, never written to disk.
    private var appNames: [String: Double] = [:]
    private var lastAppNames: [String: Double] = [:]
    private var currentName: String?

    var running: Bool { !sessionId.isEmpty }

    func setUp() {
        let testing = ProcessInfo.processInfo.environment["HALFTIME_CHROME_SOCK"] != nil // laptop-test.sh: never touch the browsers' files
        guard Self.enabled else { if !testing { removeManifest() }; return }
        link.listen()
        if !testing { writeManifest() }
        link.onChange = { [weak self] in self?.status(); self?.attachChrome() } // a relay that connects mid-session joins it
        observer = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] _ in self?.switched() }
        status()
    }

    func status() { report?("laptop", ["op": "status", "on": Self.enabled, "chrome": link.connected && link.ready]) }

    // MARK: session hooks

    func start(id: String, speed: Double) {
        guard Self.enabled, !id.isEmpty, id != sessionId else { return }
        if running { finish(nil) }
        sessionId = id; self.speed = max(1, speed); startedAt = Date(); since = Date()
        tally = [:]; appNames = [:]; chromeTotals = [:]; lastPeek = nil; minutes = []; minuteStart = [:]; chromeMeasured = false; attaching = false; pause = ""
        current = bucketNow(); currentName = frontName()
        attachChrome()
        minuteTimer?.invalidate()
        let t = Timer(timeInterval: 60 / self.speed, repeats: true) { [weak self] _ in self?.minute() }
        t.tolerance = 2 / self.speed; RunLoop.main.add(t, forMode: .common); minuteTimer = t
    }

    /// Ask the extension to count this session: at the start, or when its relay connects mid-session. Until it answers,
    /// the browser is counted on the app side as "browser"; once it does, the browser's time is the extension's from
    /// that moment, so nothing is counted twice (the live check, 2026-12-01: the first Chrome stretch went to "other").
    private var attaching = false
    private func attachChrome() {
        guard running, link.connected, !chromeMeasured, !attaching else { return }
        attaching = true
        let id = sessionId
        link.send(["type": "start", "id": id, "maxMin": 360]) { [weak self] r in
            guard let self else { return }
            self.attaching = false
            guard self.sessionId == id, (r?["ok"] as? Bool) == true, (r?["ready"] as? Bool) == true else { return }
            self.flush()               // the app side keeps what it counted up to now
            self.chromeMeasured = true // from here on, the relay's browser in front is the extension's to split
            self.lastPeek = Dictionary(uniqueKeysWithValues: ChromeLink.buckets.map { ($0, 0) })
            self.current = self.bucketNow(); self.currentName = self.frontName()
        }
    }

    /// The session's state from /v2: away is its own bucket (never social or video); a break isn't counted at all.
    func setState(_ state: String) {
        let p = state == "away" ? "away" : state == "break" ? "break" : ""; guard running, p != pause else { return }
        peekChrome(counted: pause.isEmpty) {} // the Chrome minutes up to this boundary belong to the state that's ending
        flush(); pause = p; current = bucketNow(); currentName = frontName()
    }

    /// The session ended (`ended` true) or was discarded: send the totals, or forget them.
    func finish(_ ended: Bool?) {
        guard running else { return }
        let id = sessionId
        flush(); minuteTimer?.invalidate(); minuteTimer = nil
        lastAppNames = ended == true ? appNames : [:]; appNames = [:]
        if ended != true {
            if link.connected { link.send(["type": "discard", "id": id]) { _ in } }
            sessionId = ""; return
        }
        // Chrome's minutes are the pause-aware peeks (a last one now), never the extension's whole-session totals, which
        // include breaks; `end` is asked only for the switches and to close the extension's count
        // everything this session counted is copied now, so a new session starting before the last answer is untouched
        let measured = chromeMeasured, wasStudying = pause.isEmpty, before = lastPeek, speed = self.speed
        let snapshot = Snapshot(tally: tally, minutes: minutes, measured: chromeMeasured)
        var chrome = chromeTotals
        let sendTotals: ([String: Any]?) -> Void = { [weak self] r in
            guard let self else { return }
            var switches: [String: Int] = [:]
            if measured, let sw = r?["switches"] as? [String: Any] { for k in ChromeLink.cats { switches[k] = (sw[k] as? NSNumber)?.intValue ?? 0 } }
            var out = self.totals(id: id, chrome: chrome, from: snapshot)
            if !switches.isEmpty { out["switches"] = switches } // Chrome only: how often the session moved into each
            self.report?("laptop", out)
        }
        if measured && link.connected {
            link.send(["type": "peek", "id": id]) { [weak self] r in
                if wasStudying, let sec = r?["sec"] as? [String: Any] { // the last stretch, if it was study time
                    let b = before ?? [:]
                    for k in ["social", "video", "chat", "other", "paused"] { chrome[k, default: 0] += max(0, ((sec[k] as? NSNumber)?.doubleValue ?? 0) - (b[k] ?? 0)) * speed }
                }
                self?.link.send(["type": "end", "id": id]) { sendTotals($0) }
            }
        } else { sendTotals(nil) }
        sessionId = ""
    }

    // MARK: counting

    private func bucketNow() -> String {
        if !pause.isEmpty { return pause }
        let b = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
        // the extension's split counts only for the browser its relay runs in (v5; Chrome when the relay can't say).
        // Any other browser in front is "browser", unsplit: Arc in front while the extension lives in Chrome isn't Chrome.
        let relayBrowser = (link.browser ?? AppCategories.chrome).lowercased()
        if chromeMeasured, let b, b.lowercased() == relayBrowser { return "chrome" }
        return AppCategories.kind(b).rawValue
    }

    private func switched() { guard running else { return }; flush(); current = bucketNow(); currentName = frontName() }
    private func frontName() -> String? { NSWorkspace.shared.frontmostApplication?.localizedName }

    /// "Xcode 22 min · Safari 6 min · Discord 4 min": this session (or the last one), for the menu bar menu only
    func appLine() -> (now: Bool, text: String)? {
        guard Self.enabled else { return nil }
        if running { flush() }
        let src = running ? appNames : lastAppNames
        let top = src.filter { $0.value >= 60 }.sorted { $0.value > $1.value }.prefix(4)
        guard !top.isEmpty else { return nil }
        return (running, top.map { "\($0.key) \(Int(($0.value / 60).rounded())) min" }.joined(separator: " · "))
    }

    private func flush() {
        let now = Date()
        let secs = now.timeIntervalSince(since) * speed
        if let c = current, c != "chrome", c != "break" { tally[c, default: 0] += secs }
        if let n = currentName, pause.isEmpty { appNames[n, default: 0] += secs }
        since = now
    }

    private func minute() {
        guard running else { return }
        flush(); current = bucketNow()
        let id = sessionId
        let finishMinute: () -> Void = { [weak self] in
            guard let self, self.sessionId == id else { return }
            var all = self.tally; for (k, v) in self.chromeTotals { all[k, default: 0] += v }
            var m: [String: Double] = [:]
            for k in ["social", "video", "chat"] { m[k] = max(0, (all[k] ?? 0) - (self.minuteStart[k] ?? 0)) }
            self.minuteStart = all
            self.minutes.append(m)
            let last = self.minutes.suffix(10), d = last.reduce(0) { $0 + ($1["social"] ?? 0) + ($1["video"] ?? 0) + ($1["chat"] ?? 0) }
            var per: [String: Double] = [:]; for x in last { for (k, v) in x { per[k, default: 0] += v } }
            let top = per.max { $0.value < $1.value }
            self.report?("laptop", ["op": "minute", "id": id, "of": last.count, "drift": (d / 6).rounded() / 10, "top": (top?.value ?? 0) > 0 ? top!.key : "",
                                    "topMin": ((top?.value ?? 0) / 6).rounded() / 10, "source": self.chromeMeasured ? "chrome+apps" : "apps"])
        }
        peekChrome(counted: pause.isEmpty, then: finishMinute)
    }

    /// The extension's Chrome tabs since the last peek, added only for time spent studying. The extension doesn't know
    /// about Halftime's breaks and away time (and keeps counting idle Video by design), so what it counted while the
    /// session was on a break or away is skipped: the app's break and away win (live check, 2026-12-01).
    /// `closing`: the session's last peek, answered after `finish` has already cleared the session
    private func peekChrome(counted: Bool, closing: Bool = false, then: @escaping () -> Void) {
        guard chromeMeasured && link.connected else { then(); return }
        let id = sessionId
        link.send(["type": "peek", "id": id]) { [weak self] r in
            guard let self, closing || self.sessionId == id else { return }
            if let sec = r?["sec"] as? [String: Any] {
                let now = Dictionary(uniqueKeysWithValues: ChromeLink.buckets.map { ($0, (sec[$0] as? NSNumber)?.doubleValue ?? 0) })
                let before = self.lastPeek ?? Dictionary(uniqueKeysWithValues: ChromeLink.buckets.map { ($0, 0) })
                if counted { for k in ["social", "video", "chat", "other", "paused"] { self.chromeTotals[k, default: 0] += max(0, (now[k] ?? 0) - (before[k] ?? 0)) * self.speed } }
                self.lastPeek = now
            }
            then()
        }
    }

    private struct Snapshot { let tally: [String: Double]; let minutes: [[String: Double]]; let measured: Bool }
    private func totals(id: String, chrome: [String: Double], from snap: Snapshot) -> [String: Any] {
        let tally = snap.tally, minutes = snap.minutes, chromeMeasured = snap.measured
        var all = tally
        for (k, v) in chrome { all[k, default: 0] += v }
        func min(_ k: String) -> Int { Int(((all[k] ?? 0) / 60).rounded()) }
        // when most of the biggest distracting bucket came: the first 10-minute mark after which 2/3 of it fell
        let top = ["social", "video", "chat"].max { (all[$0] ?? 0) < (all[$1] ?? 0) } ?? "video"
        let series = minutes.map { $0[top] ?? 0 }, total = series.reduce(0, +)
        var after = 0
        if total > 0 { var acc = 0.0; for (i, v) in series.enumerated().reversed() { acc += v; if acc >= total * 2 / 3 { after = (i / 10) * 10; break } } }
        return ["op": "end", "id": id, "source": chromeMeasured ? "chrome+apps" : "apps", "top": (all[top] ?? 0) >= 30 ? top : "", "after": after,
                "min": ["social": min("social"), "video": min("video"), "chat": min("chat"), "other": min("other"), "browser": min("browser"), "away": min("away"), "paused": min("paused")]]
    }

    // MARK: the relay's registration (native-messaging manifest) in each Chromium browser that's installed
    // Same folders as chrome/dev/install-host.sh. A working registration (e.g. install-host.sh's copy in
    // ~/Library/Application Support/Halftime) is left alone; the app writes its own only where there's none, where the
    // registered relay is gone, or where it points into an app bundle and this copy runs from an Applications folder.
    // Turned off, the app removes only registrations that point into an app bundle: never the installer's.
    static let browserFolders = ["Google/Chrome", "Microsoft Edge", "BraveSoftware/Brave-Browser", "Arc/User Data", "Vivaldi", "Chromium"]
    private static let bundled = "/Contents/MacOS/halftime-chrome-host"
    private func manifestURLs() -> [URL] {
        let support = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support")
        return Self.browserFolders.map { support.appendingPathComponent($0) }
            .filter { FileManager.default.fileExists(atPath: $0.path) } // only browsers this person has
            .map { $0.appendingPathComponent("NativeMessagingHosts/study.halftime.chrome.json") }
    }
    private func registeredPath(_ url: URL) -> String? {
        guard let d = try? Data(contentsOf: url), let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return nil }
        return o["path"] as? String
    }
    private func writeManifest() {
        let host = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/halftime-chrome-host")
        guard FileManager.default.isExecutableFile(atPath: host.path) else { return } // a build without the relay
        let installed = ["/Applications/", FileManager.default.homeDirectoryForCurrentUser.path + "/Applications/"].contains { Bundle.main.bundleURL.path.hasPrefix($0) }
        let m: [String: Any] = ["name": "study.halftime.chrome", "description": "Halftime for Mac: minutes on social, video and chat sites during a study session",
                                "path": host.path, "type": "stdio", "allowed_origins": ["chrome-extension://hgenhjkhjkkoenmjmggocollkdbdlond/"]]
        guard let data = try? JSONSerialization.data(withJSONObject: m, options: [.prettyPrinted, .withoutEscapingSlashes]) else { return }
        for url in manifestURLs() {
            if let p = registeredPath(url) {
                if p == host.path { continue }
                let gone = !FileManager.default.isExecutableFile(atPath: p)
                if !(gone || (installed && p.hasSuffix(Self.bundled))) { continue } // someone else's working relay
            }
            try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try? data.write(to: url, options: .atomic)
        }
    }
    private func removeManifest() {
        for url in manifestURLs() where registeredPath(url)?.hasSuffix(Self.bundled) == true { try? FileManager.default.removeItem(at: url) }
    }
}
