import AppKit

/// Distraction websites (Heramb, 2026-12-06; ADR-005 update): YouTube in Safari used to count as study, because the
/// front app was "the browser". Now, only if the person picked at least one site, and only during a session while a
/// browser is the front app, Halftime asks that browser (Apple Events, which macOS asks permission for, once per
/// browser) for the front tab's address, keeps its host name just long enough to compare it with the picked list on
/// this Mac, and drops it. Nothing about a site that isn't on the list is kept anywhere; a picked site's name and
/// minutes stay on this Mac like the apps'; /v2 hears only the name the person picked, and the server only the total.
/// Private windows in Chrome-family browsers are skipped (Safari doesn't tell scripts which windows are private).
protocol SiteSource: AnyObject {
    /// The front tab's host in that browser (lowercased, no "www."), or nil (no window, private window, no permission).
    func frontHost(of bundle: String, _ done: @escaping (String?) -> Void)
    /// "on", "ask" (macOS hasn't asked yet), "denied", or "closed" (not running, so macOS can't tell yet)
    func access(of bundle: String, prompt: Bool) -> String
}

enum Browsers {
    static let safari: Set<String> = ["com.apple.Safari", "com.apple.SafariTechnologyPreview"]
    /// Chrome-family browsers whose scripting dictionary has `mode` (normal / incognito) and `active tab` (checked
    /// with sdef against installed copies, 2026-12-06)
    static let chromium: [String: String] = ["com.google.Chrome": "Chrome", "company.thebrowser.Browser": "Arc",
                                             "com.brave.Browser": "Brave", "com.microsoft.edgemac": "Edge", "com.vivaldi.Vivaldi": "Vivaldi"]
    static func name(_ id: String) -> String { safari.contains(id) ? "Safari" : chromium[id] ?? id }
    static func supported(_ id: String) -> Bool { safari.contains(id) || chromium[id] != nil }
    /// The supported browsers installed on this Mac, Safari first.
    static func installed() -> [String] {
        (["com.apple.Safari"] + chromium.keys.sorted()).filter { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) != nil }
    }

    /// "https://www.YouTube.com/watch?v=…" → "youtube.com". Only the host survives; the rest is never looked at.
    static func host(_ url: String) -> String? {
        guard let h = URL(string: url)?.host?.lowercased(), h.contains(".") else { return nil }
        return h.hasPrefix("www.") ? String(h.dropFirst(4)) : h
    }

    /// What a person typed ("youtube.com", "https://www.reddit.com/r/x") → a bare host, or nil. No IP addresses,
    /// no single words, no ports or logins.
    static func validSite(_ input: String) -> String? {
        var s = input.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !s.isEmpty, s.count <= 253 else { return nil }
        if !s.contains("://") { s = "https://" + s }
        guard let u = URL(string: s), u.user == nil, u.port == nil, var h = u.host else { return nil }
        if h.hasPrefix("www.") { h = String(h.dropFirst(4)) }
        let labels = h.split(separator: ".", omittingEmptySubsequences: false)
        guard labels.count >= 2, labels.allSatisfy({ !$0.isEmpty && $0.count <= 63 && $0.allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" } }),
              let tld = labels.last, tld.contains(where: { $0.isLetter }) else { return nil }
        return h
    }
}

final class SystemSites: SiteSource {
    private let queue = DispatchQueue(label: "halftime.sites") // AppleScript can block while a browser is busy

    func frontHost(of bundle: String, _ done: @escaping (String?) -> Void) {
        let src: String
        if Browsers.safari.contains(bundle) {
            src = "tell application id \"\(bundle)\" to if (count of windows) > 0 then return URL of current tab of front window"
        } else if Browsers.chromium[bundle] != nil {
            src = "tell application id \"\(bundle)\" to if (count of windows) > 0 then if mode of front window is not \"incognito\" then return URL of active tab of front window"
        } else { done(nil); return }
        queue.async {
            var err: NSDictionary?
            let out = NSAppleScript(source: src)?.executeAndReturnError(&err).stringValue
            let h = out.flatMap(Browsers.host)
            DispatchQueue.main.async { done(h) }
        }
    }

    func access(of bundle: String, prompt: Bool) -> String {
        let target = NSAppleEventDescriptor(bundleIdentifier: bundle)
        guard let desc = target.aeDesc else { return "closed" }
        let r = AEDeterminePermissionToAutomateTarget(desc, typeWildCard, typeWildCard, prompt)
        switch r {
        case noErr: return "on"
        case OSStatus(errAEEventWouldRequireUserConsent): return "ask"
        case OSStatus(errAEEventNotPermitted): return "denied"
        default: return "closed" // procNotFound: macOS can only answer for a running app
        }
    }
}

/// The self-test's stand-in: a browser whose front tab is `host`.
final class FakeSites: SiteSource {
    var host: String?
    var state = "on"
    func frontHost(of bundle: String, _ done: @escaping (String?) -> Void) { let h = host; DispatchQueue.main.async { done(h) } }
    func access(of bundle: String, prompt: Bool) -> String { state }
}
