import Foundation

/// The text a ✨ panel feature works on: the selection, or the field's visible text.
public struct AssistantSource: Equatable, Sendable {
    public let text: String
    public let isSelection: Bool

    public init(text: String, isSelection: Bool) {
        self.text = text
        self.isSelection = isSelection
    }
}

/// The keyboard ✨ panel's Review tab: one grammar check of the field's text and what the user
/// does with its fixes (accept one, accept all, dismiss). Plain Swift with no UIKit, so it is tested
/// on Linux; the panel (`Keyboard/AssistantModel.swift`) owns one, shows `phase`, and passes in
/// the field's document and the writes it can do. It plays the part of Android's `CheckSession`.
///
/// The check is the free `grammar/check-v2` (`check`). Its fixes are placed on the text that was
/// sent by the shared rules (`CorrectionLocator.place`: unsafe and no-op fixes dropped, the server's
/// trim and NFC undone, overlaps dropped), then cleaned like all model text.
///
/// `events` gets `check_requested`, `suggestion_shown`, `suggestion_accepted` / `_rejected`
/// (counts, types and languages, never the text). `failed` gets every check error (the panel
/// shows `error_shown`).
@MainActor
public final class ReviewSession {
    public enum Phase: Equatable, Sendable {
        case idle
        case loading
        case failed(String)
        case corrections([GrammarCorrection])
        case allGood
    }

    public typealias Check = (String) async throws -> GrammarCheckResponse
    public typealias Events = (AnalyticsEvent, [String: PropValue]) -> Void

    /// What Review shows. `onChange` is called after every change.
    public private(set) var phase: Phase = .idle {
        didSet { if phase != oldValue { onChange?() } }
    }
    public var onChange: (() -> Void)?

    /// The text the current check was made on.
    public private(set) var source: AssistantSource?
    /// The AI call behind the current result (request id and model, for feedback).
    public private(set) var call: AICall?
    /// The server's corrected text (cleaned) and the language it detected, for feedback and events.
    public private(set) var output: (corrected: String, language: String)?
    /// Counts checks, so a result without a request id still has its own feedback key.
    public private(set) var runs = 0
    /// The text the last finished check was for, so Review doesn't check the same text twice.
    public private(set) var checkedText: String?

    private let check: Check
    private let events: Events
    private let message: (Error) -> String
    private let failed: (Error) -> Void
    /// Every suggestion the server returned, and what the user did with each (accepted /
    /// dismissed; absent = still shown), for the full check report (1.5).
    private var corrections: [GrammarCorrection] = []
    private var log: [String: FeedbackRequest.SuggestionStatus] = [:]
    /// The text the remaining fixes apply to, with the ones accepted so far.
    private var review = ReviewFixes(text: "")
    private var task: Task<Void, Never>?

    /// - Parameters:
    ///   - check: the grammar check (`APIClient.checkGrammar`).
    ///   - message: the text shown for a failed check.
    ///   - failed: called once for each failed check (not for one that was stopped).
    public init(check: @escaping Check, events: @escaping Events = { _, _ in },
                message: @escaping (Error) -> String, failed: @escaping (Error) -> Void = { _ in }) {
        self.check = check
        self.events = events
        self.message = message
        self.failed = failed
    }

    /// Whether opening the panel or the tab should check `text` (`AssistantReview.shouldCheck`).
    public func shouldCheck(_ text: String?) -> Bool {
        AssistantReview.shouldCheck(text: text, checkedText: checkedText, isChecking: phase == .loading)
    }

    /// Per-fix Accept works on the visible text. A selection gets only "Accept all", because
    /// replacing part of a selection loses the selection.
    public var canApplySingle: Bool { source?.isSelection == false }

    /// Checks `source` now, stopping a check that is still running.
    public func start(_ source: AssistantSource) {
        task?.cancel()
        self.source = source
        dropped = nil
        call = nil
        output = nil
        corrections = []
        log = [:]
        review = ReviewFixes(text: source.text)
        runs += 1
        phase = .loading
        events(.checkRequested, ["trigger": "keyboard", "language": .string(Self.script(of: source.text)),
                                 "text_chars": .int(source.text.count)])
        task = Task { [check] in
            do {
                let result = try await check(source.text)
                guard !Task.isCancelled else { return }
                let placed = CorrectionLocator.place(result.corrections, serverText: result.original,
                                                     in: source.text).map(\.cleaned)
                self.call = result.call
                self.output = (ModelText.clean(result.corrected, replacing: source.text), result.language)
                self.corrections = placed
                if !placed.isEmpty {
                    self.events(.suggestionShown, ["count": .int(placed.count), "language": .string(result.language)])
                }
                self.phase = placed.isEmpty ? .allGood : .corrections(placed)
            } catch {
                guard !Task.isCancelled else { return }
                self.phase = .failed(self.message(error))
                self.failed(error)
            }
            // Also after a failure: Review doesn't retry by itself, only "Try again" does (as Android).
            self.checkedText = source.text
        }
    }

    /// Stops waiting for the check (panel closed, tab switched, another feature started).
    public func cancel() {
        task?.cancel()
        task = nil
        if phase == .loading { phase = .idle }
    }

    /// The panel closed: the next opening checks again, as Android resets its session.
    public func reset() {
        cancel()
        checkedText = nil
        phase = .idle
        dropped = nil
    }

    // MARK: - Personal dictionary ("Add to dictionary", plan §3.4)

    /// The cards an add removed and the cards left after it, so Undo can put them back.
    private var dropped: (before: [GrammarCorrection], after: [GrammarCorrection])?

    /// Adds the card's word to `dictionary` and drops every card that touches it (matched on the
    /// text as it is now, fixes accepted so far included), with no new check. Returns the word,
    /// or nil when nothing was added (not one word, list full, no cards shown).
    @discardableResult
    public func addToDictionary(_ card: GrammarCorrection, with dictionary: ReviewDictionary) -> String? {
        guard case .corrections(let cards) = phase,
              let added = dictionary.add(card, cards: cards, text: review.text, placed: review.placed) else { return nil }
        dropped = (cards, added.remaining)
        phase = added.remaining.isEmpty ? .allGood : .corrections(added.remaining)
        return added.word
    }

    /// Undo after `addToDictionary`: the dropped cards come back, by id, if nothing changed since.
    public func restoreDropped() {
        defer { dropped = nil }
        guard let dropped else { return }
        switch phase {
        case .corrections(let now) where now.map(\.id) == dropped.after.map(\.id):
            phase = .corrections(dropped.before)
        case .allGood where dropped.after.isEmpty:
            phase = .corrections(dropped.before)
        default:
            break
        }
    }

    /// Writes one fix into `doc`. `currentText` reads the field's text after the write (the
    /// remaining cards still apply to it, so coming back to Review keeps them). On failure the
    /// tab says the text changed.
    public func accept(_ correction: GrammarCorrection, in doc: TextDocument, currentText: () -> String?) {
        guard case .corrections(var remaining) = phase else { return }
        // `review` keeps the text with this fix in it, so a later "Accept all" starts from it.
        guard review.accept(correction, others: remaining, in: doc) else {
            phase = .failed(Self.textChanged)
            return
        }
        remaining.removeAll { $0.id == correction.id }
        log[correction.id] = .accepted
        phase = remaining.isEmpty ? .allGood : .corrections(remaining)
        checkedText = currentText()
        track(.suggestionAccepted, correction)
    }

    public func dismiss(_ correction: GrammarCorrection) {
        guard case .corrections(var remaining) = phase else { return }
        track(.suggestionRejected, correction)
        log[correction.id] = .dismissed
        remaining.removeAll { $0.id == correction.id }
        phase = remaining.isEmpty ? .allGood : .corrections(remaining)
    }

    /// Applies every fix left, from the text as it is now (fixes accepted one by one included), not
    /// the checked text. `replace` writes the fixed text in place of that source and says whether
    /// the field took it.
    public func acceptAll(replace: (AssistantSource, String) -> Bool, currentText: () -> String?) {
        guard let source, case .corrections(let remaining) = phase else { return }
        let fixed = review.applyingAll(remaining)
        if replace(AssistantSource(text: review.text, isSelection: source.isSelection), fixed) {
            phase = .allGood
            checkedText = currentText()
            remaining.forEach {
                log[$0.id] = .accepted
                track(.suggestionAccepted, $0)
            }
        } else {
            phase = .failed(Self.textChanged)
        }
    }

    /// Every suggestion of the current check with its status (1.5).
    public var report: [FeedbackRequest.CheckSuggestion] {
        corrections.map {
            FeedbackRequest.CheckSuggestion(original: $0.original, replacement: $0.replacement,
                                            type: $0.errorType, status: log[$0.id] ?? .pending)
        }
    }

    /// Shown when a fix can no longer be found in the field.
    public static let textChanged = "That text changed. Run the check again."

    /// "bo" when the text has Tibetan script, else "en": a language guess, never the text.
    public static func script(of text: String) -> String {
        text.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) } ? "bo" : "en"
    }

    private func track(_ event: AnalyticsEvent, _ correction: GrammarCorrection) {
        events(event, ["type": .string(correction.errorType), "language": .string(output?.language ?? "auto")])
    }
}
