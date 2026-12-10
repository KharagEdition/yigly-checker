import Foundation

public enum APIError: Error, Equatable, LocalizedError {
    /// No tokens in the shared Keychain — the user must sign in in the Yigly app.
    case notSignedIn
    /// The backend answered with its error envelope ({ success:false, error:{ code, message } }).
    /// `scope` is `error.details.scope` ("extras" for the Free plan's extra-words limit).
    case server(code: String, message: String, status: Int, scope: String? = nil)
    case network(String)
    case decoding(String)
    /// An AI action could not reach the server, and its one silent repeat could not either
    /// (no connection, dropped, the client's time limit). Thrown only by AI actions (`AIRetry`).
    case unreachable

    public var errorDescription: String? {
        switch self {
        case .notSignedIn:
            return "Open the Yigly Checker app and sign in first."
        case .server(_, let message, _, _):
            return message
        case .network:
            return "No connection. Check your internet and try again."
        case .unreachable:
            return AIRetry.networkMessage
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

    /// 422 LANGUAGE_NOT_AVAILABLE: the AI actions are not on for Tibetan yet (waiting for a native
    /// reviewer). Shown as a notice with no retry; nothing was charged.
    public var isLanguageNotAvailable: Bool {
        if case .server(let code, _, _, _) = self { return code == "LANGUAGE_NOT_AVAILABLE" }
        return false
    }

    /// 404 NOT_FOUND from a route that exists: e.g. a tone or assistant id no longer in the account's
    /// list (deleted on another device).
    public var isNotFound: Bool {
        if case .server(let code, _, let status, _) = self { return status == 404 && code == "NOT_FOUND" }
        return false
    }

    /// 403 FEATURE_NOT_AVAILABLE: the server has this action switched off (Honorific until a
    /// native reviewer approves it). The app hides it.
    public var isFeatureNotAvailable: Bool {
        if case .server(let code, _, _, _) = self { return code == "FEATURE_NOT_AVAILABLE" }
        return false
    }
}

/// 503 `RULES_BUSY` from `POST /v1/grammar/quick`: the server's English rules (one Harper worker)
/// could not read the text in time. Not "no mistakes": the caller caches nothing and asks again no
/// sooner than `retryAfterSeconds` (the `Retry-After` header, else `error.details.retryAfterSeconds`,
/// else 5). Thrown only by `APIClient.quickCheck`; `error` is the plain server error.
public struct RulesBusyError: Error, Equatable, LocalizedError {
    public static let code = "RULES_BUSY"
    /// Used when the server names no wait.
    public static let defaultRetryAfterSeconds = 5
    /// A wait longer than this from the server is cut to it (the client backs off at most 5 minutes).
    public static let maxRetryAfterSeconds = 300

    public let retryAfterSeconds: Int
    public let error: APIError

    public init(retryAfterSeconds: Int, error: APIError) {
        self.retryAfterSeconds = min(max(retryAfterSeconds, 0), Self.maxRetryAfterSeconds)
        self.error = error
    }

    public var errorDescription: String? { error.errorDescription }

    /// `Retry-After` in seconds (`"5"`); nil when missing or not a whole number of seconds (an HTTP
    /// date is not used by our server).
    static func seconds(fromHeader value: String?) -> Int? {
        guard let value = value?.trimmingCharacters(in: .whitespaces), !value.isEmpty,
              value.allSatisfy(\.isASCII), let n = Int(value), n >= 0 else { return nil }
        return n
    }
}
