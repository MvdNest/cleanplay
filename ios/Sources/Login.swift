import Foundation

// The web client owns PKCE. The system browser handles credentials and returns
// only the callback associated with this single authorization request.
struct Login {
    static let scheme = "za.co.cleanplay.player.auth"
    static let redirect = scheme + "://callback"
    let url: URL
    let state: String

    private static func values(_ parts: URLComponents) -> [String:String]? {
        var items = [String:String]()
        for item in parts.queryItems ?? [] {
            guard items[item.name] == nil, let value = item.value else { return nil }
            items[item.name] = value
        }
        return items
    }

    init?(_ address: String) {
        guard address.count < 4096, let parts = URLComponents(string: address),
              let url = parts.url, parts.scheme == "https", parts.host == "accounts.spotify.com",
              parts.port == nil, parts.user == nil, parts.password == nil, parts.fragment == nil,
              parts.percentEncodedPath == "/authorize", let q = Self.values(parts),
              q["redirect_uri"] == Self.redirect, q["response_type"] == "code",
              q["code_challenge_method"] == "S256", q["code_challenge"]?.count == 43,
              q["client_id"]?.isEmpty == false, let state = q["state"], state.count == 48 else { return nil }
        self.url = url
        self.state = state
    }

    func answer(_ callback: URL?) -> [String:String]? {
        guard let callback, let parts = URLComponents(url: callback, resolvingAgainstBaseURL: false),
              parts.scheme == Self.scheme, parts.host == "callback", parts.percentEncodedPath.isEmpty,
              parts.user == nil, parts.password == nil, parts.port == nil, parts.fragment == nil,
              let q = Self.values(parts), q["state"] == state, q["error"] == nil,
              let code = q["code"], !code.isEmpty else { return nil }
        return ["code": code, "state": state]
    }
}
