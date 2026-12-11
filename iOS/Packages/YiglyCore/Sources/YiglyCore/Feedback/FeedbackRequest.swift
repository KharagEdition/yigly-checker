import Foundation

/// `POST /v1/feedback` (docs/design/FEEDBACK-AND-TRACKING.md, Part 1).
/// Field names and limits match `backend/src/modules/feedback/feedback.schema.ts`,
/// which rejects unknown fields, so nil values are left out of the JSON.
public struct FeedbackRequest: Encodable, Equatable, Sendable {

    public enum Feature: String, CaseIterable, Sendable {
        case grammar, tone, translation, humanize, content, keyboard, general
    }

    public enum Rating: String, Sendable {
        case up, down
    }

    /// `issues[]`, in the order the chips show.
    public enum Issue: String, CaseIterable, Sendable {
        case wrongCorrection = "wrong_correction"
        case missedError = "missed_error"
        case wrongTranslation = "wrong_translation"
        case changedMeaning = "changed_meaning"
        case unnatural
        case badTibetan = "bad_tibetan"
        case wrongLanguage = "wrong_language"
        case tooSlow = "too_slow"
        case offensive
        case appBug = "app_bug"
        case other

        /// The chips for a feature (table 1.3). Keyboard and general use the last column.
        public static func choices(for feature: Feature) -> [Issue] {
            switch feature {
            case .grammar:
                return [.wrongCorrection, .missedError, .changedMeaning, .badTibetan, .tooSlow, .other]
            case .tone, .humanize:
                return [.changedMeaning, .unnatural, .badTibetan, .wrongLanguage, .tooSlow, .offensive, .other]
            case .translation:
                return [.wrongTranslation, .changedMeaning, .unnatural, .badTibetan, .wrongLanguage,
                        .tooSlow, .offensive, .other]
            case .content:
                return [.unnatural, .badTibetan, .wrongLanguage, .tooSlow, .offensive, .other]
            case .keyboard, .general:
                return [.tooSlow, .appBug, .other]
            }
        }

        /// The grammar chips of "Report a problem with this check" (1.5): `missed_error` first.
        public static let checkReportChoices: [Issue] =
            [.missedError, .wrongCorrection, .changedMeaning, .badTibetan, .tooSlow, .other]
    }

    /// The grammar suggestion a "Wrong suggestion?" report is about.
    public struct Suggestion: Encodable, Equatable, Sendable {
        public let original: String?
        public let replacement: String?
        public let type: String?

        public init(original: String?, replacement: String?, type: String?) {
            self.original = original.map { String($0.prefix(Limits.suggestionText)) }
            self.replacement = replacement.map { String($0.prefix(Limits.suggestionText)) }
            self.type = type.map { String($0.prefix(40)) }
        }
    }

    /// What the user did with a suggestion of the check being reported (1.5).
    public enum SuggestionStatus: String, Sendable {
        /// Still shown.
        case pending
        case accepted
        case dismissed
    }

    /// One entry of the full check report, `suggestions[]`.
    public struct CheckSuggestion: Encodable, Equatable, Sendable {
        public let original: String?
        public let replacement: String?
        public let type: String?
        public let status: SuggestionStatus

        public init(original: String?, replacement: String?, type: String?, status: SuggestionStatus) {
            self.original = original.map { String($0.prefix(Limits.suggestionText)) }
            self.replacement = replacement.map { String($0.prefix(Limits.suggestionText)) }
            self.type = type.map { String($0.prefix(40)) }
            self.status = status
        }

        private enum CodingKeys: String, CodingKey { case original, replacement, type, status }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encodeIfPresent(original, forKey: .original)
            try c.encodeIfPresent(replacement, forKey: .replacement)
            try c.encodeIfPresent(type, forKey: .type)
            try c.encode(status.rawValue, forKey: .status)
        }
    }

    public enum Limits {
        public static let comment = 2_000
        public static let inputText = 10_000
        public static let outputText = 20_000
        public static let expectedText = 20_000
        public static let suggestions = 200
        public static let documentTitle = 200
        static let suggestionText = 500
        /// Same as the backend's MAX_LANGUAGE_LENGTH: "chinese (traditional)" is 21 characters.
        public static let language = 40
    }

    public var feature: Feature
    public var requestId: String?
    public var rating: Rating?
    public var issues: [Issue]
    public var comment: String?
    public var inputText: String?
    public var outputText: String?
    public var suggestion: Suggestion?
    /// What the user says the result should have been ("What should it be?").
    public var expectedText: String?
    /// The full check report: every suggestion of the check and what the user did with it.
    public var suggestions: [CheckSuggestion]?
    /// The saved document the text belongs to, when there is one (the app; never the keyboard).
    public var documentId: String?
    public var documentTitle: String?
    public var model: String?
    public var provider: String?
    public var language: String?
    public var sourceLanguage: String?
    public var targetLanguage: String?
    public var tone: String?
    public var voice: String?
    public var platform = "ios"
    public var anonId: String?
    public var appVersion: String?
    public var screen: String?

    public init(feature: Feature, call: AICall? = nil, rating: Rating? = nil, issues: [Issue] = [],
                comment: String? = nil, inputText: String? = nil, outputText: String? = nil,
                suggestion: Suggestion? = nil, expectedText: String? = nil,
                suggestions: [CheckSuggestion]? = nil, documentId: String? = nil, documentTitle: String? = nil,
                language: String? = nil, sourceLanguage: String? = nil, targetLanguage: String? = nil,
                tone: String? = nil, voice: String? = nil, screen: String? = nil) {
        self.feature = feature
        self.requestId = call?.requestId
        self.model = call?.model
        self.provider = call?.provider
        self.rating = rating
        self.issues = issues
        self.comment = comment
        self.inputText = inputText
        self.outputText = outputText
        self.suggestion = suggestion
        self.expectedText = expectedText
        self.suggestions = suggestions
        self.documentId = documentId
        self.documentTitle = documentTitle
        self.language = language
        self.sourceLanguage = sourceLanguage
        self.targetLanguage = targetLanguage
        self.tone = tone
        self.voice = voice
        self.screen = screen
    }

    /// Something the server will accept: a rating, an issue or a comment.
    public var hasContent: Bool { rating != nil || !issues.isEmpty || trimmedComment != nil }

    private var trimmedComment: String? {
        let text = comment?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return text.isEmpty ? nil : String(text.prefix(Limits.comment))
    }

    private enum CodingKeys: String, CodingKey {
        case feature, requestId, rating, issues, comment, inputText, outputText, suggestion
        case expectedText, suggestions, documentId, documentTitle
        case model, provider, language, sourceLanguage, targetLanguage, tone, voice
        case platform, anonId, appVersion, screen
    }

    /// Trims to the server's limits; empty strings, an empty `issues` and an empty
    /// `suggestions` are left out.
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        func put(_ value: String?, _ key: CodingKeys, max: Int) throws {
            let text = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if !text.isEmpty { try c.encode(String(text.prefix(max)), forKey: key) }
        }
        /// User text keeps its spacing; only an all-blank value is dropped.
        func putText(_ value: String?, _ key: CodingKeys, max: Int) throws {
            guard let value, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
            try c.encode(String(value.prefix(max)), forKey: key)
        }
        try c.encode(feature.rawValue, forKey: .feature)
        try put(requestId, .requestId, max: 64)
        try c.encodeIfPresent(rating?.rawValue, forKey: .rating)
        if !issues.isEmpty { try c.encode(issues.map(\.rawValue), forKey: .issues) }
        try c.encodeIfPresent(trimmedComment, forKey: .comment)
        try putText(inputText, .inputText, max: Limits.inputText)
        try putText(outputText, .outputText, max: Limits.outputText)
        try c.encodeIfPresent(suggestion, forKey: .suggestion)
        try putText(expectedText, .expectedText, max: Limits.expectedText)
        if let suggestions, !suggestions.isEmpty {
            try c.encode(Array(suggestions.prefix(Limits.suggestions)), forKey: .suggestions)
        }
        try put(documentId, .documentId, max: 64)
        try put(documentTitle, .documentTitle, max: Limits.documentTitle)
        try put(model, .model, max: 80)
        try put(provider, .provider, max: 40)
        try put(language, .language, max: Limits.language)
        try put(sourceLanguage, .sourceLanguage, max: Limits.language)
        try put(targetLanguage, .targetLanguage, max: Limits.language)
        try put(tone, .tone, max: 40)
        try put(voice, .voice, max: 40)
        try c.encode(platform, forKey: .platform)
        try put(anonId, .anonId, max: 64)
        try put(appVersion, .appVersion, max: 30)
        try put(screen, .screen, max: 60)
    }
}
