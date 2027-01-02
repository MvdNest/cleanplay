import UIKit
import WebKit
import AuthenticationServices

@MainActor
private final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var owner: PlayerController?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let owner, message.frameInfo.isMainFrame, message.webView === owner.player,
              message.frameInfo.securityOrigin.protocol == "https",
              message.frameInfo.securityOrigin.host == PlayerController.base.host,
              let body = message.body as? [String:Any] else {
            replyHandler(nil, "Unavailable")
            return
        }
        owner.handle(body, reply: replyHandler)
    }
}

@MainActor
final class PlayerController: UIViewController, WKNavigationDelegate, ASWebAuthenticationPresentationContextProviding {
    // Same HTTPS base as the bundled first-party web client. Only local HTML
    // is loaded at the top level. The site and this app have separate storage.
    static let base = URL(string: "https://mvdnest.github.io/cleanplay/")!
    fileprivate private(set) var player: WKWebView?
    private var login: ASWebAuthenticationSession?
    private let clock = PlaybackClock()
    private let spinner = UIActivityIndicatorView(style: .large)
    private var acceptsStart = false
    private var presentingError = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.063, green: 0.063, blue: 0.098, alpha: 1)
        spinner.color = UIColor(red: 0.74, green: 0.65, blue: 1, alpha: 1)
        spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(spinner)
        NSLayoutConstraint.activate([spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
                                     spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor)])
        prepare()
    }

    private func prepare() {
        spinner.startAnimating()
        let rule = #"[{"trigger":{"url-filter":".*","resource-type":["image"]},"action":{"type":"block"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "CleanPlayNoImages1",
                                                                 encodedContentRuleList: rule) { [weak self] list, _ in
            guard let self else { return }
            guard let list else {
                self.showError("Image blocking could not start. Playback is disabled until the filter is ready.")
                return
            }
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .default()
            config.allowsInlineMediaPlayback = true
            config.mediaTypesRequiringUserActionForPlayback = []
            config.allowsPictureInPictureMediaPlayback = false
            config.preferences.javaScriptCanOpenWindowsAutomatically = false
            let bridge = Bridge()
            bridge.owner = self
            config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "cleanplay")
            config.userContentController.add(list)
            let web = WKWebView(frame: self.view.bounds, configuration: config)
            web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            web.navigationDelegate = self
            web.isOpaque = false
            web.backgroundColor = .clear
            web.scrollView.backgroundColor = .clear
            web.scrollView.contentInsetAdjustmentBehavior = .never
            web.allowsLinkPreview = false
            self.clock.install(in: web)
            self.player = web
            self.view.insertSubview(web, belowSubview: self.spinner)
            self.loadShell()
        }
    }

    private func loadShell() {
        clock.reset()
        guard let url = Bundle.main.url(forResource: "CleanPlay", withExtension: "html"),
              let page = try? String(contentsOf: url, encoding: .utf8) else {
            showError("CleanPlay is missing its local player. Reinstall the app.")
            return
        }
        spinner.startAnimating()
        acceptsStart = true
        player?.loadHTMLString(page, baseURL: Self.base)
    }

    private func showError(_ message: String) {
        spinner.stopAnimating()
        guard !presentingError else { return }
        presentingError = true
        let alert = UIAlertController(title: "CleanPlay", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Retry", style: .default) { [weak self] _ in
            guard let self else { return }
            self.presentingError = false
            if self.player == nil { self.prepare() } else { self.loadShell() }
        })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let target = navigationAction.targetFrame else { decisionHandler(.cancel); return }
        if !target.isMainFrame {
            // Spotify's Web Playback SDK runs in its own frame. The native bridge
            // refuses calls from every subframe, including Spotify's player.
            let scheme = navigationAction.request.url?.scheme
            decisionHandler(scheme == "https" || scheme == "about" || scheme == "blob" ? .allow : .cancel)
            return
        }
        if acceptsStart, let url = navigationAction.request.url,
           url == Self.base || url.absoluteString == "about:blank" {
            acceptsStart = false
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        spinner.stopAnimating()
        acceptsStart = false
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("-CleanPlaySmoke") { smokeTest(in: webView) }
        #endif
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { showError("The player could not start.") }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showError("The player was interrupted.")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        login?.cancel()
        loadShell()
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        // Authorization starts only while attached to this scene.
        return view.window ?? ASPresentationAnchor(frame: .zero)
    }

    fileprivate func handle(_ body: [String:Any], reply: @escaping (Any?,String?) -> Void) {
        if body["action"] as? String == "clock" {
            clock.receive(body)
            reply(true, nil)
            return
        }
        guard view.window != nil, login == nil, presentedViewController == nil else {
            reply(nil, "Busy")
            return
        }
        switch body["action"] as? String {
        case "authorize":
            guard let address = body["url"] as? String, let request = Login(address) else {
                reply(nil, "Invalid Spotify authorization request")
                return
            }
            #if targetEnvironment(simulator)
            if ProcessInfo.processInfo.arguments.contains("-CleanPlaySmoke") {
                // Exercise the same request and callback parser without opening a real account.
                let callback = URL(string: "\(Login.redirect)/?code=fixture&state=\(request.state)#_")
                reply(request.answer(callback), nil)
                return
            }
            #endif
            let session = ASWebAuthenticationSession(url: request.url, callbackURLScheme: Login.scheme) {
                [weak self] url, error in
                DispatchQueue.main.async {
                    self?.login = nil
                    if let error {
                        let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                        reply(["reason": cancelled ? "cancelled" : "browser"], nil)
                    } else {
                        reply(request.answer(url), nil)
                    }
                }
            }
            login = session
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = body["fresh"] as? Bool == true
            if !session.start() {
                login = nil
                reply(["reason": "browser"], nil)
            }
        case "backup":
            guard let json = body["data"] as? String, let data = json.data(using: .utf8),
                  data.count <= 1_048_576, (try? JSONSerialization.jsonObject(with: data)) != nil else {
                reply(nil, "Invalid backup")
                return
            }
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("CleanPlay-Listen-Later.json")
            do { try data.write(to: file, options: [.atomic, .completeFileProtection]) }
            catch { reply(nil, "Could not save backup"); return }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file) }
            present(sheet, animated: true)
            reply(true, nil)
        case "reload":
            reply(true, nil)
            loadShell()
        #if targetEnvironment(simulator)
        case "check":
            reply(ProcessInfo.processInfo.arguments.contains("-CleanPlaySmoke"), nil)
        #endif
        default:
            reply(nil, "Unknown command")
        }
    }
}
