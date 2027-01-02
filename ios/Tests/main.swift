import Foundation

let state = String(repeating: "a", count: 48)
let challenge = String(repeating: "b", count: 43)
let endpoint = "https://accounts.spotify.com/authorize?response_type=code&client_id=demo&code_challenge_method=S256&code_challenge=\(challenge)&state=\(state)&redirect_uri=za.co.cleanplay.player.auth%3A%2F%2Fcallback"
let login = Login(endpoint)!
let returned = "za.co.cleanplay.player.auth://callback?code=fixture&state=" + state
func reply(_ raw: String) -> [String:String] { login.answer(URL(string: raw)) }
for valid in [returned, returned + "#", returned + "#_", returned + "#_=_",
              returned.replacingOccurrences(of: "callback?", with: "callback/?"),
              returned + "&extra&unknown=x&unknown=y",
              returned.replacingOccurrences(of: "callback?", with: "callback/?") + "#_"] {
    precondition(reply(valid) == ["code":"fixture","state":state])
}
precondition(login.answer(nil) == ["reason": "no_callback"])
for (error, reason) in [("access_denied","denied"), ("invalid_scope","scope"),
                        ("server_error","spotify_unavailable"), ("temporarily_unavailable","spotify_unavailable"),
                        ("invalid_client","client"), ("invalid_request","request"), ("unsafeValue","spotify_error")] {
    let failure = "za.co.cleanplay.player.auth://callback?error=\(error)&state=\(state)&error_description=private#_"
    precondition(reply(failure) == ["reason":reason])
}
for (raw, expected) in [
    (returned + "x", "state"), (returned + "&code=other", "malformed"),
    (returned + "&error=access_denied", "malformed"), (returned + "&state=again", "malformed"),
    (returned + "&code", "malformed"), (returned + "&error=", "malformed"),
    (returned + "#access_token=fixture", "fragment"), (returned + "#code=other", "fragment"),
    ("za.co.cleanplay.player.auth://callback?code=fixture", "state"),
    ("za.co.cleanplay.player.auth://callback?state=" + state, "missing_code"),
    (returned.replacingOccurrences(of:"code=fixture", with:"code="), "malformed"),
    (returned.replacingOccurrences(of:"callback", with:"other"), "destination"),
    (returned.replacingOccurrences(of:"callback", with:"callback/other"), "destination"),
    (returned.replacingOccurrences(of:"callback", with:"callback//"), "destination"),
    (returned.replacingOccurrences(of:"callback", with:"callback:8080"), "destination"),
    (returned.replacingOccurrences(of:"callback", with:"user@callback"), "destination"),
    (returned.replacingOccurrences(of:"auth://", with:"beta://"), "destination")
] {
    precondition(reply(raw) == ["reason":expected])
}
for invalid in [endpoint + "&state=other", endpoint + "&redirect_uri=other",
                endpoint.replacingOccurrences(of: "https:", with: "http:"),
                endpoint.replacingOccurrences(of: "accounts.spotify.com", with: "invalid.example"),
                endpoint.replacingOccurrences(of: "S256", with: "plain")] {
    precondition(Login(invalid) == nil)
}
print("Authorization boundary passed.")
