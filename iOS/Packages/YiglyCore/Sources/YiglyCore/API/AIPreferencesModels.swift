import Foundation

// My tones, grammar notes and My assistants (KEYBOARD-FEATURE-PLAN.md A4, A5; Premium).
// Saved with the account (`/v1/user/ai-preferences`) so they work on every device.

/// A tone the user wrote ("polite, short, for customers"); a chip in Rewrite.
public struct CustomTone: Codable, Equatable, Identifiable, Sendable {
    /// Set by the server; nil for a new tone in a PUT.
    public var id: String?
    public var name: String
    public var instruction: String

    public init(id: String? = nil, name: String, instruction: String) {
        self.id = id
        self.name = name
        self.instruction = instruction
    }
}

/// An assistant the user made, or picked from the ready list (`presetId`); a chip in More.
public struct CustomAssistant: Codable, Equatable, Identifiable, Sendable {
    /// The icons the server accepts.
    public static let icons = ["sparkle", "caption", "letter", "notes", "mail", "summary", "explain", "pen",
                               "list", "chat"]

    public var id: String?
    public var name: String
    /// One of `icons`.
    public var icon: String
    /// Empty when `presetId` is set (the server has the preset's instruction).
    public var instruction: String
    public var presetId: String?

    public init(id: String? = nil, name: String, icon: String = "sparkle", instruction: String = "",
                presetId: String? = nil) {
        self.id = id
        self.name = name
        self.icon = icon
        self.instruction = instruction
        self.presetId = presetId
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        icon = try c.decodeIfPresent(String.self, forKey: .icon) ?? "sparkle"
        instruction = try c.decodeIfPresent(String.self, forKey: .instruction) ?? ""
        presetId = try c.decodeIfPresent(String.self, forKey: .presetId)
    }

    enum CodingKeys: String, CodingKey { case id, name, icon, instruction, presetId }
}

/// `GET /v1/user/ai-preferences` (any plan) and the answer to `PUT`.
public struct AIPreferences: Codable, Equatable, Sendable {
    public struct Limits: Codable, Equatable, Sendable {
        public var tones = 10
        public var toneName = 30
        public var instruction = 300
        public var grammarNotes = 300
        public var assistants = 20
        public var assistantName = 30
        public var assistantInstruction = 500

        public init() {}

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            let d = Limits()
            tones = try c.decodeIfPresent(Int.self, forKey: .tones) ?? d.tones
            toneName = try c.decodeIfPresent(Int.self, forKey: .toneName) ?? d.toneName
            instruction = try c.decodeIfPresent(Int.self, forKey: .instruction) ?? d.instruction
            grammarNotes = try c.decodeIfPresent(Int.self, forKey: .grammarNotes) ?? d.grammarNotes
            assistants = try c.decodeIfPresent(Int.self, forKey: .assistants) ?? d.assistants
            assistantName = try c.decodeIfPresent(Int.self, forKey: .assistantName) ?? d.assistantName
            assistantInstruction = try c.decodeIfPresent(Int.self, forKey: .assistantInstruction) ?? d.assistantInstruction
        }

        enum CodingKeys: String, CodingKey {
            case tones, toneName, instruction, grammarNotes, assistants, assistantName, assistantInstruction
        }
    }

    public var tones: [CustomTone]
    public var grammarNotes: String
    public var assistants: [CustomAssistant]
    public var limits: Limits
    /// The account is Premium (My tones and My assistants run only then).
    public var premium: Bool

    public init(tones: [CustomTone] = [], grammarNotes: String = "", assistants: [CustomAssistant] = [],
                limits: Limits = Limits(), premium: Bool = false) {
        self.tones = tones
        self.grammarNotes = grammarNotes
        self.assistants = assistants
        self.limits = limits
        self.premium = premium
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        tones = try c.decodeIfPresent([CustomTone].self, forKey: .tones) ?? []
        grammarNotes = try c.decodeIfPresent(String.self, forKey: .grammarNotes) ?? ""
        assistants = try c.decodeIfPresent([CustomAssistant].self, forKey: .assistants) ?? []
        limits = try c.decodeIfPresent(Limits.self, forKey: .limits) ?? Limits()
        premium = try c.decodeIfPresent(Bool.self, forKey: .premium) ?? false
    }

    enum CodingKeys: String, CodingKey { case tones, grammarNotes, assistants, limits, premium }

    /// The tones the keyboard can run: Premium, saved (with an id), with a name.
    public var runnableTones: [CustomTone] {
        guard premium else { return [] }
        return tones.filter { $0.id?.isEmpty == false && !$0.name.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    /// The assistants the keyboard can run: Premium, saved, with a name.
    public var runnableAssistants: [CustomAssistant] {
        guard premium else { return [] }
        return assistants.filter { $0.id?.isEmpty == false && !$0.name.trimmingCharacters(in: .whitespaces).isEmpty }
    }
}

/// `PUT /v1/user/ai-preferences` (Premium): each field given replaces the stored one; nil fields are
/// left out and kept.
public struct AIPreferencesUpdate: Encodable, Equatable, Sendable {
    public var tones: [CustomTone]?
    public var grammarNotes: String?
    public var assistants: [CustomAssistant]?

    public init(tones: [CustomTone]? = nil, grammarNotes: String? = nil, assistants: [CustomAssistant]? = nil) {
        self.tones = tones
        self.grammarNotes = grammarNotes
        self.assistants = assistants
    }
}

/// `GET /v1/assist/presets`: the ready-made assistants.
public struct AssistantPreset: Decodable, Equatable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let icon: String
    public let description: String
    /// ["en"], ["bo"] or ["en", "bo"].
    public let languages: [String]
}

// MARK: - Running them

struct CustomToneRequest: Encodable, Equatable {
    let text: String
    let toneId: String
    let variations: Int
    /// Sent only when true.
    let fresh: Bool?

    init(text: String, toneId: String, variations: Int = 3, fresh: Bool = false) {
        self.text = text
        self.toneId = toneId
        self.variations = variations
        self.fresh = fresh ? true : nil
    }
}

/// `POST /v1/tone/custom`: as `/v1/tone/adjust`, with `tone` = the tone's name and its `toneId`.
public struct CustomToneResponse: AIResponse, Sendable {
    public let tone: String?
    public let toneId: String?
    public let variations: [String]
    let meta: AIMeta?
    public internal(set) var call: AICall? = nil

    enum CodingKeys: String, CodingKey { case tone, toneId, variations, meta }
}

/// What `POST /v1/assist/run` runs.
public enum AssistantTarget: Hashable, Sendable {
    /// One of the user's assistants (`CustomAssistant.id`).
    case assistant(String)
    /// A ready-made one (`AssistantPreset.id`).
    case preset(String)
}

/// `POST /v1/assist/run`: exactly one of `assistantId` / `presetId` (the other is left out).
struct AssistRunRequest: Encodable, Equatable {
    let text: String
    let assistantId: String?
    let presetId: String?
    let language: String

    init(text: String, target: AssistantTarget, language: String = "auto") {
        self.text = text
        self.language = language
        switch target {
        case .assistant(let id): assistantId = id; presetId = nil
        case .preset(let id): assistantId = nil; presetId = id
        }
    }
}
