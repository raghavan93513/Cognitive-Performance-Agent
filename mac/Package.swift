// swift-tools-version:5.9
// Halftime for Mac: a small native window around halftime-study.vercel.app/v2 that adds what a web page can't do:
// noticing when you step away from the Mac (idle time and screen lock only), a menu-bar clock and native notifications.
// Build and install with ./build.sh. Plan and decisions: PLAN.md.
import PackageDescription

let package = Package(
    name: "Halftime",
    platforms: [.macOS(.v13)],
    targets: [
        .executableTarget(name: "Halftime", path: "Sources/Halftime")
    ]
)
