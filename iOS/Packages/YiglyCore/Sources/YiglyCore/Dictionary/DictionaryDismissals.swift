import Foundation

/// Offer to add a word the user keeps dismissing (plan §3.4): after 3 dismissals of cards on the
/// same word, in 3 different texts, the next card on it asks "Add it to your dictionary?".
///
/// Port of `noteDismissal` / `shouldOffer` / `answerOffer` in
/// `backend/src/utils/basic-check/dictionary.ts`, tested with the same fixtures. Kept on the device
/// only (never synced): these are words the user has not chosen to keep.
public struct DictionaryDismissals: Codable, Equatable, Sendable {
    public enum Limits {
        /// Dismissals of one word, in different texts, before the app offers to add it.
        public static let offerAfter = 3
        /// Words tracked; the least recently seen go first.
        public static let maxEntries = 300
        /// Words marked "never ask" that are remembered.
        public static let maxNever = 300
        /// An entry not seen for this long (milliseconds) is forgotten.
        public static let forgetAfterMs: Int64 = 60 * 24 * 60 * 60 * 1000
    }

    public struct Entry: Codable, Equatable, Sendable {
        public var word: String
        public var count: Int
        /// The text (or field session) of the last counted dismissal: dismissing again in the
        /// same one does not count. A random key, never the text.
        public var lastTextKey: String
        /// Milliseconds since the epoch.
        public var lastSeen: Int64
    }

    public enum Answer: String, Sendable {
        /// The word goes to the dictionary (the caller adds it) and is no longer counted.
        case add
        /// Counting starts again.
        case notNow = "not_now"
        /// Never asked again on this device.
        case never
    }

    public private(set) var entries: [Entry] = []
    /// Words the user said never to ask about again.
    public private(set) var never: [String] = []

    public init() {}

    /// The key a word is counted under: English case does not matter, Tibetan as normalised.
    static func key(_ word: String) -> String? {
        guard case .ok(let w, let script) = PersonalDictionary.validate(word) else { return nil }
        return script == .latin ? w.lowercased() : w
    }

    private func pruned(_ now: Int64) -> DictionaryDismissals {
        var copy = self
        copy.entries = entries
            .filter { now - $0.lastSeen < Limits.forgetAfterMs }
            .enumerated()
            .sorted { ($1.element.lastSeen, $0.offset) < ($0.element.lastSeen, $1.offset) }
            .map(\.element)
        if copy.entries.count > Limits.maxEntries { copy.entries = Array(copy.entries.prefix(Limits.maxEntries)) }
        if copy.never.count > Limits.maxNever { copy.never = Array(copy.never.suffix(Limits.maxNever)) }
        return copy
    }

    /// The user dismissed a card on `word` (the card's span) in the text `textKey`. Counts once
    /// per text; ignored for a span that is not one valid entry and for words marked "never".
    public func noting(_ word: String, textKey: String, now: Int64) -> DictionaryDismissals {
        var state = pruned(now) // a forgotten entry starts again from 1
        guard let key = Self.key(word), !state.never.contains(key) else { return state.pruned(now) }
        let old = state.entries.firstIndex { $0.word == key }.map { state.entries.remove(at: $0) }
        let counted = old == nil || old?.lastTextKey != textKey
        state.entries.insert(Entry(word: key, count: (old?.count ?? 0) + (counted ? 1 : 0),
                                   lastTextKey: textKey, lastSeen: now), at: 0)
        return state.pruned(now)
    }

    /// Whether the next card on `word` should offer to add it to the dictionary.
    public func shouldOffer(_ word: String) -> Bool {
        guard let key = Self.key(word), !never.contains(key) else { return false }
        return (entries.first { $0.word == key }?.count ?? 0) >= Limits.offerAfter
    }

    /// The user's answer to the offer.
    public func answering(_ word: String, _ answer: Answer, now: Int64) -> DictionaryDismissals {
        guard let key = Self.key(word) else { return pruned(now) }
        var state = self
        let old = entries.first { $0.word == key }
        state.entries.removeAll { $0.word == key }
        if answer == .notNow {
            state.entries.insert(Entry(word: key, count: 0, lastTextKey: old?.lastTextKey ?? "", lastSeen: now), at: 0)
        }
        if answer == .never && !state.never.contains(key) { state.never.append(key) }
        return state.pruned(now)
    }

    /// Milliseconds since the epoch, the unit the entries use.
    public static func now(_ date: Date = Date()) -> Int64 { Int64(date.timeIntervalSince1970 * 1000) }
}
