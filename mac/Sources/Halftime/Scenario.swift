import AppKit
import WebKit

/// `Halftime --scenario <dir> --signin <url>` (mac/scenario.sh): the real app on a local copy of the site with a
/// synthetic student (three weeks of WHOOP-style nights and past sessions, labelled sample data, never sent anywhere),
/// through two study days at test speed: a rested morning and a short-sleep, long-awake, tired evening. It records
/// when the break comes on each, what the card and See why say, and pictures of Today, Week and the cards.
final class Scenario {
    private unowned let app: AppDelegate
    private let out: URL
    private var report: [String: Any] = [:]

    init(app: AppDelegate, outDir: URL) {
        self.app = app
        out = outDir
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
    }
    private var web: WKWebView { app.main.webView }
    private func sleep(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }
    @MainActor private func js(_ code: String) async -> Any? { await withCheckedContinuation { c in web.evaluateJavaScript(code) { r, _ in c.resume(returning: r) } } }
    @MainActor private func waitFor(_ cond: String, _ t: Double = 8) async -> Bool {
        let end = Date().addingTimeInterval(t)
        while Date() < end { if (await js("!!(\(cond))") as? Bool) == true { return true }; await sleep(0.2) }
        return false
    }
    @MainActor private func until(_ t: Double, _ cond: () -> Bool) async -> Bool {
        let end = Date().addingTimeInterval(t)
        while Date() < end { if cond() { return true }; await sleep(0.2) }
        return cond()
    }
    @MainActor private func shot(_ name: String) async {
        await sleep(0.5)
        let img: NSImage? = await withCheckedContinuation { c in web.takeSnapshot(with: nil) { i, _ in c.resume(returning: i) } }
        if let img, let t = img.tiffRepresentation, let r = NSBitmapImageRep(data: t), let png = r.representation(using: .png, properties: [:]) { try? png.write(to: out.appendingPathComponent("\(name).png")) }
    }
    @MainActor private func text(_ sel: String = "main") async -> String { await js("(document.querySelector(\(jsString(sel))) || {}).innerText || ''") as? String ?? "" }
    @MainActor private func tap(_ s: String, _ v: String? = nil) async {
        let sel = "[data-s=\"\(s)\"]" + (v.map { "[data-v=\"\($0)\"]" } ?? "")
        _ = await js("(() => { const b = document.querySelector(\(jsString(sel))); if (b) b.click(); return !!b; })()")
        await sleep(0.4)
    }

    func start() {
        Task { @MainActor in
            await self.run()
            if let d = try? JSONSerialization.data(withJSONObject: self.report, options: [.prettyPrinted, .sortedKeys]) { try? d.write(to: self.out.appendingPathComponent("report.json")) }
            NSApp.terminate(nil)
        }
    }

    /// The synthetic student, written into this local site's storage. `day` picks today's night and wake time.
    private func seedJS(day: String) -> String {
        """
        (() => {
          let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
          const key = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d.toLocaleDateString("en-CA"); };
          const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
          const B = "\(day)" === "B", C = "\(day)" === "C";
          if (C) { // day C: no watch at all, sleep typed in (6 h last night, 7 h before), a few past sessions
            const typed = []; for (let i = 9; i >= 0; i--) typed.push({ date: key(i), sleepMin: i === 0 ? 360 : 420 + Math.round(rnd() * 30) });
            const past = []; for (let i = 6; i >= 1; i--) { const d = new Date(); d.setDate(d.getDate() - i); d.setHours(15, 0, 0, 0); past.push({ id: "sampleC" + i, n: 0, arm: "halftime", startAt: d.getTime(), minutes: 50, planned: 60, plan: "", breaks: 1, awayN: 0, awayMin: 0, cue: null, cues: 1, taken: 1, finished: "yes", pull: null, qa: false }); }
            localStorage.removeItem("ht2-whoopcloud"); localStorage.setItem("ht2-band", JSON.stringify("none")); localStorage.setItem("ht2-nights", JSON.stringify(typed));
            localStorage.setItem("ht2-log", JSON.stringify(past.reverse())); localStorage.setItem("ht2-n", JSON.stringify(6)); localStorage.setItem("ht2-consent", JSON.stringify({ choice: "decline", at: Date.now(), v: 6 }));
            localStorage.setItem("ht2-arms", JSON.stringify(Array(40).fill("halftime"))); localStorage.removeItem("ht2-session"); localStorage.removeItem("ht2-T");
            return "10 typed nights, 6 sessions, no watch";
          }
          localStorage.removeItem("ht2-nights");
          const nights = [], log = [];
          for (let i = 21; i >= 0; i--) {
            // three weeks: most nights 7 h to 7 h 45, about one in four short (5 h 20 to 5 h 50); HRV a little lower after a short one
            let short = rnd() < 0.25, sleep = Math.round(short ? 320 + rnd() * 30 : 420 + rnd() * 45), hrv = Math.round(short ? 48 + rnd() * 6 : 60 + rnd() * 10);
            let wakeMin = 7 * 60 + 30 + Math.round(rnd() * 40);
            if (B && i <= 2) { short = true; sleep = 300 + i * 8; hrv = i === 0 ? 41 : 50; }          // day B: three short nights, last night's HRV low
            if (i === 0) { wakeMin = B ? ((nowMin - 990) % 1440 + 1440) % 1440 : ((nowMin - 480) % 1440 + 1440) % 1440; if (!B) { sleep = 470; hrv = 66; } } // awake 16.5 h (B) or 8 h (A)
            nights.push({ date: key(i), sleepMin: sleep, bed: null, wake: null, wakeMin, rhr: short ? 64 : 58, hrv });
            if (i > 0 && rnd() < 0.8) { // a session most days, afternoons; less of the plan kept after a short night (built into this sample)
              const d = new Date(); d.setDate(d.getDate() - i); d.setHours(14 + Math.floor(rnd() * 4), Math.floor(rnd() * 60), 0, 0);
              const planned = [60, 90, 120][Math.floor(rnd() * 3)], kept = Math.round(planned * (short ? 0.65 + rnd() * 0.15 : 0.85 + rnd() * 0.12));
              log.push({ id: "sample" + i, n: 0, arm: "halftime", startAt: d.getTime(), minutes: kept, planned, plan: "", breaks: 1, awayN: 0, awayMin: 0, cue: { kind: "consider", response: "take" }, cues: 1, taken: 1, finished: short ? "mostly" : "yes", pull: null, qa: false });
            }
          }
          if (B) { const d = new Date(); d.setHours(Math.max(0, now.getHours() - 6), 0, 0, 0); log.push({ id: "sampleToday", n: 0, arm: "halftime", startAt: d.getTime(), minutes: 180, planned: 180, plan: "", breaks: 2, awayN: 0, awayMin: 0, cue: null, cues: 1, taken: 1, finished: "yes", pull: null, qa: false }); }
          log.sort((a, b) => b.startAt - a.startAt);
          localStorage.setItem("ht2-whoopcloud", JSON.stringify({ at: Date.now(), device: "WHOOP (sample)", lastSync: new Date().toISOString(), nights }));
          localStorage.setItem("ht2-band", JSON.stringify("whoop"));
          localStorage.setItem("ht2-log", JSON.stringify(log));
          localStorage.setItem("ht2-n", JSON.stringify(log.length));
          localStorage.setItem("ht2-consent", JSON.stringify({ choice: "decline", at: Date.now(), v: 6 }));
          localStorage.setItem("ht2-arms", JSON.stringify(Array(40).fill("halftime")));
          localStorage.removeItem("ht2-session"); localStorage.removeItem("ht2-T");
          return nights.length + " nights, " + log.length + " sessions";
        })()
        """
    }

    @MainActor private func runDay(_ day: String, rating: Int?) async {
        report["seed\(day)"] = await js(seedJS(day: day)) ?? ""
        app.main.loadHome("/v2?speed=60")
        _ = await until(20) { self.app.main.pageReady }
        await sleep(1.5)
        await shot("\(day)-1-today")
        report["today\(day)"] = await text()
        report["stopForTonight\(day)"] = (await js("[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Stop for tonight')") as? Bool) ?? false
        if (report["stopForTonight\(day)"] as? Bool) == true {
            await tap("tonight"); await sleep(0.6)
            report["tonightSheet\(day)"] = await text("#sheet")
            await shot("\(day)-1b-tonight")
            await tap("sheet-close")
        }
        app.goWeek(); await sleep(0.8)
        await shot("\(day)-2-week")
        report["week\(day)"] = await text()
        app.goToday(); await sleep(0.5)
        app.startStudying()
        _ = await waitFor("window.V2.view() === 'setup'", 5)
        await tap("len", "120")
        if let rating { await tap("rate", String(rating)) }
        await tap("begin")
        let started = Date()
        _ = await until(5) { self.app.session.state == "live" }
        report["plannedCue\(day)"] = await js("(() => { const S = JSON.parse(localStorage.getItem('ht2-session')); return S.cue ? Math.round(S.cue.fire || S.cue.min) : null; })()") ?? ""
        _ = await until(130) { self.app.session.state == "card" }
        report["cueAfterRealSeconds\(day)"] = Int(Date().timeIntervalSince(started))
        report["activeMinAtCue\(day)"] = await js("(() => { const S = JSON.parse(localStorage.getItem('ht2-session')); return S.cue && S.cue.since; })()") ?? ""
        report["card\(day)"] = await text(".scard")
        await shot("\(day)-3-card")
        await tap("why")
        report["seeWhy\(day)"] = await text(".evs")
        await shot("\(day)-4-see-why")
        report["menuBar\(day)"] = app.statusTitle
        await tap("take")
        _ = await until(4) { self.app.session.state == "break" }
        app.endBreak()
        _ = await until(4) { self.app.session.state == "live" }
        await tap("fb-skip")
        app.endSession()
        await tap("end-yes"); await tap("place", "yes"); await tap("ck-save"); await tap("done")
        await sleep(0.6)
        await shot("\(day)-5-today-after")
        report["todayAfter\(day)"] = await text()
    }

    @MainActor private func run() async {
        let store = WKWebsiteDataStore.default()
        let recs = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: recs.filter { ["127.0.0.1", "localhost"].contains($0.displayName) })
        app.main.show()
        if let i = CommandLine.arguments.firstIndex(of: "--signin"), let s = CommandLine.arguments[safe: i + 1], let u = URL(string: s) {
            web.load(URLRequest(url: u))
            _ = await waitFor("location.pathname === '/v2'", 20)
        }
        await sleep(1)
        await runDay("A", rating: nil)
        await runDay("B", rating: 4)
        await runDay("C", rating: nil)
    }
}
