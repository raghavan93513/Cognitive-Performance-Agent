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

    /// /v2's paper, so the window never flashes before the page paints: light paper, or the night-sky navy of
    /// "Midnight" (2026-12-09) when the window is dark (it follows the window's appearance by itself).
    static let paperLight = NSColor(srgbRed: 0xF4 / 255, green: 0xF3 / 255, blue: 0xEF / 255, alpha: 1)
    static let paperDark = NSColor(srgbRed: 0x0E / 255, green: 0x13 / 255, blue: 0x20 / 255, alpha: 1)
    static let paper = NSColor(name: "HalftimePaper") { a in a.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? paperDark : paperLight }

    /// Light or dark (2026-12-08, Heramb). Match Mac until the person picks one with the button in /v2's title strip or
    /// View ▸ Appearance; their pick is kept on this Mac.
    enum Look: String, CaseIterable {
        case system, light, dark
        var appearance: NSAppearance? {
            switch self {
            case .system: return nil
            case .light: return NSAppearance(named: .aqua)
            case .dark: return NSAppearance(named: .darkAqua)
            }
        }
        var title: String { self == .system ? "Match Mac" : self == .light ? "Light" : "Dark" }
    }
    static var look: Look {
        get { UserDefaults.standard.string(forKey: "Appearance").flatMap(Look.init(rawValue:)) ?? .system }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: "Appearance") }
    }
    static let ink = NSColor(srgbRed: 0x14 / 255, green: 0x14 / 255, blue: 0x14 / 255, alpha: 1)
    static let mint = NSColor(srgbRed: 0x8E / 255, green: 0xD6 / 255, blue: 0xBC / 255, alpha: 1)
    /// The rim around the menu-bar logo, so it reads on a dark menu bar.
    static let rim = NSColor(srgbRed: 0xF5 / 255, green: 0xF5 / 255, blue: 0xF7 / 255, alpha: 1)

    /// Five minutes away from the Mac is a break (mac/PLAN.md, "How away works").
    static let awaySeconds: Double = 300
}
