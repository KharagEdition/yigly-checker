import Foundation

/// The account's My tones and My assistants, cached in the App Group so the keyboard shows the chips
/// at once; the keyboard refreshes it from `GET /v1/user/ai-preferences` when Rewrite or More opens,
/// and the app writes it after saving. Cleared on sign-out with the other shared caches.
public struct AIPreferencesStore {
    static let key = "aiPreferences"

    private let defaults: UserDefaults?

    public init(defaults: UserDefaults? = UserDefaults(suiteName: AppConfig.appGroupID)) {
        self.defaults = defaults
    }

    public func load() -> AIPreferences? {
        guard let data = defaults?.data(forKey: Self.key) else { return nil }
        return try? JSONDecoder().decode(AIPreferences.self, from: data)
    }

    public func save(_ preferences: AIPreferences?) {
        guard let preferences, let data = try? JSONEncoder().encode(preferences) else {
            defaults?.removeObject(forKey: Self.key)
            return
        }
        defaults?.set(data, forKey: Self.key)
    }

    public func clear() { save(nil) }
}

/// One of the user's own AI actions run on the field's text (A4 My tones in Rewrite, A5 My
/// assistants in More; Premium). Pure value type, tested here; the keyboard draws it and sends the
/// requests it hands back.
///
/// - Tapping a chip runs it unless it has results for this text already; results are kept per chip
///   until the text changes or **Use**.
/// - "3 more" (`fresh: true`) only where `canAskForMore` is allowed (tones).
/// - 403 `PREMIUM_REQUIRED`: the chips lock (Premium notice); 404 `NOT_FOUND`: that chip was
///   deleted elsewhere and is hidden until the list is read again; 422 `LANGUAGE_NOT_AVAILABLE`: a
///   notice with no retry for this text.
public struct CustomRunSession<ID: Hashable & Sendable>: Equatable, Sendable {
    public typealias Results = AssistSession.Results

    public struct Request: Equatable, Sendable {
        public let id: ID
        public let text: String
        public let fresh: Bool
    }

    public enum Status: Equatable, Sendable {
        /// Nothing selected, or nothing run yet for it.
        case hint
        case running
        case results(Results)
        case premiumRequired
        case languageNotAvailable
        case failed(String)
    }

    /// "3 more" is offered (tones give three versions; assistants one result).
    public let allowsMore: Bool
    public private(set) var selected: ID?
    public private(set) var premiumDenied = false
    public private(set) var languageNotAvailable = false
    /// Chips the server no longer knows (404), hidden until the list is read again.
    public private(set) var missing: Set<ID> = []
    public private(set) var text: String?
    private var running: ID?
    private var cache: [ID: Results] = [:]
    private var failure: Failure?

    private struct Failure: Equatable, Sendable {
        let id: ID
        let message: String
    }

    public init(allowsMore: Bool) {
        self.allowsMore = allowsMore
    }

    // MARK: Reading

    public var status: Status {
        guard let selected else { return .hint }
        if running == selected { return .running }
        if premiumDenied { return .premiumRequired }
        if languageNotAvailable { return .languageNotAvailable }
        if let failure, failure.id == selected { return .failed(failure.message) }
        if let results = cache[selected] { return .results(results) }
        return .hint
    }

    /// `ids` without the ones the server said are gone.
    public func visible(_ ids: [ID]) -> [ID] { ids.filter { !missing.contains($0) } }

    public var chosenText: String? {
        guard case .results(let results) = status else { return nil }
        return results.chosenText
    }

    public var canAskForMore: Bool {
        guard allowsMore, running == nil, case .results = status else { return false }
        return true
    }

    // MARK: Transitions

    /// The tab opened: the same text keeps its results. Sends nothing.
    public mutating func open(text: String?) {
        running = nil
        sourceChanged(to: text)
    }

    /// The list was read again (`GET /v1/user/ai-preferences`): ids not in it are dropped, the
    /// 404-hidden ones may come back, and Premium is as the server says.
    public mutating func listChanged(ids: [ID], premium: Bool) {
        missing = []
        premiumDenied = !premium
        if let selected, !ids.contains(selected) { deselect() }
    }

    /// A chip was tapped. Returns the request, or nil when locked or it has results for this text.
    public mutating func tap(_ id: ID, text: String) -> Request? {
        sourceChanged(to: text)
        guard !missing.contains(id) else { return nil }
        selected = id
        running = nil
        if failure?.id == id { failure = nil }
        guard !premiumDenied, !languageNotAvailable, cache[id] == nil else { return nil }
        running = id
        return Request(id: id, text: text, fresh: false)
    }

    /// "3 more" (`fresh: true`), or nil when not offered.
    public mutating func more(text: String) -> Request? {
        guard canAskForMore, let selected else { return nil }
        if text != self.text { return tap(selected, text: text) }
        failure = nil
        running = selected
        return Request(id: selected, text: text, fresh: true)
    }

    /// A built-in tile was chosen instead: nothing of ours is selected.
    public mutating func deselect() {
        selected = nil
        running = nil
    }

    public mutating func finish(_ request: Request, results texts: [String], call: AICall? = nil) {
        guard running == request.id, request.text == text else { return }
        running = nil
        let cleaned = texts.map { ModelText.clean($0, replacing: request.text).trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        guard !cleaned.isEmpty else {
            failure = Failure(id: request.id, message: "Nothing came back. Try again.")
            return
        }
        cache[request.id] = Results(texts: cleaned, call: call)
    }

    public mutating func fail(_ request: Request, message: String, premiumRequired: Bool = false,
                              notFound: Bool = false, languageNotAvailable: Bool = false) {
        guard running == request.id else { return }
        running = nil
        if premiumRequired {
            premiumDenied = true
        } else if notFound {
            missing.insert(request.id)
            if selected == request.id { selected = nil }
        } else if languageNotAvailable {
            self.languageNotAvailable = true
        } else {
            failure = Failure(id: request.id, message: message)
        }
    }

    public mutating func cancel() { running = nil }

    public mutating func choose(_ index: Int) {
        guard let selected else { return }
        cache[selected]?.choose(index)
    }

    /// After **Use** the text is different.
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
        languageNotAvailable = false
        self.text = text
    }
}
