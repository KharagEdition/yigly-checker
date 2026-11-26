import SwiftUI
import UIKit
import YiglyCore

/// The ✨ panel (docs/design/ASSISTANT.md): Review · Rewrite · Humanize · Translate
/// on the text the keyboard can see (or the selection). Server features need Full
/// Access and a signed-in app; typing never does.
///
/// As on Android, the panel opens on Review and checks the text straight away (the free
/// grammar check, the one request the design lets run on open; `AssistantReview`, tested),
/// plus one quota read (`GET /v1/user/quota`) per opening, so the panel knows the plan and
/// the Free extras lock. Every other tab waits for a tap. Rewrite's rules live in
/// `AssistantRewriteState` (YiglyCore, tested).
@MainActor
final class AssistantModel: ObservableObject {
    enum Feature: String, CaseIterable, Identifiable {
        case check = "Review", rewrite = "Rewrite", humanize = "Humanize", translate = "Translate"
        var id: String { rawValue }
    }

    /// State of a one-shot feature (Check, Translate, Humanize).
    enum Phase: Equatable {
        case idle
        case loading
        case failed(String)
        case corrections([GrammarCorrection])
        case allGood
        /// One result to use (translation, humanized text).
        case result(String)
    }

    /// The text a request was made on. Applying results checks it is still there.
    struct Source: Equatable {
        let text: String
        let isSelection: Bool
    }

    @Published var feature: Feature = .check
    @Published private(set) var checkPhase: Phase = .idle
    @Published private(set) var translatePhase: Phase = .idle
    @Published private(set) var humanizePhase: Phase = .idle
    @Published private(set) var rewrite = AssistantRewriteState()
    /// Shown in Rewrite instead of the state's status (no text, too long, text changed).
    @Published private(set) var rewriteNotice: String?
    @Published var humanizeChoice: HumanizeChoice = .natural {
        didSet {
            if humanizeChoice != oldValue {
                analytics.track(.humanizeVoiceSelected, ["voice": .string(humanizeChoice.voice.rawValue)],
                                screen: Self.screen)
            }
        }
    }
    /// `targetLang` for Translate: "en", "bo", or a language name such as "hindi".
    /// The user picks it with `chooseTarget(_:)`.
    @Published private(set) var targetLanguage = "bo"
    /// Last `GET /v1/user/quota`; nil until read.
    @Published private(set) var quota: Quota?
    /// The server answered PREMIUM_REQUIRED to Humanize.
    @Published private(set) var premiumDenied = false
    /// "Added `word` · Undo" after a card's Add to dictionary; nil when not shown.
    @Published private(set) var addedWord: String?
    /// The personal dictionary in Review (YiglyCore, tested): check with it, card actions, offers.
    let dictionary: ReviewDictionary
    /// The cards an Add removed, put back by Undo while nothing else changed.
    private var cardsBeforeAdd: (before: [GrammarCorrection], after: [GrammarCorrection])?

    weak var host: KeyboardHost?
    /// 👍/👎 and "What went wrong?" for the panel's results.
    let feedback: FeedbackCenter
    static let screen = "keyboard_panel"
    private let api: APIClient
    private let analytics: Analytics
    /// Writing preferences the app copied into the App Group (Profile › Writing preferences).
    private let preferencesStore: SharedPreferencesStore
    private(set) var preferences = Profile.Preferences()
    private var sources: [Feature: Source] = [:]
    /// The AI call behind each one-shot feature's current result (Check, Humanize, Translate).
    private var calls: [Feature: AICall] = [:]
    /// Check: the server's corrected text and detected language, for feedback and events.
    private var checkOutput: (corrected: String, language: String)?
    /// Check: every suggestion the server returned, and what the user did with each
    /// (accepted / dismissed; absent = still shown), for the full check report (1.5).
    private var checkCorrections: [GrammarCorrection] = []
    private var checkLog: [String: FeedbackRequest.SuggestionStatus] = [:]
    /// Check: the text the remaining fixes apply to, with the ones accepted so far (`ReviewFixes`).
    private var review = ReviewFixes(text: "")
    /// Counts checks, so a result without a request id still has its own feedback key.
    private var checkRuns = 0
    /// The text the last finished check was for, so Review doesn't check the same text twice.
    private var checkedText: String?
    /// Closes the panel ("All done" › Close). Set by the keyboard model.
    var onClose: (() -> Void)?
    private var task: Task<Void, Never>?
    private var quotaTask: Task<Void, Never>?

    init(api: APIClient, preferencesStore: SharedPreferencesStore = SharedPreferencesStore(),
         analytics: Analytics = .shared) {
        self.api = api
        self.preferencesStore = preferencesStore
        self.analytics = analytics
        self.dictionary = ReviewDictionary(sync: DictionarySync(remote: api))
        // canType: false — an extension can't type into its own fields, so its forms have no text boxes.
        self.feedback = FeedbackCenter(screen: Self.screen, api: api, analytics: analytics, canType: false)
        loadPreferences()
    }

    /// Re-reads the shared preferences (each time the keyboard appears) and resets
    /// Translate to them. Rewrite picks up the style when the panel opens. Also starts a new field
    /// session for the dictionary's dismissal counts (a new text).
    func loadPreferences() {
        preferences = preferencesStore.load() ?? Profile.Preferences()
        targetLanguage = preferences.translateTarget(for: nil)
        dictionary.newFieldSession()
    }

    // MARK: - Opening

    /// The panel became visible: opens on Review, which checks the text if there is any (as on
    /// Android), pre-selects the saved Rewrite style (no request) and reads the quota once.
    func panelOpened() {
        rewrite.open(preferred: preferences.tone, text: host.flatMap { currentSource($0) }?.text)
        if feature != .check {
            cancel()
            feature = .check
        }
        loadQuota()
        reviewIfNeeded()
    }

    /// The panel closed or the keyboard went away. An open 👎 sheet still sends its 👎.
    /// The next opening checks again, as Android resets its session.
    func panelClosed() {
        cancel()
        feedback.dismiss()
        checkedText = nil
        checkPhase = .idle
        hideAddedWord()
    }

    /// Review's own check: runs when the panel or the tab opens, if the text is new.
    private func reviewIfNeeded() {
        guard blocker == nil, let host else { return }
        let text = currentSource(host)?.text
        guard AssistantReview.shouldCheck(text: text, checkedText: checkedText,
                                          isChecking: checkPhase == .loading) else { return }
        runCheck()
    }

    /// There is text to work on (the selection or the field's visible text).
    var hasText: Bool { host.map { currentSource($0) != nil } ?? false }

    func select(_ feature: Feature) {
        guard feature != self.feature else { return }
        cancel()
        feedback.dismiss()
        switch feature {
        case .translate:
            // Opens on the preferred language; Tibetan text goes to English instead.
            targetLanguage = preferences.translateTarget(for: host.flatMap { currentSource($0) }?.text)
        case .rewrite:
            rewriteNotice = nil
            rewrite.open(preferred: preferences.tone, text: host.flatMap { currentSource($0) }?.text)
        case .check, .humanize:
            break
        }
        self.feature = feature
        if feature == .check { reviewIfNeeded() }
    }

    /// Stops waiting for a request (panel closed, tab switched).
    func cancel() {
        task?.cancel()
        task = nil
        rewrite.cancel()
        if checkPhase == .loading { checkPhase = .idle }
        if translatePhase == .loading { translatePhase = .idle }
        if humanizePhase == .loading { humanizePhase = .idle }
    }

    private func loadQuota() {
        guard blocker == nil, quotaTask == nil else { return }
        quotaTask = Task { [api] in
            defer { self.quotaTask = nil }
            guard let quota = try? await api.getQuota() else { return }
            self.quota = quota
            self.rewrite.setExtrasLocked(quota.extrasExhausted)
            if quota.isPremium { self.premiumDenied = false }
        }
    }

    // MARK: - What the views ask

    /// Why server features can't run right now, or nil if they can: never on a password,
    /// code, card or other private field (nothing is read from it).
    var blocker: String? {
        guard let host else { return nil }
        if !host.fieldPrivacy.maySend {
            return "Yigly is off in password and private fields. Nothing here is read or sent."
        }
        if !host.hasFullAccess {
            return "Turn on Allow Full Access for Yigly in Settings › General › Keyboard › Keyboards › Yigly to use Check, Rewrite, Humanize and Translate. Typing works without it."
        }
        if !api.isSignedIn {
            return "Open the Yigly Checker app and sign in. The keyboard uses the same account."
        }
        return nil
    }

    /// Free extras used up: Rewrite tones and Translate are locked (Improve and Check still work).
    var extrasLocked: Bool { rewrite.extrasLocked }

    /// Humanize is Premium-only. Unknown plan (quota not read) lets the server decide.
    var humanizeLocked: Bool { premiumDenied || quota.map { !$0.isPremium } ?? false }

    /// Translate's choices: English and Tibetan, plus the account's other language if it has one.
    var translateTargets: [String] {
        let preferred = preferences.translateTarget(for: nil)
        return ["en", "bo"].contains(preferred) ? ["en", "bo"] : ["en", "bo", preferred]
    }

    var voiceSampleReady: Bool { humanizeChoice.isReady(voiceSample: preferences.voiceSample) }

    /// Per-correction Accept works on the visible text. For a selection we only
    /// offer "Fix all", because replacing part of a selection loses the selection.
    var canApplySingle: Bool { sources[.check]?.isSelection == false }

    // MARK: - Check

    func runCheck() {
        guard let source = validSource(limit: AppConfig.maxGrammarLength, fail: { self.checkPhase = .failed($0) })
        else { return }
        sources[.check] = source
        calls[.check] = nil
        checkOutput = nil
        checkCorrections = []
        checkLog = [:]
        review = ReviewFixes(text: source.text)
        checkRuns += 1
        checkPhase = .loading
        trackAction("check")
        analytics.track(.checkRequested, ["trigger": "keyboard", "language": .string(Self.script(of: source.text)),
                                          "text_chars": .int(source.text.count)], screen: Self.screen)
        start { [api, dictionary] in
            // With the dictionary words in the text; the answer comes back without fixes to them.
            let result = try await dictionary.check(source.text) { try await api.checkGrammar($0, dictionary: $1) }
            // Placed on the text we sent by the shared rules (unsafe and no-op fixes dropped,
            // server trim and NFC undone, overlaps dropped), then cleaned like all model text.
            let corrections = CorrectionLocator.place(result.corrections, serverText: result.original,
                                                      in: source.text).map(\.cleaned)
            self.calls[.check] = result.call
            self.checkOutput = (ModelText.clean(result.corrected, replacing: source.text), result.language)
            self.checkCorrections = corrections
            if !corrections.isEmpty {
                self.analytics.track(.suggestionShown, ["count": .int(corrections.count),
                                                        "language": .string(result.language)], screen: Self.screen)
            }
            return corrections.isEmpty ? .allGood : .corrections(corrections)
        } done: { phase in
            self.checkPhase = phase
            // Also after a failure: Review doesn't retry by itself, only "Try again" does (as Android).
            self.checkedText = source.text
        }
    }

    func apply(_ correction: GrammarCorrection) {
        guard let host, case .corrections(var remaining) = checkPhase else { return }
        // `review` keeps the text with this fix in it, so a later "Accept all" starts from it.
        guard review.accept(correction, others: remaining, in: host.document) else {
            checkPhase = .failed("That text changed. Run the check again.")
            return
        }
        remaining.removeAll { $0.id == correction.id }
        checkLog[correction.id] = .accepted
        checkPhase = remaining.isEmpty ? .allGood : .corrections(remaining)
        // The cards left still apply to the new text: coming back to Review keeps them.
        checkedText = currentSource(host)?.text
        trackSuggestion(.suggestionAccepted, correction)
    }

    func dismiss(_ correction: GrammarCorrection) {
        guard case .corrections(var remaining) = checkPhase else { return }
        dictionary.dismissed(correction)
        trackSuggestion(.suggestionRejected, correction)
        checkLog[correction.id] = .dismissed
        remaining.removeAll { $0.id == correction.id }
        checkPhase = remaining.isEmpty ? .allGood : .corrections(remaining)
    }

    func applyAll() {
        guard let source = sources[.check], case .corrections(let corrections) = checkPhase else { return }
        // From the text as it is now (fixes accepted one by one included), not the checked text.
        let fixed = review.applyingAll(corrections)
        if replace(Source(text: review.text, isSelection: source.isSelection), with: fixed) {
            checkPhase = .allGood
            checkedText = host.flatMap { currentSource($0) }?.text
            corrections.forEach {
                checkLog[$0.id] = .accepted
                trackSuggestion(.suggestionAccepted, $0)
            }
        } else {
            checkPhase = .failed("That text changed. Run the check again.")
        }
    }

    // MARK: - Personal dictionary (plan §3.4; rules in YiglyCore `ReviewDictionary`)

    /// The word this card's "Add to dictionary" adds, or nil (no button): the span is not one
    /// word, it is in the list already, or the field is private.
    func dictionaryWord(for correction: GrammarCorrection) -> String? {
        guard host?.fieldPrivacy.maySend == true else { return nil }
        return dictionary.word(for: correction)
    }

    /// The card asks "You often keep … Add it to your dictionary?" instead of waiting.
    func offersToAdd(_ correction: GrammarCorrection) -> Bool {
        guard host?.fieldPrivacy.maySend == true else { return false }
        return dictionary.shouldOffer(correction)
    }

    /// Adds the card's word and removes every card that touches it, with no new check.
    func addToDictionary(_ correction: GrammarCorrection) {
        guard host?.fieldPrivacy.maySend == true, case .corrections(let cards) = checkPhase,
              let added = dictionary.add(correction, cards: cards, text: review.text, placed: review.placed)
        else { return }
        checkPhase = added.remaining.isEmpty ? .allGood : .corrections(added.remaining)
        cardsBeforeAdd = (cards, added.remaining)
        addedWord = added.word
    }

    /// "Undo" on "Added …": the word leaves the list; its cards come back if nothing else changed.
    func undoAddToDictionary() {
        guard let word = addedWord else { return }
        dictionary.undo(word)
        if let saved = cardsBeforeAdd {
            switch checkPhase {
            case .corrections(let now) where now == saved.after: checkPhase = .corrections(saved.before)
            case .allGood where saved.after.isEmpty: checkPhase = .corrections(saved.before)
            default: break
            }
        }
        cardsBeforeAdd = nil
        addedWord = nil
    }

    func hideAddedWord() {
        addedWord = nil
        cardsBeforeAdd = nil
    }

    /// The answer to the offer: Add, Not now, or Never for this word.
    func answerOffer(_ correction: GrammarCorrection, _ answer: DictionaryDismissals.Answer) {
        if answer == .add {
            addToDictionary(correction)
        } else {
            dictionary.answer(correction, answer)
            objectWillChange.send()
        }
    }

    private func trackSuggestion(_ event: AnalyticsEvent, _ correction: GrammarCorrection) {
        analytics.track(event, ["type": .string(correction.errorType),
                                "language": .string(checkOutput?.language ?? "auto")], screen: Self.screen)
    }

    // MARK: - Rewrite

    /// A tile was tapped: runs it, or shows its kept results for this text.
    func tapStyle(_ style: RewriteStyle) {
        guard blocker == nil, let host else { return }
        cancel()
        rewriteNotice = nil
        let limit = style == .improve ? AppConfig.maxGrammarLength : AppConfig.maxRewriteLength
        guard let source = currentSource(host) else {
            rewriteNotice = "Type or select some text first."
            return
        }
        guard source.text.count <= limit else {
            rewriteNotice = "Select up to \(limit) characters and try again."
            return
        }
        sources[.rewrite] = source
        analytics.track(.toneSelected, ["tone": .string(style.rawValue)], screen: Self.screen)
        guard let request = rewrite.tap(style, text: source.text) else { return }
        trackAction("rewrite")
        send(request)
    }

    /// "↻ 3 more {Style} versions" (`fresh: true`).
    func moreVersions() {
        guard let host, let source = currentSource(host) else { return }
        cancel()
        rewriteNotice = nil
        sources[.rewrite] = source
        guard let request = rewrite.moreVersions(text: source.text) else { return }
        trackAction("rewrite")
        send(request)
    }

    func chooseVersion(_ index: Int) { rewrite.choose(index) }

    /// Puts the chosen version in place of the selection or the visible text.
    func useRewrite() {
        guard let text = rewrite.chosenText, let source = sources[.rewrite] else { return }
        if !replace(source, with: text) {
            rewriteNotice = "That text changed. Tap a style to rewrite it again."
        }
        rewrite.used()
    }

    private func send(_ request: AssistantRewriteState.Request) {
        task = Task { [api] in
            do {
                let texts: [String]
                let call: AICall?
                if let tone = request.style.tone {
                    let response = try await api.adjustTone(request.text, tone: tone, variations: 3,
                                                            fresh: request.fresh)
                    texts = response.variations
                    call = response.call
                } else {
                    // Improve = the grammar check's corrected text (free), keeping dictionary words.
                    let words = PersonalDictionary.words(in: request.text, from: dictionary.store.words)
                    let response = try await api.checkGrammar(request.text, dictionary: words)
                    texts = [response.corrected]
                    call = response.call
                }
                guard !Task.isCancelled else { return }
                self.rewrite.finish(request, texts: texts, call: call)
            } catch {
                guard !Task.isCancelled else { return }
                let extrasLimit = (error as? APIError)?.isExtrasLimit == true
                self.rewrite.fail(request, message: Self.message(for: error), extrasLimit: extrasLimit)
                self.trackError(error, paywall: extrasLimit)
            }
        }
    }

    // MARK: - Humanize

    func runHumanize() {
        guard !humanizeLocked else { return }
        let choice = humanizeChoice
        let sample = HumanizeChoice.usableSample(preferences.voiceSample)
        guard choice.isReady(voiceSample: preferences.voiceSample) else { return }
        guard let source = validSource(limit: AppConfig.maxRewriteLength, fail: { self.humanizePhase = .failed($0) })
        else { return }
        sources[.humanize] = source
        humanizePhase = .loading
        trackAction("humanize")
        start { [api] in
            let response = try await api.humanize(source.text, voice: choice.voice, voiceSample: sample)
            self.calls[.humanize] = response.call
            return .result(ModelText.clean(response.humanized, replacing: source.text))
        } done: { self.humanizePhase = $0 } failed: { error in
            if (error as? APIError)?.isPremiumRequired == true {
                self.analytics.track(.paywallViewed, ["trigger": "feature"], screen: Self.screen)
                self.premiumDenied = true
                self.humanizePhase = .idle
                return true
            }
            return false
        }
    }

    func useHumanized() {
        guard case .result(let text) = humanizePhase, let source = sources[.humanize] else { return }
        humanizePhase = replace(source, with: text) ? .idle : .failed("That text changed. Run it again.")
    }

    // MARK: - Translate

    func runTranslate() {
        guard !extrasLocked else { return }
        guard let source = validSource(limit: AppConfig.maxRewriteLength, fail: { self.translatePhase = .failed($0) })
        else { return }
        let target = targetLanguage
        sources[.translate] = source
        translatePhase = .loading
        trackAction("translate")
        start { [api] in
            let response = try await api.translate(source.text, to: target)
            self.calls[.translate] = response.call
            return .result(ModelText.clean(response.translated, replacing: source.text))
        } done: { self.translatePhase = $0 } failed: { error in
            if (error as? APIError)?.isExtrasLimit == true {
                self.analytics.track(.paywallViewed, ["trigger": "limit"], screen: Self.screen)
                self.rewrite.setExtrasLocked(true)
                self.translatePhase = .idle
                return true
            }
            return false
        }
    }

    func useTranslation() {
        guard case .result(let text) = translatePhase, let source = sources[.translate] else { return }
        translatePhase = replace(source, with: text) ? .idle : .failed("That text changed. Run it again.")
    }

    func copyTranslation() {
        guard case .result(let text) = translatePhase else { return }
        UIPasteboard.general.string = text
        analytics.track(.textCopied, ["feature": "translation"], screen: Self.screen)
    }

    /// A target chip was tapped.
    func chooseTarget(_ target: String) {
        guard target != targetLanguage else { return }
        targetLanguage = target
        analytics.track(.translatePairSelected, ["source": "auto", "target": .string(target)], screen: Self.screen)
    }

    // MARK: - Feedback subjects

    /// The finished check (corrections, "Looks good", or everything accepted / dismissed).
    /// Shown whenever a check has finished (1.5); without a request id it gets a local key.
    var checkFeedback: FeedbackSubject? {
        guard let source = sources[.check] else { return nil }
        switch checkPhase {
        case .corrections, .allGood: break
        case .idle, .loading, .failed, .result: return nil
        }
        let call = calls[.check]
        return FeedbackSubject(key: call?.requestId ?? "check-\(checkRuns)", feature: .grammar, call: call,
                               inputText: source.text, outputText: checkOutput?.corrected,
                               language: checkOutput?.language, suggestions: checkReport)
    }

    /// Every suggestion of the current check with its status (1.5).
    private var checkReport: [FeedbackRequest.CheckSuggestion] {
        checkCorrections.map {
            FeedbackRequest.CheckSuggestion(original: $0.original, replacement: $0.replacement,
                                            type: $0.errorType, status: checkLog[$0.id] ?? .pending)
        }
    }

    /// "Report a problem with this check": the full report form in the panel.
    func reportCheck() {
        guard let subject = checkFeedback else { return }
        feedback.openCheckReport(subject)
    }

    /// "Wrong suggestion?" on one correction.
    func suggestionFeedback(_ correction: GrammarCorrection) -> FeedbackSubject {
        let call = calls[.check]
        return FeedbackSubject(key: "\(call?.requestId ?? "check")~\(correction.id)", feature: .grammar,
                               call: call, inputText: sources[.check]?.text, language: checkOutput?.language,
                               suggestion: .init(original: correction.original, replacement: correction.replacement,
                                                 type: correction.errorType))
    }

    /// One Rewrite version. Improve is a Rewrite style, so it reports as `tone` too.
    func rewriteFeedback(_ index: Int) -> FeedbackSubject? {
        guard case .results(let versions) = rewrite.status, versions.texts.indices.contains(index),
              let call = versions.call else { return nil }
        return FeedbackSubject(key: "\(call.requestId)#\(index)", feature: .tone, call: call,
                               inputText: rewrite.text, outputText: versions.texts[index],
                               tone: rewrite.selected.rawValue)
    }

    var humanizeFeedback: FeedbackSubject? {
        guard case .result(let text) = humanizePhase, let call = calls[.humanize] else { return nil }
        return FeedbackSubject(key: call.requestId, feature: .humanize, call: call,
                               inputText: sources[.humanize]?.text, outputText: text,
                               voice: humanizeChoice.voice.rawValue)
    }

    var translateFeedback: FeedbackSubject? {
        guard case .result(let text) = translatePhase, let call = calls[.translate] else { return nil }
        return FeedbackSubject(key: call.requestId, feature: .translation, call: call,
                               inputText: sources[.translate]?.text, outputText: text,
                               sourceLanguage: "auto", targetLanguage: targetLanguage)
    }

    // MARK: - Plumbing

    /// Runs `work`, then hands its phase (or the error as `.failed`) to `done`.
    /// `failed` may handle an error itself (return true), e.g. to show a lock instead.
    private func start(_ work: @escaping () async throws -> Phase,
                       done: @escaping (Phase) -> Void,
                       failed: @escaping (Error) -> Bool = { _ in false }) {
        task?.cancel()
        task = Task {
            do {
                let phase = try await work()
                guard !Task.isCancelled else { return }
                done(phase)
            } catch {
                guard !Task.isCancelled else { return }
                if !failed(error) {
                    done(.failed(Self.message(for: error)))
                    self.trackError(error)
                }
            }
        }
    }

    private static func message(for error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? "Something went wrong."
    }

    // MARK: - Events (never the text itself)

    private func trackAction(_ action: String) {
        analytics.track(.keyboardAction, ["action": .string(action)], screen: Self.screen)
    }

    /// `error_shown` for an error card; a Free-limit lock counts as a paywall view instead.
    private func trackError(_ error: Error, paywall: Bool = false) {
        if paywall {
            analytics.track(.paywallViewed, ["trigger": "limit"], screen: Self.screen)
        } else {
            analytics.track(.errorShown, ["code": .string(FeedbackCenter.code(for: error)),
                                          "screen": .string(Self.screen)], screen: Self.screen)
        }
    }

    /// "bo" when the text has Tibetan script, else "en" — a language guess, never the text.
    static func script(of text: String) -> String {
        text.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) } ? "bo" : "en"
    }

    private func validSource(limit: Int, fail: (String) -> Void) -> Source? {
        guard blocker == nil, let host else { return nil }
        cancel()
        guard let source = currentSource(host) else {
            fail("Type or select some text first.")
            return nil
        }
        guard source.text.count <= limit else {
            fail("Select up to \(limit) characters and try again.")
            return nil
        }
        return source
    }

    private func currentSource(_ host: KeyboardHost) -> Source? {
        guard host.fieldPrivacy.maySend else { return nil }
        if let selected = host.selectedText, !selected.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return Source(text: selected, isSelection: true)
        }
        let text = DocumentEditor.snapshot(of: host.document).text
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        return Source(text: text, isSelection: false)
    }

    /// Replaces the selection (typing over it) or the visible text. False if the text changed.
    private func replace(_ source: Source, with output: String) -> Bool {
        guard let host, host.fieldPrivacy.maySend else { return false }
        let doc = host.document
        let text = ModelText.clean(output, replacing: source.text)
        if source.isSelection {
            // Typing while text is selected replaces the selection, if it is still the same one.
            guard host.selectedText == source.text else { return false }
            doc.insertText(text)
            return true
        }
        return DocumentEditor.replaceAll(expected: source.text, with: text, in: doc)
    }
}
