import Foundation

/// "Check while typing" in the keyboard: a moment after typing stops, the Tibetan grammar rules and
/// the English rules on this device (`EnglishRules`) read the field, and English sentences go to the
/// server's rules (`EnglishQuickCheck`: never per word, only changed sentences, cached); ✨ shows how
/// many fixes they found. Tapping ✨
/// opens Review, which shows those fixes at once and asks the AI. The AI check still runs only when
/// the panel opens (as on Android, where the keyboard sets `instantRules` without turning on
/// `autoCheck`).
///
/// Off unless the user turns on "Check while typing" in the app (default off, like Android). Never
/// reads a private field (the keyboard passes nil). Plain Swift, tested on Linux.
@MainActor
public final class TypingRules {
    /// How long typing must pause before the rules read the field (Android's instant delay is
    /// 300 ms after a change; the keyboard waits longer so fast typing never runs them per key).
    /// English has its own, longer pause (`QuickCheckThrottle`).
    public static let pauseNanos: UInt64 = 700_000_000

    /// How many fixes the rules found in the field's text; 0 for none, or when off.
    public private(set) var count = 0 {
        didSet { if count != oldValue { onChange?() } }
    }
    public var onChange: (() -> Void)?

    /// "Check while typing" (read from the app's settings each time the keyboard appears).
    public var enabled = false {
        didSet { if !enabled { reset() } }
    }

    private let instant: ReviewSession.Instant
    private let english: EnglishQuickCheck?
    private let spelling: ((String) -> [GrammarCorrection])?
    private let englishRules: ((String) async -> [GrammarCorrection])?
    private let filter: (GrammarCheckResponse) -> GrammarCheckResponse
    private let pause: @Sendable (UInt64) async throws -> Void
    private var lastText: String?
    private var tibetanCount = 0
    /// The spelling alerts of `spellingText`; while newer text waits for its pause, their number
    /// (`spellingCount`) keeps counting so ✨ does not flicker.
    private var spellingAlerts: [GrammarCorrection] = []
    private var spellingText: String?
    private var spellingCount = 0
    /// The same for this device's English rules (`englishFixes` of `englishText`).
    private var englishFixes: [GrammarCorrection] = []
    private var englishText: String?
    private var englishCount = 0
    private var task: Task<Void, Never>?

    /// - Parameters:
    ///   - instant: the Tibetan rules (`TibetanRules.check`).
    ///   - english: the server's English rules; nil = English is not read.
    ///   - spelling: this device's spelling alerts for a text (`SpellingAlerts.find`, the word
    ///     being typed left out); nil = none. Runs after the pause, never per key.
    ///   - englishRules: this device's English rules for a text (`EnglishRules.fixes`, the word being
    ///     typed left out); nil = none. Runs after the pause, never per key.
    ///   - filter: applied to the English answer and the alerts (the personal dictionary, `ReviewDictionary.filtered`).
    ///   - pause: waits the given nanoseconds (tests pass a short one).
    public init(instant: @escaping ReviewSession.Instant,
                english: EnglishQuickCheck? = nil,
                spelling: ((String) -> [GrammarCorrection])? = nil,
                englishRules: ((String) async -> [GrammarCorrection])? = nil,
                filter: @escaping (GrammarCheckResponse) -> GrammarCheckResponse = { $0 },
                pause: @escaping @Sendable (UInt64) async throws -> Void = { try await Task.sleep(nanoseconds: $0) }) {
        self.instant = instant
        self.english = english
        self.spelling = spelling
        self.englishRules = englishRules
        self.filter = filter
        self.pause = pause
        english?.onAnswer = { [weak self] in self?.recount() }
    }

    /// The field's text changed (after a key, or the host app changed it). `nil` = nothing may be read
    /// (a private field, or no field). Text with no Tibetan clears the Tibetan count at once; otherwise
    /// the count stays until the rules have read the new text, so it does not flicker while typing.
    public func textChanged(_ text: String?) {
        guard enabled else { return }
        guard text != lastText else { return }
        lastText = text
        task?.cancel()
        english?.textChanged(text)
        let tibetan = text.map(TibetanRules.worthChecking) ?? false
        if !tibetan {
            tibetanCount = 0
            if text == nil { forgetSpelling() }
            recount()
        }
        guard let text, tibetan || spelling != nil || englishRules != nil else { return }
        task = Task { [instant, pause, spelling, englishRules] in
            do { try await pause(Self.pauseNanos) } catch { return }
            guard !Task.isCancelled else { return }
            if let spelling {
                self.spellingAlerts = spelling(text)
                self.spellingText = text
                self.recount()
            }
            if let englishRules {
                let fixes = await englishRules(text)
                guard !Task.isCancelled, self.lastText == text else { return }
                self.englishFixes = fixes
                self.englishText = text
                self.recount()
            }
            guard tibetan else { return }
            let response = await instant(text)
            guard !Task.isCancelled, self.lastText == text else { return }
            // The same filters as the panel uses, so the number matches the cards it will show.
            self.tibetanCount = response.map {
                CorrectionLocator.place($0.corrections, serverText: $0.original, in: text).count
            } ?? 0
            self.recount()
        }
    }

    /// The keyboard went away, the field changed or the setting went off: forget the text and the count.
    public func reset() {
        task?.cancel()
        task = nil
        english?.reset()
        lastText = nil
        tibetanCount = 0
        forgetSpelling()
        count = 0
    }

    /// Also forgets this device's English fixes: both are read after the pause.
    private func forgetSpelling() {
        spellingAlerts = []
        spellingText = nil
        spellingCount = 0
        englishFixes = []
        englishText = nil
        englishCount = 0
    }

    /// The Tibetan count, plus the server's English fixes known for the text as it is now (cached
    /// sentences keep counting while another one is typed), plus this device's English fixes and the
    /// spelling alerts no other fix covers.
    private func recount() {
        guard let text = lastText else { return count = 0 }
        let alerts = spellingText == text ? spellingAlerts : []
        let own = englishText == text ? englishFixes : []
        let placed = InstantAnswer.merge(text, tibetan: nil, english: english?.answer(for: text),
                                         englishRules: own, spelling: alerts)
            .map(filter)
            .map { CorrectionLocator.place($0.corrections, serverText: $0.original, in: text) } ?? []
        let ownIds = Set(own.map(\.id))
        let isOwn = { (c: GrammarCorrection) in ownIds.contains(c.id) }
        // Read before the last keys: their numbers stand until the pause reads the new text.
        if spellingText == text { spellingCount = placed.filter(SpellingAlerts.isAlert).count }
        if englishText == text { englishCount = placed.filter(isOwn).count }
        count = tibetanCount + placed.filter { !SpellingAlerts.isAlert($0) && !isOwn($0) }.count
            + englishCount + spellingCount
    }
}
