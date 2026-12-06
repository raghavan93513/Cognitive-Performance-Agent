import AppKit

/// Which app is in front, as a bundle identifier. NSWorkspace.frontmostApplication needs no permission at all
/// (no Accessibility, Screen Recording or Input Monitoring), and it never sees inside an app: not the window, the
/// tab, the website or anything typed.
protocol FrontmostSource: AnyObject { func frontmostBundleID() -> String? }

final class SystemFrontmost: FrontmostSource {
    func frontmostBundleID() -> String? { NSWorkspace.shared.frontmostApplication?.bundleIdentifier }
}

/// The self-test's stand-in: it says which app is in front.
final class FakeFrontmost: FrontmostSource {
    var bundleID: String?
    func frontmostBundleID() -> String? { bundleID }
}

/// Distraction apps (C7, Raghavan's feedback 2026-12-01). The person ticks the apps that pull them away; during a
/// session, minutes with one of those apps in front don't count as study. Websites too, since 2026-12-06 (Sites.swift):
/// a browser showing a picked site counts like a picked app.
///   - App names and per-app minutes stay on this Mac (UserDefaults). /v2 hears "a picked app came to the front" with
///     the name the person picked (to show "Discord 8 min" on this Mac; Raghavan, 2026-12-06), and "it left". The page
///     keeps the name on this Mac only; the server gets only the session's total.
///   - It watches only while `active` (a session is running, not on a break and not away).
final class DistractionWatcher {
    struct App { let id: String; let name: String; let installed: Bool }

    /// The checklist offered at first run (Raghavan, 2026-12-01): messaging, video, music and games.
    static let common: [(id: String, name: String)] = [
        ("com.apple.MobileSMS", "Messages"), ("com.hnc.Discord", "Discord"), ("com.tinyspeck.slackmacgap", "Slack"),
        ("net.whatsapp.WhatsApp", "WhatsApp"), ("desktop.WhatsApp", "WhatsApp"), ("com.netflix.Netflix", "Netflix"),
        ("com.spotify.client", "Spotify"), ("com.apple.Music", "Music"), ("com.apple.TV", "TV"),
        ("com.valvesoftware.steam", "Steam"), ("com.apple.Chess", "Chess"), ("com.blizzard.worldofwarcraft", "World of Warcraft"),
        ("com.epicgames.EpicGamesLauncher", "Epic Games"), ("com.riotgames.LeagueofLegends.LeagueClient", "League of Legends"),
        // 2026-12-06: the phone on the Mac counts too (iPhone Mirroring), plus more chat, video and games. Every id here was
        // read off an installed copy or a published listing; an unverified guess would just never match. Not Minecraft: the
        // game runs as Java, not as its launcher, so the launcher id would miss the time actually played.
        ("com.apple.ScreenContinuity", "iPhone Mirroring"), ("ru.keepcoder.Telegram", "Telegram"),
        ("org.whispersystems.signal-desktop", "Signal"), ("com.amazon.aiv.AIVApp", "Prime Video"),
        ("com.apple.games", "Games"), ("com.apple.news", "News"), ("com.roblox.RobloxPlayer", "Roblox"),
    ]

    /// A glance isn't a distraction (Heramb, 2026-12-06): a picked app has to stay in front this long before it counts,
    /// and then it counts from when it came to the front. Clicking into Messages to dismiss a banner costs nothing, the
    /// same way pauses under 5 minutes still count as study. Seconds of real time (scaled by `speed` in tests).
    static let grace: TimeInterval = 30

    /// Websites offered in the list (the same 13 as Halftime for Chrome's `sites.js`); twitter.com redirects to x.com.
    static let commonSites: [(host: String, name: String)] = [
        ("youtube.com", "YouTube"), ("instagram.com", "Instagram"), ("tiktok.com", "TikTok"), ("reddit.com", "Reddit"),
        ("x.com", "X"), ("facebook.com", "Facebook"), ("snapchat.com", "Snapchat"), ("pinterest.com", "Pinterest"),
        ("netflix.com", "Netflix"), ("twitch.tv", "Twitch"), ("discord.com", "Discord"), ("web.whatsapp.com", "WhatsApp Web"),
        ("messenger.com", "Messenger"),
    ]

    var onStart: ((Date, String) -> Void)?
    var onEnd: ((Date) -> Void)?
    let source: FrontmostSource
    let sites: SiteSource
    private let defaults: UserDefaults
    /// The front browser's front tab, from the last look: which browser, and the host (nil = nothing to match)
    private var tab: (bundle: String, host: String?)?
    private var polling = false
    private(set) var since: Date?
    private var current = ""
    private var observer: NSObjectProtocol?
    private var timer: Timer?
    /// A picked app (or apps, one after another) in front, not yet for `grace`: when it started, and which is in front.
    private var pending: (id: String, at: Date)?
    private var graceTimer: Timer?

    var active = false { didSet { if active != oldValue { if active { check() } else { clearPending(); stop(Date()); tab = nil }; reschedule() } } }
    var speed: Double = 1 { didSet { if speed != oldValue { reschedule() } } }

    /// Picked bundle identifiers, with the names the person saw (custom apps added with "Add another app").
    var picked: [String: String] {
        get { defaults.dictionary(forKey: "DistractionApps") as? [String: String] ?? [:] }
        set { defaults.set(newValue, forKey: "DistractionApps"); if active { check() } }
    }

    /// Picked websites: bare host → the name shown ("youtube.com" → "YouTube"). Empty = no browser is ever asked.
    var pickedSites: [String: String] {
        get { defaults.dictionary(forKey: "DistractionSites") as? [String: String] ?? [:] }
        set { defaults.set(newValue, forKey: "DistractionSites"); if newValue.isEmpty { tab = nil }; reschedule(); if active { check(); poll() } }
    }

    init(source: FrontmostSource, sites: SiteSource, defaults: UserDefaults = .standard) {
        self.source = source
        self.sites = sites
        self.defaults = defaults
        observer = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] _ in self?.check() }
    }

    deinit { if let o = observer { NSWorkspace.shared.notificationCenter.removeObserver(o) } }

    /// The checklist: the common apps that are installed here, plus any the person added or picked.
    func checklist() -> [App] {
        var seen = Set<String>(), out: [App] = []
        let ws = NSWorkspace.shared
        for (id, name) in Self.common where !seen.contains(name) {
            if ws.urlForApplication(withBundleIdentifier: id) != nil || picked[id] != nil { seen.insert(name); out.append(App(id: id, name: name, installed: true)) }
        }
        for (id, name) in picked where !out.contains(where: { $0.id == id }) { out.append(App(id: id, name: name, installed: ws.urlForApplication(withBundleIdentifier: id) != nil)) }
        return out
    }

    /// The website list: the common sites plus any the person added. Ids are bare hosts.
    func siteList() -> [App] {
        let p = pickedSites
        return Self.commonSites.map { App(id: $0.host, name: $0.name, installed: true) }
            + p.keys.sorted().filter { h in !Self.commonSites.contains { $0.host == h } }.map { App(id: $0, name: p[$0] ?? $0, installed: true) }
    }

    /// Minutes in each picked app today, kept on this Mac only. Sites are keyed "site:youtube.com".
    func todayMinutes() -> [String: Double] { (defaults.dictionary(forKey: "DistractionMinutes") as? [String: [String: Double]] ?? [:])[Self.dayKey(Date())] ?? [:] }

    /// Week (2026-12-06): minutes per app or site over the last `days` days, by the name shown, most first. For the
    /// page's Week card on this Mac only; the page never sends it on.
    func week(days: Int = 7, now: Date = Date()) -> [(name: String, min: Double)] {
        let all = defaults.dictionary(forKey: "DistractionMinutes") as? [String: [String: Double]] ?? [:]
        let from = Self.dayKey(now.addingTimeInterval(-Double(days - 1) * 86400))
        var by: [String: Double] = [:]
        for (day, m) in all where day >= from { for (k, v) in m { by[displayName(k), default: 0] += v } }
        return by.filter { $0.value >= 0.5 }.sorted { $0.value > $1.value }.map { ($0.key, $0.value) }
    }

    private func displayName(_ k: String) -> String {
        if k.hasPrefix("site:") { let h = String(k.dropFirst(5)); return pickedSites[h] ?? Self.commonSites.first { $0.host == h }?.name ?? h }
        if let n = picked[k] ?? Self.common.first(where: { $0.id == k })?.name { return n }
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: k) { return FileManager.default.displayName(atPath: url.path).replacingOccurrences(of: ".app", with: "") }
        return "Other"
    }

    /// "That was for studying" on the session summary: take those minutes off the app's (or site's) count for that day.
    /// The page knows only the name, so every pick with that name shares the correction.
    func reclass(name: String, minutes: Double, at: Date) {
        var all = defaults.dictionary(forKey: "DistractionMinutes") as? [String: [String: Double]] ?? [:]
        let day = Self.dayKey(at)
        let keys = picked.filter { $0.value == name }.map(\.key) + pickedSites.filter { $0.value == name }.map { "site:" + $0.key }
        var left = max(0, minutes)
        for k in keys.sorted() where left > 0 {
            guard let v = all[day]?[k], v > 0 else { continue }
            let take = Swift.min(v, left)
            all[day]?[k] = v - take
            left -= take
        }
        defaults.set(all, forKey: "DistractionMinutes")
    }

    /// Delete my data: the picks, and every minute kept on this Mac.
    func forget() {
        stop(Date()); clearPending(); tab = nil
        for k in ["DistractionApps", "DistractionSites", "DistractionMinutes"] { defaults.removeObject(forKey: k) }
        reschedule()
    }

    /// What's in front: a picked app, or a browser showing a picked site; the key minutes are kept under, and its name
    /// (nil = not a distraction).
    private func front() -> (key: String, name: String?) {
        let id = source.frontmostBundleID() ?? ""
        if let n = picked[id] { return (id, n) }
        let ps = pickedSites
        if !ps.isEmpty, Browsers.supported(id), let t = tab, t.bundle == id, let h = t.host,
           let site = ps.keys.filter({ h == $0 || h.hasSuffix("." + $0) }).max(by: { $0.count < $1.count }) {
            return ("site:" + site, ps[site])
        }
        return (id, nil)
    }

    /// Ask the front browser for its front tab (only with a site picked, only while active). The answer comes back on
    /// the main queue and is looked at once, then replaced by the next look.
    func poll() {
        guard active, !pickedSites.isEmpty, !polling else { return }
        let id = source.frontmostBundleID() ?? ""
        guard Browsers.supported(id) else { tab = nil; return }
        polling = true
        sites.frontHost(of: id) { [weak self] h in
            guard let self else { return }
            self.polling = false
            guard self.active else { return }
            self.tab = (id, h)
            self.check()
        }
    }

    /// One look at the app in front (the activation notification calls it; the self-test calls it directly).
    func check(now: Date = Date()) {
        guard active else { return }
        let (id, name) = front()
        let distracting = name != nil
        // a browser just came to the front: look at its tab now rather than at the next tick
        if !pickedSites.isEmpty, Browsers.supported(source.frontmostBundleID() ?? ""), tab?.bundle != source.frontmostBundleID() { poll() }
        if let s = since { // counting already
            if distracting, id != current { add(current, s, now); onEnd?(now); since = now; current = id; onStart?(now, name ?? "") } // one stretch per app or site
            else if !distracting { stop(now) }
            return
        }
        guard distracting else { clearPending(); return } // back to work inside the grace: it was a glance
        if pending == nil { pending = (id, now); scheduleGrace() } else { pending?.id = id } // Discord then Spotify is one run
        if let p = pending, now.timeIntervalSince(p.at) * max(1, speed) >= Self.grace - 0.01 {
            clearPending()
            since = p.at; current = p.id; onStart?(p.at, name ?? "")
        }
    }

    private func clearPending() { pending = nil; graceTimer?.invalidate(); graceTimer = nil }

    /// One more look when the grace is up (an app staying in front sends no new notification).
    private func scheduleGrace() {
        graceTimer?.invalidate()
        let t = Timer(timeInterval: Self.grace / max(1, speed) + 0.02, repeats: false) { [weak self] _ in self?.check() }
        RunLoop.main.add(t, forMode: .common)
        graceTimer = t
    }

    private func stop(_ now: Date) {
        guard let s = since else { return }
        add(current, s, now)
        since = nil; current = ""
        onEnd?(now)
    }

    private func add(_ id: String, _ from: Date, _ to: Date) {
        let min = max(0, to.timeIntervalSince(from)) / 60 * max(1, speed)
        var all = defaults.dictionary(forKey: "DistractionMinutes") as? [String: [String: Double]] ?? [:]
        let key = Self.dayKey(to)
        all = all.filter { $0.key >= Self.dayKey(to.addingTimeInterval(-14 * 86400)) } // two weeks, then forgotten
        all[key, default: [:]][id, default: 0] += min
        defaults.set(all, forKey: "DistractionMinutes")
    }

    /// A safety net for a missed activation notification: a look every 20 s while active. With a site picked, every
    /// 5 s instead, since switching tabs inside a browser sends no notification.
    private func reschedule() {
        timer?.invalidate(); timer = nil
        guard active else { return }
        let every = max(pickedSites.isEmpty ? 1 : 0.25, (pickedSites.isEmpty ? 20 : 5) / max(1, speed))
        let t = Timer(timeInterval: every, repeats: true) { [weak self] _ in self?.check(); self?.poll() }
        t.tolerance = every / 3
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    static func dayKey(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}
