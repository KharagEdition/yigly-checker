import Foundation

// Wire types for the AI actions (docs/design/KEYBOARD-FEATURE-PLAN.md A1, A2, A4, A5). Field
// names follow the backend contract; every response is wrapped in { success, data }.

// MARK: - Reply (POST /v1/reply)

/// The Reply tab's mood chips, in the order they show.
public enum ReplyMood: String, CaseIterable, Identifiable, Sendable {
    case positive, neutral, decline, respectful

    public var id: String { rawValue }

    /// Chip label: the English key the keyboard shows in the app language.
    public var title: String {
        switch self {
        case .positive: return "Positive"
        case .neutral: return "Neutral"
        case .decline: return "Decline politely"
        case .respectful: return "Respectful"
        }
    }
}

struct ReplyRequest: Encodable, Equatable {
    /// The message the user received (1…3000 characters).
    let text: String
    let mood: String
    /// What the reply should say (≤ 300); nil is left out.
    let intent: String?
    let language: String
    let variations: Int
    /// "3 more replies": skip the server's cache. Sent only when true (nil is left out).
    let fresh: Bool?

    init(text: String, mood: ReplyMood, intent: String? = nil, language: String = "auto",
         variations: Int = 3, fresh: Bool = false) {
        self.text = text
        self.mood = mood.rawValue
        let trimmed = intent?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.intent = trimmed.isEmpty ? nil : String(trimmed.prefix(ReplySession.maxIntentLength))
        self.language = language
        self.variations = variations
        self.fresh = fresh ? true : nil
    }
}

public struct ReplyResponse: AIResponse, Sendable {
    public let mood: String?
    /// The reply language the server used ("en", "bo", …).
    public let language: String?
    public let replies: [String]
    let meta: AIMeta?
    public internal(set) var call: AICall? = nil

    enum CodingKeys: String, CodingKey { case mood, language, replies, meta }
}

// MARK: - More actions (POST /v1/assist/{action}, GET /v1/assist/capabilities)

/// The More tab's tiles, in the order they show. `honorific` shows only when the server says so.
public enum AssistAction: String, CaseIterable, Identifiable, Sendable {
    case summary, `continue`, explain, honorific

    public var id: String { rawValue }

    /// Tile label: the English key the keyboard shows in the app language.
    public var title: String {
        switch self {
        case .summary: return "Summary"
        case .continue: return "Continue writing"
        case .explain: return "Explain"
        case .honorific: return "Honorific"
        }
    }

    /// What **Use** does with the result.
    public enum Use: Equatable, Sendable {
        /// Put it in place of the text (Summary, Honorific), as Rewrite does.
        case replace
        /// Add it after the text (Continue writing): the result is only the next sentence(s).
        case append
        /// No Use: Copy only (Explain never replaces text).
        case copyOnly
    }

    public var use: Use {
        switch self {
        case .summary, .honorific: return .replace
        case .continue: return .append
        case .explain: return .copyOnly
        }
    }

    /// Continue offers three suggestions (and "3 more"); the others return one result.
    public var variations: Int { self == .continue ? 3 : 1 }
}

/// Honorific's direction toggle (`direction` on the wire).
public enum HonorificDirection: String, CaseIterable, Identifiable, Sendable {
    case toHonorific = "to_honorific"
    case toPlain = "to_plain"

    public var id: String { rawValue }

    /// Chip label: the English key the keyboard shows in the app language.
    public var title: String {
        switch self {
        case .toHonorific: return "To honorific"
        case .toPlain: return "To plain"
        }
    }
}

struct AssistRequest: Encodable, Equatable {
    let text: String
    let language: String
    /// Continue only; nil is left out.
    let variations: Int?
    /// Sent only when true.
    let fresh: Bool?
    /// Honorific only.
    let direction: String?
    /// Explain only: the language of the explanation (the app's UI language).
    let explainIn: String?

    init(action: AssistAction, text: String, language: String = "auto", fresh: Bool = false,
         direction: HonorificDirection = .toHonorific, explainIn: String = "auto") {
        self.text = text
        self.language = language
        self.variations = action == .continue ? action.variations : nil
        self.fresh = fresh ? true : nil
        self.direction = action == .honorific ? direction.rawValue : nil
        self.explainIn = action == .explain ? explainIn : nil
    }
}

public struct AssistResponse: AIResponse, Sendable {
    public let action: String?
    public let language: String?
    public let results: [String]
    let meta: AIMeta?
    public internal(set) var call: AICall? = nil

    enum CodingKeys: String, CodingKey { case action, language, results, meta }
}

/// `GET /v1/assist/capabilities`: what the server has switched on for this account.
public struct AssistCapabilities: Decodable, Equatable, Sendable {
    public let tibetan: Bool
    public let honorific: Bool
    /// The account is Premium: My tones in Rewrite.
    public let customTones: Bool
    /// The account is Premium: My assistants in More.
    public let assistants: Bool

    public init(tibetan: Bool = false, honorific: Bool = false, customTones: Bool = false,
                assistants: Bool = false) {
        self.tibetan = tibetan
        self.honorific = honorific
        self.customTones = customTones
        self.assistants = assistants
    }

    /// A missing field is off.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        tibetan = try c.decodeIfPresent(Bool.self, forKey: .tibetan) ?? false
        honorific = try c.decodeIfPresent(Bool.self, forKey: .honorific) ?? false
        customTones = try c.decodeIfPresent(Bool.self, forKey: .customTones) ?? false
        assistants = try c.decodeIfPresent(Bool.self, forKey: .assistants) ?? false
    }

    enum CodingKeys: String, CodingKey { case tibetan, honorific, customTones, assistants }
}
