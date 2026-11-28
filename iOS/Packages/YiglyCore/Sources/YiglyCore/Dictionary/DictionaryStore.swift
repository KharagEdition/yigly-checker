import Foundation

/// The device's copy of the personal dictionary, shared by the app and the keyboard through the
/// App Group `UserDefaults` (the keyboard can read it only with Allow Full Access, which it needs
/// for checks anyway). Plan §3.1.
///
/// `words` is what the user sees and what checks use: the account's list with the operations
/// not yet sent (`pending`) applied. `DictionarySync` sends `pending` and replaces `words` with
/// the server's answer. Signed out, the list works on this device only; on sign-in every word
/// here is added to the account (a union, nothing removed).
///
/// The dismissal counts ("You often keep Samye") are kept here too, on this device only.
///
/// The words are user data (often names): never log them or put them in analytics.
public final class DictionaryStore: @unchecked Sendable {
    public struct Pending: Codable, Equatable, Sendable {
        public var add: [String] = []
        public var remove: [String] = []

        public var isEmpty: Bool { add.isEmpty && remove.isEmpty }
    }

    public struct State: Codable, Equatable, Sendable {
        public var words: [String] = []
        /// The server's version of the list last seen (0 before the first sync).
        public var version: Int = 0
        public var pending = Pending()
        /// Last successful sync; nil before the first.
        public var syncedAt: Date?
    }

    public enum AddResult: Equatable, Sendable {
        case added(String)
        /// The word is in the list already.
        case alreadyThere(String)
        case refused(PersonalDictionary.Problem)
    }

    static let key = "personalDictionary"
    static let dismissalsKey = "personalDictionaryDismissals"

    private let defaults: UserDefaults?
    private let lock = NSLock()

    /// The App Group suite shared by the app and the keyboard.
    public init(defaults: UserDefaults? = UserDefaults(suiteName: AppConfig.appGroupID)) {
        self.defaults = defaults
    }

    public static let shared = DictionaryStore()

    // MARK: - Reading

    public var state: State {
        lock.lock()
        defer { lock.unlock() }
        return load()
    }

    public var words: [String] { state.words }

    public func contains(_ word: String) -> Bool {
        guard let w = PersonalDictionary.validate(word).word else { return false }
        return words.contains(w)
    }

    /// No sync for `maxAge` seconds (or never).
    public func isStale(now: Date = Date(), maxAge: TimeInterval = DictionarySync.maxAge) -> Bool {
        guard let syncedAt = state.syncedAt else { return true }
        return now.timeIntervalSince(syncedAt) >= maxAge || now < syncedAt
    }

    // MARK: - Changing the list (queued for the account)

    /// Adds a word the user typed or a card's span (already taken from the span).
    @discardableResult
    public func add(_ raw: String) -> AddResult {
        let check = PersonalDictionary.validate(raw)
        return mutate { state -> AddResult in
            let word: String
            switch check {
            case .invalid(let problem): return .refused(problem)
            case .ok(let valid, _): word = valid
            }
            if state.words.contains(word) { return .alreadyThere(word) }
            if state.words.count >= PersonalDictionary.Limits.maxWords { return .refused(.listFull) }
            state.words.append(word)
            state.pending.remove.removeAll { $0 == word }
            if !state.pending.add.contains(word) { state.pending.add.append(word) }
            return .added(word)
        }
    }

    /// Removes a word (as listed).
    public func remove(_ raw: String) {
        let word = PersonalDictionary.normalize(raw)
        mutate { state in
            state.words.removeAll { $0 == word }
            state.pending.add.removeAll { $0 == word }
            if !state.pending.remove.contains(word) { state.pending.remove.append(word) }
        }
    }

    // MARK: - Sync (DictionarySync)

    /// The next operations to send: at most `max` adds and `max` removes.
    func nextBatch(max: Int = PersonalDictionary.Limits.maxOpsPerSync) -> Pending {
        let pending = state.pending
        return Pending(add: Array(pending.add.prefix(max)), remove: Array(pending.remove.prefix(max)))
    }

    /// The server's list after `sent` was applied. Operations queued meanwhile stay queued and are
    /// applied on top, so a word added a second ago still counts.
    func applyServer(words: [String], version: Int, sent: Pending, at date: Date) {
        mutate { state in
            state.pending.add.removeAll { sent.add.contains($0) }
            state.pending.remove.removeAll { sent.remove.contains($0) }
            state.words = PersonalDictionary.applyOps(words, add: state.pending.add,
                                                      remove: state.pending.remove).words
            state.version = version
            state.syncedAt = date
        }
    }

    /// Signed in: every word on this device goes to the account (union), so a list made while
    /// signed out is kept.
    func queueAllForAccount() {
        mutate { state in
            for word in state.words where !state.pending.add.contains(word) {
                state.pending.add.append(word)
            }
            state.syncedAt = nil
        }
    }

    // MARK: - Dismissal counts (this device only)

    public var dismissals: DictionaryDismissals {
        lock.lock()
        defer { lock.unlock() }
        guard let data = defaults?.data(forKey: Self.dismissalsKey),
              let state = try? JSONDecoder().decode(DictionaryDismissals.self, from: data) else {
            return DictionaryDismissals()
        }
        return state
    }

    public func updateDismissals(_ change: (DictionaryDismissals) -> DictionaryDismissals) {
        lock.lock()
        defer { lock.unlock() }
        var current = DictionaryDismissals()
        if let data = defaults?.data(forKey: Self.dismissalsKey),
           let decoded = try? JSONDecoder().decode(DictionaryDismissals.self, from: data) {
            current = decoded
        }
        if let data = try? JSONEncoder().encode(change(current)) {
            defaults?.set(data, forKey: Self.dismissalsKey)
        }
    }

    // MARK: - Sign out

    /// Sign out and account deletion: the list and the dismissal counts leave this device (the
    /// account keeps the list; the counts were never sent).
    public func clear() {
        lock.lock()
        defer { lock.unlock() }
        defaults?.removeObject(forKey: Self.key)
        defaults?.removeObject(forKey: Self.dismissalsKey)
    }

    // MARK: - Plumbing

    private func load() -> State {
        guard let data = defaults?.data(forKey: Self.key),
              let state = try? JSONDecoder().decode(State.self, from: data) else { return State() }
        return state
    }

    @discardableResult
    private func mutate<T>(_ change: (inout State) -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        var state = load()
        let result = change(&state)
        if let data = try? JSONEncoder().encode(state) {
            defaults?.set(data, forKey: Self.key)
        }
        return result
    }
}
