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
/// on Linux; the panel (`Keyboard/AssistantModel.swift`) owns one, shows `phase` and `banner`, and
/// passes in the field's document and the writes it can do. It plays the part of Android's
/// `CheckSession`, with the same instant-check rules.
///
/// The check is the free `grammar/check-v2` (`check`). Its fixes are placed on the text that was
/// sent by the shared rules (`CorrectionLocator.place`: unsafe and no-op fixes dropped, the server's
/// trim and NFC undone, overlaps dropped), then cleaned like all model text.
///
/// **The instant check.** `instant` (the Tibetan grammar rules on this device, `TibetanRules`, and
/// the server's English rules through `EnglishQuickCheck`, merged by `InstantAnswer.merge`) reads
/// the text when a check starts and again after an instant fix is accepted. Its fixes ("instant")
/// are shown while the AI check runs and are replaced by the AI's answer. When the AI check fails
/// they stay, under the error. They never come from the AI, so they stay out of the check report,
/// and accepting one does not mark the text as checked by the AI. A check that is on its way when an
/// instant fix is accepted is **not** cancelled (the server charges a request the client drops);
/// its answer is for the old text, so it is not shown, and one check of the new text follows it,
/// however many fixes were accepted meanwhile.
///
/// `events` gets `check_requested`, `suggestion_shown`, `suggestion_accepted` / `_rejected`
/// (counts, types and languages, never the text). `failed` gets every check error (the panel
/// shows `error_shown`).
@MainActor
public final class ReviewSession {
    public enum Phase: Equatable, Sendable {
        case idle
        /// The AI check is on its way and there is nothing to show yet.
        case loading
        /// The AI check failed and there are no instant fixes to show.
        case failed(String)
        /// Fixes to show: the AI's, or instant ones (see `banner` and `isInstant`).
        case corrections([GrammarCorrection])
        case allGood
        /// The AI was down and the server's grammar rules answered with nothing to fix (or every fix
        /// is done): finished, not "Checking…". Retry (`start`) asks the AI again; never by itself.
        case aiUnavailable
    }

    /// Shown above instant fixes: they are not the AI's answer.
    public enum Banner: Equatable, Sendable {
        /// The AI check is on its way.
        case checking
        /// The AI check failed; "Try again" runs it again.
        case failed(String)
        /// The AI was down and these fixes are the server's grammar rules' answer; Retry asks the AI.
        case aiUnavailable
    }

    public typealias Check = (String) async throws -> GrammarCheckResponse
    /// The rules on this device: an answer in the grammar check's shape, or nil for nothing to say.
    public typealias Instant = (String) async -> GrammarCheckResponse?
    public typealias Events = (AnalyticsEvent, [String: PropValue]) -> Void

    /// What Review shows. `onChange` is called after every change of `phase` or `banner`.
    public private(set) var phase: Phase = .idle {
        didSet { if phase != oldValue { onChange?() } }
    }
    /// Set only while `phase` shows instant fixes.
    public private(set) var banner: Banner? {
        didSet { if banner != oldValue { onChange?() } }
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
    private let instant: Instant?
    /// Longest text a check may send (`AppConfig.maxGrammarLength`). The panel checks it before it
    /// starts a check; the session checks it before a follow-up of its own (accepted fixes can make
    /// the text longer).
    private let maxLength: Int
    private let events: Events
    private let message: (Error) -> String
    private let failed: (Error) -> Void
    /// Every suggestion the AI returned, and what the user did with each (accepted / dismissed;
    /// absent = still shown), for the full check report (1.5). Instant fixes are never in it.
    private var corrections: [GrammarCorrection] = []
    private var log: [String: FeedbackRequest.SuggestionStatus] = [:]
    /// Ids of the shown fixes that came from the rules, not the AI.
    private var instantIds: Set<String> = []
    /// Ids of the shown fixes from the server's rules answer (the AI was down). The rules on this
    /// device reading the text again do not replace them: in mixed text the server also finds what
    /// the device's rules never do (English, with Harper on the server).
    private var serverRulesIds: Set<String> = []
    /// The AI was down and the server's rules answered (`fallback: "rules"`). Cleared by the next check.
    public private(set) var aiUnavailable = false
    /// `original→replacement` of fixes the user dismissed, so the rules reading the text again do not
    /// bring them back.
    private var dismissed: Set<String> = []
    /// The text the remaining fixes apply to, with the ones accepted so far.
    private var review = ReviewFixes(text: "")
    private var task: Task<Void, Never>?
    private var instantTask: Task<Void, Never>?
    /// The AI has answered for the text shown (its fixes, or All good), so the check report applies.
    public private(set) var hasAIAnswer = false
    /// Instant fixes were accepted while the AI check was on its way: one check of the new text
    /// follows it.
    private var followUp = false

    /// - Parameters:
    ///   - check: the grammar check (`APIClient.checkGrammar`).
    ///   - instant: the rules on this device (`TibetanRules.check`); nil for none.
    ///   - message: the text shown for a failed check.
    ///   - failed: called once for each failed check (not for one that was stopped).
    public init(check: @escaping Check, instant: Instant? = nil, maxLength: Int = AppConfig.maxGrammarLength,
                events: @escaping Events = { _, _ in },
                message: @escaping (Error) -> String, failed: @escaping (Error) -> Void = { _ in }) {
        self.check = check
        self.instant = instant
        self.maxLength = maxLength
        self.events = events
        self.message = message
        self.failed = failed
    }

    /// An AI check is on its way.
    public var isChecking: Bool { task != nil }

    /// Whether opening the panel or the tab should check `text` (`AssistantReview.shouldCheck`).
    public func shouldCheck(_ text: String?) -> Bool {
        AssistantReview.shouldCheck(text: text, checkedText: checkedText, isChecking: isChecking)
    }

    /// Per-fix Accept works on the visible text. A selection gets only "Accept all", because
    /// replacing part of a selection loses the selection.
    public var canApplySingle: Bool { source?.isSelection == false }

    /// The fixes on screen.
    private var shownFixes: [GrammarCorrection] {
        if case .corrections(let shown) = phase { return shown }
        return []
    }

    /// Fixes are shown and every one of them came from the rules.
    private var instantOnly: Bool { !shownFixes.isEmpty && shownFixes.allSatisfy(isInstant) }

    /// The fix came from the server's rules answer (the AI was down), not from this device.
    public func isServerRules(_ correction: GrammarCorrection) -> Bool { serverRulesIds.contains(correction.id) }

    /// The fix came from the rules on this device, not from the AI.
    public func isInstant(_ correction: GrammarCorrection) -> Bool { instantIds.contains(correction.id) }

    /// Checks `source` now, stopping a check that is still running. The rules read it at once.
    public func start(_ source: AssistantSource) {
        task?.cancel()
        instantTask?.cancel()
        followUp = false
        // Instant fixes already shown for exactly this text (the follow-up check after accepting
        // some, or "Try again" after a failure) stay on screen while the AI reads it.
        let keep = instantOnly && review.text == source.text ? shownFixes : []
        self.source = source
        dropped = nil
        call = nil
        output = nil
        corrections = []
        log = [:]
        hasAIAnswer = false
        aiUnavailable = false
        runs += 1
        if keep.isEmpty {
            serverRulesIds = []
            instantIds = []
            review = ReviewFixes(text: source.text)
            banner = nil
            phase = .loading
        } else {
            banner = .checking
            phase = .corrections(keep)
        }
        events(.checkRequested, ["trigger": "keyboard", "language": .string(Self.script(of: source.text)),
                                 "text_chars": .int(source.text.count)])
        let sent = source.text
        task = Task { [check] in
            do {
                let result = try await check(sent)
                guard !Task.isCancelled else { return }
                self.task = nil
                guard self.review.text == sent else { return self.answerDropped() }
                self.answered(result, for: sent)
            } catch {
                guard !Task.isCancelled else { return }
                self.task = nil
                guard self.review.text == sent else { return self.answerDropped() }
                self.checkFailed(error, for: sent)
            }
        }
        runInstant(on: sent)
    }

    /// Stops waiting for the check and the rules (panel closed, tab switched, another feature
    /// started). Instant fixes go with it: the next check reads the text again.
    public func cancel() {
        task?.cancel()
        task = nil
        instantTask?.cancel()
        instantTask = nil
        followUp = false
        if phase == .loading || banner == .checking {
            banner = nil
            instantIds = []
            phase = .idle
        }
    }

    /// The panel closed: the next opening checks again, as Android resets its session.
    public func reset() {
        cancel()
        checkedText = nil
        dismissed = []
        instantIds = []
        banner = nil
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

    // MARK: - Answers

    private func answered(_ result: GrammarCheckResponse, for text: String) {
        if result.isRulesFallback { return rulesAnswered(result, for: text) }
        instantTask?.cancel()
        // A fix the user dismissed (an instant one, while the AI was checking) does not come back.
        let placed = CorrectionLocator.place(result.corrections, serverText: result.original, in: text)
            .map(\.cleaned)
            .filter { !dismissed.contains(Self.key($0)) }
        call = result.call
        output = (ModelText.clean(result.corrected, replacing: text), result.language)
        corrections = placed
        instantIds = []
        serverRulesIds = []
        hasAIAnswer = true
        if !placed.isEmpty {
            events(.suggestionShown, ["count": .int(placed.count), "language": .string(result.language)])
        }
        banner = nil
        phase = placed.isEmpty ? .allGood : .corrections(placed)
        checkedText = text
    }

    /// The AI was down and the server answered with its grammar rules (no words charged). Shown like
    /// the rules on this device, under "AI unavailable" with Retry: finished, not marked as checked by
    /// the AI (no report, no thumbs), and not retried by itself (`checkedText` is set, so reopening
    /// the tab does not send it again). The server's answer covers the whole text, so it replaces every
    /// instant fix.
    private func rulesAnswered(_ result: GrammarCheckResponse, for text: String) {
        // The device's rules may still be loading: their late answer must not land on top of this one.
        instantTask?.cancel()
        let fixes = CorrectionLocator.place(result.corrections, serverText: result.original, in: text)
            .map(\.cleaned)
            .filter { !dismissed.contains(Self.key($0)) }
        aiUnavailable = true
        hasAIAnswer = false
        checkedText = text
        // For "Wrong suggestion?" on one of these fixes: the request it came from and its language
        // (the server's rules also read English when it has Harper).
        call = result.call
        output = (ModelText.clean(result.corrected, replacing: text), result.language)
        review = ReviewFixes(text: text)
        instantIds = Set(fixes.map(\.id))
        serverRulesIds = instantIds
        if fixes.isEmpty {
            banner = nil
            phase = .aiUnavailable
        } else {
            banner = .aiUnavailable
            phase = .corrections(fixes)
        }
    }

    private func checkFailed(_ error: Error, for text: String) {
        let why = message(error)
        // The rules' fixes did not come from the AI: they stay when it fails (offline too).
        if instantOnly {
            banner = .failed(why)
        } else {
            banner = nil
            phase = .failed(why)
        }
        failed(error)
        // Also after a failure: Review doesn't retry by itself, only "Try again" does (as Android).
        checkedText = text
    }

    /// The answer is for text Yigly changed since (instant fixes accepted): nothing is shown from it,
    /// and the one check that was waiting for it starts.
    private func answerDropped() {
        if banner == .checking { banner = nil }
        if phase == .loading { phase = .idle }
        guard followUp else { return }
        followUp = false
        startOwnCheck()
    }

    /// A check the session starts itself (after instant fixes), with the panel's length rule.
    private func startOwnCheck() {
        guard let source else { return }
        guard review.text.count <= maxLength else {
            banner = nil
            phase = .failed(Self.tooLong(maxLength))
            return
        }
        start(AssistantSource(text: review.text, isSelection: source.isSelection))
    }

    /// The panel's message for text over the limit.
    public static func tooLong(_ limit: Int) -> String { "Select up to \(limit) characters and try again." }

    // MARK: - The rules on this device

    private func runInstant(on text: String) {
        instantTask?.cancel()
        guard let instant else { return }
        instantTask = Task {
            guard let response = await instant(text), !Task.isCancelled else { return }
            self.setInstant(response, for: text)
        }
    }

    /// The rules answered for `text`. Their fixes are shown until the AI answers: only while the
    /// fixes still apply to exactly this text and the AI has not answered for it. Earlier instant
    /// fixes are replaced; an instant fix that overlaps a kept one is dropped, as is one the user
    /// dismissed. Same safety filters and placing as an AI answer.
    func setInstant(_ response: GrammarCheckResponse, for text: String) {
        guard review.text == text, !hasAIAnswer, phase != .idle else { return }
        // The server's rules fixes stay (see `serverRulesIds`); the device's earlier ones are replaced.
        let kept = shownFixes.filter { !isInstant($0) || serverRulesIds.contains($0.id) }
        let fresh = CorrectionLocator.place(response.corrections, serverText: response.original, in: text)
            .map(\.cleaned)
            .filter { fix in
                !dismissed.contains(Self.key(fix)) && !kept.contains { Self.overlap(review.placed($0), fix) }
            }
        if kept.isEmpty {
            // Only the rules' fixes are shown, and the fresh ones are placed on the text as it is
            // now: shifts recorded for earlier fixes no longer apply.
            review = ReviewFixes(text: text)
        }
        instantIds = Set(fresh.map(\.id)).union(kept.map(\.id).filter(serverRulesIds.contains))
        let all = (kept + fresh).sorted { review.placed($0).startIndex < review.placed($1).startIndex }
        if all.isEmpty {
            // The rules found nothing (more): back to what the AI check says.
            if case .corrections = phase { noInstantFixesLeft(startCheck: true) }
            return
        }
        switch (phase, banner) {
        case (.failed(let why), _): banner = .failed(why)  // the AI check already failed: say so above them
        case (_, .failed): break
        default: banner = isChecking ? .checking : aiUnavailable ? .aiUnavailable : nil
        }
        phase = .corrections(all)
    }

    // MARK: - Acting on fixes

    /// Writes one fix into `doc`. `currentText` reads the field's text after the write (the
    /// remaining cards still apply to it, so coming back to Review keeps them). On failure the
    /// tab says the text changed. `option` is one of a spelling alert's `options` (`SpellingAlerts`):
    /// that word is written instead of the first guess; anything else is ignored.
    public func accept(_ correction: GrammarCorrection, as option: String? = nil, in doc: TextDocument,
                       currentText: () -> String?) {
        guard case .corrections(var remaining) = phase else { return }
        let chosen = option.flatMap { correction.options?.contains($0) == true ? $0 : nil }
        // `review` keeps the text with this fix in it, so a later "Accept all" starts from it.
        guard review.accept(correction, as: chosen, others: remaining, in: doc) else {
            if isInstant(correction) {
                // The field moved under the rules' fix: drop it, keep the rest.
                drop(correction)
            } else {
                banner = nil
                phase = .failed(Self.textChanged)
            }
            return
        }
        // The fixes left keep their ids (and offsets); `review` knows how far each one moved.
        remaining.removeAll { $0.id == correction.id }
        let wasInstant = isInstant(correction)
        track(.suggestionAccepted, correction)
        instantIds.remove(correction.id)
        serverRulesIds.remove(correction.id)
        if wasInstant {
            afterInstantFixes(remaining: remaining)
        } else {
            log[correction.id] = .accepted
            phase = remaining.isEmpty ? .allGood : .corrections(remaining)
            checkedText = currentText()
        }
    }

    public func dismiss(_ correction: GrammarCorrection) {
        guard case .corrections(var remaining) = phase else { return }
        track(.suggestionRejected, correction)
        dismissed.insert(Self.key(correction))
        remaining.removeAll { $0.id == correction.id }
        if isInstant(correction) {
            instantIds.remove(correction.id)
            serverRulesIds.remove(correction.id)
            if remaining.isEmpty { noInstantFixesLeft(startCheck: false) } else { phase = .corrections(remaining) }
        } else {
            log[correction.id] = .dismissed
            phase = remaining.isEmpty ? .allGood : .corrections(remaining)
        }
    }

    /// True when "Accept all" has something to apply: a fix that is not a spelling alert.
    public var hasSureFixes: Bool {
        guard case .corrections(let shown) = phase else { return false }
        return shown.contains { !SpellingAlerts.isAlert($0) }
    }

    /// Applies every fix left (spelling alerts excepted), from the text as it is now (fixes accepted one by one included), not
    /// the checked text. `replace` writes the fixed text in place of that source and says whether
    /// the field took it.
    public func acceptAll(replace: (AssistantSource, String) -> Bool, currentText: () -> String?) {
        guard let source, case .corrections(let shown) = phase else { return }
        // A spelling alert is a choice of words, never applied in bulk: the user picks on its card.
        // Alerts are only ever shown with instant fixes, and the rules read the new text again below.
        let remaining = shown.filter { !SpellingAlerts.isAlert($0) }
        guard !remaining.isEmpty else { return }
        let fixed = review.applyingAll(remaining)
        let onlyInstant = shown.allSatisfy(isInstant)
        guard replace(AssistantSource(text: review.text, isSelection: source.isSelection), fixed) else {
            banner = nil
            phase = .failed(Self.textChanged)
            return
        }
        remaining.forEach {
            if !isInstant($0) { log[$0.id] = .accepted }
            track(.suggestionAccepted, $0)
        }
        if onlyInstant {
            review = ReviewFixes(text: fixed)
            instantIds = []
            serverRulesIds = []
            afterInstantFixes(remaining: [])
        } else {
            phase = .allGood
            checkedText = currentText()
        }
    }

    /// Only instant fixes were just applied: the AI has still not read the new text, so it is not
    /// marked checked. A check that was running was for the old text: it is not cancelled but left
    /// to finish, its answer is not shown, and then one check of the new text follows. Otherwise,
    /// with no fixes left, one check of the new text starts: the user is in the panel waiting for
    /// one (after a failed check too, as Android; accepting is the only trigger, so it can't loop).
    /// The rules read the new text too.
    private func afterInstantFixes(remaining: [GrammarCorrection]) {
        if isChecking {
            followUp = true
            phase = remaining.isEmpty ? .loading : .corrections(remaining)
            banner = remaining.isEmpty ? nil : .checking
        } else if remaining.isEmpty {
            noInstantFixesLeft(startCheck: true)
        } else {
            phase = .corrections(remaining)
        }
        runInstant(on: review.text)
    }

    /// No instant fixes are left. With the AI check on its way the panel waits for it. Otherwise
    /// one check of the text starts when `startCheck` (a fix was accepted: the text is new to the AI),
    /// or the failed check's error shows again (a fix was dismissed: the text is the same).
    private func noInstantFixesLeft(startCheck: Bool) {
        let failure: String?
        if case .failed(let why) = banner { failure = why } else { failure = nil }
        instantIds = []
        serverRulesIds = []
        if isChecking {
            banner = nil
            phase = .loading
        } else if aiUnavailable {
            // The server said the AI is down: finished, with Retry; never retried by itself.
            banner = nil
            phase = .aiUnavailable
        } else if startCheck, source != nil {
            banner = nil
            phase = .loading
            startOwnCheck()
        } else if let failure {
            banner = nil
            phase = .failed(failure)
        } else {
            banner = nil
            phase = .idle
        }
    }

    private func drop(_ correction: GrammarCorrection) {
        guard case .corrections(var remaining) = phase else { return }
        remaining.removeAll { $0.id == correction.id }
        instantIds.remove(correction.id)
        if remaining.isEmpty { noInstantFixesLeft(startCheck: false) } else { phase = .corrections(remaining) }
    }

    /// Every suggestion of the AI check with its status (1.5). Instant fixes are never in it.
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

    private static func key(_ fix: GrammarCorrection) -> String { "\(fix.original)→\(fix.replacement)" }

    private static func overlap(_ a: GrammarCorrection, _ b: GrammarCorrection) -> Bool {
        a.startIndex < b.endIndex && b.startIndex < a.endIndex
    }

    private func track(_ event: AnalyticsEvent, _ correction: GrammarCorrection) {
        // Instant fixes are Tibetan (this device) or English (the server's rules, Latin letters).
        let latin = (correction.original + correction.replacement).unicodeScalars.contains { $0.isASCII && $0.properties.isAlphabetic }
        let language = output?.language ?? (isInstant(correction) ? (latin ? "en" : "bo") : "auto")
        events(event, ["type": .string(correction.errorType), "language": .string(language)])
    }
}
