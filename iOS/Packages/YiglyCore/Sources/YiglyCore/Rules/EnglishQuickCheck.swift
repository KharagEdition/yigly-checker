import Foundation

/// English grammar rules for the iOS app and keyboard, read by the server: `POST /v1/grammar/quick`
/// (Harper on the server, free, no words charged). Harper itself does not fit in the keyboard
/// extension (about 60–70 MB of memory in all; Harper needs hundreds), so unlike the web, extension
/// and desktop apps, iOS sends English sentences to the server. Tibetan stays on this device
/// (`TibetanRules`, JavaScriptCore).
///
/// When it calls, and what it sends, is `QuickCheckThrottle`: never per word (a 2-second pause or 8
/// finished words), only when there is enough text (finished sentences, at least 6 English words;
/// the sentence being typed after a 5-second pause), only English sentences it has no answer for,
/// one call at a time, cached per sentence for the session, back-off after errors (at least the
/// server's `Retry-After` on a 503 `RULES_BUSY`), nothing queued offline. This class only runs
/// the timer and the calls. The personal dictionary words that occur in the sent text go with it,
/// and the server leaves them alone (the caller filters the answer on the device too).
///
/// Never given a private field (the keyboard passes nil). The text is sent only while "Check while
/// typing" is on, or when the Review panel asks (`check(_:)`), where the AI check sends it anyway.
@MainActor
public final class EnglishQuickCheck {
    /// Sends one batch: the text and the dictionary words in it (`APIClient.quickCheck`).
    public typealias Send = @Sendable (String, [String]) async throws -> QuickCheckResponse

    /// New answers arrived (a call finished): read `answer(for:)` again.
    public var onAnswer: (() -> Void)?
    /// Calls sent so far (for tests and logs; never the text).
    public private(set) var calls = 0

    private var throttle: QuickCheckThrottle
    private let send: Send
    private let words: (String) -> [String]
    private let now: () -> UInt64
    private let sleep: @Sendable (UInt64) async throws -> Void
    private var timer: Task<Void, Never>?
    private var call: Task<Void, Never>?

    /// - Parameters:
    ///   - send: the call (`APIClient.quickCheck`).
    ///   - words: the personal dictionary words that occur in a text (`PersonalDictionary.words`).
    ///   - now / sleep: the clock (tests pass a fake one and drive `tick()` themselves).
    public init(send: @escaping Send,
                words: @escaping (String) -> [String] = { _ in [] },
                config: QuickCheckThrottle.Config = .init(),
                now: @escaping () -> UInt64 = { DispatchTime.now().uptimeNanoseconds },
                sleep: @escaping @Sendable (UInt64) async throws -> Void = { try await Task.sleep(nanoseconds: $0) }) {
        self.send = send
        self.words = words
        self.throttle = QuickCheckThrottle(config: config)
        self.now = now
        self.sleep = sleep
    }

    /// The field's text changed (after a key or a change in the host app). nil = nothing may be read.
    public func textChanged(_ text: String?) {
        run(throttle.textChanged(text, now: now()))
    }

    /// The timer's work: calls if the pause (or back-off) is over. The timer calls it; tests call it
    /// after moving their clock.
    public func tick() {
        guard let deadline = throttle.deadline, now() >= deadline else { return armTimer() }
        run(throttle.fire(now: now()))
    }

    /// The Review panel opened on `text`: sends its new English sentences now (no pause, any length,
    /// finished or not: the AI check reads the text then anyway), waits for the answer, and returns
    /// what is known about the text. Cached sentences are not sent again; during a back-off nothing
    /// is sent and the cache answers.
    public func check(_ text: String) async -> QuickCheckAnswer? {
        run(throttle.checkNow(text, now: now()))
        await call?.value
        // A typing call that was on its way sent only finished sentences: the rest goes now.
        if throttle.inFlight == nil, throttle.hasUncached(text) {
            run(throttle.checkNow(text, now: now()))
            await call?.value
        }
        return throttle.answer(for: text)
    }

    /// What is known about `text` from earlier calls; never calls.
    public func answer(for text: String) -> QuickCheckAnswer? { throttle.answer(for: text) }

    /// The keyboard went away or the setting went off: no timer, no call on its way. The cache stays
    /// for the session; `clearCache()` empties it.
    public func reset() {
        timer?.cancel()
        timer = nil
        call?.cancel()
        call = nil
        throttle.reset()
    }

    public func clearCache() { throttle.clearCache() }

    // MARK: - Inside

    private func run(_ step: QuickCheckThrottle.Step) {
        switch step {
        case .none:
            break
        case .cancel:
            call?.cancel()
            call = nil
        case .send(let batch, let cancelling):
            if cancelling { call?.cancel() }
            start(batch)
        }
        armTimer()
    }

    private func start(_ batch: QuickCheckBatch) {
        calls += 1
        let dictionary = words(batch.text)
        call = Task { [send] in
            do {
                let response = try await send(batch.text, dictionary)
                guard !Task.isCancelled else { return }
                if self.throttle.completed(batch, with: response, now: self.now()) { self.onAnswer?() }
            } catch {
                guard !Task.isCancelled else { return }
                // 503 RULES_BUSY: wait at least as long as the server asks; cache nothing.
                let retryAfter = (error as? RulesBusyError).map { UInt64($0.retryAfterSeconds) * 1_000_000_000 }
                self.throttle.failed(batch, now: self.now(), retryAfterNanos: retryAfter)
            }
            self.armTimer()
        }
    }

    private func armTimer() {
        timer?.cancel()
        timer = nil
        guard let deadline = throttle.deadline else { return }
        let wait = deadline > now() ? deadline - now() : 0
        timer = Task { [sleep] in
            do { try await sleep(wait) } catch { return }
            guard !Task.isCancelled else { return }
            self.tick()
        }
    }
}

/// The instant answer of a text: the Tibetan rules on this device, the server's English rules
/// (`EnglishQuickCheck`), this device's own English rules (`EnglishRules`) and its spelling alerts
/// (`SpellingAlerts`), in the grammar check's shape (`engine: "rules"`), offsets in `text`.
public enum InstantAnswer {
    /// The answers as one. A fix that overlaps one before it in this order is dropped: Tibetan, the
    /// server's English (Harper), this device's English rules, then the spelling alerts (the rules'
    /// fix for a word replaces the alert on it). The device's answers need no server: they stay while
    /// the server is busy or out of reach. nil when nothing has anything for `text`. `corrected` has
    /// the sure fixes only, never an alert's guess.
    ///
    /// - Parameter englishRules: `EnglishRules.fixes` of `text` (offsets in `text`).
    public static func merge(_ text: String, tibetan: GrammarCheckResponse?, english: QuickCheckAnswer?,
                             englishRules: [GrammarCorrection] = [],
                             spelling: [GrammarCorrection] = []) -> GrammarCheckResponse? {
        let englishFits = english?.original == text
        guard tibetan != nil || englishFits || !englishRules.isEmpty || !spelling.isEmpty else { return nil }
        let bo = tibetan.map { CorrectionLocator.place($0.corrections, serverText: $0.original, in: text) } ?? []
        let en = englishFits ? english?.corrections ?? [] : []
        let kept = en.filter { e in !bo.contains { overlap($0, e) } }
        let own = englishRules.filter { r in !(bo + kept).contains { overlap($0, r) } }
        let sure = bo + kept + own
        let alerts = spelling.filter { a in !sure.contains { overlap($0, a) } }
        let all = (sure + alerts).sorted { ($0.startIndex, $0.endIndex) < ($1.startIndex, $1.endIndex) }
        return GrammarCheckResponse(
            original: text, corrected: CorrectionLocator.applying(sure, to: text), isCorrect: all.isEmpty,
            language: tibetan != nil ? "bo" : "en", corrections: all, engine: TibetanRules.engineName, meta: nil)
    }

    /// The language of one fix of a device answer (for "Wrong suggestion?"): Tibetan when it reads or
    /// writes a Tibetan character, else English (a spelling alert, this device's English rules).
    public static func language(of correction: GrammarCorrection) -> String {
        if SpellingAlerts.isAlert(correction) { return "en" }
        return TibetanRules.hasTibetan(correction.original + correction.replacement) ? "bo" : "en"
    }

    private static func overlap(_ a: GrammarCorrection, _ b: GrammarCorrection) -> Bool {
        a.startIndex < b.endIndex && b.startIndex < a.endIndex
    }
}
