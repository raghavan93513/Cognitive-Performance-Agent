import AppKit
import WebKit

/// `Halftime --livecheck <dir>`: a read-only look at the installed app against the live site, with the person's own
/// sign-in. It starts no session and changes nothing on the page; it asks the tracker for nights the same way /v2 does
/// every 15 minutes. report.json holds only flags and counts (never sleep, heart or HRV values, never the email).
final class LiveCheck {
    private unowned let app: AppDelegate
    private let out: URL
    private var checks: [[String: Any]] = []
    private var report: [String: Any] = [:]

    init(app: AppDelegate, outDir: URL) {
        self.app = app
        out = outDir
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
    }

    private var web: WKWebView { app.main.webView }
    private func check(_ name: String, _ ok: Bool, _ detail: Any = "") { checks.append(["name": name, "ok": ok, "detail": "\(detail)"]) }
    private func sleep(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }
    @MainActor private func js(_ code: String) async -> Any? {
        await withCheckedContinuation { c in web.evaluateJavaScript(code) { r, _ in c.resume(returning: r) } }
    }
    @MainActor private func asyncJS(_ body: String) async -> Any? {
        await withCheckedContinuation { c in
            web.callAsyncJavaScript(body, arguments: [:], in: nil, in: .page) { r in
                if case .success(let v) = r { c.resume(returning: v) } else { c.resume(returning: nil) }
            }
        }
    }

    func start() {
        Task { @MainActor in
            await self.run()
            self.report["checks"] = self.checks
            self.report["passed"] = self.checks.filter { $0["ok"] as? Bool == true }.count
            self.report["failed"] = self.checks.filter { $0["ok"] as? Bool != true }.map { $0["name"] as? String ?? "" }
            if let d = try? JSONSerialization.data(withJSONObject: self.report, options: [.prettyPrinted, .sortedKeys]) { try? d.write(to: self.out.appendingPathComponent("report.json")) }
            NSApp.terminate(nil)
        }
    }

    @MainActor private func run() async {
        web.configuration.userContentController.addUserScript(WKUserScript(source: "window.__errs = []; addEventListener('error', (e) => __errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => __errs.push('promise: ' + String(e.reason)));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let t0 = Date()
        app.main.loadHome()
        app.main.show()
        let end = Date().addingTimeInterval(30)
        while Date() < end && !app.main.pageReady { await sleep(0.2) }
        report["site"] = Config.base.absoluteString
        report["launchToReadySeconds"] = Date().timeIntervalSince(t0)
        check("live /v2 loads and talks to the app", app.main.pageReady)
        guard app.main.pageReady else { return }
        await sleep(2) // the sign-in check and the tracker sync that /v2 runs on its own
        check("the bridge is there", (await js("!!window.halftimeMac && document.documentElement.classList.contains('mac-app')") as? Bool) == true)
        check("the live page has the Mac code (v2.js with the bridge)", (await js("typeof window.__halftimeMacRun === 'undefined' && !!window.V2") as? Bool) == true)
        check("break-v1 is on the live site", (await js("!!(window.HalftimeBreak && window.HalftimeBreak.v1)") as? Bool) == true)
        let signed = app.session.signedIn
        report["signedIn"] = signed
        report["view"] = await js("window.V2.view()") ?? ""
        check("signed in to Halftime in the app", signed, "view \(report["view"] ?? "")")
        if signed {
            let r = await asyncJS("""
            const band = JSON.parse(localStorage.getItem("ht2-band") || "null");
            const out = { band };
            for (const k of ["whoop", "fitbit"]) {
              try {
                const st = await (await fetch(`/api/${k}?op=status`, { cache: "no-store", credentials: "same-origin" })).json();
                const o = { configured: !!st.configured, connected: !!st.connected };
                if (st.connected) {
                  const n = await (await fetch(`/api/${k}?op=nights`, { cache: "no-store", credentials: "same-origin" })).json();
                  const nights = n.nights || [];
                  o.sync = { ok: !!n.connected, reason: n.reason || "", nights: nights.length, withSleep: nights.filter((x) => x.sleepMin != null).length,
                    withWake: nights.filter((x) => x.wakeMin != null).length, withHrv: nights.filter((x) => x.hrv != null).length,
                    lastNightIsToday: nights.some((x) => x.date === new Date().toLocaleDateString("en-CA")) };
                }
                out[k] = o;
              } catch (e) { out[k] = { error: String(e).slice(0, 80) }; }
            }
            const cache = { whoop: JSON.parse(localStorage.getItem("ht2-whoopcloud") || "null"), fitbit: JSON.parse(localStorage.getItem("ht2-fitbit") || "null") };
            out.cache = Object.fromEntries(Object.entries(cache).map(([k, c]) => [k, c ? { nights: (c.nights || []).length, ageMin: Math.round((Date.now() - c.at) / 60000) } : null]));
            out.session = !!localStorage.getItem("ht2-session");
            return JSON.stringify(out);
            """) as? String ?? "{}"
            let j = (try? JSONSerialization.jsonObject(with: Data(r.utf8))) as? [String: Any] ?? [:]
            report["trackers"] = j
            // the step before the WHOOP / Fitbit sheet: a 2-minute ticket from the live server (nothing is connected by this)
            let tk = await asyncJS("""
            const r = await fetch("/api/native?op=ticket", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-halftime-native": "1" }, body: JSON.stringify({ vh: "A".repeat(43) }) });
            const j = await r.json(); return !!(j && j.ok && typeof j.ticket === "string" && j.ticket.length > 40);
            """) as? Bool ?? false
            check("connect WHOOP / Fitbit: the live server gives the app its ticket", tk)
            let band = j["band"] as? String ?? ""
            if band == "whoop" || band == "fitbit" {
                let t = j[band] as? [String: Any] ?? [:]
                check("\(band): connected", t["connected"] as? Bool == true, t)
                let s = t["sync"] as? [String: Any] ?? [:]
                check("\(band): nights sync", s["ok"] as? Bool == true && (s["nights"] as? Int ?? 0) > 0, s)
                check("\(band): wake times for break-v1's hours awake", (s["withWake"] as? Int ?? 0) > 0, s["withWake"] ?? 0)
            } else {
                check("a tracker is chosen", false, "band \(band.isEmpty ? "not chosen yet" : band)")
            }
        }
        report["menuBar"] = app.statusTitle.isEmpty ? "(mark only)" : app.statusTitle
        // a picture of Today, kept on this Mac only (.build/ is never committed): it shows the person's own nights
        if CommandLine.arguments.contains("--shot") {
            let img: NSImage? = await withCheckedContinuation { c in web.takeSnapshot(with: nil) { i, _ in c.resume(returning: i) } }
            if let img, let t = img.tiffRepresentation, let r = NSBitmapImageRep(data: t), let png = r.representation(using: .png, properties: [:]) { try? png.write(to: out.appendingPathComponent("today.png")) }
            report["todayText"] = await js("document.querySelector('main').innerText") ?? ""
        }
        let errs = await js("JSON.stringify(window.__errs || [])") as? String ?? "?"
        check("no page errors", errs == "[]", errs)
    }
}
