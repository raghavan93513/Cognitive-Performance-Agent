import AppKit
import CoreGraphics

/// How long since the last keyboard, mouse or trackpad input, in seconds. One number: never which key or which app.
/// It needs no Accessibility, Input Monitoring or Screen Recording permission.
protocol IdleSource: AnyObject { func secondsSinceInput() -> Double }

final class SystemIdle: IdleSource {
    func secondsSinceInput() -> Double {
        // kCGAnyInputEventType: the most recent of any input event, for the whole login session
        CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!)
    }
}

/// The self-test's stand-in: it sets the idle seconds itself.
final class FakeIdle: IdleSource {
    var seconds: Double = 0
    func secondsSinceInput() -> Double { seconds }
}

/// Notices when someone steps away from the Mac during a session, and when they're back. It reads only the idle
/// seconds above and lock / sleep / wake events, and only while `active` (a session is running and not on a break).
///   - 5 minutes without input → away, back-dated to the last input (`why` "idle")
///   - the screen locked, or the Mac asleep, for 5 minutes → away from the moment it locked or slept ("lock", "sleep")
///   - back: the first input, or unlocking the screen
/// Shorter pauses are still studying, so nothing is said about them. At test speed (`speed` > 1) the 5 minutes shrink
/// the same way /v2's clock does.
final class AwayWatcher {
    var onStart: ((Date, String) -> Void)?
    var onEnd: ((Date) -> Void)?
    let idle: IdleSource
    private(set) var awaySince: Date?
    private(set) var awayWhy = ""
    private var lockedAt: Date?
    private var sleptAt: Date?
    private var lastSleep: (slept: Date, wake: Date)? // the last sleep, for a break that ran out while the lid was shut
    private var timer: Timer?
    private var lockTimer: Timer?
    private var observers: [NSObjectProtocol] = []

    var active = false { didSet { if active != oldValue { reschedule() } } }
    var speed: Double = 1 { didSet { if speed != oldValue { reschedule() } } }
    private var threshold: Double { Config.awaySeconds / max(1, speed) }

    init(idle: IdleSource) {
        self.idle = idle
        let dnc = DistributedNotificationCenter.default()
        observers.append(dnc.addObserver(forName: .init("com.apple.screenIsLocked"), object: nil, queue: .main) { [weak self] _ in self?.locked() })
        observers.append(dnc.addObserver(forName: .init("com.apple.screenIsUnlocked"), object: nil, queue: .main) { [weak self] _ in self?.unlocked() })
        let ws = NSWorkspace.shared.notificationCenter
        observers.append(ws.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { [weak self] _ in self?.sleeping() })
        observers.append(ws.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in self?.woke() })
        // fast user switching: another person's session on the screen is the same as a locked screen
        observers.append(ws.addObserver(forName: NSWorkspace.sessionDidResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.locked() })
        observers.append(ws.addObserver(forName: NSWorkspace.sessionDidBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.unlocked() })
    }

    deinit { observers.forEach { DistributedNotificationCenter.default().removeObserver($0); NSWorkspace.shared.notificationCenter.removeObserver($0) } }

    /// Forget an away stretch without reporting it (the session ended or went on a break while away).
    func reset() {
        awaySince = nil
        lockTimer?.invalidate(); lockTimer = nil
        reschedule()
    }

    // MARK: Idle polling: every 30 s while studying, every 10 s while away (at test speed, faster)

    private func reschedule() {
        timer?.invalidate(); timer = nil
        guard active else { lockTimer?.invalidate(); lockTimer = nil; return }
        let every = max(1, (awaySince == nil ? 30 : 10) / max(1, speed))
        let t = Timer(timeInterval: every, repeats: true) { [weak self] _ in self?.check() }
        t.tolerance = every / 3
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    /// One look at the idle seconds (the timer calls it; the self-test calls it directly).
    func check(now: Date = Date()) {
        guard active else { return }
        let secs = idle.secondsSinceInput()
        if awaySince == nil {
            if lockedAt == nil, secs >= threshold { begin(now.addingTimeInterval(-secs), "idle") }
        } else if awayWhy == "idle" || lockedAt == nil {
            // back: input since the last look (after a lock, unlocking ends it instead)
            if secs < min(threshold, max(1, 10 / max(1, speed)) * 2) { end(now.addingTimeInterval(-secs)) }
        }
    }

    /// L4 (Ethan, days 1–2): a break just ran out. If nobody has touched the Mac for a while (or it's locked), they're
    /// still on the break: say "away" from now, so the page counts the overrun as part of the break, not as study.
    /// `end` is the break's scheduled end: the away stretch starts there (or at the lock, sleep or last input if that
    /// came later), so a lid closed through the end of a break still counts as break (code review, 2026-12-07).
    func breakRanOut(end: Date? = nil, now: Date = Date()) {
        guard active, awaySince == nil else { return }
        let from = min(end ?? now, now)
        if let l = lockedAt { begin(max(l, from), "lock"); return }
        if let sl = lastSleep, sl.wake > from { begin(max(sl.slept, from), "sleep"); return }
        let secs = idle.secondsSinceInput()
        if secs >= max(1, 30 / max(1, speed)) { begin(max(now.addingTimeInterval(-secs), from), "idle") }
    }

    // MARK: Lock and sleep

    func locked(at: Date = Date()) {
        guard lockedAt == nil else { return }
        lockedAt = at
        guard active, awaySince == nil else { return }
        lockTimer?.invalidate()
        let t = Timer(timeInterval: max(0.5, threshold - Date().timeIntervalSince(at)), repeats: false) { [weak self] _ in
            guard let self, let l = self.lockedAt, self.active, self.awaySince == nil else { return }
            self.begin(l, "lock")
        }
        t.tolerance = 2
        RunLoop.main.add(t, forMode: .common)
        lockTimer = t
    }

    func unlocked(at: Date = Date()) {
        lockTimer?.invalidate(); lockTimer = nil
        guard let l = lockedAt else { return }
        lockedAt = nil
        if awaySince != nil { end(at) }
        else if active, at.timeIntervalSince(l) >= threshold { begin(l, "lock"); end(at) } // the timer didn't get to run
    }

    func sleeping(at: Date = Date()) { sleptAt = at }

    func woke(at: Date = Date()) {
        guard let s = sleptAt else { return }
        sleptAt = nil
        lastSleep = (s, at)
        // asleep 5 minutes or more: away from when it went to sleep. It ends at the first input or the unlock.
        if active, awaySince == nil, at.timeIntervalSince(s) >= threshold { begin(s, "sleep") }
    }

    private func begin(_ from: Date, _ why: String) {
        awaySince = from; awayWhy = why
        onStart?(from, why)
        reschedule()
    }

    private func end(_ to: Date) {
        guard awaySince != nil else { return }
        awaySince = nil
        onEnd?(to)
        reschedule()
    }
}
