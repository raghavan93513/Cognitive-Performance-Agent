import AppKit
import UserNotifications

/// Only one Halftime runs at a time (Raghavan, 2026-12-10: clicking a 20-20-20 notification opened a second Halftime).
/// macOS hands a notification click to whichever copy of the app it prefers, which on a developer's Mac can be another
/// copy with the same bundle id (mac/dist from ./test.sh) or a second launch of the same one. A second launch:
///   - takes the click, if there is one, and passes it to the running Halftime as a distributed notification,
///   - brings the running Halftime to the front, and quits, without opening a window.
/// The running Halftime listens for that and handles the click as if it had been its own (AppDelegate.notificationClicked).
enum SingleInstance {
    static let clickName = Notification.Name("study.halftime.mac.notificationClick")
    static let actions: Set<String> = ["take", "keep", "nudge-break", "nudge-back", "open"]

    /// Another normal Halftime that is already running (the self-test, scenarios and tours always run on their own).
    static func other() -> NSRunningApplication? {
        let args = CommandLine.arguments
        if args.contains("--selftest") || args.contains("--scenario") || args.contains("--tour") || args.contains("--livecheck") { return nil }
        let me = ProcessInfo.processInfo.processIdentifier
        return NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "study.halftime.mac")
            .filter { $0.processIdentifier != me && !$0.isTerminated }
            .min { ($0.launchDate ?? .distantPast) < ($1.launchDate ?? .distantPast) }
    }
}

/// The second launch's whole job: forward the click (if any), bring the first Halftime forward, quit.
final class SecondLaunch: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
    let first: NSRunningApplication
    private var forwarded = false
    init(first: NSRunningApplication) { self.first = first }

    func applicationWillFinishLaunching(_ notification: Notification) { UNUserNotificationCenter.current().delegate = self }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // a click arrives within a moment of launch; a plain second launch just hands over
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self.finish(nil, nil) }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let a = response.actionIdentifier == UNNotificationDefaultActionIdentifier ? "open" : response.actionIdentifier
        finish(a, response.notification.request.content.categoryIdentifier)
        done()
    }

    private func finish(_ action: String?, _ category: String?) {
        guard !forwarded else { return }
        forwarded = true
        DistributedNotificationCenter.default().postNotificationName(SingleInstance.clickName, object: nil,
            userInfo: ["action": action ?? "open", "category": category ?? ""], deliverImmediately: true)
        first.activate()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NSApp.terminate(nil) }
    }
}
