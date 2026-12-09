import AppKit
import WebKit
import AuthenticationServices
import CryptoKit

/// WKWebView that remembers the last mouse-down, so a press on /v2's title strip can move the window
/// (`window.performDrag(with:)` needs the real event; the page's "drag" message arrives a moment after it).
final class HalftimeWebView: WKWebView {
    private(set) var lastMouseDown: NSEvent?
    override func mouseDown(with event: NSEvent) {
        lastMouseDown = event
        super.mouseDown(with: event)
    }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

/// The one window: /v2 on paper, with the traffic lights in its 52-point title strip.
final class MainWindowController: NSWindowController, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, ASWebAuthenticationPresentationContextProviding {
    let webView: HalftimeWebView
    private var signIn: ASWebAuthenticationSession?
    private var loadedOnce = false
    private var offline = false
    private(set) var firstRunShowing = false
    /// Commands sent before /v2 could take them (from the menu bar while it was still loading): run once it can.
    private var pending: [(String, Any?)] = []
    private(set) var pageReady = false
    var onMessage: ((String, [String: Any]) -> Void)?
    /// The self-test watches sign-in routing without opening a real sheet.
    var signInHook: ((String) -> Bool)?

    static let stripHeight: CGFloat = 52

    init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.applicationNameForUserAgent = Config.userAgentName
        config.preferences.isElementFullscreenEnabled = false
        config.mediaTypesRequiringUserActionForPlayback = .all
        let controller = WKUserContentController()
        // The bridge, before the first paint and only in the main frame (mac/PLAN.md): /v2 counts itself "in the app"
        // only when this object and the "halftime" handler both exist. The app runs commands through run().
        let bridge = """
        (function () {
          var handler = null;
          var api = { version: \(jsString(Config.version)), build: \(jsString(Config.build)), appearance: true,
            on: function (f) { if (typeof f === "function" && !handler) handler = f; },
            run: function (c, a) { try { return handler ? handler(c, a) === true : false; } catch (e) { return false; } } };
          try { Object.defineProperty(window, "halftimeMac", { value: Object.freeze(api), writable: false, configurable: false }); } catch (e) {}
          document.documentElement.classList.add("mac-app");
          // light or dark: the window's appearance reaches the page as prefers-color-scheme; data-theme carries it to
          // /v2's CSS before the first paint and on every switch (Config.Look, 2026-12-08)
          try {
            var mq = matchMedia("(prefers-color-scheme: dark)");
            var set = function () { document.documentElement.setAttribute("data-theme", mq.matches ? "dark" : "light"); };
            set(); mq.addEventListener("change", set);
          } catch (e) {}
        })();
        """
        controller.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = controller
        webView = HalftimeWebView(frame: .zero, configuration: config)

        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 600, height: 860),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                              backing: .buffered, defer: false)
        super.init(window: window)
        controller.add(WeakHandler(self), name: "halftime")

        window.title = "Halftime"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = false
        window.tabbingMode = .disallowed
        window.minSize = NSSize(width: 460, height: 560)
        window.backgroundColor = Config.paper
        window.appearance = Config.look.appearance // Match Mac, Light or Dark; /v2 follows (Config.Look)
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.delegate = self
        window.isReleasedWhenClosed = false
        if !window.setFrameUsingName("HalftimeMain") { window.center() }
        window.setFrameAutosaveName("HalftimeMain")

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsMagnification = false
        webView.underPageBackgroundColor = Config.paper
        webView.autoresizingMask = [.width, .height]
        window.contentView = webView
        if #available(macOS 13.3, *) { webView.isInspectable = UserDefaults.standard.bool(forKey: "WebInspector") }
        placeTrafficLights()
        let zoom = UserDefaults.standard.double(forKey: "PageZoom")
        if zoom >= 0.75 && zoom <= 1.5 { webView.pageZoom = zoom }
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    // MARK: Loading

    func loadHome(_ path: String = "/v2") {
        offline = false
        firstRunShowing = false
        pageReady = false
        webView.load(URLRequest(url: Config.url(path)))
    }

    /// Run a command in /v2 (window.halftimeMac.run). If /v2 can't take it yet, it waits for the page.
    func run(_ cmd: String, _ arg: Any? = nil, done: ((Bool) -> Void)? = nil) {
        guard pageReady else { pending.append((cmd, arg)); done?(false); return }
        let argJSON: String
        if let arg, let data = try? JSONSerialization.data(withJSONObject: arg, options: [.fragmentsAllowed]), let s = String(data: data, encoding: .utf8) {
            argJSON = s
        } else {
            argJSON = "undefined"
        }
        let js = "(window.halftimeMac ? window.halftimeMac.run(\(jsString(cmd)), \(argJSON)) : false) === true"
        webView.evaluateJavaScript(js) { r, _ in done?((r as? Bool) == true) }
    }

    private func flushPending() {
        let queued = pending
        pending = []
        for (cmd, arg) in queued { run(cmd, arg) }
    }

    // MARK: Window

    /// Bring the window forward. The self-test shows it without taking the keyboard from whatever you're doing.
    var quiet = false
    func show() {
        guard let window else { return }
        if window.isMiniaturized { window.deminiaturize(nil) }
        if quiet {
            window.orderFrontRegardless()
        } else {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        if !loadedOnce {
            loadedOnce = true
            if UserDefaults.standard.bool(forKey: "FirstRunDone") || quiet { loadHome() } else { showFirstRun() }
        }
    }

    /// "Bring Halftime to the front for a break" (C8): the window comes forward on the Space you're on, without taking
    /// the keyboard from what you're typing (no activation).
    func showQuietly() {
        guard let window else { return }
        if window.isMiniaturized { window.deminiaturize(nil) }
        let before = window.collectionBehavior
        window.collectionBehavior.insert(.moveToActiveSpace)
        window.orderFrontRegardless()
        window.collectionBehavior = before
    }

    var isSeen: Bool {
        guard let w = window else { return false }
        return NSApp.isActive && !NSApp.isHidden && w.isVisible && !w.isMiniaturized && w.occlusionState.contains(.visible)
    }

    /// The window's three buttons sit in the middle of /v2's 52-point title strip, 20 points from the left edge.
    func placeTrafficLights() {
        guard let window, !window.styleMask.contains(.fullScreen),
              let close = window.standardWindowButton(.closeButton),
              let mini = window.standardWindowButton(.miniaturizeButton),
              let zoom = window.standardWindowButton(.zoomButton),
              let container = close.superview?.superview else { return }
        let h = Self.stripHeight
        var f = container.frame
        f.size.height = h
        f.origin.y = window.frame.height - h
        container.frame = f
        for (i, b) in [close, mini, zoom].enumerated() {
            b.setFrameOrigin(NSPoint(x: 20 + CGFloat(i) * 20, y: (h - b.frame.height) / 2))
        }
    }

    /// Light, dark or match the Mac (the button in /v2's title strip, or View ▸ Appearance). The window's paper and the
    /// page follow at once; nothing reloads.
    func setLook(_ look: Config.Look) {
        Config.look = look
        window?.appearance = look.appearance
    }

    func windowDidResize(_ notification: Notification) { placeTrafficLights() }
    func windowDidEndLiveResize(_ notification: Notification) { placeTrafficLights() }
    func windowDidExitFullScreen(_ notification: Notification) { placeTrafficLights() }
    func windowDidBecomeKey(_ notification: Notification) { placeTrafficLights() }

    // MARK: First run: the one thing the app reads, then Google sign-in (mockup 4)

    func showFirstRun() {
        firstRunShowing = true
        pageReady = false
        let html = """
        <!doctype html><html lang="en"><head><meta charset="utf-8"><style>
        :root{--paper:#F4F3EF;--card:#FFF;--ink:#141414;--ink2:#46453F;--muted:#64625C;--line:#E3E1DB;--mint:#8ED6BC;--focus:#0F5E46;--ring:#141414}
        @media (prefers-color-scheme:dark){:root{--paper:#0E1320;--card:#161D2D;--ink:#EEF1F8;--ink2:#C7CEDD;--muted:#97A1B6;--line:#253049;--focus:#8ED6BC;--ring:#0E1320;color-scheme:dark}}
        *{box-sizing:border-box;margin:0;padding:0}html,body{background:var(--paper);color:var(--ink);font:400 16px/1.45 -apple-system,system-ui,sans-serif;-webkit-user-select:none;cursor:default}
        .strip{position:fixed;top:0;left:0;right:0;height:52px;border-bottom:1px solid var(--line);background:var(--paper)}
        main{max-width:520px;margin:0 auto;padding:76px 32px 32px}
        .brand{display:flex;align-items:center;gap:8px;font-weight:600}.dot{width:9px;height:9px;border-radius:50%;background:var(--mint);box-shadow:0 0 0 2px var(--ring) inset}
        h1{font:600 30px/1.08 -apple-system,system-ui;letter-spacing:-.03em;margin-top:22px}
        .lead{font-size:17px;color:var(--ink2);margin-top:10px}
        .rows{margin-top:16px;border-radius:16px;overflow:hidden;background:var(--card)}
        .rows div{padding:12px 16px;border-bottom:1px solid var(--line)}.rows div:last-child{border-bottom:0}
        .rows b{display:block;font-weight:500}.rows small{display:block;font-size:13px;color:var(--muted)}
        .note{margin-top:10px;padding:12px 16px;border-radius:16px;border:1px solid var(--line);font-size:15px;color:var(--ink2)}.note b{color:var(--ink)}
        .fine{font-size:14px;color:var(--muted);margin-top:12px}.c{text-align:center}
        button{display:block;width:100%;min-height:56px;margin-top:22px;border:0;border-radius:18px;background:var(--ink);color:var(--paper);font:600 18px -apple-system,system-ui;cursor:pointer}
        button:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
        a{color:var(--ink2)}.skip{display:inline-block;min-height:44px;line-height:44px;padding:0 12px}
        </style></head><body><div class="strip" onmousedown="window.webkit.messageHandlers.halftime.postMessage({type:event.detail===2?'zoom':'drag'})"></div><main>
        <p class="brand"><span class="dot"></span>Halftime for Mac</p>
        <h1>What this app reads from your Mac.</h1>
        <p class="lead">So Halftime can tell studying from stepping away. It reads only while a session is running.</p>
        <div class="rows"><div><b>How long since you last used the keyboard or trackpad</b><small>A number of seconds. Not which keys, and not what you typed.</small></div>
        <div><b>When the screen locks or the Mac sleeps</b><small>Only that it happened, and when.</small></div>
        <div><b>Only if you pick distraction apps or websites</b><small>Which app is in front, and in a browser the front tab's address, checked on this Mac during a session. Never stored or sent; only the minutes are kept.</small></div></div>
        <p class="note"><b>5 minutes away counts as a break.</b> Those minutes aren't study minutes. 10 minutes away resets your study time, 5 minutes resets half of it; last night's sleep, your tiredness and the day so far still count.</p>
        <p class="fine">Never your screen, keystrokes, files, browsing history, camera or microphone. macOS won't ask for Accessibility or Screen Recording.</p>
        <button id="go" onclick="window.webkit.messageHandlers.halftime.postMessage({type:'firstrun',action:'signin'})">Sign in with Google</button>
        <p class="fine c">Opens Google's own sign-in window. Halftime gets your name and email, only to check you're on the team's test list.</p>
        <p class="fine c"><a class="skip" href="#" onclick="window.webkit.messageHandlers.halftime.postMessage({type:'firstrun',action:'skip'});return false">Signed in to Halftime on this Mac before? Continue</a></p>
        </main></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // MARK: Messages from the page

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        let url = message.frameInfo.request.url ?? webView.url
        let local = url == nil || url?.scheme == "about" // the first-run and offline pages, loaded by the app itself
        // Moving the window is fine from the app's own pages too; everything else only from Halftime.
        if type != "drag" && type != "zoom" && !(type == "firstrun" && local && firstRunShowing) && !Config.isOurs(url) { return }
        switch type {
        case "drag":
            if let window, let down = webView.lastMouseDown, NSEvent.pressedMouseButtons & 1 == 1 { window.performDrag(with: down) }
        case "zoom":
            let action = UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") ?? "Maximize"
            if action == "Minimize" { window?.miniaturize(nil) } else if action != "None" { window?.zoom(nil) }
        case "firstrun":
            UserDefaults.standard.set(true, forKey: "FirstRunDone")
            if (body["action"] as? String) == "signin" { loadHome(); startSignIn(kind: "login") } else { loadHome() }
        case "session":
            if !pageReady { pageReady = true; flushPending() }
            onMessage?(type, body)
        default:
            onMessage?(type, body)
        }
    }

    // MARK: Navigation

    /// Where a link goes: stays in the window, opens the sign-in sheet, opens in your browser, or nowhere.
    enum Route: Equatable { case allow, signIn(kind: String), browser, cancel }
    static func route(_ url: URL, mainFrame: Bool, link: Bool) -> Route {
        if url.scheme == "blob" || url.scheme == "data" || url.scheme == "about" { return .allow }
        if Config.isOurs(url) {
            // Google refuses sign-in inside an app's own web view, so all three go through the system's sheet.
            let op = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "op" }?.value
            if op == "start" {
                switch url.path {
                case "/api/me": return .signIn(kind: "login")
                case "/api/whoop": return .signIn(kind: "whoop")
                case "/api/fitbit": return .signIn(kind: "fitbit")
                default: break
                }
            }
            return .allow
        }
        // links out (and 988 / 911 in Talk to someone: tel: opens FaceTime or the paired iPhone)
        if mainFrame || link { return ["http", "https", "mailto", "tel", "sms"].contains(url.scheme ?? "") ? .browser : .cancel }
        return .allow
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        if navigationAction.shouldPerformDownload { return decisionHandler(.cancel) }
        switch Self.route(url, mainFrame: navigationAction.targetFrame?.isMainFrame != false, link: navigationAction.navigationType == .linkActivated) {
        case .allow: decisionHandler(.allow)
        case .signIn(let kind): decisionHandler(.cancel); startSignIn(kind: kind)
        case .browser: decisionHandler(.cancel); NSWorkspace.shared.open(url)
        case .cancel: decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { pageReady = false }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        placeTrafficLights()
        if Config.isOurs(webView.url) { offline = false; returnTo = nil }
        // A page that isn't /v2 (the landing page, /api/... JSON) never reports: commands then do nothing there.
        webView.evaluateJavaScript("!!(window.V2)") { [weak self] r, _ in
            guard let self, (r as? Bool) != true, !self.pageReady, !self.firstRunShowing, !self.offline else { return }
            self.pending = []
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        if e.code == NSURLErrorCancelled || e.domain == "WebKitErrorDomain" && e.code == 102 { return }
        showOffline(from: e.userInfo[NSURLErrorFailingURLErrorKey] as? URL)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        guard e.domain == NSURLErrorDomain, e.code != NSURLErrorCancelled else { return }
        showOffline(from: webView.url)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if let url = webView.url, Config.isOurs(url) { webView.load(URLRequest(url: url)) } else { loadHome() }
    }

    // window.open and target=_blank: Halftime in this window, anything else in the browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if Config.isOurs(url) { webView.load(URLRequest(url: url)) } else if ["http", "https", "mailto", "tel", "sms"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert()
        a.messageText = message
        a.addButton(withTitle: "OK")
        if let window { a.beginSheetModal(for: window) { _ in completionHandler() } } else { a.runModal(); completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = message
        a.addButton(withTitle: "OK")
        a.addButton(withTitle: "Cancel")
        if let window { a.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) } } else { completionHandler(a.runModal() == .alertFirstButtonReturn) }
    }

    // MARK: Offline (Peesta's): a quiet page with one button, and a look every 15 s until the connection is back

    private var returnTo: URL?
    func showOffline(from url: URL?) {
        if !offline { returnTo = url.flatMap { Config.isOurs($0) && $0.path.hasPrefix("/v2") ? $0 : nil } }
        offline = true
        pageReady = false
        let back = (returnTo ?? Config.url("/v2")).absoluteString
        let html = """
        <!doctype html><html><head><meta charset="utf-8"><style>
        :root{--paper:#F4F3EF;--ink:#141414;--muted:#64625C}
        @media (prefers-color-scheme:dark){:root{--paper:#0E1320;--ink:#EEF1F8;--muted:#97A1B6;color-scheme:dark}}
        html,body{margin:0;height:100%;background:var(--paper);color:var(--ink);font:15px/1.5 -apple-system,system-ui}
        body{display:grid;place-items:center;-webkit-user-select:none;cursor:default}div{text-align:center;max-width:360px}
        b{display:block;font-size:20px;margin-bottom:6px}p{margin:0 0 18px;color:var(--muted)}
        button{font:600 14px -apple-system,system-ui;border:0;border-radius:12px;padding:10px 18px;background:var(--ink);color:var(--paper)}
        </style></head><body><div><b>Can't reach Halftime</b><p>Check your connection. Halftime opens again the moment it's back. A session that's running keeps its time.</p>
        <button onclick="location.href=decodeURIComponent('\(back.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")')">Try again</button></div>
        <div style="position:fixed;top:0;left:0;right:0;height:52px" onmousedown="window.webkit.messageHandlers.halftime.postMessage({type:'drag'})"></div></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
        retryWhenOnline()
    }

    private var retryTimer: Timer?
    private func retryWhenOnline() {
        retryTimer?.invalidate()
        let t = Timer(timeInterval: 15, repeats: true) { [weak self] timer in
            guard let self, self.offline else { return timer.invalidate() }
            let req = URLRequest(url: Config.url("/api/me"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
            URLSession.shared.dataTask(with: req) { _, resp, _ in
                guard (resp as? HTTPURLResponse) != nil else { return }
                DispatchQueue.main.async {
                    guard self.offline else { return }
                    timer.invalidate()
                    self.offline = false
                    self.webView.load(URLRequest(url: self.returnTo ?? Config.url("/v2")))
                    self.returnTo = nil
                }
            }.resume()
        }
        t.tolerance = 5
        RunLoop.main.add(t, forMode: .common)
        retryTimer = t
    }

    // MARK: Sign in: Google, WHOOP or Fitbit, in the system's sheet (site/api/native.js)

    private static let param = ["login": "signin", "fitbit": "fitbit", "whoop": "whoop"]

    func startSignIn(kind: String) {
        guard Self.param[kind] != nil else { return }
        if let hook = signInHook, hook(kind) { return }
        guard signIn == nil else { return }
        // A secret for this sign-in only: its hash goes out at the start, the secret itself only with the code, so a
        // code that leaks anywhere else is useless.
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { return }
        let secret = Self.base64url(Data(bytes))
        let vh = Self.base64url(Data(SHA256.hash(data: Data(secret.utf8))))
        if kind == "login" { return openSheet(kind: kind, secret: secret, vh: vh, ticket: nil) }
        // A tracker: the sheet doesn't have the app's Halftime cookie, so /v2 asks for a 2-minute ticket naming you.
        let js = """
        const r = await fetch("/api/native?op=ticket", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-halftime-native": "1" }, body: JSON.stringify({ vh }) });
        const j = await r.json(); return j && j.ok ? j.ticket : "";
        """
        webView.callAsyncJavaScript(js, arguments: ["vh": vh], in: nil, in: .page) { [weak self] result in
            guard let self else { return }
            if case .success(let v) = result, let t = v as? String, !t.isEmpty { self.openSheet(kind: kind, secret: secret, vh: vh, ticket: t) }
            else { self.loadHome("/v2?\(Self.param[kind]!)=signed_out") }
        }
    }

    private func openSheet(kind: String, secret: String, vh: String, ticket: String?) {
        var c = URLComponents(url: Config.url("/api/native"), resolvingAgainstBaseURL: false)!
        c.queryItems = [URLQueryItem(name: "op", value: "start"), URLQueryItem(name: "kind", value: kind), URLQueryItem(name: "vh", value: vh)]
        if let ticket { c.queryItems?.append(URLQueryItem(name: "t", value: ticket)) }
        let session = ASWebAuthenticationSession(url: c.url!, callbackURLScheme: "halftime") { [weak self] url, error in
            DispatchQueue.main.async {
                guard let self else { return }
                self.signIn = nil
                let p = Self.param[kind]!
                if let url, url.host == "done", let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems {
                    let back = q.first { $0.name == "kind" }?.value
                    let result = q.first { $0.name == "result" }?.value ?? "error"
                    if back == kind, let code = q.first(where: { $0.name == "code" })?.value {
                        var t = URLComponents(url: Config.url("/api/native"), resolvingAgainstBaseURL: false)!
                        t.queryItems = [URLQueryItem(name: "op", value: "finish"), URLQueryItem(name: "kind", value: kind), URLQueryItem(name: "code", value: code), URLQueryItem(name: "v", value: secret)]
                        self.pageReady = false
                        self.webView.load(URLRequest(url: t.url!))
                    } else {
                        let safe = result.range(of: "^[a-z_]{1,20}$", options: .regularExpression) != nil ? result : "error"
                        self.loadHome("/v2?\(p)=\(safe)")
                    }
                } else if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    if self.firstRunShowing || self.webView.url == nil { self.loadHome() } // closed the sheet: stay where you were
                } else {
                    self.loadHome("/v2?\(p)=error")
                }
            }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = false
        signIn = session
        if !session.start() { signIn = nil }
    }

    static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { window ?? NSWindow() }

    // MARK: Zoom (⌘+ ⌘- ⌘0)

    func zoom(by step: Double?) {
        let next = step.map { webView.pageZoom + $0 } ?? 1
        webView.pageZoom = (min(1.5, max(0.75, next)) * 100).rounded() / 100
        UserDefaults.standard.set(webView.pageZoom, forKey: "PageZoom")
    }
}

func jsString(_ s: String) -> String {
    let data = try! JSONSerialization.data(withJSONObject: [s])
    let arr = String(data: data, encoding: .utf8)!
    return String(arr.dropFirst().dropLast())
}

/// WKUserContentController keeps its handlers strongly: this breaks the cycle with the window controller.
final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { target?.userContentController(c, didReceive: m) }
}
