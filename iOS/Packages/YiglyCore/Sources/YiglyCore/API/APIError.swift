import Foundation

public enum APIError: Error, Equatable, LocalizedError {
    /// No tokens in the shared Keychain — the user must sign in in the Yigly app.
    case notSignedIn
    /// The backend answered with its error envelope ({ success:false, error:{ code, message } }).
    /// `scope` is `error.details.scope` ("extras" for the Free plan's extra-words limit).
    case server(code: String, message: String, status: Int, scope: String? = nil)
    case network(String)
    case decoding(String)

    public var errorDescription: String? {
        switch self {
        case .notSignedIn:
            return "Open the Yigly Checker app and sign in first."
        case .server(_, let message, _, _):
            return message
        case .network:
            return "No connection. Check your internet and try again."
        case .decoding:
            return "Unexpected response from the server."
        }
    }

    /// True for quota and paid-feature responses, which the UI explains differently.
    public var isQuotaOrPlanLimit: Bool {
        if case .server(let code, _, let status, _) = self {
            // TOKEN_QUOTA_EXCEEDED (429) and PREMIUM_REQUIRED (403) in the backend middleware.
            return status == 429 || code == "PREMIUM_REQUIRED" || code.contains("QUOTA")
        }
        return false
    }

    /// The server has no such route yet (e.g. the proposed App Store verify endpoint).
    public var isEndpointMissing: Bool {
        if case .server(_, _, let status, _) = self { return status == 404 }
        return false
    }

    /// 429 with `details.scope = "extras"`: the Free plan's 200 words a day for
    /// Rewrite, Translate and Write are used up. Grammar checks still work.
    public var isExtrasLimit: Bool {
        if case .server(_, _, let status, let scope) = self {
            return status == 429 && scope == "extras"
        }
        return false
    }

    /// 401 REAUTH_REQUIRED: account deletion needs a sign-in from the last few minutes.
    public var isReauthRequired: Bool {
        if case .server(let code, _, let status, _) = self { return status == 401 && code == "REAUTH_REQUIRED" }
        return false
    }

    /// 403 PREMIUM_REQUIRED (Humanize on Free or Starter).
    public var isPremiumRequired: Bool {
        if case .server(let code, _, _, _) = self { return code == "PREMIUM_REQUIRED" }
        return false
    }
}
