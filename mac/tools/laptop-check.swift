// The app's side of chrome/PROTOCOL.md, checked against the real relay (mac/laptop-test.sh builds this together with
// Sources/Halftime/Laptop.swift; tools/laptop-ext.mjs plays Chrome's extension through chrome/build/halftime-chrome-host).
import AppKit

var failed = 0
func check(_ name: String, _ ok: Bool, _ detail: String = "") { print(ok ? "ok   \(name)" : "FAIL \(name) \(detail)"); if !ok { failed += 1 } }
func spin(_ s: Double, until f: () -> Bool = { false }) { let end = Date().addingTimeInterval(s); while Date() < end && !f() { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) } }
func ask(_ link: ChromeLink, _ m: [String: Any]) -> [String: Any]? { var out: [String: Any]?, done = false; link.send(m) { out = $0; done = true }; spin(4) { done }; return out }

// categories: decided on the Mac, by exact bundle id
check("Discord is chat", AppCategories.kind("com.hnc.Discord") == .chat)
check("Netflix is video", AppCategories.kind("com.netflix.Netflix") == .video)
check("Safari is a browser, not split", AppCategories.kind("com.apple.Safari") == .browser)
check("an unknown app is other", AppCategories.kind("com.example.SomeEditor") == .other)
check("no bundle id is other", AppCategories.kind(nil) == .other)

// the allow-list: only the v4 shape, never extra keys
let t7: [String: Any] = ["social": 1, "video": 2, "chat": 0, "other": 3, "outside": 4, "away": 0, "paused": 0]
check("a good v4 reply passes", ChromeLink.fromExtension(["type": "reply", "rid": "r1", "ok": true, "sec": t7, "switches": ["social": 1, "video": 0, "chat": 0]]) != nil)
check("a site in a reply is dropped", ChromeLink.fromExtension(["type": "reply", "rid": "r1", "ok": true, "url": "https://x.com"]) == nil)
var t6 = t7; t6.removeValue(forKey: "paused")
check("a v3 six-bucket reply is dropped", ChromeLink.fromExtension(["type": "reply", "rid": "r1", "ok": true, "sec": t6]) == nil)
var bad = t7; bad["video"] = 2.5
check("a fraction is dropped", ChromeLink.fromExtension(["type": "reply", "rid": "r1", "ok": true, "sec": bad]) == nil)
check("a reply with no rid is dropped", ChromeLink.fromExtension(["type": "reply", "ok": true]) == nil)
check("v5: a hello with the relay's browser passes", ChromeLink.fromExtension(["type": "hello", "v": 5, "ready": true, "browser": "company.thebrowser.Browser"]) != nil)
check("v5: a hello with a bad browser id is dropped", ChromeLink.fromExtension(["type": "hello", "v": 5, "ready": true, "browser": "x y/../Chrome"]) == nil)

// through the real relay
let link = ChromeLink()
link.listen()
let path = link.path
let attrs = try? FileManager.default.attributesOfItem(atPath: path)
check("socket is 0600", ((attrs?[.posixPermissions] as? NSNumber)?.intValue ?? 0) == 0o600)
let dirAttrs = try? FileManager.default.attributesOfItem(atPath: (path as NSString).deletingLastPathComponent)
check("its folder is 0700", ((dirAttrs?[.posixPermissions] as? NSNumber)?.intValue ?? 0) == 0o700)
print("READY") // laptop-test.sh starts the relay now
fflush(stdout)
spin(10) { link.connected && link.ready }
check("the relay connects and the extension says it's ready", link.connected && link.ready)
spin(2) { link.browser != nil }
check("the relay says which browser it runs in (HALFTIME_RELAY_BROWSER)", link.browser == ProcessInfo.processInfo.environment["HALFTIME_RELAY_BROWSER"], String(describing: link.browser))
let id = "11111111-2222-3333-4444-555555555555"
let s = ask(link, ["type": "start", "id": id, "maxMin": 360])
check("start", (s?["ok"] as? Bool) == true && (s?["ready"] as? Bool) == true, "\(String(describing: s))")
let p = ask(link, ["type": "peek", "id": id])
let sec = p?["sec"] as? [String: Any]
check("peek: seven whole-number buckets", sec.map { Set($0.keys) == ChromeLink.buckets } ?? false, "\(String(describing: p))")
check("peek: social seconds came through", (sec?["social"] as? NSNumber)?.intValue == 120)
let e = ask(link, ["type": "end", "id": id])
check("end: minutes and switches", (e?["min"] as? [String: Any])?["video"] as? Int == 3 && (e?["switches"] as? [String: Any])?["social"] as? Int == 2, "\(String(describing: e))")
let x = ask(link, ["type": "peek", "id": id])
check("a reply the extension spiked with a site never arrives (the relay drops it)", x == nil)
link.stop()
check("the socket is removed on stop", !FileManager.default.fileExists(atPath: path))

// the counter itself (LaptopMeter), through the relay: the extension keeps counting Video through a break, as it
// does (nobody tells it about breaks); only the study time may count. Speed 1, so the only peeks are the two state
// boundaries and the last one: +60 s while studying, +60 s on the break, +60 s studying again.
var ended: [String: Any]?
let meter = LaptopMeter()
meter.report = { _, a in if a["op"] as? String == "end" { ended = a } }
meter.setUp()
spin(10) { meter.link.connected && meter.link.ready }
check("the counter's link connects (the relay reconnects by itself)", meter.link.connected)
let mid = "22222222-3333-4444-5555-666666666666"
meter.start(id: mid, speed: 1)
spin(2)
meter.setState("break"); spin(1)
meter.setState("live"); spin(1)
meter.finish(true)
spin(8) { ended != nil }
let vmin = (ended?["min"] as? [String: Any])?["video"] as? Int
check("Video during a break doesn't count: 2 of the extension's 3 minutes", vmin == 2, String(describing: ended))
check("the end report says the source", ended?["source"] as? String == "chrome+apps")
meter.link.stop()
print(failed == 0 ? "laptop-check: all passed" : "laptop-check: \(failed) failed")
exit(failed == 0 ? 0 : 1)
