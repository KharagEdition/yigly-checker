import Foundation

/// The account side of the personal dictionary: `GET` / `POST /v1/user/dictionary`.
public protocol DictionaryRemote: AnyObject, Sendable {
    var isSignedIn: Bool { get }
    func getDictionary() async throws -> DictionaryList
    func updateDictionary(add: [String], remove: [String]) async throws -> DictionaryUpdate
}

extension APIClient: DictionaryRemote {}

/// Keeps `DictionaryStore` in step with the account (plan §3.1). Sync is by operations, not by
/// overwriting the list, so two devices never undo each other: queued adds and removes are sent
/// in batches of 100, then the server's list replaces the copy here. With nothing queued it reads
/// the list. Signed out it does nothing (the list works on this device only).
///
/// When: on app start, on sign-in (`signedIn()`, which adds this device's words to the account),
/// after a change, and before a check when the copy is older than 10 minutes (`syncIfStale()`).
public actor DictionarySync {
    /// A copy older than this is read again before a check.
    public static let maxAge: TimeInterval = 10 * 60
    /// Batches per sync: 1,000 words at 100 per call, with room to spare.
    static let maxBatches = 12

    private let store: DictionaryStore
    private let remote: DictionaryRemote
    private let now: @Sendable () -> Date

    public init(store: DictionaryStore = .shared, remote: DictionaryRemote,
                now: @escaping @Sendable () -> Date = { Date() }) {
        self.store = store
        self.remote = remote
        self.now = now
    }

    /// Sends what is queued, then reads the list. Throws the API error (network, signed out
    /// meanwhile); what was not sent stays queued for next time.
    public func sync() async throws {
        guard remote.isSignedIn else { return }
        var sentSomething = false
        for _ in 0..<Self.maxBatches {
            let batch = store.nextBatch()
            if batch.isEmpty { break }
            let update = try await remote.updateDictionary(add: batch.add, remove: batch.remove)
            // Signed out meanwhile: the list was cleared from this device; don't bring it back.
            guard remote.isSignedIn else { return }
            store.applyServer(words: update.words, version: update.version, sent: batch, at: now())
            sentSomething = true
        }
        if !sentSomething {
            let list = try await remote.getDictionary()
            guard remote.isSignedIn else { return }
            store.applyServer(words: list.words, version: list.version, sent: .init(), at: now())
        }
    }

    /// Before a check: syncs when the copy is older than 10 minutes or something is queued.
    /// Never fails (a check must not wait on this); the list on the device is used as it is.
    public func syncIfStale() async {
        guard remote.isSignedIn, store.isStale(now: now()) || !store.state.pending.isEmpty else { return }
        try? await sync()
    }

    /// Just signed in: this device's words are added to the account's list, then it is read.
    public func signedIn() async {
        store.queueAllForAccount()
        try? await sync()
    }
}
