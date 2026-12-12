import SwiftUI
import UIKit
import YiglyCore

/// The ✨ panel (docs/design/ASSISTANT.md): Review · Rewrite · Reply · Humanize · Translate · More
/// on the text the keyboard can see (or the selection). Server features need Full
/// Access and a signed-in app; typing never does.
///
/// As on Android, the panel opens on Review and checks the text straight away (the free
/// grammar check, the one request the design lets run on open; `AssistantReview`, tested),
/// plus one quota read (`GET /v1/user/quota`) per opening, so the panel knows the plan and
/// the Free extras lock. Every other tab waits for a tap. Rewrite's rules live in
/// `AssistantRewriteState`, Reply's in `ReplySession` and More's in `AssistSession` (YiglyCore, tested).
@MainActor
final class AssistantModel: ObservableObject {
    enum Feature: String, CaseIterable, Identifiable {
        case check = "Review", rewrite = "Rewrite", reply = "Reply", humanize = "Humanize", translate = "Translate",
             more = "More"
        var id: String { rawValue }
        /// Tab label in the app language (the raw value is its English key).
        var title: String { L(rawValue) }

        /// The tab an AI button in the bar opens (K1).
        init(_ action: AiAction) {
            switch action {
            case .check: self = .check
            case .rewrite: self = .rewrite
            case .humanize: self = .humanize
            case .translate: self = .translate
            }
        }

        /// The panel's tabs: the user's bar buttons first, in their order (A3), then every other tab.
        static func panelOrder(_ buttons: [AiAction]) -> [Feature] {
            let first = AiBar.panelOrder(buttons).map(Feature.init)
            return first + allCases.filter { !first.contains($0) }
        }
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
        /// Review: the AI was down and the server's grammar rules found nothing; Retry asks the AI.
        case aiUnavailable

        /// Review's phase (`ReviewSession`).
        init(_ phase: ReviewSession.Phase) {
            switch phase {
            case .idle: self = .idle
            case .loading: self = .loading
            case .failed(let message): self = .failed(message)
            case .corrections(let corrections): self = .corrections(corrections)
            case .allGood: self = .allGood
            case .aiUnavailable: self = .aiUnavailable
            }
        }
    }

    /// The text a request was made on. Applying results checks it is still there.
    typealias Source = AssistantSource

    @Published var feature: Feature = .check
    @Published private(set) var checkPhase: Phase = .idle
    /// Above the Tibetan rules' fixes: the AI check is on its way, or failed (`ReviewSession`).
    @Published private(set) var checkBanner: ReviewSession.Banner?
    /// "Check while typing": how many fixes the Tibetan rules found in the field (shown on ✨).
    @Published private(set) var typingCount = 0
    @Published private(set) var translatePhase: Phase = .idle
    @Published private(set) var humanizePhase: Phase = .idle
    @Published private(set) var rewrite = AssistantRewriteState()
    /// Shown in Rewrite instead of the state's status (no text, too long, text changed).
    @Published private(set) var rewriteNotice: String?
    /// Reply (A1): the message received (selected or pasted), the mood, the replies (YiglyCore, tested).
    @Published private(set) var reply = ReplySession()
    /// Shown in Reply above the state's status (nothing to paste, selection gone).
    @Published private(set) var replyNotice: String?
    /// More (A2): Summary, Continue writing, Explain, Honorific (YiglyCore `AssistSession`, tested).
    @Published private(set) var more = AssistSession()
    /// Shown in More instead of the state's status (no text, too long, text changed).
    @Published private(set) var moreNotice: String?
    /// My tones (Rewrite) and My assistants (More), Premium: the account's list, cached in the App
    /// Group and read again from the server once per panel opening (A4, A5).
    @Published private(set) var aiPreferences: AIPreferences?
    /// A My tones chip and its versions (YiglyCore `CustomRunSession`, tested).
    @Published private(set) var myTones = CustomRunSession<String>(allowsMore: true)
    /// A My assistants chip and its result.
    @Published private(set) var myAssistants = CustomRunSession<String>(allowsMore: false)
    private let aiPreferencesStore = AIPreferencesStore()
    private var aiPreferencesTask: Task<Void, Never>?
    private var aiPreferencesRead = false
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
    /// The bar's ↶ undoes the panel's last changes (K7): only while the field is exactly as the panel left it.
    @Published private(set) var canUndo = false
    /// The run of changes the panel made to this field (`AiUndo`, YiglyCore). Memory only.
    private var undo = AiUndo()
    /// The personal dictionary in Review (YiglyCore, tested): check with it, card actions, offers.
    let dictionary: ReviewDictionary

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
    /// The AI call behind each one-shot feature's current result (Humanize, Translate).
    private var calls: [Feature: AICall] = [:]
    /// Review's check and its fixes (YiglyCore, tested); `checkPhase` mirrors its phase.
    private var review: ReviewSession!
    /// The Tibetan grammar rules on this device (JavaScriptCore, about 1–2 MB once loaded): their
    /// fixes show while the AI check runs. Loaded on the first check (Tibetan or English), freed by `releaseRules`.
    private let rules: TibetanRules
    /// A few English rules of our own (a/an, "the the", capitals, spacing), in the same JS context as
    /// the Tibetan rules: offline sure fixes (YiglyCore `EnglishRules`, tested).
    private let englishRules: EnglishRules
    /// English grammar rules on the server (`/v1/grammar/quick`; Harper does not fit in the keyboard's
    /// memory): only changed English sentences, after a 2 s pause or 8 words, cached for the session.
    private var english: EnglishQuickCheck!
    /// Spelling alerts from the phone's own spell checker (`UITextChecker`): offline, no memory of
    /// ours, nothing sent. They show with the rules' fixes until the AI answers, and stay when the
    /// server's English rules are busy or out of reach (YiglyCore `SpellingAlerts`, tested).
    private let speller = SystemSpellChecker()
    /// "Check while typing" (off by default): the same rules, on a typing pause, outside the panel.
    private var typing: TypingRules!
    /// Sends the final text the rules above read, with their results, to POST /v1/rules/results when
    /// signed in, online and with Full Access (YiglyCore `RulesUploader`, tested): once the field's
    /// text settles (12 s idle, the AI check, accept, close, the keyboard going away), never per pause.
    /// Offline or signed out nothing is sent or kept. Never for a private field.
    private var uploader: RulesUploader!
    private let network = NetworkStatus()
    /// Opaque id of the field session (a new one each time the keyboard appears); never a name or URL.
    private var fieldId = UUID().uuidString
    /// Closes the panel ("All done" › Close). Set by the keyboard model.
    var onClose: (() -> Void)?
    private var task: Task<Void, Never>?
    private var quotaTask: Task<Void, Never>?
    /// `GET /v1/assist/capabilities`, once per panel opening, when More first opens.
    private var capabilitiesTask: Task<Void, Never>?

    init(api: APIClient, preferencesStore: SharedPreferencesStore = SharedPreferencesStore(),
         analytics: Analytics = .shared) {
        self.api = api
        let rules = TibetanRules(bundle: .main)
        self.rules = rules
        let englishRules = EnglishRules(sharing: rules)
        self.englishRules = englishRules
        self.preferencesStore = preferencesStore
        self.analytics = analytics
        let dictionary = ReviewDictionary(sync: DictionarySync(remote: api))
        self.dictionary = dictionary
        // canType: false — an extension can't type into its own fields, so its forms have no text boxes.
        self.feedback = FeedbackCenter(screen: Self.screen, api: api, analytics: analytics, canType: false)
        // The dictionary words in the sent sentences go with them; the server leaves them alone.
        let english = EnglishQuickCheck(
            send: { [api] text, words in try await api.quickCheck(text, dictionary: words) },
            words: { PersonalDictionary.words(in: $0, from: dictionary.store.words) })
        self.english = english
        review = ReviewSession(
            // With the dictionary words in the text; the answer comes back without fixes to them.
            // Review reads `fallback: "rules"` (the AI is down), so it opts in; Improve does not.
            check: { [api] text in
                try await dictionary.check(text) {
                    try await api.checkGrammar($0, dictionary: $1, allowRulesFallback: true)
                }
            },
            // The Tibetan rules on this device and the server's English rules (new English sentences
            // only; cached ones answer at once), leaving the dictionary words alone too. The AI check
            // of the same text has started, so the device rules' answer is final for the upload at
            // once (only the Tibetan rules run here; the server's English answer is not uploaded).
            // The spelling alerts are found on this device and are never uploaded or sent.
            // This device's English rules are not uploaded either.
            instant: { [weak self, speller, englishRules] text in
                let tibetan = await self?.rulesAnswer(text, settle: .aiCheck)
                let english = await english.check(text)
                let own = await englishRules.fixes(text, includeUnfinished: true)
                let spelling = SpellingAlerts.find(in: text, checker: speller, includeUnfinished: true)
                return InstantAnswer.merge(text, tibetan: tibetan, english: english, englishRules: own,
                                           spelling: spelling)
                    .map(dictionary.filtered)
            },
            events: { [analytics] event, props in analytics.track(event, props, screen: Self.screen) },
            message: Self.message(for:),
            failed: { [weak self] in self?.trackError($0) })
        typing = TypingRules(instant: { [weak self] text in await self?.rulesAnswer(text, settle: nil) },
                             english: english,
                             // The word still being typed is not judged.
                             spelling: { [speller] in SpellingAlerts.find(in: $0, checker: speller, includeUnfinished: false) },
                             englishRules: { [englishRules] in await englishRules.fixes($0, includeUnfinished: false) },
                             filter: dictionary.filtered)
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        uploader = RulesUploader(
            appVersion: version,
            // Only the Tibetan rules' results are uploaded: this device's English rules are not.
            languages: [.bo],
            send: { [api] in try await api.uploadRulesResults($0) },
            isOnline: { [weak self, network] in network.isOnline && (self?.host?.hasFullAccess ?? false) },
            isSignedIn: { [api] in api.isSignedIn })
        typing.onChange = { [weak self] in
            guard let self else { return }
            self.typingCount = self.typing.count
        }
        review.onChange = { [weak self] in
            guard let self else { return }
            self.checkPhase = Phase(self.review.phase)
            self.checkBanner = self.review.banner
        }
        loadPreferences()
    }

    /// Re-reads the shared preferences (each time the keyboard appears) and resets
    /// Translate to them. Rewrite picks up the style when the panel opens. Also starts a new field
    /// session for the dictionary's dismissal counts (a new text).
    func loadPreferences() {
        typing.enabled = KeyboardSettings().checkWhileTyping
        preferences = preferencesStore.load() ?? Profile.Preferences()
        targetLanguage = preferences.translateTarget(for: nil)
        applyAIPreferences(aiPreferencesStore.load())
        dictionary.newFieldSession()
        // A new field: the English answers of the last one are not kept.
        english.reset()
        english.clearCache()
        speller.forget()
        fieldId = UUID().uuidString
    }

    /// The Tibetan rules on this device for `text` (dictionary words left alone), as Review and
    /// "Check while typing" show them. The whole answer (sure fixes and unsure places) goes to the
    /// upload; `settle` sends it at once instead of after the idle time.
    private func rulesAnswer(_ text: String, settle trigger: RulesUpload.Trigger?) async -> GrammarCheckResponse? {
        // The answer may come after the user moved to another field: the field the text is from
        // decides whether it may be uploaded, not the one that has the keyboard by then.
        let mayUpload = host?.fieldPrivacy.maySend == true
        let field = fieldId
        guard let answer = await rules.quickCheck(text) else { return nil }
        let response = dictionary.filtered(TibetanRules.response(for: answer))
        // Never a private field (the callers already skip them; checked again here).
        if mayUpload, field == fieldId, host?.fieldPrivacy.maySend == true {
            uploader.update(fieldId, text: text,
                            fixes: RulesUpload.fixes(corrections: response.corrections,
                                                     possibleIssues: answer.possibleIssues))
            if let trigger { uploader.settle(fieldId, trigger) }
        }
        return response
    }

    /// The keyboard is going away (the user left the field): the rules' last text is final now.
    func fieldLeft() {
        uploader.settleAll(.blur)
        clearUndo()
    }

    // MARK: - Undo (K7)

    /// The field's text or cursor changed: undo stays only while the field is as the panel left it.
    func refreshUndo() {
        guard undo.change != nil else {
            if canUndo { canUndo = false }
            return
        }
        let available = currentRevert() != nil
        if !available { undo.clear() }
        if canUndo != available { canUndo = available }
    }

    /// The bar's ↶: puts back what the user had before the panel's changes.
    func undoLast() {
        if let host, let revert = currentRevert(), AiUndoWriter.apply(revert, to: host.document) {
            trackAction("undo_ai_change")
        }
        clearUndo()
    }

    /// Undo belongs to one field: forgotten when the keyboard leaves it.
    func clearUndo() {
        undo.clear()
        if canUndo { canUndo = false }
    }

    private func currentRevert() -> AiUndo.Revert? {
        guard let host, host.fieldPrivacy.maySendOnTap else { return nil }
        let hasSelection = !(host.selectedText ?? "").isEmpty
        return undo.revert(fieldText: DocumentEditor.snapshot(of: host.document).text,
                           textBeforeCursor: host.document.textBeforeCursor, hasSelection: hasSelection)
    }

    private var visibleText: String? { host.map { DocumentEditor.snapshot(of: $0.document).text } }

    /// Runs a panel write to the visible text and remembers it for undo when it changed the field.
    @discardableResult
    private func undoable(_ write: () -> Bool) -> Bool {
        let before = visibleText
        guard write() else { return false }
        if let before, let after = visibleText, after != before {
            undo.record(before: before, after: after, wasSelection: false)
            refreshUndo()
        }
        return true
    }

    /// A panel write typed `inserted` over the selected `selected`: remembered for undo from the cursor.
    private func recordSelectionChange(from selected: String, to inserted: String) {
        guard let host else { return }
        undo.record(before: selected, after: inserted, wasSelection: true,
                    beforeCursor: host.document.textBeforeCursor)
        refreshUndo()
    }

    // MARK: - Opening

    /// The panel became visible: opens on Review, which checks the text if there is any (as on
    /// Android), pre-selects the saved Rewrite style (no request) and reads the quota once.
    /// `start`: the tab an AI button in the bar opens (K1); every tab but Review waits for a tap there.
    func panelOpened(on start: Feature = .check) {
        // Review reads the text now; the count comes back after the next typing pause.
        typing.reset()
        rewrite.open(preferred: preferences.tone, text: host.flatMap { currentSource($0) }?.text)
        if feature != .check {
            cancel()
            feature = .check
        }
        loadQuota()
        if start == .check {
            reviewIfNeeded()
        } else {
            select(start)
        }
    }

    /// The panel closed or the keyboard went away. An open 👎 sheet still sends its 👎.
    /// The next opening checks again, as Android resets its session.
    func panelClosed() {
        uploader.settle(fieldId, .close)
        cancel()
        feedback.dismiss()
        review.reset()
        addedWord = nil
        // Read the capabilities again next time (Honorific switched on, plan changed).
        capabilitiesTask?.cancel()
        capabilitiesTask = nil
        more.setCapabilities(nil)
        aiPreferencesTask?.cancel()
        aiPreferencesTask = nil
        aiPreferencesRead = false
    }

    /// Review's own check: runs when the panel or the tab opens, if the text is new.
    private func reviewIfNeeded() {
        guard blocker == nil, let host else { return }
        guard review.shouldCheck(currentSource(host)?.text) else { return }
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
            myTones.open(text: host.flatMap { currentSource($0) }?.text)
            loadAIPreferences()
        case .reply:
            // The selection is the message received; without one the user pastes it. Sends nothing.
            replyNotice = nil
            reply.open(selection: host.flatMap { $0.fieldPrivacy.maySendOnTap ? $0.selectedText : nil })
        case .more:
            moreNotice = nil
            more.open(text: host.flatMap { currentSource($0) }?.text)
            myAssistants.open(text: host.flatMap { currentSource($0) }?.text)
            loadCapabilities()
            loadAIPreferences()
        case .check, .humanize:
            break
        }
        self.feature = feature
        if feature == .check { reviewIfNeeded() }
    }

    /// Frees the rules' JavaScriptCore context (memory warning, keyboard hidden); the next Tibetan
    /// check loads it again.
    func releaseRules() {
        typing.reset()
        rules.release()
    }

    /// After a key or a change in the host app: "Check while typing" reads the field after a pause.
    /// Never a private field, and only where Review could show the fixes (Full Access, signed in).
    /// Reads the field's visible text only. Tibetan stays on this device; new English sentences go to
    /// the server's rules (`/v1/grammar/quick`) after a 2 s pause or 8 words, never per key.
    func typingChanged() {
        // Off (the default): the field is not read at all.
        guard typing.enabled else { return }
        guard let host, host.fieldPrivacy.maySend, blocker == nil else { return typing.textChanged(nil) }
        typing.textChanged(DocumentEditor.snapshot(of: host.document).text)
    }

    /// The fix came from the Tibetan rules on this device, not from the AI check.
    func isInstant(_ correction: GrammarCorrection) -> Bool { review.isInstant(correction) }

    /// Stops waiting for a request (panel closed, tab switched).
    func cancel() {
        task?.cancel()
        task = nil
        rewrite.cancel()
        reply.cancel()
        more.cancel()
        myTones.cancel()
        myAssistants.cancel()
        review.cancel()
        if translatePhase == .loading { translatePhase = .idle }
        if humanizePhase == .loading { humanizePhase = .idle }
    }

    private func loadQuota() {
        guard blocker == nil, quotaTask == nil else { return }
        quotaTask = Task { [api] in
            defer { self.quotaTask = nil }
            guard let quota = try? await api.getQuota() else { return }
            self.quota = quota
            // "Use my photo" goes by the plan last seen (KeyboardBackground).
            KeyboardLookSettings().premium = quota.isPremium
            self.rewrite.setExtrasLocked(quota.extrasExhausted)
            self.reply.setExtrasLocked(quota.extrasExhausted)
            self.more.setExtrasLocked(quota.extrasExhausted)
            if quota.isPremium { self.premiumDenied = false }
        }
    }

    // MARK: - What the views ask

    /// Why server features can't run right now, or nil if they can: never on a password,
    /// code, card or other private field (nothing is read from it).
    var blocker: String? {
        guard let host else { return nil }
        if !host.fieldPrivacy.maySendOnTap {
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
    var canApplySingle: Bool { review.canApplySingle }

    // MARK: - Check

    func runCheck() {
        guard let source = validSource(limit: AppConfig.maxGrammarLength, fail: { self.checkPhase = .failed($0) })
        else { return }
        trackAction("check")
        review.start(source)
    }

    /// `option`: one of a spelling alert's other words, written instead of its first guess.
    func apply(_ correction: GrammarCorrection, as option: String? = nil) {
        guard let host else { return }
        uploader.settle(fieldId, .accept)
        undoable {
            review.accept(correction, as: option, in: host.document) { self.currentSource(host)?.text }
            return true
        }
    }

    /// How many fixes "Accept all" applies: spelling alerts are a choice and are left alone.
    func sureFixCount(in corrections: [GrammarCorrection]) -> Int {
        corrections.filter { !SpellingAlerts.isAlert($0) }.count
    }

    func dismiss(_ correction: GrammarCorrection) {
        // Counting dismissals remembers the word, so only where the field may be learned from.
        if host?.fieldPrivacy.mayLearn == true { dictionary.dismissed(correction) }
        review.dismiss(correction)
    }

    func applyAll() {
        uploader.settle(fieldId, .accept)
        review.acceptAll(replace: { self.replace($0, with: $1) },
                         currentText: { self.host.flatMap { self.currentSource($0) }?.text })
    }

    // MARK: - Personal dictionary (plan §3.4; rules in YiglyCore `ReviewDictionary`, `ReviewSession`)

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
        guard host?.fieldPrivacy.maySend == true,
              let word = review.addToDictionary(correction, with: dictionary) else { return }
        addedWord = word
    }

    /// "Undo" on "Added …": the word leaves the list; its cards come back if nothing else changed.
    func undoAddToDictionary() {
        guard let word = addedWord else { return }
        dictionary.undo(word)
        review.restoreDropped()
        addedWord = nil
    }

    /// The answer to the offer: Add, Not now, or Never for this word.
    func answerOffer(_ correction: GrammarCorrection, _ answer: DictionaryDismissals.Answer) {
        if answer == .add {
            addToDictionary(correction)
        } else if host?.fieldPrivacy.mayLearn == true {
            dictionary.answer(correction, answer)
            objectWillChange.send()
        }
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
        myTones.deselect()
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
                if extrasLimit {
                    self.reply.setExtrasLocked(true)
                    self.more.setExtrasLocked(true)
                }
                self.trackError(error, paywall: extrasLimit)
            }
        }
    }

    // MARK: - Reply

    /// **Paste**: the only place the pasteboard is read for Reply, on this tap (Full Access needed).
    func pasteMessage() {
        guard blocker == nil, let host else { return }
        cancel()
        guard host.hasFullAccess else {
            replyNotice = "Turn on Allow Full Access for Yigly in Settings › General › Keyboard › Keyboards › Yigly to use Check, Rewrite, Humanize and Translate. Typing works without it."
            return
        }
        replyNotice = reply.paste(host.pasteboardText()) ? nil : "Copy the message you got, then tap Paste."
    }

    /// A mood chip: shows that mood's replies if it has some, sends nothing.
    func chooseMood(_ mood: ReplyMood) {
        guard mood != reply.mood else { return }
        cancel()
        reply.select(mood)
    }

    /// **Write replies** (and "3 more replies" with `more`).
    func writeReplies(more: Bool = false) {
        guard blocker == nil else { return }
        cancel()
        replyNotice = nil
        guard let request = more ? reply.moreReplies() : reply.write() else { return }
        trackAction("reply")
        task = Task { [api] in
            do {
                let response = try await api.reply(to: request.message, mood: request.mood, intent: request.intent,
                                                   fresh: request.fresh)
                guard !Task.isCancelled else { return }
                self.reply.finish(request, replies: response.replies, call: response.call)
            } catch {
                guard !Task.isCancelled else { return }
                let apiError = error as? APIError
                let extrasLimit = apiError?.isExtrasLimit == true
                let notAvailable = apiError?.isLanguageNotAvailable == true
                if extrasLimit {
                    self.rewrite.setExtrasLocked(true)
                    self.more.setExtrasLocked(true)
                }
                self.reply.fail(request, message: Self.message(for: error), extrasLimit: extrasLimit,
                                languageNotAvailable: notAvailable)
                // Tibetan not on yet is a notice, not an error.
                if !notAvailable { self.trackError(error, paywall: extrasLimit) }
            }
        }
    }

    func chooseReply(_ index: Int) { reply.choose(index) }

    /// Types the chosen reply: over the message if it was selected (and still is), else at the cursor.
    func useReply() {
        guard let text = reply.chosenText, let insertion = reply.insertion,
              let host, host.fieldPrivacy.maySendOnTap else { return }
        switch insertion {
        case .replaceSelection(let expected):
            guard host.selectedText == expected else {
                replyNotice = "The message is no longer selected. Select it again, or paste it."
                return
            }
            host.document.insertText(text)
            recordSelectionChange(from: expected, to: text)
        case .insertAtCursor:
            undoable {
                host.document.insertText(text)
                return true
            }
        }
        reply.used()
    }

    // MARK: - More (Summary, Continue writing, Explain, Honorific)

    /// Honorific shows only when the server has it on: read once per panel opening, when More opens.
    private func loadCapabilities() {
        guard blocker == nil, capabilitiesTask == nil, more.capabilities == nil else { return }
        capabilitiesTask = Task { [api] in
            // On an error Honorific stays hidden; the other tiles don't need the answer.
            guard let capabilities = try? await api.assistCapabilities(), !Task.isCancelled else { return }
            self.more.setCapabilities(capabilities)
        }
    }

    /// A tile was tapped: runs it, or shows its kept result for this text.
    func tapMore(_ tile: MoreTile) {
        guard let source = moreSource() else { return }
        myAssistants.deselect()
        guard let request = more.tap(tile, text: source.text) else { return }
        sendMore(request)
    }

    /// Honorific's direction toggle.
    func setHonorificDirection(_ direction: HonorificDirection) {
        guard let source = moreSource() else { return }
        guard let request = more.setDirection(direction, text: source.text) else { return }
        sendMore(request)
    }

    /// "3 more" for Continue writing.
    func moreSuggestions() {
        guard let source = moreSource() else { return }
        guard let request = more.moreSuggestions(text: source.text) else { return }
        sendMore(request)
    }

    func chooseMoreResult(_ index: Int) { more.choose(index) }

    /// The text More works on (the selection or the visible text), kept for Use; nil with a notice.
    private func moreSource() -> Source? {
        guard blocker == nil, let host else { return nil }
        cancel()
        moreNotice = nil
        guard let source = currentSource(host) else {
            moreNotice = "Type or select some text first."
            return nil
        }
        guard source.text.count <= AppConfig.maxRewriteLength else {
            moreNotice = "Select up to \(AppConfig.maxRewriteLength) characters and try again."
            return nil
        }
        sources[.more] = source
        return source
    }

    private func sendMore(_ request: AssistSession.Request) {
        guard let action = request.action else { return }
        trackAction(action.rawValue)
        // Explain answers in the app's language.
        let explainIn = AppLanguage.code
        task = Task { [api] in
            do {
                let response = try await api.assist(action, text: request.text, fresh: request.fresh,
                                                    direction: request.direction, explainIn: explainIn)
                guard !Task.isCancelled else { return }
                self.more.finish(request, results: response.results, call: response.call)
            } catch {
                guard !Task.isCancelled else { return }
                let apiError = error as? APIError
                let extrasLimit = apiError?.isExtrasLimit == true
                let notAvailable = apiError?.isLanguageNotAvailable == true
                let switchedOff = apiError?.isFeatureNotAvailable == true
                if extrasLimit {
                    self.rewrite.setExtrasLocked(true)
                    self.reply.setExtrasLocked(true)
                }
                self.more.fail(request, message: Self.message(for: error), extrasLimit: extrasLimit,
                               languageNotAvailable: notAvailable, featureNotAvailable: switchedOff)
                // A Tibetan notice or a hidden tile is not an error card.
                if !notAvailable && !switchedOff { self.trackError(error, paywall: extrasLimit) }
            }
        }
    }

    /// Summary and Honorific replace the text; Continue writing adds after it. Explain has no Use.
    func useMore() {
        guard let text = more.chosenText, let use = more.use, let source = sources[.more], let host,
              host.fieldPrivacy.maySendOnTap else { return }
        let done: Bool
        switch use {
        case .replace:
            done = replace(source, with: text)
        case .append:
            done = append(text, to: source, in: host)
        case .copyOnly:
            return
        }
        if done {
            more.used()
        } else {
            moreNotice = "That text changed. Run it again."
        }
    }

    func copyMore() {
        guard let text = more.chosenText else { return }
        UIPasteboard.general.string = text
        analytics.track(.textCopied, ["feature": "assist"], screen: Self.screen)
    }

    /// Types `continuation` after the selection (typing the selection again over itself) or at the
    /// cursor, if the text is still the one the suggestion was made for.
    private func append(_ continuation: String, to source: Source, in host: KeyboardHost) -> Bool {
        let doc = host.document
        if source.isSelection {
            guard host.selectedText == source.text else { return false }
            let inserted = source.text + AssistSession.appendText(continuation, after: source.text)
            doc.insertText(inserted)
            recordSelectionChange(from: source.text, to: inserted)
            return true
        }
        guard DocumentEditor.snapshot(of: doc).text == source.text else { return false }
        return undoable {
            doc.insertText(AssistSession.appendText(continuation, after: doc.textBeforeCursor))
            return true
        }
    }

    // MARK: - My tones and My assistants (Premium, A4 / A5)

    /// The My tones chips in Rewrite: Premium, saved, not deleted elsewhere (404).
    var myToneChips: [CustomTone] {
        (aiPreferences?.runnableTones ?? []).filter { tone in tone.id.map { !myTones.missing.contains($0) } ?? false }
    }

    /// The My assistants chips in More.
    var myAssistantChips: [CustomAssistant] {
        (aiPreferences?.runnableAssistants ?? []).filter { item in
            item.id.map { !myAssistants.missing.contains($0) } ?? false
        }
    }

    /// Reads the account's list once per panel opening (when Rewrite or More opens) and keeps it in
    /// the App Group. On an error the cached list stays.
    private func loadAIPreferences() {
        guard blocker == nil, aiPreferencesTask == nil, !aiPreferencesRead else { return }
        aiPreferencesTask = Task { [api] in
            defer { self.aiPreferencesTask = nil }
            guard let preferences = try? await api.aiPreferences(), !Task.isCancelled else { return }
            self.aiPreferencesRead = true
            self.aiPreferencesStore.save(preferences)
            self.applyAIPreferences(preferences)
        }
    }

    private func applyAIPreferences(_ preferences: AIPreferences?) {
        aiPreferences = preferences
        let premium = preferences?.premium ?? false
        myTones.listChanged(ids: preferences?.runnableTones.compactMap(\.id) ?? [], premium: premium)
        myAssistants.listChanged(ids: preferences?.runnableAssistants.compactMap(\.id) ?? [], premium: premium)
    }

    /// A My tones chip in Rewrite.
    func tapMyTone(_ id: String) {
        guard blocker == nil, let host else { return }
        cancel()
        rewriteNotice = nil
        guard let source = currentSource(host) else {
            rewriteNotice = "Type or select some text first."
            return
        }
        guard source.text.count <= AppConfig.maxRewriteLength else {
            rewriteNotice = "Select up to \(AppConfig.maxRewriteLength) characters and try again."
            return
        }
        sources[.rewrite] = source
        guard let request = myTones.tap(id, text: source.text) else { return }
        sendMyTone(request)
    }

    /// "3 more versions" of a My tones chip.
    func moreMyTone() {
        guard let host, let source = currentSource(host) else { return }
        cancel()
        rewriteNotice = nil
        sources[.rewrite] = source
        guard let request = myTones.more(text: source.text) else { return }
        sendMyTone(request)
    }

    func chooseMyTone(_ index: Int) { myTones.choose(index) }

    func useMyTone() {
        guard let text = myTones.chosenText, let source = sources[.rewrite] else { return }
        if !replace(source, with: text) {
            rewriteNotice = "That text changed. Tap a style to rewrite it again."
        }
        myTones.used()
        rewrite.used()
    }

    private func sendMyTone(_ request: CustomRunSession<String>.Request) {
        trackAction("custom_tone")
        task = Task { [api] in
            do {
                let response = try await api.customTone(request.text, toneId: request.id, variations: 3,
                                                        fresh: request.fresh)
                guard !Task.isCancelled else { return }
                self.myTones.finish(request, results: response.variations, call: response.call)
            } catch {
                guard !Task.isCancelled else { return }
                self.failCustom(error) { self.myTones.fail(request, message: $0, premiumRequired: $1, notFound: $2,
                                                           languageNotAvailable: $3) }
            }
        }
    }

    /// A My assistants chip in More.
    func tapMyAssistant(_ id: String) {
        guard let source = moreSource() else { return }
        more.deselect()
        guard let request = myAssistants.tap(id, text: source.text) else { return }
        trackAction("custom_assistant")
        task = Task { [api] in
            do {
                let response = try await api.runAssistant(request.text, .assistant(request.id))
                guard !Task.isCancelled else { return }
                self.myAssistants.finish(request, results: response.results, call: response.call)
            } catch {
                guard !Task.isCancelled else { return }
                self.failCustom(error) { self.myAssistants.fail(request, message: $0, premiumRequired: $1,
                                                                notFound: $2, languageNotAvailable: $3) }
            }
        }
    }

    func chooseMyAssistant(_ index: Int) { myAssistants.choose(index) }

    /// Puts an assistant's result in place of the text, as Rewrite does.
    func useMyAssistant() {
        guard let text = myAssistants.chosenText, let source = sources[.more] else { return }
        if replace(source, with: text) {
            myAssistants.used()
        } else {
            moreNotice = "That text changed. Run it again."
        }
    }

    func copyMyAssistant() {
        guard let text = myAssistants.chosenText else { return }
        UIPasteboard.general.string = text
        analytics.track(.textCopied, ["feature": "assist"], screen: Self.screen)
    }

    /// Sorts a My tones / My assistants error. A deleted chip (404) also reads the list again.
    private func failCustom(_ error: Error, _ fail: (String, Bool, Bool, Bool) -> Void) {
        let apiError = error as? APIError
        let premiumRequired = apiError?.isPremiumRequired == true
        let notFound = apiError?.isNotFound == true
        let notAvailable = apiError?.isLanguageNotAvailable == true
        fail(Self.message(for: error), premiumRequired, notFound, notAvailable)
        if premiumRequired {
            analytics.track(.paywallViewed, ["trigger": "feature"], screen: Self.screen)
        } else if notFound {
            aiPreferencesRead = false
            loadAIPreferences()
        } else if !notAvailable {
            trackError(error)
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
                self.reply.setExtrasLocked(true)
                self.more.setExtrasLocked(true)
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
        guard let source = review.source, review.hasAIAnswer, checkBanner == nil else { return nil }
        switch checkPhase {
        case .corrections, .allGood: break
        case .idle, .loading, .failed, .result, .aiUnavailable: return nil
        }
        let call = review.call
        return FeedbackSubject(key: call?.requestId ?? "check-\(review.runs)", feature: .grammar, call: call,
                               inputText: source.text, outputText: review.output?.corrected,
                               language: review.output?.language, suggestions: review.report)
    }

    /// "Report a problem with this check": the full report form in the panel.
    func reportCheck() {
        guard let subject = checkFeedback else { return }
        feedback.openCheckReport(subject)
    }

    /// "Wrong suggestion?" on one correction. A rules fix is reported as the rules' (`model: "rules"`,
    /// no request id), never as the AI check's.
    func suggestionFeedback(_ correction: GrammarCorrection) -> FeedbackSubject {
        if review.isInstant(correction) {
            // The server's rules answer has a request id and a detected language; the device's has neither.
            let server = review.isServerRules(correction)
            var subject = FeedbackSubject(key: "rules~\(correction.id)", feature: .grammar,
                                          call: server ? review.call : nil, inputText: review.source?.text,
                                          // A spelling alert or an English rule's fix is English.
                                          language: server ? review.output?.language
                                              : InstantAnswer.language(of: correction),
                                          suggestion: .init(original: correction.original,
                                                            replacement: correction.replacement,
                                                            type: correction.errorType))
            subject.rulesOnly = true
            return subject
        }
        let call = review.call
        return FeedbackSubject(key: "\(call?.requestId ?? "check")~\(correction.id)", feature: .grammar,
                               call: call, inputText: review.source?.text, language: review.output?.language,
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
        guard host.fieldPrivacy.maySendOnTap else { return nil }
        if let selected = host.selectedText, !selected.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return Source(text: selected, isSelection: true)
        }
        let text = DocumentEditor.snapshot(of: host.document).text
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        return Source(text: text, isSelection: false)
    }

    /// Replaces the selection (typing over it) or the visible text. False if the text changed.
    private func replace(_ source: Source, with output: String) -> Bool {
        guard let host, host.fieldPrivacy.maySendOnTap else { return false }
        let doc = host.document
        let text = ModelText.clean(output, replacing: source.text)
        if source.isSelection {
            // Typing while text is selected replaces the selection, if it is still the same one.
            guard host.selectedText == source.text else { return false }
            doc.insertText(text)
            recordSelectionChange(from: source.text, to: text)
            return true
        }
        return undoable { DocumentEditor.replaceAll(expected: source.text, with: text, in: doc) }
    }
}
