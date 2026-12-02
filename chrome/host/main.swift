// halftime-chrome-host: the native-messaging relay between the "Halftime for Chrome" extension and Halftime for Mac.
//
// Chrome starts this program when the extension connects (native host name "study.halftime.chrome") and talks to it over
// stdin/stdout: each message is a 4-byte little-endian length, then UTF-8 JSON. This program connects to the running
// Halftime app over a Unix socket (one JSON object per line) and passes messages both ways. If Halftime isn't running,
// it waits and retries, so the extension's port stays open and its counts stay ready.
//
// It is the second privacy gate (the extension is the first): it forwards only the message types and keys listed in
// ../PROTOCOL.md, with bucket totals as whole numbers. Anything else (a site name, an address, an extra key) is dropped.
// It writes nothing to disk and makes no network connections. Socket: $HALFTIME_CHROME_SOCK, or
// ~/Library/Application Support/Halftime/chrome.sock.
import Foundation

setvbuf(stdout, nil, _IOFBF, 0)
signal(SIGPIPE, SIG_IGN)

let maxBytes = 4096
let buckets: Set<String> = ["social", "video", "chat", "other", "outside", "away", "paused"]
let cats: Set<String> = ["social", "video", "chat"]
// Protocol v5: which browser launched this relay (its bundle id), so the app splits time only while THAT browser is in
// front. Chrome starts the relay directly, so the parent process is the browser; the outermost .app in its path is the
// browser's own bundle (not a helper inside it). Reverse-DNS characters only, at most 128; anything else is left out.
// HALFTIME_RELAY_BROWSER overrides it, for tests.
func validBundle(_ s: String) -> Bool {
    (1...128).contains(s.count) && s.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "." || $0 == "-" || $0 == "_") }
}
let launchingBrowser: String? = {
    if let s = ProcessInfo.processInfo.environment["HALFTIME_RELAY_BROWSER"] { return validBundle(s) ? s : nil }
    var buf = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
    guard proc_pidpath(getppid(), &buf, UInt32(buf.count)) > 0 else { return nil }
    let path = String(cString: buf)
    guard let r = path.range(of: ".app/") else { return nil } // first = outermost bundle
    let id = Bundle(path: String(path[..<r.lowerBound]) + ".app")?.bundleIdentifier
    return id.flatMap { validBundle($0) ? $0 : nil }
}()

let sockPath: String = ProcessInfo.processInfo.environment["HALFTIME_CHROME_SOCK"]
    ?? (NSHomeDirectory() + "/Library/Application Support/Halftime/chrome.sock")

// ---------- the allow-lists (keep in step with PROTOCOL.md and background.js)
func isId(_ v: Any?) -> Bool {
    guard let s = v as? String, (8...64).contains(s.count) else { return false }
    return s.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
}
func isRid(_ v: Any?) -> Bool { v is NSNull || isId(v) || ((v as? String).map { !$0.isEmpty && $0.count <= 64 && $0.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") } } ?? false) }
func isCount(_ v: Any?) -> Bool {
    guard let n = v as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return false }
    let d = n.doubleValue
    return d >= 0 && d <= 100_000 && d == d.rounded()
}
func isTotals(_ v: Any?) -> Bool { isCounts(v, keys: buckets) }
func isCounts(_ v: Any?, keys: Set<String>) -> Bool {
    guard let o = v as? [String: Any] else { return false }
    return Set(o.keys) == keys && o.values.allSatisfy(isCount)
}
func isBool(_ v: Any?) -> Bool { (v as? NSNumber).map { CFGetTypeID($0) == CFBooleanGetTypeID() } ?? false }

/// Extension → app: "hello" or "reply". Returns nil to drop.
func fromExtension(_ o: [String: Any]) -> [String: Any]? {
    switch o["type"] as? String {
    case "hello":
        guard Set(o.keys).isSubset(of: ["type", "v", "ready"]), isCount(o["v"]), isBool(o["ready"]) else { return nil }
        return o
    case "reply":
        let allowed: Set<String> = ["type", "rid", "ok", "v", "ready", "running", "sec", "min", "switches"]
        guard Set(o.keys).isSubset(of: allowed), isBool(o["ok"]), o["rid"] == nil || isRid(o["rid"]) else { return nil }
        if o["v"] != nil && !isCount(o["v"]) { return nil }
        for k in ["ready", "running"] where o[k] != nil && !isBool(o[k]) { return nil }
        for k in ["sec", "min"] where o[k] != nil && !isTotals(o[k]) { return nil }
        if o["switches"] != nil && !isCounts(o["switches"], keys: cats) { return nil }
        return o
    default: return nil
    }
}

/// App → extension: hello / start / peek / end / discard. Returns nil to drop.
func fromApp(_ o: [String: Any]) -> [String: Any]? {
    guard let t = o["type"] as? String, isRid(o["rid"]) else { return nil }
    let keys = Set(o.keys)
    switch t {
    case "hello": return keys == ["type", "rid"] ? o : nil
    case "peek", "end", "discard": return keys == ["type", "rid", "id"] && isId(o["id"]) ? o : nil
    case "start":
        guard keys.isSubset(of: ["type", "rid", "id", "maxMin"]), keys.isSuperset(of: ["type", "rid", "id"]), isId(o["id"]) else { return nil }
        if o["maxMin"] != nil && !isCount(o["maxMin"]) { return nil }
        return o
    default: return nil
    }
}

func parse(_ d: Data) -> [String: Any]? {
    guard d.count <= maxBytes else { return nil }
    return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
}
func encode(_ o: [String: Any]) -> Data? { try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys]) }

// ---------- shared state
let lock = NSLock()
var appFd: Int32 = -1
var lastHello: Data? = nil // the extension's latest hello, re-sent whenever the app (re)connects

func writeAll(_ fd: Int32, _ d: Data) -> Bool {
    d.withUnsafeBytes { raw -> Bool in
        var off = 0
        while off < raw.count {
            let n = write(fd, raw.baseAddress! + off, raw.count - off)
            if n <= 0 { if n < 0 && errno == EINTR { continue }; return false }
            off += n
        }
        return true
    }
}

func toChrome(_ o: [String: Any]) {
    guard let body = encode(o) else { return }
    var len = UInt32(body.count).littleEndian
    var out = Data(bytes: &len, count: 4); out.append(body)
    lock.lock(); defer { lock.unlock() }
    _ = writeAll(STDOUT_FILENO, out)
}

func toApp(_ body: Data) {
    lock.lock(); defer { lock.unlock() }
    guard appFd >= 0 else { return } // the app isn't connected: requests only ever come from it, so nothing is lost
    var line = body; line.append(0x0A)
    // shutdown, not close: the reader thread is blocked in read() on this fd and closes it itself (no double close)
    if !writeAll(appFd, line) { shutdown(appFd, SHUT_RDWR); appFd = -1 }
}

// ---------- the app side: connect, read lines, reconnect
func connectApp() -> Int32 {
    let fd = socket(AF_UNIX, SOCK_STREAM, 0)
    if fd < 0 { return -1 }
    var addr = sockaddr_un()
    addr.sun_family = sa_family_t(AF_UNIX)
    let bytes = Array(sockPath.utf8)
    guard bytes.count < MemoryLayout.size(ofValue: addr.sun_path) else { close(fd); return -1 }
    withUnsafeMutableBytes(of: &addr.sun_path) { p in for (i, b) in bytes.enumerated() { p[i] = b }; p[bytes.count] = 0 }
    let ok = withUnsafePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) } }
    if ok != 0 { close(fd); return -1 }
    return fd
}

Thread.detachNewThread {
    while true {
        let fd = connectApp()
        if fd < 0 { Thread.sleep(forTimeInterval: 2); continue }
        lock.lock(); appFd = fd; let hello = lastHello; lock.unlock()
        if let h = hello { toApp(h) }
        var buf = Data()
        var chunk = [UInt8](repeating: 0, count: 4096)
        reading: while true {
            let n = read(fd, &chunk, chunk.count)
            if n <= 0 { if n < 0 && errno == EINTR { continue }; break }
            buf.append(contentsOf: chunk[0..<n])
            while let nl = buf.firstIndex(of: 0x0A) {
                let line = buf[buf.startIndex..<nl]
                buf.removeSubrange(buf.startIndex...nl)
                if let o = parse(Data(line)), let ok = fromApp(o) { toChrome(ok) }
            }
            if buf.count > maxBytes { break reading } // a runaway line: drop the connection
        }
        lock.lock(); if appFd == fd { appFd = -1 }; lock.unlock()
        close(fd)
        Thread.sleep(forTimeInterval: 1)
    }
}

// ---------- the Chrome side: stdin until Chrome closes the port
func readExactly(_ n: Int) -> Data? {
    var out = Data(); var b = [UInt8](repeating: 0, count: max(n, 1))
    while out.count < n {
        let r = read(STDIN_FILENO, &b, n - out.count)
        if r <= 0 { if r < 0 && errno == EINTR { continue }; return nil }
        out.append(contentsOf: b[0..<r])
    }
    return out
}

while let head = readExactly(4) {
    let len = Int(head.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self) }.littleEndian)
    guard len <= 1_048_576, let body = readExactly(len) else { break }
    guard len <= maxBytes, let o = parse(body), var ok = fromExtension(o) else { continue }
    // the relay, not the extension, says which browser this is: on the extension's hello and on its reply to the app's hello
    let isHello = ok["type"] as? String == "hello" || (ok["type"] as? String == "reply" && ok["v"] != nil)
    if isHello, let b = launchingBrowser { ok["browser"] = b }
    guard let clean = encode(ok) else { continue }
    if ok["type"] as? String == "hello" { lock.lock(); lastHello = clean; lock.unlock() }
    toApp(clean)
}
exit(0)
