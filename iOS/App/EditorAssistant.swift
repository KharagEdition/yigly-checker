import SwiftUI
import UIKit
import YiglyCore

/// The editor's Check · Tone · Translate · Humanize sheet (F1, docs/design/MOBILE-PARITY.md), on the
/// whole document. Same rules as the keyboard's ✨ panel (`AssistantModel`) and Android's editor
/// sheet (`AssistantController`), built on the same tested YiglyCore pieces: `ReviewSession`
/// (Check), `AssistantRewriteState` (Tone), `TranslatePair` (Translate) and `HumanizeChoice`.
///
/// The text is the editor's (`text` / `write`); Accept and Use change it through a `TextBuffer`
/// exactly as the keyboard changes a field. Nothing runs until the sheet opens on a tab; Check runs
/// on opening (the free grammar check), the others wait for a tap, as on Android.
@MainActor
final class EditorAssistant: ObservableObject {
    enum Tab: String, CaseIterable, Identifiable {
        case check, tone, translate, humanize
        var id: String { rawValue }
        /// English key of the tab label.
        var title: String {
            switch self {
            case .check: return "Check"
            case .tone: return "Tone"
            case .translate: return "Translate"
            case .humanize: return "Humanize"
            }
        }
        var systemImage: String {
            switch self {
            case .check: return "checkmark.circle"
            case .tone: return "slider.horizontal.3"
            case .translate: return "character.bubble"
            case .humanize: return "wand.and.stars"
            }
        }

        init(_ tool: QuickTool) {
            switch tool {
            case .check: self = .check
            case .tone: self = .tone
            case .translate: self = .translate
            case .humanize: self = .humanize
            }
        }
    }

    /// A one-result tool (Translate, Humanize).
    enum Phase: Equatable {
        case idle
        case loading
        case failed(String)
        case result(String)
    }

    static let screen = "editor"
    static let writeFirst = "Write something first."
    static let textChanged = "That text changed. Run it again."

    @Published var tab: Tab = .check
    @Published private(set) var checkPhase: ReviewSession.Phase = .idle
    @Published private(set) var checkBanner: ReviewSession.Banner?
    @Published private(set) var rewrite: AssistantRewriteState
    /// Shown in Tone instead of the state's status (no text, too long, text changed).
    @Published private(set) var rewriteNotice: String?
    /// Nil until Translate first opens.
    @Published private(set) var pair: TranslatePair?
    @Published private(set) var translatePhase: Phase = .idle
    @Published var humanizeChoice: HumanizeChoice = .natural
    @Published private(set) var humanizePhase: Phase = .idle
    /// Last `GET /v1/user/quota` (Free extras lock, Premium for Humanize); nil until read.
    @Published private(set) var quota: Quota?
    @Published private(set) var premiumDenied = false
    @Published private(set) var translateLocked = false

    /// 👍/👎 and "What went wrong?" for results, as in the keyboard.
    let feedback: FeedbackCenter

    private let api: APIClient
    private let analytics: Analytics
    private let preferences: Profile.Preferences
    private let review: ReviewSession
    /// The editor's text now, and how to change it.
    private let text: () -> String
    private let write: (String) -> Void
    /// The text each one-result tool ran on (Use checks it is still there).
    private var translatedFrom: String?
    private var humanizedFrom: String?
    private var rewriteFrom: String?
    private var task: Task<Void, Never>?
    private var quotaTask: Task<Void, Never>?

    init(api: APIClient, text: @escaping () -> String, write: @escaping (String) -> Void,
         analytics: Analytics = .shared) {
        self.api = api
        self.text = text
        self.write = write
        self.analytics = analytics
        let preferences = SharedPreferencesStore().load() ?? Profile.Preferences()
        self.preferences = preferences
        self.rewrite = AssistantRewriteState(preferred: preferences.tone)
        self.feedback = FeedbackCenter(screen: Self.screen, api: api, analytics: analytics)
        review = ReviewSession(
            check: { [api] text in try await api.checkGrammar(text, allowRulesFallback: true) },
            events: { [analytics] event, props in analytics.track(event, props, screen: Self.screen) },
            message: Self.message(for:))
        review.onChange = { [weak self] in
            guard let self else { return }
            self.checkPhase = self.review.phase
            self.checkBanner = self.review.banner
        }
    }

    // MARK: - Opening

    /// The sheet opened (or switched) to `tab`. Check runs at once when the text is new to it.
    func open(_ tab: Tab) {
        self.tab = tab
        loadQuota()
        switch tab {
        case .check:
            if review.shouldCheck(currentText) { runCheck() }
        case .tone:
            rewrite.open(preferred: preferences.tone, text: currentText)
        case .translate:
            openTranslate()
        case .humanize:
            break
        }
    }

    /// The sheet closed: stop waiting for answers.
    func close() {
        task?.cancel()
        task = nil
        review.cancel()
    }

    /// The text if it has something in it.
    private var currentText: String? {
        let value = text()
        return value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : value
    }

    private func loadQuota() {
        guard quotaTask == nil else { return }
        quotaTask = Task { [api] in
            guard let quota = try? await api.getQuota() else { return }
            self.quota = quota
            if quota.extrasExhausted {
                self.rewrite.setExtrasLocked(true)
                self.translateLocked = true
            }
        }
    }

    /// Tone and Translate are locked for today (Free extras used up).
    var extrasLocked: Bool { rewrite.extrasLocked || translateLocked }
    /// Humanize is Premium-only; an unknown plan lets the server decide.
    var humanizeLocked: Bool { premiumDenied || quota.map { !$0.isPremium } ?? false }
    var voiceSampleReady: Bool { humanizeChoice.isReady(voiceSample: preferences.voiceSample) }

    // MARK: - Check

    func runCheck() {
        guard let value = currentText else {
            checkPhase = .failed(Self.writeFirst)
            return
        }
        guard value.count <= AppConfig.maxGrammarLength else {
            checkPhase = .failed(ReviewSession.tooLong(AppConfig.maxGrammarLength))
            return
        }
        review.start(AssistantSource(text: value, isSelection: false))
    }

    func isInstant(_ correction: GrammarCorrection) -> Bool { review.isInstant(correction) }
    var hasSureFixes: Bool { review.hasSureFixes }

    func accept(_ correction: GrammarCorrection, as option: String? = nil) {
        let buffer = TextBuffer(text())
        review.accept(correction, as: option, in: buffer) { buffer.text }
        write(buffer.text)
    }

    func dismiss(_ correction: GrammarCorrection) { review.dismiss(correction) }

    func acceptAll() {
        let buffer = TextBuffer(text())
        review.acceptAll(replace: { source, output in
            DocumentEditor.replaceAll(expected: source.text, with: ModelText.clean(output, replacing: source.text),
                                      in: buffer)
        }, currentText: { buffer.text })
        write(buffer.text)
    }

    // MARK: - Tone

    func tapStyle(_ style: RewriteStyle) {
        rewriteNotice = nil
        let limit = style == .improve ? AppConfig.maxGrammarLength : AppConfig.maxRewriteLength
        guard let value = currentText else {
            rewriteNotice = Self.writeFirst
            return
        }
        guard value.count <= limit else {
            rewriteNotice = ReviewSession.tooLong(limit)
            return
        }
        analytics.track(.toneSelected, ["tone": .string(style.rawValue)], screen: Self.screen)
        guard let request = rewrite.tap(style, text: value) else { return }
        send(request)
    }

    func moreVersions() {
        guard let value = currentText, let request = rewrite.moreVersions(text: value) else { return }
        rewriteNotice = nil
        send(request)
    }

    func chooseVersion(_ index: Int) { rewrite.choose(index) }

    /// Puts the chosen version in place of the whole text, if the text is still the one rewritten.
    func useRewrite() -> Bool {
        guard let output = rewrite.chosenText, let from = rewriteFrom else { return false }
        guard text() == from else {
            rewriteNotice = "That text changed. Tap a style to rewrite it again."
            return false
        }
        write(ModelText.clean(output, replacing: from))
        rewrite.used()
        return true
    }

    private func send(_ request: AssistantRewriteState.Request) {
        task?.cancel()
        rewriteFrom = request.text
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
                    // Improve = the grammar check's corrected text (free).
                    let response = try await api.checkGrammar(request.text)
                    texts = [response.corrected]
                    call = response.call
                }
                guard !Task.isCancelled else { return }
                self.rewrite.finish(request, texts: texts, call: call)
            } catch {
                guard !Task.isCancelled else { return }
                let extrasLimit = (error as? APIError)?.isExtrasLimit == true
                self.rewrite.fail(request, message: Self.message(for: error), extrasLimit: extrasLimit)
                if extrasLimit { self.translateLocked = true }
                self.trackError(error, paywall: extrasLimit)
            }
        }
    }

    // MARK: - Translate (F4: from/to chips, swap, picker)

    private func openTranslate() {
        guard let value = currentText else {
            if pair == nil { pair = TranslatePair.opening(text: "", translateTo: preferences.translateTo) }
            translatePhase = .failed(Self.writeFirst)
            return
        }
        let current = pair ?? TranslatePair.opening(text: value, translateTo: preferences.translateTo)
        if case .result = translatePhase, translatedFrom == value, pair == current { return }
        runTranslation(current)
    }

    func chooseSource(_ language: TranslationLanguage) {
        guard let next = (pair ?? opening()).choosingSource(language) else { return }
        trackPair(next)
        runTranslation(next)
    }

    func chooseTarget(_ language: TranslationLanguage) {
        guard let next = (pair ?? opening()).choosingTarget(language) else { return }
        trackPair(next)
        runTranslation(next)
    }

    /// Swap: translating back, the translation (if any) becomes the text to translate (Android).
    func swapLanguages() {
        guard let current = pair else { return }
        if case .result(let translated) = translatePhase, translatedFrom == text() {
            write(translated)
        }
        let next = current.swapped
        trackPair(next)
        runTranslation(next)
    }

    func retryTranslation() {
        guard let current = pair else { return }
        runTranslation(current)
    }

    private func opening() -> TranslatePair {
        TranslatePair.opening(text: text(), translateTo: preferences.translateTo)
    }

    private func trackPair(_ pair: TranslatePair) {
        analytics.track(.translatePairSelected, ["source": .string(pair.source.code), "target": .string(pair.target.code)],
                        screen: Self.screen)
    }

    private func runTranslation(_ next: TranslatePair) {
        pair = next
        guard !translateLocked else { return }
        guard let value = currentText else {
            translatePhase = .failed(Self.writeFirst)
            return
        }
        guard value.count <= AppConfig.maxRewriteLength else {
            translatePhase = .failed(ReviewSession.tooLong(AppConfig.maxRewriteLength))
            return
        }
        task?.cancel()
        translatedFrom = value
        translatePhase = .loading
        task = Task { [api] in
            do {
                let response = try await api.translate(value, to: next.target.code, from: next.source.code)
                guard !Task.isCancelled else { return }
                self.translatePhase = .result(ModelText.clean(response.translated, replacing: value))
            } catch {
                guard !Task.isCancelled else { return }
                if (error as? APIError)?.isExtrasLimit == true {
                    self.translateLocked = true
                    self.rewrite.setExtrasLocked(true)
                    self.translatePhase = .idle
                    self.trackError(error, paywall: true)
                } else {
                    self.translatePhase = .failed(Self.message(for: error))
                    self.trackError(error)
                }
            }
        }
    }

    func useTranslation() -> Bool {
        guard case .result(let translated) = translatePhase, translatedFrom == text() else {
            if case .result = translatePhase { translatePhase = .failed(Self.textChanged) }
            return false
        }
        write(translated)
        translatePhase = .idle
        return true
    }

    func copyTranslation() {
        guard case .result(let translated) = translatePhase else { return }
        UIPasteboard.general.string = translated
        analytics.track(.textCopied, ["feature": "translation"], screen: Self.screen)
    }

    // MARK: - Humanize

    func runHumanize() {
        guard !humanizeLocked, voiceSampleReady else { return }
        guard let value = currentText else {
            humanizePhase = .failed(Self.writeFirst)
            return
        }
        guard value.count <= AppConfig.maxRewriteLength else {
            humanizePhase = .failed(ReviewSession.tooLong(AppConfig.maxRewriteLength))
            return
        }
        let choice = humanizeChoice
        let sample = HumanizeChoice.usableSample(preferences.voiceSample)
        task?.cancel()
        humanizedFrom = value
        humanizePhase = .loading
        task = Task { [api] in
            do {
                let response = try await api.humanize(value, voice: choice.voice, voiceSample: sample)
                guard !Task.isCancelled else { return }
                self.humanizePhase = .result(ModelText.clean(response.humanized, replacing: value))
            } catch {
                guard !Task.isCancelled else { return }
                if (error as? APIError)?.isPremiumRequired == true {
                    self.premiumDenied = true
                    self.humanizePhase = .idle
                    self.trackError(error, paywall: true)
                } else {
                    self.humanizePhase = .failed(Self.message(for: error))
                    self.trackError(error)
                }
            }
        }
    }

    func useHumanized() -> Bool {
        guard case .result(let output) = humanizePhase, humanizedFrom == text() else {
            if case .result = humanizePhase { humanizePhase = .failed(Self.textChanged) }
            return false
        }
        write(output)
        humanizePhase = .idle
        return true
    }

    // MARK: - Helpers

    static func message(for error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? "Something went wrong."
    }

    /// `error_shown` for an error card (never the text); a Free-limit lock counts as a paywall view.
    private func trackError(_ error: Error, paywall: Bool = false) {
        if paywall {
            analytics.track(.paywallViewed, ["trigger": "limit"], screen: Self.screen)
        } else {
            analytics.track(.errorShown, ["code": .string(FeedbackCenter.code(for: error)),
                                          "screen": .string(Self.screen)], screen: Self.screen)
        }
    }
}
