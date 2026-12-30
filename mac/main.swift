import Cocoa
import WebKit
import Vision

/// A window around the offline app. Set HMC_TEST to a folder to run a hands-free export and quit.
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!, web: WKWebView!
    let test = ProcessInfo.processInfo.environment["HMC_TEST"]

    func applicationDidFinishLaunching(_ n: Notification) {
        let c = WKWebViewConfiguration(); c.preferences.isElementFullscreenEnabled = true
        let u = c.userContentController; u.addScriptMessageHandler(Reader(), contentWorld: .page, name: "net"); u.addScriptMessageHandler(Reader(), contentWorld: .page, name: "ocr")
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1360, height: 860), configuration: c)
        web.navigationDelegate = self; web.uiDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Headline Match Cut"; window.contentView = web; window.minSize = NSSize(width: 720, height: 560); window.isReleasedWhenClosed = false
        window.center(); window.setFrameAutosaveName("main"); window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        let page = Bundle.main.url(forResource: "index", withExtension: "html")!
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }

    // Exports arrive as downloads; web links open in the browser.
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
        if a.shouldPerformDownload || a.request.url?.scheme == "blob" { d(.download); return }
        if let u = a.request.url, ["http", "https"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u); d(.cancel); return }
        d(.allow)
    }
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String, completionHandler done: @escaping (URL?) -> Void) {
        if let t = test { done(URL(fileURLWithPath: t).appendingPathComponent(name)); return }
        let p = NSSavePanel(); p.nameFieldStringValue = name; p.canCreateDirectories = true
        p.beginSheetModal(for: window) { r in
            guard r == .OK, let u = p.url else { done(nil); return }
            try? FileManager.default.removeItem(at: u); done(u)   // the panel has already asked about replacing
        }
    }
    func downloadDidFinish(_ d: WKDownload) { if test != nil { print("saved"); shot() } }
    func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) {
        if (e as NSError).code == NSURLErrorCancelled { return }
        if test != nil { print("failed: \(e)"); exit(1) }
        let a = NSAlert(error: e); a.beginSheetModal(for: window)
    }

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
        let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection
        o.beginSheetModal(for: window) { done($0 == .OK ? o.urls : nil) }
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    // Hands-free check
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        guard test != nil else { return }
        let js = """
        while (!window.MATCHCUT?.ready) await new Promise(r => setTimeout(r, 100));
        const before = MATCHCUT.cfg.word; MATCHCUT.set({word: 'Harvest', context: 'revival, salvation, church', duration: 2, motion: 'chaos', cps: 6});
        const c = Engine.mk(900, 300); c.g.fillStyle = '#fff'; c.g.fillRect(0, 0, 900, 300); c.g.fillStyle = '#111'; c.g.font = '700 70px Georgia'; c.g.fillText('A Great Harvest Begins', 40, 170);
        const seen = await webkit.messageHandlers.ocr.postMessage({image: c.toDataURL().split(',')[1]}); let blocked = ''; try { await webkit.messageHandlers.net.postMessage({url: 'http://127.0.0.1:631/'}); } catch (e) { blocked = String(e.message || e); }
        const live = await MATCHCUT.generate('authentic').then(() => document.getElementById('gstat').innerText), kinds = MATCHCUT.cfg.articles.map(a => a.status);
        await new Promise(r => setTimeout(r, 1500)); document.getElementById('export').click(); document.getElementById('xgo').click();
        return JSON.stringify({before, ocr: seen.filter(w => /harvest/i.test(w.t)), blocked, live, confirmed: kinds.filter(k => k === 'confirmed').length, of: kinds.length, secure: isSecureContext, encoder: typeof VideoEncoder});
        """
        w.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { print($0) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 90) { w.evaluateJavaScript("document.getElementById('xpt').textContent") { r, _ in print("timeout: \(r ?? "")"); exit(1) } }
    }
    func shot() {
        web.evaluateJavaScript("document.getElementById('exx').click(); MATCHCUT.go(20)") { _, _ in }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self.web.takeSnapshot(with: nil) { i, _ in
            if let t = i?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? p.write(to: URL(fileURLWithPath: self.test! + "/window.png")) }
            exit(0) } }
    }
}

/// Two things a web page cannot do alone: open a public article to check it, and read the words on a screenshot.
final class Reader: NSObject, WKScriptMessageHandlerWithReply, URLSessionTaskDelegate {
    lazy var session: URLSession = { let c = URLSessionConfiguration.ephemeral; c.timeoutIntervalForRequest = 15; c.httpAdditionalHeaders = ["User-Agent": "Mozilla/5.0 (compatible; headline-match-cut/2)"]; return URLSession(configuration: c, delegate: self, delegateQueue: nil) }()

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler done: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.request.url?.isFileURL == true, let b = m.body as? [String: Any] else { return done(nil, "Not allowed") }
        let reply = { (v: Any?, e: String?) in DispatchQueue.main.async { done(v, e) } }
        if m.name == "ocr" { DispatchQueue.global(qos: .userInitiated).async { self.read(b["image"] as? String ?? "", reply) }; return }
        guard let s = b["url"] as? String, let u = URL(string: s) else { return done(nil, "Not a web address") }
        DispatchQueue.global().async {
            guard Self.isPublic(u) else { return reply(nil, "Not a public web address") }
            self.session.dataTask(with: u) { d, r, e in
                guard let d, let h = r as? HTTPURLResponse else { return reply(nil, e?.localizedDescription ?? "No answer") }
                let cut = d.prefix(4_000_000); reply(["status": h.statusCode, "text": String(data: cut, encoding: .utf8) ?? String(data: cut, encoding: .isoLatin1) ?? ""], nil)
            }.resume()
        }
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest n: URLRequest, completionHandler done: @escaping (URLRequest?) -> Void) {
        done(n.url.map(Self.isPublic) == true ? n : nil)
    }
    /// Ordinary websites only: never this computer or the local network.
    static func isPublic(_ u: URL) -> Bool {
        guard ["http", "https"].contains(u.scheme?.lowercased() ?? ""), let host = u.host, u.user == nil, [nil, 80, 443].contains(u.port) else { return false }
        var hints = addrinfo(), list: UnsafeMutablePointer<addrinfo>?; hints.ai_socktype = SOCK_STREAM
        guard getaddrinfo(host, nil, &hints, &list) == 0 else { return false }; defer { freeaddrinfo(list) }
        var p = list, any = false
        while let a = p { defer { p = a.pointee.ai_next }
            if a.pointee.ai_family == AF_INET { any = true
                let v = a.pointee.ai_addr.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { UInt32(bigEndian: $0.pointee.sin_addr.s_addr) }, b0 = v >> 24, b1 = (v >> 16) & 255
                if b0 == 0 || b0 == 10 || b0 == 127 || b0 >= 224 || (b0 == 169 && b1 == 254) || (b0 == 172 && (16...31).contains(b1)) || (b0 == 192 && b1 == 168) || (b0 == 100 && (64...127).contains(b1)) { return false }
            } else if a.pointee.ai_family == AF_INET6 { any = true
                let six = a.pointee.ai_addr.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { withUnsafeBytes(of: $0.pointee.sin6_addr) { Array($0) } }
                if six[0] & 0xE0 != 0x20 { return false }   // only global unicast, 2000::/3
            }
        }
        return any
    }
    func read(_ b64: String, _ reply: @escaping (Any?, String?) -> Void) {
        guard let d = Data(base64Encoded: b64), let im = NSBitmapImageRep(data: d)?.cgImage else { return reply(nil, "Not an image") }
        let w = Double(im.width), h = Double(im.height), q = VNRecognizeTextRequest(); q.recognitionLevel = .accurate; q.usesLanguageCorrection = false
        do { try VNImageRequestHandler(cgImage: im).perform([q]) } catch { return reply(nil, error.localizedDescription) }
        var out: [[String: Any]] = []
        for o in q.results ?? [] { guard let t = o.topCandidates(1).first else { continue }
            t.string.enumerateSubstrings(in: t.string.startIndex..., options: .byWords) { word, r, _, _ in
                if let word, let b = try? t.boundingBox(for: r)?.boundingBox { out.append(["t": word, "x": b.minX * w, "y": (1 - b.maxY) * h, "w": b.width * w, "h": b.height * h]) } } }
        reply(out, nil)
    }
}

let app = NSApplication.shared, delegate = App()
app.delegate = delegate; app.setActivationPolicy(.regular)
let bar = NSMenu()
func menu(_ title: String, _ items: [(String, Selector, String)]) { let i = NSMenuItem(), m = NSMenu(title: title); for (t, s, k) in items { m.addItem(withTitle: t, action: s, keyEquivalent: k) }; i.submenu = m; bar.addItem(i) }
menu("Headline Match Cut", [("About Headline Match Cut", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), ("Hide Headline Match Cut", #selector(NSApplication.hide(_:)), "h"), ("Quit Headline Match Cut", #selector(NSApplication.terminate(_:)), "q")])
menu("Edit", [("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
menu("Window", [("Minimise", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Zoom", #selector(NSWindow.performZoom(_:)), ""), ("Close", #selector(NSWindow.performClose(_:)), "w")])
app.mainMenu = bar
app.run()
