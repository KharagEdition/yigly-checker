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

    /// Error codes that mean the user's plan, not the server, said no (Android `PlanErrorCodes`).
    /// Other 429s (RATE_LIMIT_EXCEEDED, USER_RATE_LIMIT_EXCEEDED, AI_QUOTA_EXCEEDED,
    /// AI_BUDGET_EXCEEDED, daily write caps …) are "busy, try again later", not an upgrade prompt.
    static let planLimitCodes: Set<String> = [
        "WORD_LIMIT_REACHED", "TEXT_TOO_LONG_FOR_PLAN", "PREMIUM_REQUIRED",
        // What older servers sent for WORD_LIMIT_REACHED.
        "TOKEN_QUOTA_EXCEEDED", "QUOTA_EXCEEDED",
    ]
    static let wordLimitCodes: Set<String> = ["WORD_LIMIT_REACHED", "TOKEN_QUOTA_EXCEEDED", "QUOTA_EXCEEDED"]

    /// The plan's limit (words used up, text too long for the plan, Premium needed): the UI
    /// explains it and may offer Upgrade. Decided by the error code, never by the status alone.
    public var isPlanLimit: Bool {
        if case .server(let code, _, _, _) = self { return Self.planLimitCodes.contains(code) }
        return false
    }

    /// Kept for callers written before `isPlanLimit`; same meaning.
    public var isQuotaOrPlanLimit: Bool { isPlanLimit }

    /// The server is busy or rate-limiting (a 429 that is not a plan limit): try again later.
    public var isTryLater: Bool {
        if case .server(_, _, let status, _) = self { return status == 429 && !isPlanLimit }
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
        if case .server(let code, _, let status, let scope) = self {
            return status == 429 && scope == "extras" && Self.wordLimitCodes.contains(code)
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
