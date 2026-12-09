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

        public init(add: [String] = [], remove: [String] = []) {
            self.add = add
            self.remove = remove
        }
    }

    public struct State: Codable, Equatable, Sendable {
        public var words: [String] = []
        /// The server's version of the list last seen (0 before the first sync).
        public var version: Int = 0
        public var pending = Pending()
        /// Last successful sync; nil before the first.
        public var syncedAt: Date?
        /// The most words the account's plan allows, as the server last said (Free's 100 before
        /// it has, and signed out). A list over it after a downgrade keeps its words but takes
        /// no new one.
        public var limit: Int = PersonalDictionary.Limits.defaultMaxWords

        public init(words: [String] = [], version: Int = 0, pending: Pending = Pending(),
                    syncedAt: Date? = nil, limit: Int = PersonalDictionary.Limits.defaultMaxWords) {
            self.words = words
            self.version = version
            self.pending = pending
            self.syncedAt = syncedAt
            self.limit = limit
        }

        enum CodingKeys: String, CodingKey { case words, version, pending, syncedAt, limit }

        /// A copy saved by an older app (no `limit`) still loads, with the default limit.
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            words = try c.decodeIfPresent([String].self, forKey: .words) ?? []
            version = try c.decodeIfPresent(Int.self, forKey: .version) ?? 0
            pending = try c.decodeIfPresent(Pending.self, forKey: .pending) ?? Pending()
            syncedAt = try c.decodeIfPresent(Date.self, forKey: .syncedAt)
            limit = try c.decodeIfPresent(Int.self, forKey: .limit) ?? PersonalDictionary.Limits.defaultMaxWords
        }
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

    /// The account's limit (the server's `limit`; 100 before it has said, and signed out), never
    /// more than a device's copy may hold.
    public var limit: Int { Self.effectiveLimit(state.limit) }

    static func effectiveLimit(_ limit: Int) -> Int {
        Swift.max(0, Swift.min(limit, PersonalDictionary.Limits.maxWords))
    }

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
            // Over the limit after a downgrade too: every word stays, none is added.
            if state.words.count >= Self.effectiveLimit(state.limit) { return .refused(.listFull) }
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

    /// The version to send as `since`: the copy's version once it came from this account's list
    /// (nil before the first answer, and after sign-in until the first one: a whole list then).
    var since: Int? {
        let version = state.version
        return version > 0 ? version : nil
    }

    /// The server's answer after `sent` was applied (nothing sent for a GET).
    ///
    /// - A whole list replaces the copy; operations queued meanwhile are applied on top, so a
    ///   word added a second ago still counts.
    /// - Only the changes since our version: they are applied to the copy here (which has `sent`
    ///   applied already), sent adds the server refused (`rejected`) are taken out (they were
    ///   added here at once and the change log never mentions them), then the queue on top.
    ///
    /// `since` is the version the request sent. When the copy moved on meanwhile (the app and
    /// the keyboard share it), the changes are not applied to it; the version is forgotten so the
    /// next sync reads the whole list.
    ///
    /// The server's `limit` is kept; an older server that sends none leaves it as it was.
    func applyServer(_ list: DictionaryList, since: Int?, sent: Pending, rejected: [String] = [], at date: Date) {
        mutate { state in
            state.pending.add.removeAll { sent.add.contains($0) }
            state.pending.remove.removeAll { sent.remove.contains($0) }
            if let limit = list.limit { state.limit = limit }
            let base: [String]
            switch list.content {
            case .full(let words):
                base = words
                state.version = list.version
                state.syncedAt = date
            case .changes(let changes):
                let refused = Set(rejected.map(PersonalDictionary.normalize))
                    .intersection(sent.add)
                    .subtracting(changes.add)
                if let since, since == state.version {
                    base = PersonalDictionary.applyListChanges(state.words, add: changes.add,
                                                               remove: changes.remove + Array(refused))
                    state.version = list.version
                    state.syncedAt = date
                } else {
                    base = state.words.filter { !refused.contains($0) }
                    state.version = 0
                    state.syncedAt = nil
                }
            }
            state.words = PersonalDictionary.applyListChanges(base, add: state.pending.add,
                                                              remove: state.pending.remove)
        }
    }

    /// A whole list from the server (tests, and an answer with no changes log).
    func applyServer(words: [String], version: Int, sent: Pending, at date: Date) {
        applyServer(DictionaryList(words: words, version: version), since: nil, sent: sent, at: date)
    }

    /// Signed in: every word on this device goes to the account (union), so a list made while
    /// signed out is kept. The version is forgotten so the next answer is the account's whole
    /// list, not changes against a copy that was never the account's.
    func queueAllForAccount() {
        mutate { state in
            for word in state.words where !state.pending.add.contains(word) {
                state.pending.add.append(word)
            }
            state.version = 0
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
