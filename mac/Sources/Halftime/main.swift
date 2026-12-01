// Halftime for Mac. A regular app (Dock icon, menus) with the study clock in the menu bar. Every screen is Halftime's
// /v2 in the app's window; the app adds idle and screen-lock detection, the menu bar and notifications.
import AppKit

let app = NSApplication.shared
let appDelegate = AppDelegate()
app.delegate = appDelegate
app.setActivationPolicy(.regular)
app.run()
