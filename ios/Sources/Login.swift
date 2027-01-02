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

    // Only a verified, single-use state and a code from the query can sign in.
    // Return fixed reasons to the web view, never error text or a callback URL.
    func answer(_ callback: URL?) -> [String:String] {
        guard let callback, let parts = URLComponents(url: callback, resolvingAgainstBaseURL: false) else {
            return ["reason": "no_callback"]
        }
        guard parts.scheme?.lowercased() == Self.scheme, parts.percentEncodedHost?.lowercased() == "callback",
              parts.percentEncodedPath.isEmpty || parts.percentEncodedPath == "/",
              parts.user == nil, parts.password == nil, parts.port == nil else {
            return ["reason": "destination"]
        }
        // Some browsers preserve an empty fragment or an inert redirect marker.
        // Never consume credentials from a fragment.
        if let marker = parts.percentEncodedFragment, !["", "_", "_=_"].contains(marker) {
            return ["reason": "fragment"]
        }
        var fields = [String:String]()
        for item in parts.queryItems ?? [] where ["state", "code", "error"].contains(item.name) {
            guard fields[item.name] == nil, let value = item.value, !value.isEmpty else {
                return ["reason": "malformed"]
            }
            fields[item.name] = value
        }
        guard fields["state"] == state else { return ["reason": "state"] }
        if let error = fields["error"] {
            guard fields["code"] == nil else { return ["reason": "malformed"] }
            switch error {
            case "access_denied": return ["reason": "denied"]
            case "invalid_scope": return ["reason": "scope"]
            case "server_error", "temporarily_unavailable": return ["reason": "spotify_unavailable"]
            case "invalid_client", "unauthorized_client": return ["reason": "client"]
            case "invalid_request", "unsupported_response_type": return ["reason": "request"]
            default: return ["reason": "spotify_error"]
            }
        }
        guard let code = fields["code"] else { return ["reason": "missing_code"] }
        return ["code": code, "state": state]
    }
}
