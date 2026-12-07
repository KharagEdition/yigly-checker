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
