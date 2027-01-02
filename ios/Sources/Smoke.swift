#if targetEnvironment(simulator)
import Foundation
import WebKit

extension PlayerController {
    // This test runs in the actual iOS simulator with an empty profile.
    // It never signs in, starts an SDK connection or uses a real music account.
    func smokeTest(in webView: WKWebView) {
        let script = #"""
        const checks = {};
        checks.secure = !!(isSecureContext && crypto?.subtle);
        checks.origin = location.origin === 'https://mvdnest.github.io';
        checks.setup = document.querySelector('#setup')?.getBoundingClientRect().height > 0;
        checks.noImages = document.querySelectorAll('img').length === 0;
        checks.callback = document.getElementById('redirect-uri-display')?.textContent === 'za.co.cleanplay.player.auth://callback';
        checks.likes = typeof initSpotifyLikes === 'function' && !!state.likes;
        checks.privacy = !state.accessToken && !state.webPlayer && !document.querySelector('#cleanplay-spotify-sdk');
        checks.renderer = typeof createVisuals === 'function' && !document.querySelector('.visuals-open').hidden;
        try {
          localStorage.setItem('smoke','yes');
          checks.storage = localStorage.getItem('smoke')==='yes';
          localStorage.removeItem('smoke');
          checks.challenge = (await pkceChallenge(genRandomString(64))).length === 43;
        } catch { checks.storage = false; }
        try { checks.bridge = await window.webkit.messageHandlers.cleanplay.postMessage({action:'check'}); }
        catch { checks.bridge = false; }
        return JSON.stringify(checks);
        """#
        webView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            var passed = false
            var summary = "No checks returned"
            switch result {
            case .failure(let error): summary = error.localizedDescription
            case .success(let value):
                if let string = value as? String, let data = string.data(using: .utf8),
                   let checks = try? JSONDecoder().decode([String: Bool].self, from: data) {
                    summary = string
                    passed = checks.count >= 11 && checks.values.allSatisfy { $0 }
                }
            }
            let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Smoke.json")
            let report: [String:Any] = ["passed": passed, "summary": summary]
            try? JSONSerialization.data(withJSONObject: report).write(to: url, options: .atomic)
        }
    }
}
#endif
