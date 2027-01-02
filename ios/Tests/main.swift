import Foundation

let state = String(repeating: "a", count: 48)
let challenge = String(repeating: "b", count: 43)
let endpoint = "https://accounts.spotify.com/authorize?response_type=code&client_id=demo&code_challenge_method=S256&code_challenge=\(challenge)&state=\(state)&redirect_uri=za.co.cleanplay.player.auth%3A%2F%2Fcallback"
let login = Login(endpoint)!
let returned = "za.co.cleanplay.player.auth://callback?code=fixture&state=" + state
precondition(login.answer(URL(string: returned))?["code"] == "fixture")
precondition(login.answer(nil) == nil)
for invalid in [returned + "x", returned + "&code=other", returned + "&error=access_denied",
                returned.replacingOccurrences(of: "callback", with: "other"),
                returned.replacingOccurrences(of: "callback", with: "callback/other"),
                returned.replacingOccurrences(of: "auth://", with: "beta://")] {
    precondition(login.answer(URL(string: invalid)) == nil)
}
for invalid in [endpoint + "&state=other", endpoint + "&redirect_uri=other",
                endpoint.replacingOccurrences(of: "https:", with: "http:"),
                endpoint.replacingOccurrences(of: "accounts.spotify.com", with: "invalid.example"),
                endpoint.replacingOccurrences(of: "S256", with: "plain")] {
    precondition(Login(invalid) == nil)
}
print("Authorization boundary passed.")
