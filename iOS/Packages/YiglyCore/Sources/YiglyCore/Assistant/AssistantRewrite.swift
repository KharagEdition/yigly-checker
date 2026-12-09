import Foundation

// The keyboard ✨ panel's Rewrite and Humanize logic (docs/design/ASSISTANT.md).
// Pure value types so the rules are tested here; the keyboard only draws them
// and sends the requests they hand back.

// MARK: - Rewrite styles

/// The nine Rewrite tiles, in the spec's order (3 × 3 grid).
public enum RewriteStyle: String, CaseIterable, Identifiable, Sendable {
    case improve, formal, simple, friendly, shorter, longer, academic, funny, standard

    public var id: String { rawValue }

    /// Tile label: the English key the keyboard shows in the app language.
    public var title: String {
        switch self {
        case .improve: return "Improve"
        case .formal: return "Formal"
        case .simple: return "Simple"
        case .friendly: return "Friendly"
        case .shorter: return "Shorter"
        case .longer: return "Longer"
        case .academic: return "Academic"
        case .funny: return "Funny"
        case .standard: return "Standard"
        }
    }

    /// The `/v1/tone/adjust` tone; nil for Improve, which is the grammar check's corrected text.
    public var tone: Tone? { Tone(rawValue: rawValue) }

    /// Tones spend the Free plan's extra words; Improve (grammar) is free.
    public var usesExtras: Bool { tone != nil }

    public init(_ tone: Tone) {
        // Every Tone has a tile of the same name.
        self = RewriteStyle(rawValue: tone.rawValue)!
    }
}

// MARK: - Rewrite state

/// What the Rewrite tab shows and which request it needs next.
///
/// - Opening selects the saved style but sends nothing ("Tap a style to rewrite your text.").
/// - Tapping a tile runs it — also the already-selected one — unless that style
///   already has results for this text, which are shown again without a request.
/// - "3 more versions" runs the selected style again with `fresh: true`.
/// - Results are kept per style until the text changes.
/// - When the Free extras are used up, tone tiles are disabled; Improve still runs.
public struct AssistantRewriteState: Equatable, Sendable {

    /// Results for one style: the versions and the one the user chose.
    public struct Versions: Equatable, Sendable {
        public let texts: [String]
        public private(set) var chosen: Int
        /// The AI call that produced these versions (for feedback).
        public let call: AICall?

        public init(texts: [String], chosen: Int = 0, call: AICall? = nil) {
            self.texts = texts
            self.chosen = texts.indices.contains(chosen) ? chosen : 0
            self.call = call
        }

        public var chosenText: String? { texts.indices.contains(chosen) ? texts[chosen] : nil }

        mutating func choose(_ index: Int) {
            if texts.indices.contains(index) { chosen = index }
        }
    }

    /// A request the panel must send.
    public struct Request: Equatable, Sendable {
        public let style: RewriteStyle
        public let text: String
        /// "3 more versions" (tones only).
        public let fresh: Bool

        public init(style: RewriteStyle, text: String, fresh: Bool = false) {
            self.style = style
            self.text = text
            self.fresh = fresh
        }
    }

    public enum Status: Equatable, Sendable {
        /// Nothing run yet for the selected style: "Tap a style to rewrite your text."
        case hint
        /// Show skeleton cards.
        case running
        case results(Versions)
        /// Improve found nothing to change.
        case unchanged
        /// Free extras used up and a tone style is selected: notice card + Upgrade.
        case locked
        case failed(String)
    }

    public private(set) var selected: RewriteStyle
    /// The style whose request is in flight, if any.
    public private(set) var running: RewriteStyle?
    public private(set) var extrasLocked: Bool
    /// The text the cached results belong to.
    public private(set) var text: String?
    private var cache: [RewriteStyle: Versions] = [:]
    private var failure: Failure?

    private struct Failure: Equatable, Sendable {
        let style: RewriteStyle
        let message: String
    }

    public init(preferred tone: Tone = .simple, extrasLocked: Bool = false) {
        self.selected = RewriteStyle(tone)
        self.extrasLocked = extrasLocked
    }

    // MARK: Reading

    public var status: Status {
        if running == selected { return .running }
        if selected.usesExtras && extrasLocked { return .locked }
        if let failure, failure.style == selected { return .failed(failure.message) }
        if let versions = cache[selected] {
            return versions.texts.isEmpty ? .unchanged : .results(versions)
        }
        return .hint
    }

    /// Results already fetched for `style` and the current text.
    public func versions(for style: RewriteStyle) -> Versions? { cache[style] }

    /// The text **Use** inserts; nil disables Use.
    public var chosenText: String? {
        guard running != selected, case .results(let versions) = status else { return nil }
        return versions.chosenText
    }

    public func isEnabled(_ style: RewriteStyle) -> Bool { !(extrasLocked && style.usesExtras) }

    /// "↻ 3 more {Style} versions" shows for tone results only.
    public var canAskForMore: Bool {
        guard selected.usesExtras, !extrasLocked, running == nil else { return false }
        if case .results = status { return true }
        return false
    }

    // MARK: Transitions

    /// Opening the panel or tab: re-selects the saved style, sends nothing. Results
    /// for the same text are kept; a different text drops them.
    public mutating func open(preferred tone: Tone, text: String?) {
        running = nil
        sourceChanged(to: text)
        if cache.isEmpty { selected = RewriteStyle(tone) }
    }

    /// The user tapped a tile. Returns the request to send, or nil when the style is
    /// locked or already has results for this text.
    public mutating func tap(_ style: RewriteStyle, text: String) -> Request? {
        sourceChanged(to: text)
        selected = style
        running = nil
        if failure?.style == style { failure = nil }
        guard isEnabled(style), cache[style] == nil else { return nil }
        running = style
        return Request(style: style, text: text)
    }

    /// "3 more versions" for the selected tone. Nil when not offered.
    public mutating func moreVersions(text: String) -> Request? {
        guard canAskForMore else { return nil }
        if text != self.text { return tap(selected, text: text) }
        failure = nil
        running = selected
        return Request(style: selected, text: text, fresh: true)
    }

    /// A request came back. Ignored if the user has since tapped something else or the text changed.
    /// For Improve pass the grammar check's corrected text; it counts as unchanged when equal to the source.
    public mutating func finish(_ request: Request, texts: [String], call: AICall? = nil) {
        guard running == request.style, request.text == text else { return }
        running = nil
        // Model text is untrusted: no hidden characters, newlines only if the source had them.
        var versions = texts.map { ModelText.clean($0, replacing: request.text).trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        if request.style == .improve {
            let source = request.text.trimmingCharacters(in: .whitespacesAndNewlines)
            versions.removeAll { $0 == source }
        } else if versions.isEmpty {
            failure = Failure(style: request.style, message: "No versions came back. Try again.")
            return
        }
        cache[request.style] = Versions(texts: versions, call: call)
    }

    /// A request failed. `extrasLimit` (429, scope "extras") locks the tone tiles.
    public mutating func fail(_ request: Request, message: String, extrasLimit: Bool = false) {
        guard running == request.style else { return }
        running = nil
        if extrasLimit && request.style.usesExtras {
            extrasLocked = true
        } else {
            failure = Failure(style: request.style, message: message)
        }
    }

    /// The panel stopped waiting (closed, switched tab).
    public mutating func cancel() {
        running = nil
    }

    /// Tap a result card.
    public mutating func choose(_ index: Int) {
        cache[selected]?.choose(index)
    }

    /// From `GET /v1/user/quota` (`words.extras`).
    public mutating func setExtrasLocked(_ locked: Bool) {
        extrasLocked = locked
    }

    /// After **Use** the text is different, so the results no longer apply.
    public mutating func used() {
        cache = [:]
        failure = nil
        running = nil
        text = nil
    }

    private mutating func sourceChanged(to text: String?) {
        guard text != self.text else { return }
        cache = [:]
        failure = nil
        self.text = text
    }
}

// MARK: - Humanize voices

/// The Humanize tab's voice chips.
public enum HumanizeChoice: String, CaseIterable, Identifiable, Sendable {
    case natural, scholar, storyteller, concise, myVoice

    public var id: String { rawValue }

    /// A shorter sample gives the model too little to copy (backend `MIN_VOICE_SAMPLE_LENGTH`).
    public static let minVoiceSampleLength = 50

    /// Chip label: the English key the keyboard shows in the app language.
    public var title: String {
        switch self {
        case .natural: return "Natural"
        case .scholar: return "Scholar"
        case .storyteller: return "Storyteller"
        case .concise: return "Concise"
        case .myVoice: return "My voice"
        }
    }

    public var voice: HumanizeVoice {
        switch self {
        case .natural: return .natural
        case .scholar: return .scholar
        case .storyteller: return .storyteller
        case .concise: return .concise
        case .myVoice: return .custom
        }
    }

    /// Whether this voice can run with the saved `preferences.voiceSample`.
    public func isReady(voiceSample: String?) -> Bool {
        self != .myVoice || Self.usableSample(voiceSample) != nil
    }

    /// The trimmed sample if it is long enough, else nil.
    public static func usableSample(_ sample: String?) -> String? {
        guard let trimmed = sample?.trimmingCharacters(in: .whitespacesAndNewlines),
              trimmed.count >= minVoiceSampleLength else { return nil }
        return trimmed
    }
}

// MARK: - Plan facts the panel needs

public extension Quota {
    /// Free plan: `words.extras` (Rewrite / Translate / Write) used up for today.
    var extrasExhausted: Bool {
        guard let extras = words?.extras else { return false }
        return extras.isExceeded || extras.remaining <= 0
    }

    /// Humanize is Premium-only.
    var isPremium: Bool { PlanSummary.Plan(plan) == .premium }
}
