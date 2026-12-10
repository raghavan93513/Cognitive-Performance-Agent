// Halftime for Mac. A regular app (Dock icon, menus) with the study clock in the menu bar. Every screen is Halftime's
// /v2 in the app's window; the app adds idle and screen-lock detection, the menu bar and notifications.
import AppKit

let app = NSApplication.shared
if let first = SingleInstance.other() { // Halftime is already running: hand over to it and quit (SingleInstance.swift)
    let handover = SecondLaunch(first: first)
    app.delegate = handover
    app.setActivationPolicy(.accessory) // no Dock icon or menu bar clock for the moment it runs
    app.run()
} else {
    let appDelegate = AppDelegate()
    app.delegate = appDelegate
    app.setActivationPolicy(.regular)
    app.run()
}
