import AppKit
import CryptoKit

/// Settings → Halftime for Mac → Check for updates. The site publishes the newest download's build number and checksum
/// in /mac/version.json (mac/release.sh writes it next to Halftime.zip). Installing downloads that zip, checks it is
/// Halftime at that build with that checksum, puts it in place of this copy and reopens, as site/mac/install.sh does.
/// The only requests are those two files; nothing about the person is sent.
final class Updater {
    struct Latest { let build: String; let sha256: String }
    private(set) var latest: Latest?
    private var busy = false

    /// Builds are UTC timestamps (yymmddHHMM, mac/build.sh), so a bigger number is newer.
    static func newer(_ a: String, than b: String) -> Bool {
        guard let x = Int(a) else { return false }
        guard let y = Int(b) else { return true }
        return x > y
    }

    func check(_ done: @escaping ([String: Any]) -> Void) {
        let req = URLRequest(url: Config.url("/mac/version.json"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        URLSession.shared.dataTask(with: req) { [weak self] data, resp, _ in
            var reply: [String: Any] = ["state": "error", "note": "Couldn't reach Halftime's site. Check your internet and try again."]
            if let data, (resp as? HTTPURLResponse)?.statusCode == 200,
               let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let b = j["build"] as? String, Int(b) != nil, let s = j["sha256"] as? String, s.count == 64 {
                self?.latest = Latest(build: b, sha256: s.lowercased())
                reply = ["state": Self.newer(b, than: Config.build) ? "available" : "current", "latest": b]
            }
            DispatchQueue.main.async { done(reply) }
        }.resume()
    }

    /// Download, check, swap, reopen. `report` gets "restarting" just before the app quits, or "error" with a note.
    func install(_ report: @escaping ([String: Any]) -> Void) {
        guard !busy else { return }
        guard let want = latest else { return report(["state": "error", "note": "Check for updates first."]) }
        let app = Bundle.main.bundleURL, parent = app.deletingLastPathComponent()
        guard app.pathExtension == "app", FileManager.default.isWritableFile(atPath: parent.path) else {
            return report(["state": "error", "note": "Halftime can't replace itself in \(parent.path). Reinstall it with the one line from the team's download page."])
        }
        busy = true
        let fail: (String) -> Void = { note in DispatchQueue.main.async { self.busy = false; report(["state": "error", "note": note]) } }
        let req = URLRequest(url: Config.url("/mac/Halftime.zip"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 120)
        URLSession.shared.downloadTask(with: req) { tmp, resp, _ in
            guard let tmp, (resp as? HTTPURLResponse)?.statusCode == 200 else { return fail("The download didn't finish. Try again.") }
            let fm = FileManager.default
            let dir = fm.temporaryDirectory.appendingPathComponent("halftime-update-\(UUID().uuidString)")
            do {
                try fm.createDirectory(at: dir, withIntermediateDirectories: true)
                let zip = dir.appendingPathComponent("Halftime.zip")
                try fm.moveItem(at: tmp, to: zip)
                let sum = SHA256.hash(data: try Data(contentsOf: zip)).map { String(format: "%02x", $0) }.joined()
                guard sum == want.sha256 else { try? fm.removeItem(at: dir); return fail("The download didn't match what the site published. Nothing was changed. Try again in a minute.") }
                guard Self.run("/usr/bin/ditto", ["-x", "-k", zip.path, dir.path]) else { try? fm.removeItem(at: dir); return fail("The download looks broken. Nothing was changed. Try again.") }
                let new = dir.appendingPathComponent("Halftime.app")
                let plist = NSDictionary(contentsOf: new.appendingPathComponent("Contents/Info.plist"))
                guard plist?["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier, plist?["CFBundleVersion"] as? String == want.build,
                      Self.run("/usr/bin/codesign", ["--verify", "--deep", new.path]) else {
                    try? fm.removeItem(at: dir); return fail("The download isn't the Halftime build the site lists. Nothing was changed.")
                }
                DispatchQueue.main.async { report(["state": "restarting", "latest": want.build]); self.swap(app, with: new, cleanup: dir) }
            } catch { try? fm.removeItem(at: dir); fail("Couldn't save the download. Try again.") }
        }.resume()
    }

    /// After this app quits: copy the new one next to it, then swap (the old copy stays until the new one is complete),
    /// clear the download quarantine flag, reopen, and delete the download.
    private func swap(_ old: URL, with new: URL, cleanup dir: URL) {
        let script = """
        i=0; while kill -0 "$4" 2>/dev/null && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done
        rm -rf "$1.new" && /usr/bin/ditto "$2" "$1.new" && rm -rf "$1" && mv "$1.new" "$1"
        xattr -dr com.apple.quarantine "$1" 2>/dev/null
        open "$1"; rm -rf "$3"
        """
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/sh")
        p.arguments = ["-c", script, "sh", old.path, new.path, dir.path, String(ProcessInfo.processInfo.processIdentifier)]
        do { try p.run() } catch { busy = false; return }
        NSApp.terminate(nil)
    }

    @discardableResult static func run(_ exe: String, _ args: [String]) -> Bool {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: exe); p.arguments = args
        p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { return false }
        p.waitUntilExit()
        return p.terminationStatus == 0
    }
}
