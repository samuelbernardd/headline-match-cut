import Cocoa
import WebKit

/// A window around the offline app. Set HMC_TEST to a folder to run a hands-free export and quit.
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!, web: WKWebView!
    let test = ProcessInfo.processInfo.environment["HMC_TEST"]

    func applicationDidFinishLaunching(_ n: Notification) {
        let c = WKWebViewConfiguration(); c.preferences.isElementFullscreenEnabled = true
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
        const before = MATCHCUT.cfg.word; MATCHCUT.set({word: 'Midnight', duration: 2});
        await new Promise(r => setTimeout(r, 1500)); document.getElementById('export').click(); document.getElementById('xgo').click();
        return JSON.stringify({before, secure: isSecureContext, encoder: typeof VideoEncoder});
        """
        w.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { print($0) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 45) { w.evaluateJavaScript("document.getElementById('xpt').textContent") { r, _ in print("timeout: \(r ?? "")"); exit(1) } }
    }
    func shot() {
        web.evaluateJavaScript("document.getElementById('exx').click(); MATCHCUT.go(20)") { _, _ in }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self.web.takeSnapshot(with: nil) { i, _ in
            if let t = i?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? p.write(to: URL(fileURLWithPath: self.test! + "/window.png")) }
            exit(0) } }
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
