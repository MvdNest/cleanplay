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
        try {
          const nonce = genRandomString(48);
          const params = new URLSearchParams({client_id:'fixture',response_type:'code',state:nonce,
              redirect_uri:REDIRECT_URI,code_challenge_method:'S256',code_challenge:await pkceChallenge(genRandomString(64))});
          const answer = await window.webkit.messageHandlers.cleanplay.postMessage({
              action:'authorize',url:'https://accounts.spotify.com/authorize?'+params.toString()
          });
          checks.nativeReturn = answer?.code === 'fixture' && answer.state === nonce;
          checks.loginFailures = phoneLoginFailure('denied') !== phoneLoginFailure('destination')
              && !phoneLoginFailure('unknownPrivateData').includes('unknownPrivateData');
        } catch { checks.nativeReturn = false; }
        // A local child frame stands in for the SDK. Run the production WebKit
        // bridge with two different JS worlds, no real Spotify session or audio.
        let frame;
        try {
          frame = document.createElement('iframe');
          frame.hidden = true;
          const loaded = new Promise(resolve => {
            frame.onload = resolve;
            setTimeout(resolve, 1400);
          });
          frame.srcdoc = '<!doctype html><title>Local timing fixture</title>';
          document.body.append(frame);
          await loaded;
          const child = frame.contentWindow;
          const session = child.navigator.mediaSession;
          session.metadata = new child.MediaMetadata({title:'Clock test',artist:'Fixture'});
          const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
          const item = {uri:'spotify:track:fixture',duration_ms:192300};
          const sample = {duration:3600000,track_window:{current_track:{uri:item.uri}}};
          const selected = resolveMediaLength(item,sample,null);
          const sparse = resolveMediaLength(null,sample,{item,lengthInfo:selected,duration:selected.duration});
          checks.trackLength = selected.duration===192300 && sparse.duration===192300;
          const send = async (playing,title='Clock test')=>{
            await window.webkit.messageHandlers.cleanplay.postMessage({
              action:'clock',title,position:12750,duration:sparse.duration,playing,timestamp:Date.now()
            });
            await wait(170);
          };
          await send(true);
          for(let i=0;i<15 && session.playbackState!=='playing';i++)await wait(80);
          checks.childClock = session.playbackState==='playing';
          await send(false,'Previous title');
          checks.ignoreOldClock = session.playbackState==='playing';
          await send(false);
          checks.pausedClock = session.playbackState==='paused';
          checks.appliedLength = child.document.documentElement.dataset.appliedDuration==='192.3';
          checks.clockKeepsText = session.metadata.title==='Clock test' &&
              session.metadata.artist==='Fixture' && !session.metadata.artwork.length;
          await window.webkit.messageHandlers.cleanplay.postMessage({action:'clock',clear:true});
        } catch { checks.childClock = false; }
        finally { frame?.remove(); }
        // Probe only the project's public icon. A network error alone cannot
        // demonstrate that WebKit blocked the image. Require a valid PNG via
        // fetch for the exact same address as the rejected image request.
        const url = 'https://mvdnest.github.io/cleanplay/icons/icon-180.png?filter=' + Date.now();
        const imageBlocked = await new Promise(resolve => {
          const image = new Image();
          const timer = setTimeout(() => resolve(false), 8000);
          image.onload = () => { clearTimeout(timer); resolve(false); };
          image.onerror = () => { clearTimeout(timer); resolve(true); };
          image.src = url;
        });
        checks.filter = imageBlocked;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 11000);
        try {
          const response = await fetch(url,{signal:controller.signal,cache:'no-store'});
          const bytes = new Uint8Array(await response.arrayBuffer());
          checks.icon = response.ok && [137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x);
        } catch { checks.icon = false; }
        finally { clearTimeout(timer); }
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
                    passed = checks.count >= 21 && checks.values.allSatisfy { $0 }
                }
            }
            let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Smoke.json")
            let report: [String:Any] = ["passed": passed, "summary": summary]
            try? JSONSerialization.data(withJSONObject: report).write(to: url, options: .atomic)
        }
    }
}
#endif
