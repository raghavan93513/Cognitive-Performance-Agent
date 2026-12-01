import AppKit

/// Where Halftime lives and how the app names itself to it.
enum Config {
    static let defaultBase = URL(string: "https://halftime-study.vercel.app")!

    /// The site the window opens. `defaults write study.halftime.mac BaseURL http://127.0.0.1:3007` points a build at a
    /// local copy; `defaults delete study.halftime.mac BaseURL` goes back to the real one.
    static var base: URL {
        if let s = UserDefaults.standard.string(forKey: "BaseURL"), let u = URL(string: s), let scheme = u.scheme,
           ["https", "http"].contains(scheme), u.host != nil {
            return u
        }
        return defaultBase
    }

    static var version: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0" }
    static var build: String { Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "dev" }

    /// Appended to WebKit's own user agent. /v2 also checks for the injected bridge (window.halftimeMac), which is the
    /// real signal; the user agent is only a hint.
    static var userAgentName: String { "HalftimeMac/\(version)" }

    static func url(_ path: String) -> URL { URL(string: path, relativeTo: base)!.absoluteURL }

    /// A page of Halftime itself (same scheme, host and port), as opposed to a link out.
    static func isOurs(_ url: URL?) -> Bool {
        guard let url, let host = url.host else { return false }
        return url.scheme == base.scheme && host == base.host && (url.port ?? defaultPort(url)) == (base.port ?? defaultPort(base))
    }

    private static func defaultPort(_ u: URL) -> Int { u.scheme == "https" ? 443 : 80 }

    /// /v2's paper, so the window never flashes white before the page paints.
    static let paper = NSColor(srgbRed: 0xF4 / 255, green: 0xF3 / 255, blue: 0xEF / 255, alpha: 1)
    static let ink = NSColor(srgbRed: 0x14 / 255, green: 0x14 / 255, blue: 0x14 / 255, alpha: 1)
    static let mint = NSColor(srgbRed: 0x8E / 255, green: 0xD6 / 255, blue: 0xBC / 255, alpha: 1)

    /// Five minutes away from the Mac is a break (mac/PLAN.md, "How away works").
    static let awaySeconds: Double = 300
}
