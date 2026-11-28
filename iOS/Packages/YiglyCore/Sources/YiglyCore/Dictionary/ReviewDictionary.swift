import Foundation

public extension PersonalDictionary {
    /// The corrections that do not touch a dictionary word, offsets in `text` (groups go together).
    static func filter(_ corrections: [GrammarCorrection], in text: String, words: [String]) -> [GrammarCorrection] {
        guard !words.isEmpty, !corrections.isEmpty else { return corrections }
        let edits = corrections.map {
            Edit(start: $0.startIndex, end: $0.endIndex, replacement: $0.replacement, groupId: $0.groupId)
        }
        return keptCorrections(text, edits, words: words).map { corrections[$0] }
    }

    /// A check-v2 answer without the corrections that touch a dictionary word. Its offsets are in
    /// the text the server checked (`original`), so it is filtered there, before the keyboard
    /// places the fixes on the field's text. The server filters too; this is the client's guarantee.
    static func filter(_ response: GrammarCheckResponse, words: [String]) -> GrammarCheckResponse {
        var filtered = response
        filtered.corrections = filter(response.corrections, in: response.original, words: words)
        return filtered
    }
}

/// The personal dictionary in the keyboard's Review tab (plan §3.4), with no UIKit so it is
/// tested on Linux. The panel owns one and asks it:
///
/// - `check`: the grammar check with the dictionary words that occur in the text, and the answer
///   filtered so no card changes one of them;
/// - `word(for:)`: the word a card's "Add to dictionary" would add (nil: no button);
/// - `add` / `undo`: the word goes in the list (and to the account) and the cards on it go;
/// - `dismissed` / `shouldOffer` / `answer`: after 3 dismissals of cards on one word, in 3
///   different field sessions, the next card on it offers to add it.
///
/// A field session is a random key made each time the keyboard appears (`newFieldSession()`);
/// dismissals are counted under it, never under the text.
public final class ReviewDictionary: @unchecked Sendable {
    public let store: DictionaryStore
    private let sync: DictionarySync?
    private let clock: @Sendable () -> Date
    public private(set) var fieldSession = UUID().uuidString

    public init(store: DictionaryStore = .shared, sync: DictionarySync?,
                clock: @escaping @Sendable () -> Date = { Date() }) {
        self.store = store
        self.sync = sync
        self.clock = clock
    }

    /// The keyboard appeared in a field: dismissals from now on count as a new text.
    public func newFieldSession() {
        fieldSession = UUID().uuidString
    }

    /// The grammar check (`APIClient.checkGrammar`), sending only the dictionary words that occur in
    /// `text`, then the answer without the corrections that touch one.
    public func check(_ text: String,
                      with checkGrammar: (String, [String]) async throws -> GrammarCheckResponse)
        async throws -> GrammarCheckResponse {
        await sync?.syncIfStale()
        let words = PersonalDictionary.words(in: text, from: store.words)
        let result = try await checkGrammar(text, words)
        return PersonalDictionary.filter(result, words: words)
    }

    /// An answer made on the device (the Tibetan rules, `TibetanRules.check`) without the corrections
    /// that touch a dictionary word in its text. Reads the list as stored; no sync, no network.
    public func filtered(_ response: GrammarCheckResponse) -> GrammarCheckResponse {
        PersonalDictionary.filter(response, words: PersonalDictionary.words(in: response.original, from: store.words))
    }

    /// The word "Add to dictionary" would add for this card: its span when it is one valid
    /// entry that is not in the list yet.
    public func word(for card: GrammarCorrection) -> String? {
        guard let word = PersonalDictionary.word(fromSpan: card.original), !store.words.contains(word) else {
            return nil
        }
        return word
    }

    /// Adds the card's word. Returns the word and the cards left (those touching it go), or nil
    /// when the word cannot be added (list full, not one word). `placed` moves a card onto `text`
    /// (`ReviewFixes.placed`: fixes accepted before it shifted it); the cards returned are the
    /// ones passed in.
    public func add(_ card: GrammarCorrection, cards: [GrammarCorrection], text: String,
                    placed: (GrammarCorrection) -> GrammarCorrection = { $0 })
        -> (word: String, remaining: [GrammarCorrection])? {
        guard let word = PersonalDictionary.word(fromSpan: card.original) else { return nil }
        switch store.add(word) {
        case .refused: return nil
        case .added, .alreadyThere: break
        }
        store.updateDismissals { $0.answering(word, .add, now: DictionaryDismissals.now(self.clock())) }
        pushSoon()
        let onText = cards.map(placed)
        let kept = Set(PersonalDictionary.filter(onText, in: text, words: [word]).map(\.id))
        let remaining = zip(cards, onText).filter { kept.contains($0.1.id) && $0.0.id != card.id }.map(\.0)
        return (word, remaining)
    }

    /// "Undo" after an add: the word leaves the list again.
    public func undo(_ word: String) {
        store.remove(word)
        pushSoon()
    }

    /// The user dismissed a card (or said it was a wrong suggestion).
    public func dismissed(_ card: GrammarCorrection) {
        let now = DictionaryDismissals.now(clock())
        let session = fieldSession
        store.updateDismissals { $0.noting(card.original, textKey: session, now: now) }
    }

    /// Whether this card asks "You often keep … Add it to your dictionary?".
    public func shouldOffer(_ card: GrammarCorrection) -> Bool {
        guard word(for: card) != nil else { return false }
        return store.dismissals.shouldOffer(card.original)
    }

    /// The answer to the question. `.add` is `add(_:cards:text:)`; this records Not now / Never.
    public func answer(_ card: GrammarCorrection, _ answer: DictionaryDismissals.Answer) {
        let now = DictionaryDismissals.now(clock())
        store.updateDismissals { $0.answering(card.original, answer, now: now) }
    }

    /// Sends the change to the account in the background (queued if it fails).
    private func pushSoon() {
        guard let sync else { return }
        Task { try? await sync.sync() }
    }
}
