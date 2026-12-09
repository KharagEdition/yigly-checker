import Foundation

// Wire types for the backend. Field names match the backend zod schemas and the
// Android DTOs (Android/YiglyChecker/.../data/remote/dto), which are proven
// against the live API. Every response is wrapped in { success, data }.

struct APIEnvelope<T: Decodable>: Decodable {
    let success: Bool
    let data: T?
}

struct APIErrorEnvelope: Decodable {
    struct Body: Decodable {
        let code: String
        let message: String
        let statusCode: Int?
        let details: Details?
    }
    /// `error.details` — only the fields the apps use.
    struct Details: Decodable {
        /// "extras" on a 429 when only the Free plan's Rewrite/Translate/Write words are used up.
        let scope: String?
        /// Seconds to wait on a 503 RULES_BUSY (also sent as the `Retry-After` header).
        let retryAfterSeconds: Int?
    }
    let error: Body?
}

// MARK: - Auth

/// POST /v1/auth/login. `name` is sent only when there is one: after email sign-up
/// the first Firebase token may not carry the display name yet (SIGN_IN.md).
struct LoginRequest: Encodable, Equatable {
    let firebaseToken: String
    let fcmToken: String?
    let name: String?

    init(firebaseToken: String, fcmToken: String? = nil, name: String? = nil) {
        self.firebaseToken = firebaseToken
        self.fcmToken = fcmToken
        let trimmed = name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.name = trimmed.isEmpty ? nil : trimmed
    }

    private enum CodingKeys: String, CodingKey { case firebaseToken, fcmToken, name }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(firebaseToken, forKey: .firebaseToken)
        try container.encodeIfPresent(fcmToken, forKey: .fcmToken)
        try container.encodeIfPresent(name, forKey: .name)
    }
}

public struct BackendUser: Codable, Equatable, Sendable {
    public let uid: String
    public let email: String?
    public let name: String?
    public let picture: String?
}

public struct LoginResponse: Decodable, Sendable {
    public let accessToken: String
    public let refreshToken: String
    public let user: BackendUser?
}

/// DELETE /v1/user. `firebaseToken` must come from a sign-in made just now.
struct DeleteAccountRequest: Encodable {
    let firebaseToken: String
}

struct RefreshRequest: Encodable {
    let refreshToken: String
}

struct RefreshResponse: Decodable {
    let accessToken: String
    /// Sent when the server rotates refresh tokens; replaces the stored one.
    let refreshToken: String?
}

// MARK: - Grammar (POST /v1/grammar/check-v2)

struct GrammarCheckRequest: Encodable {
    let text: String
    let language: String
    /// Personal dictionary words that occur in `text` (≤ 200); nil (left out) when there are none.
    var dictionary: [String]? = nil
    /// When the AI call fails, the server may answer with its grammar rules instead
    /// (`fallback: "rules"`, words refunded). Sent only by callers that read `fallback`
    /// (Review): a caller that doesn't would take an empty rules answer for "all good".
    var allowRulesFallback: Bool? = nil
}

/// POST /v1/grammar/quick (the server's rules only). `dictionary` as in `GrammarCheckRequest`.
struct QuickCheckRequest: Encodable {
    let text: String
    var dictionary: [String]? = nil
}

public struct GrammarCorrection: Decodable, Hashable, Identifiable, Sendable {
    public let errorType: String
    public let original: String
    public let replacement: String
    /// UTF-16 offsets into the text the server checked — that is, our text after
    /// trimming, NFC normalization and control-character removal. Use
    /// `CorrectionLocator` instead of trusting these directly.
    public let startIndex: Int
    public let endIndex: Int
    public let explanation: String
    public let confidence: Double?
    /// Corrections with the same group are applied together; dropping one (personal dictionary)
    /// drops the group.
    public let groupId: String?
    /// Set on this device only, never by the server: the fix is a choice, not a sure fix (a
    /// spelling alert, `SpellingAlerts`). The words to pick from, best first; the first is
    /// `replacement`. "Accept all" leaves a choice alone.
    public var options: [String]? = nil

    public var id: String { "\(startIndex):\(endIndex):\(original)>\(replacement)" }

    enum CodingKeys: String, CodingKey {
        case errorType = "error_type"
        case original, replacement
        case startIndex = "start_index"
        case endIndex = "end_index"
        case explanation, confidence
        case groupId = "group_id"
    }

    public init(errorType: String, original: String, replacement: String,
                startIndex: Int, endIndex: Int, explanation: String, confidence: Double? = nil,
                groupId: String? = nil, options: [String]? = nil) {
        self.errorType = errorType
        self.original = original
        self.replacement = replacement
        self.startIndex = startIndex
        self.endIndex = endIndex
        self.explanation = explanation
        self.confidence = confidence
        self.groupId = groupId
        self.options = options
    }
}

public struct GrammarCheckResponse: AIResponse, Sendable {
    public let original: String
    public let corrected: String
    public let isCorrect: Bool
    public let language: String
    /// `internal(set)`: the personal dictionary filter drops the ones that touch a user's word.
    public internal(set) var corrections: [GrammarCorrection]
    /// "languagetool" | "llm+diff" | "rules" — present on check-v2.
    public let engine: String?
    let meta: AIMeta?
    /// "rules": the AI was down and the server answered with its grammar rules (no words charged).
    /// Only when the request opted in. Older servers leave it out.
    public var fallback: String? = nil
    /// Request id and model of this result (for feedback); set by `APIClient`.
    public internal(set) var call: AICall? = nil

    enum CodingKeys: String, CodingKey {
        case original, corrected, isCorrect, language, corrections, engine, meta, fallback
    }

    /// The AI did not read this text: the server's rules answered because the AI was down.
    public var isRulesFallback: Bool { fallback == "rules" }
}

// MARK: - Tone (POST /v1/tone/adjust)

public enum Tone: String, CaseIterable, Sendable {
    case standard, formal, simple, friendly, academic, funny, shorter, longer
}

struct ToneRequest: Encodable {
    let text: String
    let tone: String
    let language: String
    let variations: Int
    /// "3 more versions": skip the server's cache. Sent only when true (nil is left out).
    let fresh: Bool?

    init(text: String, tone: String, language: String, variations: Int, fresh: Bool = false) {
        self.text = text
        self.tone = tone
        self.language = language
        self.variations = variations
        self.fresh = fresh ? true : nil
    }
}

public struct ToneResponse: AIResponse, Sendable {
    public let tone: String
    public let variations: [String]
    let meta: AIMeta?
    public internal(set) var call: AICall? = nil

    enum CodingKeys: String, CodingKey { case tone, variations, meta }
}

// MARK: - Translation (POST /v1/translation/translate)

struct TranslateRequest: Encodable {
    let text: String
    let targetLang: String
    let sourceLang: String
}

public struct TranslateResponse: AIResponse, Sendable {
    public let translated: String
    public let sourceLang: String?
    public let targetLang: String?
    public let notes: String?
    let meta: AIMeta?
    public internal(set) var call: AICall? = nil

    enum CodingKeys: String, CodingKey { case translated, sourceLang, targetLang, notes, meta }
}

// MARK: - Humanize (POST /v1/humanize, paid tier)

public enum HumanizeVoice: String, CaseIterable, Sendable {
    /// `custom` copies the style of `voiceSample` ("My voice", at least 50 characters).
    case natural, scholar, storyteller, concise, custom
}

struct HumanizeRequest: Encodable {
    let text: String
    let voice: String
    /// Only with `custom`; nil is left out.
    let voiceSample: String?
    let language: String
}

public struct HumanizeResponse: AIResponse, Sendable {
    public let humanized: String
    public let voice: String?
    let meta: AIMeta?
    public internal(set) var call: AICall? = nil

    enum CodingKeys: String, CodingKey { case humanized, voice, meta }
}

// MARK: - Feedback (POST /v1/feedback)

struct FeedbackResponse: Decodable {
    let id: String
}
