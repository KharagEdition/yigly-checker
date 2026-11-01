import Foundation

public enum APIError: Error, Equatable, LocalizedError {
    /// No tokens in the shared Keychain — the user must sign in in the Yigly app.
    case notSignedIn
    /// The backend answered with its error envelope ({ success:false, error:{ code, message } }).
    case server(code: String, message: String, status: Int)
    case network(String)
    case decoding(String)

    public var errorDescription: String? {
        switch self {
        case .notSignedIn:
            return "Open the Yigly Checker app and sign in first."
        case .server(_, let message, _):
            return message
        case .network:
            return "No connection. Check your internet and try again."
        case .decoding:
            return "Unexpected response from the server."
        }
    }

    /// True for quota and paid-feature responses, which the UI explains differently.
    public var isQuotaOrPlanLimit: Bool {
        if case .server(let code, _, let status) = self {
            // TOKEN_QUOTA_EXCEEDED (429) and PREMIUM_REQUIRED (403) in the backend middleware.
            return status == 429 || code == "PREMIUM_REQUIRED" || code.contains("QUOTA")
        }
        return false
    }

    /// The server has no such route yet (e.g. the proposed App Store verify endpoint).
    public var isEndpointMissing: Bool {
        if case .server(_, _, let status) = self { return status == 404 }
        return false
    }
}
