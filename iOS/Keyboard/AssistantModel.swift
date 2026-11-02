import SwiftUI
import UIKit
import YiglyCore

/// The ✨ panel (docs/design/ASSISTANT.md): Check · Rewrite · Humanize · Translate
/// on the text the keyboard can see (or the selection). Server features need Full
/// Access and a signed-in app; typing never does.
///
/// Nothing is sent just because the panel or a tab opened — except one quota read
/// (`GET /v1/user/quota`) per opening, so the panel knows the plan and the Free
/// extras lock. Rewrite's rules live in `AssistantRewriteState` (YiglyCore, tested).
@MainActor
final class AssistantModel: ObservableObject {
    enum Feature: String, CaseIterable, Identifiable {
        case check = "Check", rewrite = "Rewrite", humanize = "Humanize", translate = "Translate"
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
    @Published var humanizeChoice: HumanizeChoice = .natural
    /// `targetLang` for Translate: "en", "bo", or a language name such as "hindi".
    @Published var targetLanguage = "bo"
    /// Last `GET /v1/user/quota`; nil until read.
    @Published private(set) var quota: Quota?
    /// The server answered PREMIUM_REQUIRED to Humanize.
    @Published private(set) var premiumDenied = false

    weak var host: KeyboardHost?
    private let api: APIClient
    /// Writing preferences the app copied into the App Group (Profile › Writing preferences).
    private let preferencesStore: SharedPreferencesStore
    private(set) var preferences = Profile.Preferences()
    private var sources: [Feature: Source] = [:]
    private var task: Task<Void, Never>?
    private var quotaTask: Task<Void, Never>?

    init(api: APIClient, preferencesStore: SharedPreferencesStore = SharedPreferencesStore()) {
        self.api = api
        self.preferencesStore = preferencesStore
        loadPreferences()
    }

    /// Re-reads the shared preferences (each time the keyboard appears) and resets
    /// Translate to them. Rewrite picks up the style when the panel opens.
    func loadPreferences() {
        preferences = preferencesStore.load() ?? Profile.Preferences()
        targetLanguage = preferences.translateTarget(for: nil)
    }

    // MARK: - Opening

    /// The panel became visible. Pre-selects the saved Rewrite style (no request)
    /// and reads the quota once.
    func panelOpened() {
        rewrite.open(preferred: preferences.tone, text: host.flatMap { currentSource($0) }?.text)
        loadQuota()
    }

    func select(_ feature: Feature) {
        guard feature != self.feature else { return }
        cancel()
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

    /// Why server features can't run right now, or nil if they can.
    var blocker: String? {
        guard let host else { return nil }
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
        checkPhase = .loading
        start { [api] in
            let result = try await api.checkGrammar(source.text)
            return result.corrections.isEmpty ? .allGood : .corrections(result.corrections)
        } done: { self.checkPhase = $0 }
    }

    func apply(_ correction: GrammarCorrection) {
        guard let doc = host?.document, case .corrections(var remaining) = checkPhase else { return }
        let text = DocumentEditor.snapshot(of: doc).text
        guard let range = CorrectionLocator.range(of: correction, in: text),
              DocumentEditor.replace(range, expected: (text as NSString).substring(with: range),
                                     with: correction.replacement, in: doc) else {
            checkPhase = .failed("That text changed. Run the check again.")
            return
        }
        remaining.removeAll { $0.id == correction.id }
        checkPhase = remaining.isEmpty ? .allGood : .corrections(remaining)
    }

    func dismiss(_ correction: GrammarCorrection) {
        guard case .corrections(var remaining) = checkPhase else { return }
        remaining.removeAll { $0.id == correction.id }
        checkPhase = remaining.isEmpty ? .allGood : .corrections(remaining)
    }

    func applyAll() {
        guard let source = sources[.check], case .corrections(let corrections) = checkPhase else { return }
        let fixed = CorrectionLocator.applying(corrections, to: source.text)
        checkPhase = replace(source, with: fixed) ? .allGood : .failed("That text changed. Run the check again.")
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
        guard let request = rewrite.tap(style, text: source.text) else { return }
        send(request)
    }

    /// "↻ 3 more {Style} versions" (`fresh: true`).
    func moreVersions() {
        guard let host, let source = currentSource(host) else { return }
        cancel()
        rewriteNotice = nil
        sources[.rewrite] = source
        guard let request = rewrite.moreVersions(text: source.text) else { return }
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
                if let tone = request.style.tone {
                    texts = try await api.adjustTone(request.text, tone: tone, variations: 3,
                                                     fresh: request.fresh).variations
                } else {
                    // Improve = the grammar check's corrected text (free).
                    texts = [try await api.checkGrammar(request.text).corrected]
                }
                guard !Task.isCancelled else { return }
                self.rewrite.finish(request, texts: texts)
            } catch {
                guard !Task.isCancelled else { return }
                self.rewrite.fail(request, message: Self.message(for: error),
                                  extrasLimit: (error as? APIError)?.isExtrasLimit == true)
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
        start { [api] in
            .result(try await api.humanize(source.text, voice: choice.voice, voiceSample: sample).humanized)
        } done: { self.humanizePhase = $0 } failed: { error in
            if (error as? APIError)?.isPremiumRequired == true {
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
        start { [api] in
            .result(try await api.translate(source.text, to: target).translated)
        } done: { self.translatePhase = $0 } failed: { error in
            if (error as? APIError)?.isExtrasLimit == true {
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
                if !failed(error) { done(.failed(Self.message(for: error))) }
            }
        }
    }

    private static func message(for error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? "Something went wrong."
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
        if let selected = host.selectedText, !selected.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return Source(text: selected, isSelection: true)
        }
        let text = DocumentEditor.snapshot(of: host.document).text
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        return Source(text: text, isSelection: false)
    }

    /// Replaces the selection (typing over it) or the visible text. False if the text changed.
    private func replace(_ source: Source, with text: String) -> Bool {
        guard let doc = host?.document else { return false }
        if source.isSelection {
            // Typing while text is selected replaces the selection.
            doc.insertText(text)
            return true
        }
        return DocumentEditor.replaceAll(expected: source.text, with: text, in: doc)
    }
}
