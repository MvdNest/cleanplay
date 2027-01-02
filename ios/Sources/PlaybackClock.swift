import WebKit

// WebKit displays the media session from the document that plays the audio.
// Keep timing in that session. Do not create a second system Now Playing card.
@MainActor
final class PlaybackClock: NSObject, WKScriptMessageHandler {
    private let world = WKContentWorld.world(name: "CleanPlayTiming")
    private weak var web: WKWebView?
    private var target: WKFrameInfo?
    private var latest: [String:Any]?
    private var sequence = 0

    func install(in webView: WKWebView) {
        guard let url = Bundle.main.url(forResource: "PlaybackClock", withExtension: "js"),
              let script = try? String(contentsOf: url, encoding: .utf8) else { return }
        web = webView
        var source = script
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("-CleanPlaySmoke") {
            source = "const cleanPlaySmoke=true;\n" + source
        }
        #endif
        let controller = webView.configuration.userContentController
        controller.add(self, contentWorld: world, name: "cleanPlayClock")
        controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentEnd,
                                              forMainFrameOnly: false, in: world))
    }

    // This handler only accepts a readiness signal in the isolated world.
    // The page's main-frame-only login and backup bridge remains separate.
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard let web, message.webView === web, !message.frameInfo.isMainFrame,
              message.body as? String == "ready" else { return }
        let origin = message.frameInfo.securityOrigin
        var allowed = origin.protocol == "https" && origin.host == "sdk.scdn.co" &&
            (origin.port == 0 || origin.port == 443)
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("-CleanPlaySmoke") &&
            (origin.host == PlayerController.base.host || message.frameInfo.request.url?.absoluteString == "about:srcdoc") {
            allowed = true
        }
        #endif
        guard allowed else { return }
        target = message.frameInfo
        if let latest { send(latest) }
    }

    func receive(_ body: [String:Any]) {
        sequence += 1
        if body["clear"] as? Bool == true {
            if latest != nil { send(["clear":true, "sequence":sequence]) }
            latest = nil
            return
        }
        guard let title = body["title"] as? String, !title.isEmpty, title.count <= 1024,
              let duration = body["duration"] as? Double, duration.isFinite, duration > 0,
              let position = body["position"] as? Double, position.isFinite,
              let playing = body["playing"] as? Bool,
              let timestamp = body["timestamp"] as? Double, timestamp.isFinite else { return }
        let packet: [String:Any] = ["sequence":sequence, "title":title, "duration":duration,
                                    "position":min(duration, max(0, position)),
                                    "playing":playing, "timestamp":timestamp]
        latest = packet
        send(packet)
    }

    func reset() {
        latest = nil
        target = nil
    }

    private func send(_ packet: [String:Any]) {
        guard let target, let web else { return }
        web.callAsyncJavaScript("globalThis.cleanPlayPosition?.(sample);",
                                arguments: ["sample":packet], in: target, in: world,
                                completionHandler: nil)
    }
}
