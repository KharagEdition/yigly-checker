import Foundation

/// A tile in the ✨ panel's More tab.
public enum MoreTile: Hashable, Sendable {
    case action(AssistAction)
}

/// The keyboard ✨ panel's More tab (KEYBOARD-FEATURE-PLAN.md A2): Summary, Continue writing,
/// Explain and Honorific on the field's text or the selection. Pure value type so the rules are
/// tested here; the keyboard only draws it and sends the requests it hands back.
///
/// - Opening sends nothing. Tapping a tile runs it, unless it has a result for this text already.
/// - Honorific shows only when `GET /v1/assist/capabilities` says `honorific: true`, and hides for
///   good (this session) on 403 `FEATURE_NOT_AVAILABLE`. It has a direction toggle.
/// - Continue writing returns three suggestions (only the next sentence(s)); **Use** appends.
///   "3 more" asks again with `fresh: true`.
/// - Explain is Copy only; Summary and Honorific replace the text, as Rewrite does.
/// - Free extras used up (429 scope `extras`): locked. 422 `LANGUAGE_NOT_AVAILABLE`: a notice with
///   no retry for this text.
public struct AssistSession: Equatable, Sendable {
    /// The notice for 422 `LANGUAGE_NOT_AVAILABLE` (a key in the string tables).
    public static let languageNotAvailableMessage =
        "This action in Tibetan is coming soon. It is waiting for review by a Tibetan speaker."
    /// An explanation is only read and copied, so it may keep its lines; cut to this length.
    public static let maxExplanationLength = 2000

    public struct Results: Equatable, Sendable {
        public let texts: [String]
        public private(set) var chosen: Int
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
        public let tile: MoreTile
        public let text: String
        public let fresh: Bool
        /// Honorific only.
        public let direction: HonorificDirection

        public init(tile: MoreTile, text: String, fresh: Bool = false, direction: HonorificDirection = .toHonorific) {
            self.tile = tile
            self.text = text
            self.fresh = fresh
            self.direction = direction
        }

        public var action: AssistAction? {
            if case .action(let action) = tile { return action }
            return nil
        }
    }

    public enum Status: Equatable, Sendable {
        /// Nothing selected or run yet: "Pick an action."
        case hint
        case running
        case results(Results)
        case languageNotAvailable
        case locked
        case failed(String)
    }

    /// The results kept for one tile; Honorific's two directions are kept apart.
    struct Key: Hashable, Sendable {
        let tile: MoreTile
        let direction: HonorificDirection?
    }

    public private(set) var capabilities: AssistCapabilities?
    /// Actions the server answered 403 FEATURE_NOT_AVAILABLE to (hidden until the keyboard restarts).
    public private(set) var hidden: Set<AssistAction> = []
    public private(set) var selected: MoreTile?
    public private(set) var direction: HonorificDirection = .toHonorific
    public private(set) var extrasLocked: Bool
    public private(set) var languageNotAvailable = false
    /// The text the kept results belong to.
    public private(set) var text: String?
    private var running: Key?
    private var cache: [Key: Results] = [:]
    private var failure: (key: Key, message: String)?

    public init(extrasLocked: Bool = false) {
        self.extrasLocked = extrasLocked
    }

    public static func == (lhs: AssistSession, rhs: AssistSession) -> Bool {
        lhs.capabilities == rhs.capabilities && lhs.hidden == rhs.hidden && lhs.selected == rhs.selected
            && lhs.direction == rhs.direction && lhs.extrasLocked == rhs.extrasLocked
            && lhs.languageNotAvailable == rhs.languageNotAvailable && lhs.text == rhs.text
            && lhs.running == rhs.running && lhs.cache == rhs.cache
            && lhs.failure?.key == rhs.failure?.key && lhs.failure?.message == rhs.failure?.message
    }

    // MARK: Reading

    /// The action tiles to show: Summary, Continue writing, Explain, and Honorific when the server
    /// has it on for this account.
    public var visibleActions: [AssistAction] {
        AssistAction.allCases.filter { action in
            guard !hidden.contains(action) else { return false }
            return action != .honorific || capabilities?.honorific == true
        }
    }

    public var status: Status {
        guard let selected else { return .hint }
        let key = self.key(for: selected)
        if running == key { return .running }
        if extrasLocked { return .locked }
        if languageNotAvailable { return .languageNotAvailable }
        if let failure, failure.key == key { return .failed(failure.message) }
        if let results = cache[key] { return .results(results) }
        return .hint
    }

    public var isRunning: Bool { running != nil }

    /// What **Use** does for the selected tile; nil when nothing is selected.
    public var use: AssistAction.Use? {
        guard let selected else { return nil }
        switch selected {
        case .action(let action): return action.use
        }
    }

    /// The text **Use** / **Copy** take.
    public var chosenText: String? {
        guard case .results(let results) = status else { return nil }
        return results.chosenText
    }

    /// "3 more" shows for Continue writing's suggestions.
    public var canAskForMore: Bool {
        guard running == nil, selected == .action(.continue), case .results = status else { return false }
        return true
    }

    public func isEnabled(_ tile: MoreTile) -> Bool { !extrasLocked }

    // MARK: Transitions

    /// The tab opened: results for the same text are kept, a different text drops them. Sends nothing.
    public mutating func open(text: String?) {
        running = nil
        sourceChanged(to: text)
    }

    /// From `GET /v1/assist/capabilities`. Honorific turned off unselects it.
    public mutating func setCapabilities(_ capabilities: AssistCapabilities?) {
        self.capabilities = capabilities
        dropSelectionIfHidden()
    }

    /// A tile was tapped. Returns the request to send, or nil when locked, hidden, or it already has
    /// a result for this text.
    public mutating func tap(_ tile: MoreTile, text: String) -> Request? {
        sourceChanged(to: text)
        if case .action(let action) = tile, !visibleActions.contains(action) { return nil }
        selected = tile
        running = nil
        return startIfNeeded(text: text)
    }

    /// Honorific's toggle: runs the other direction unless it has a result already.
    public mutating func setDirection(_ direction: HonorificDirection, text: String) -> Request? {
        guard direction != self.direction else { return nil }
        self.direction = direction
        guard selected == .action(.honorific) else { return nil }
        sourceChanged(to: text)
        running = nil
        return startIfNeeded(text: text)
    }

    /// "3 more" for Continue writing (`fresh: true`), or nil when not offered.
    public mutating func moreSuggestions(text: String) -> Request? {
        guard canAskForMore, let selected else { return nil }
        if text != self.text { return tap(selected, text: text) }
        failure = nil
        running = key(for: selected)
        return Request(tile: selected, text: text, fresh: true, direction: direction)
    }

    /// A request came back. Ignored if the user has since tapped something else or the text changed.
    public mutating func finish(_ request: Request, results texts: [String], call: AICall? = nil) {
        let key = key(for: request)
        guard running == key, request.text == text else { return }
        running = nil
        let use = request.action?.use ?? .replace
        let cleaned = texts.map { Self.clean($0, use: use, source: request.text) }.filter { !$0.isEmpty }
        guard !cleaned.isEmpty else {
            failure = (key, "Nothing came back. Try again.")
            return
        }
        cache[key] = Results(texts: cleaned, call: call)
    }

    /// A request failed. `extrasLimit` locks the tab; `languageNotAvailable` shows the notice for this
    /// text; `featureNotAvailable` (403) hides the action.
    public mutating func fail(_ request: Request, message: String, extrasLimit: Bool = false,
                              languageNotAvailable: Bool = false, featureNotAvailable: Bool = false) {
        let key = key(for: request)
        guard running == key else { return }
        running = nil
        if extrasLimit {
            extrasLocked = true
        } else if featureNotAvailable, let action = request.action {
            hidden.insert(action)
            dropSelectionIfHidden()
        } else if languageNotAvailable {
            self.languageNotAvailable = true
        } else {
            failure = (key, message)
        }
    }

    public mutating func cancel() {
        running = nil
    }

    /// One of the user's assistants was chosen instead: no tile is selected.
    public mutating func deselect() {
        selected = nil
        running = nil
    }

    /// Tap a result card (Continue's suggestions).
    public mutating func choose(_ index: Int) {
        guard let selected else { return }
        cache[key(for: selected)]?.choose(index)
    }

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

    // MARK: Continue writing

    /// The continuation as it is typed after `before` (the text before the cursor, or the selection):
    /// a space between them unless one is already there, the text ends with a tsheg (Tibetan joins
    /// syllables with it), or the continuation starts with punctuation.
    public static func appendText(_ continuation: String, after before: String) -> String {
        guard let last = before.unicodeScalars.last, let first = continuation.unicodeScalars.first else {
            return continuation
        }
        if CharacterSet.whitespacesAndNewlines.contains(last) || CharacterSet.whitespacesAndNewlines.contains(first) {
            return continuation
        }
        if last.value == 0x0F0B || last.value == 0x0F0C { return continuation }  // tsheg
        if ".,;:!?)]}…".unicodeScalars.contains(first) || first.value == 0x0F0D || first.value == 0x0F0E {
            return continuation
        }
        return " " + continuation
    }

    // MARK: Helpers

    /// Model text is untrusted: no hidden characters; newlines only where the text had them (what is
    /// typed into a chat field), or for an explanation that is only read and copied.
    static func clean(_ text: String, use: AssistAction.Use, source: String) -> String {
        let cleaned: String
        switch use {
        case .replace, .append: cleaned = ModelText.clean(text, replacing: source)
        case .copyOnly: cleaned = ModelText.clean(text, allowNewlines: true, maxLength: maxExplanationLength)
        }
        return cleaned.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func key(for tile: MoreTile) -> Key {
        Key(tile: tile, direction: tile == .action(.honorific) ? direction : nil)
    }

    private func key(for request: Request) -> Key {
        Key(tile: request.tile, direction: request.tile == .action(.honorific) ? request.direction : nil)
    }

    private mutating func startIfNeeded(text: String) -> Request? {
        guard let selected else { return nil }
        let key = key(for: selected)
        if failure?.key == key { failure = nil }
        guard isEnabled(selected), !languageNotAvailable, cache[key] == nil else { return nil }
        running = key
        return Request(tile: selected, text: text, direction: direction)
    }

    private mutating func dropSelectionIfHidden() {
        if case .action(let action) = selected, !visibleActions.contains(action) {
            selected = nil
            running = nil
        }
    }

    private mutating func sourceChanged(to text: String?) {
        guard text != self.text else { return }
        cache = [:]
        failure = nil
        languageNotAvailable = false
        self.text = text
    }
}
