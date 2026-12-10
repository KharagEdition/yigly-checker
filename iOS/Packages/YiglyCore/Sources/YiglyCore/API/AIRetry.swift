import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Timeout plan Step 1: how an AI action (grammar check, Rewrite, Translate, Humanize, Reply,
/// More, My tones, My assistants) waits, repeats and fails.
///
/// - Each user action gets ONE `Idempotency-Key` (a random UUID v4, never made from the text).
///   The automatic repeat sends the same key and the same body, so the server charges it once.
///   A new action, including the user tapping "Try again", calls the client again: a new key.
/// - Each attempt has a whole-call time limit: 20 s for a short text (≤ 500 UTF-16 characters, as
///   the other apps count), 30 s (the old limit) for a longer one.
/// - When an attempt fails because the connection or the AI failed, it is repeated once, silently,
///   after about 1 s. Never on another 4xx (sign-in, plan limit, validation, too long), never after
///   the user cancelled, never more than once.
/// - When the repeat fails too, the error says which kind it was (`networkMessage` or
///   `aiSlowMessage`). Plan, sign-in and other errors keep their own message.
public enum AIRetry {
    /// The header the backend reads (timeout plan Step 1 backend contract).
    public static let idempotencyHeader = "Idempotency-Key"
    /// One repeat at most.
    public static let maxRepeats = 1

    /// No connection, the connection dropped, the client's time limit, or no HTTP answer.
    public static let networkMessage = "Couldn't reach Yigly. Check your connection and try again."
    /// 502/503/504 or one of the server's AI_* codes.
    public static let aiSlowMessage = "The AI was slow to answer. Please try again."

    /// Server codes that mean the AI was slow or failing.
    static let aiSlowCodes: Set<String> = ["AI_TIMEOUT", "AI_UNAVAILABLE", "AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE"]
    /// Plain gateway answers (the Heroku router, a sleeping dyno) count the same.
    static let gatewayStatuses: Set<Int> = [502, 503, 504]

    public enum FailureKind: Equatable, Sendable {
        /// "Couldn't reach Yigly."
        case network
        /// "The AI was slow to answer."
        case aiSlow
    }

    /// The kind of failure that is worth one silent repeat; nil for everything else (sign-in,
    /// plan limits, validation, 413, an unreadable answer, a cancel).
    public static func kind(of error: Error) -> FailureKind? {
        guard let apiError = error as? APIError else { return nil }
        switch apiError {
        case .network, .unreachable:
            return .network
        case .server(let code, _, let status, _):
            // No HTTP status at all: the answer was not HTTP, nothing came back from the server.
            if status == 0 { return .network }
            if aiSlowCodes.contains(code) || gatewayStatuses.contains(status) { return .aiSlow }
            return nil
        case .notSignedIn, .decoding:
            return nil
        }
    }

    /// Whether to repeat the attempt that failed with `error`, after `repeatsDone` repeats.
    public static func shouldRepeat(_ error: Error, repeatsDone: Int, cancelled: Bool) -> Bool {
        guard !cancelled, repeatsDone < maxRepeats, !(error is CancellationError) else { return false }
        return kind(of: error) != nil
    }

    /// The error to show after the last attempt: the repeatable kinds get the Step 1 message,
    /// keeping the server's code and status (analytics, `isPlanLimit` …); anything else unchanged.
    public static func finalError(_ error: Error) -> Error {
        switch kind(of: error) {
        case .network?:
            return APIError.unreachable
        case .aiSlow?:
            if case .server(let code, _, let status, let scope) = error as? APIError {
                return APIError.server(code: code, message: aiSlowMessage, status: status, scope: scope)
            }
            return error
        case nil:
            return error
        }
    }

    static func nanoseconds(_ seconds: TimeInterval) -> UInt64 {
        UInt64(max(0, seconds) * 1_000_000_000)
    }

    /// Runs `operation`, or throws `AITimeLimitExceeded` when it takes longer than `seconds`
    /// (the operation is cancelled; `URLSession` stops the request). A whole-call limit:
    /// `URLRequest.timeoutInterval` alone only limits the wait between two pieces of the answer.
    static func withTimeLimit<T: Sendable>(_ seconds: TimeInterval,
                                           _ operation: @escaping @Sendable () async throws -> T) async throws -> T {
        try await withThrowingTaskGroup(of: T.self) { group in
            group.addTask { try await operation() }
            group.addTask {
                try await Task.sleep(nanoseconds: AIRetry.nanoseconds(seconds))
                throw AITimeLimitExceeded()
            }
            defer { group.cancelAll() }
            guard let first = try await group.next() else { throw AITimeLimitExceeded() }
            return first
        }
    }
}

/// The time limits and the pause before the repeat. Tests pass short ones.
public struct AIRetryPolicy: Equatable, Sendable {
    /// A text this long or shorter (UTF-16 characters) is "short".
    public var shortTextMaxLength: Int
    public var shortTimeLimit: TimeInterval
    public var longTimeLimit: TimeInterval
    public var repeatDelay: TimeInterval

    public init(shortTextMaxLength: Int = 500, shortTimeLimit: TimeInterval = 20,
                longTimeLimit: TimeInterval = 30, repeatDelay: TimeInterval = 1) {
        self.shortTextMaxLength = shortTextMaxLength
        self.shortTimeLimit = shortTimeLimit
        self.longTimeLimit = longTimeLimit
        self.repeatDelay = repeatDelay
    }

    public static let standard = AIRetryPolicy()

    /// UTF-16 length, as Android (`String.length`), the website and the server count.
    public func timeLimit(for text: String) -> TimeInterval {
        timeLimit(forTextLength: text.utf16.count)
    }

    public func timeLimit(forTextLength length: Int) -> TimeInterval {
        length <= shortTextMaxLength ? shortTimeLimit : longTimeLimit
    }
}

/// The client's own time limit for one attempt ran out.
struct AITimeLimitExceeded: Error, LocalizedError {
    var errorDescription: String? { "The request timed out." }
}

/// One transport answer, so it can leave a child task (`URLResponse` is not marked `Sendable`
/// on every platform). Created and read on one task at a time.
struct TransportAnswer: @unchecked Sendable {
    let data: Data
    let response: URLResponse
}
