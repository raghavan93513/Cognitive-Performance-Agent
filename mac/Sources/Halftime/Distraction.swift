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
/// session, minutes with one of those apps in front don't count as study. Apps, not websites: Netflix in a browser is
/// the browser.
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
    ]

    var onStart: ((Date, String) -> Void)?
    var onEnd: ((Date) -> Void)?
    let source: FrontmostSource
    private let defaults: UserDefaults
    private(set) var since: Date?
    private var current = ""
    private var observer: NSObjectProtocol?
    private var timer: Timer?

    var active = false { didSet { if active != oldValue { if active { check() } else { stop(Date()) }; reschedule() } } }
    var speed: Double = 1 { didSet { if speed != oldValue { reschedule() } } }

    /// Picked bundle identifiers, with the names the person saw (custom apps added with "Add another app").
    var picked: [String: String] {
        get { defaults.dictionary(forKey: "DistractionApps") as? [String: String] ?? [:] }
        set { defaults.set(newValue, forKey: "DistractionApps"); if active { check() } }
    }

    init(source: FrontmostSource, defaults: UserDefaults = .standard) {
        self.source = source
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

    /// Minutes in each picked app today, kept on this Mac only.
    func todayMinutes() -> [String: Double] { (defaults.dictionary(forKey: "DistractionMinutes") as? [String: [String: Double]] ?? [:])[Self.dayKey(Date())] ?? [:] }

    /// One look at the app in front (the activation notification calls it; the self-test calls it directly).
    func check(now: Date = Date()) {
        guard active else { return }
        let id = source.frontmostBundleID() ?? ""
        let distracting = picked[id] != nil
        if distracting, since == nil { since = now; current = id; onStart?(now, picked[id] ?? "") }
        else if distracting, since != nil, id != current { add(current, since!, now); onEnd?(now); since = now; current = id; onStart?(now, picked[id] ?? "") } // one stretch per app
        else if !distracting, since != nil { stop(now) }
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

    /// A safety net for a missed activation notification: a look every 20 s while active.
    private func reschedule() {
        timer?.invalidate(); timer = nil
        guard active else { return }
        let every = max(1, 20 / max(1, speed))
        let t = Timer(timeInterval: every, repeats: true) { [weak self] _ in self?.check() }
        t.tolerance = every / 3
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    static func dayKey(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}
