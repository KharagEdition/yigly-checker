import Foundation

/// POST /v1/grammar/quick's answer: the server's grammar rules only (Harper for English), free, no
/// words charged. `possibleIssues` (misspelt words, pick one of up to 3 options) is left out by the
/// server when there are none.
public struct QuickCheckResponse: Decodable, Equatable, Sendable {
    public let original: String
    public let corrections: [GrammarCorrection]
    public let possibleIssues: [QuickCheckAnswer.PossibleIssue]?

    public init(original: String, corrections: [GrammarCorrection],
                possibleIssues: [QuickCheckAnswer.PossibleIssue]? = nil) {
        self.original = original
        self.corrections = corrections
        self.possibleIssues = possibleIssues
    }
}

/// The sentences one quick-check call sends: joined by a line break, each one's place in `text`.
public struct QuickCheckBatch: Equatable, Sendable {
    public struct Part: Equatable, Sendable {
        public let key: UInt64
        /// UTF-16 offset of the sentence in `text`.
        public let offset: Int
        public let length: Int
    }

    public let id: Int
    public let text: String
    public let parts: [Part]
}

/// When the English quick check calls the server, and what it sends. Pure state with the time passed
/// in (nanoseconds, any monotonic clock), so every rule is tested with a fake clock on Linux;
/// `EnglishQuickCheck` drives it with a real one.
///
/// - **Never per word.** A change only (re)starts a 2-second timer; the call goes when typing pauses
///   for `pauseNanos`, or at once when `wordTrigger` words were finished since the last call.
/// - **Only changed sentences.** The text is split into sentences (`EnglishSentences`); only English
///   sentences with no cached answer are sent, joined into one call (at most `maxBatchChars`).
///   Nothing new → no call.
/// - **Cached per sentence** (FNV-1a key) for the session, so a sentence typed back or moved is not
///   sent again.
/// - **In-flight calls are dropped** when the text changes so that a sentence they check is gone.
/// - **Backs off** after a 429 or any error (`backoff(after:)`), and keeps no queue: the next call
///   reads the text as it is then. Offline, nothing is stored or sent later.
public struct QuickCheckThrottle: Sendable {
    public struct Config: Sendable {
        public var pauseNanos: UInt64 = 2_000_000_000
        public var wordTrigger = 8
        /// The Free plan's characters per request (the server answers 413 over the plan's limit).
        public var maxBatchChars = 500
        public var backoffBaseNanos: UInt64 = 5_000_000_000
        public var backoffMaxNanos: UInt64 = 300_000_000_000
        /// Sentences kept in the cache; the oldest go first.
        public var cacheLimit = 500

        public init() {}
    }

    /// What the driver does next.
    public enum Step: Equatable, Sendable {
        case none
        /// Drop the call on its way (its answer is for text that is gone).
        case cancel
        /// Send this batch; `cancelling` = drop the call on its way first.
        case send(QuickCheckBatch, cancelling: Bool)
    }

    /// One sentence's findings, offsets in the sentence.
    struct Findings: Sendable {
        var corrections: [GrammarCorrection]
        var possibleIssues: [QuickCheckAnswer.PossibleIssue]
    }

    public let config: Config
    /// When `fire(now:)` should be called (the pause ends, or the back-off ends); nil = no timer.
    public private(set) var deadline: UInt64?
    /// The call on its way.
    public private(set) var inFlight: QuickCheckBatch?
    /// No call before this time (after a failure).
    public private(set) var backoffUntil: UInt64 = 0
    public private(set) var lastText: String?

    private var wordsAtLastCall = 0
    private var failures = 0
    private var nextId = 1
    private var cache: [UInt64: Findings] = [:]
    private var cacheOrder: [UInt64] = []

    public init(config: Config = Config()) {
        self.config = config
    }

    // MARK: - Events

    /// The field's text changed (`nil`: nothing may be read, e.g. a private field).
    public mutating func textChanged(_ text: String?, now: UInt64) -> Step {
        guard let text else {
            lastText = nil
            deadline = nil
            return dropInFlight() ? .cancel : .none
        }
        guard text != lastText else { return .none }
        lastText = text
        // Its answer would be for a sentence that is no longer in the text.
        let cancelling = inFlightIsStale(for: text) && dropInFlight()
        let words = EnglishSentences.finishedWords(text)
        wordsAtLastCall = min(wordsAtLastCall, words)  // deleting words lowers the mark
        if words - wordsAtLastCall >= config.wordTrigger {
            if case .send(let batch, _) = fire(now: now) { return .send(batch, cancelling: cancelling) }
            return cancelling ? .cancel : .none
        }
        deadline = now + config.pauseNanos
        return cancelling ? .cancel : .none
    }

    /// The timer went off (the pause, or the back-off, ended), or the panel wants an answer now.
    public mutating func fire(now: UInt64) -> Step {
        deadline = nil
        guard let text = lastText else { return .none }
        wordsAtLastCall = EnglishSentences.finishedWords(text)
        // One call at a time; when it answers, what is still new gets the next pause.
        guard inFlight == nil else { return .none }
        guard now >= backoffUntil else {
            deadline = backoffUntil
            return .none
        }
        guard let batch = makeBatch(for: text) else { return .none }
        inFlight = batch
        return .send(batch, cancelling: false)
    }

    /// The call answered. Returns false for an answer that is no longer wanted (dropped call).
    @discardableResult
    public mutating func completed(_ batch: QuickCheckBatch, with response: QuickCheckResponse, now: UInt64) -> Bool {
        guard inFlight?.id == batch.id else { return false }
        inFlight = nil
        failures = 0
        backoffUntil = 0
        store(response, for: batch)
        // Sentences that changed while it was on its way wait for the next pause.
        if let text = lastText, hasUncached(text) { deadline = now + config.pauseNanos }
        return true
    }

    /// The call failed (429, offline, server error). Nothing is queued: after the back-off the next
    /// change of the text (or the panel) sends what is new then.
    public mutating func failed(_ batch: QuickCheckBatch, now: UInt64) {
        guard inFlight?.id == batch.id else { return }
        inFlight = nil
        failures += 1
        backoffUntil = now + backoff(after: failures)
        deadline = nil
    }

    /// The driver dropped the call (keyboard gone, text cleared).
    public mutating func reset() {
        _ = dropInFlight()
        deadline = nil
        lastText = nil
        wordsAtLastCall = 0
    }

    /// Forgets every cached sentence (a new field session; a dictionary change).
    public mutating func clearCache() {
        cache = [:]
        cacheOrder = []
    }

    // MARK: - Reading

    /// What the cache knows about `text`'s English sentences, offsets in `text`; nil when no English
    /// sentence of it has been checked yet. Never calls anything.
    public func answer(for text: String) -> QuickCheckAnswer? {
        var corrections: [GrammarCorrection] = []
        var issues: [QuickCheckAnswer.PossibleIssue] = []
        var any = false
        for s in EnglishSentences.split(text) where s.isEnglish {
            guard let found = cache[s.key] else { continue }
            any = true
            corrections += found.corrections.map { Self.shift($0, by: s.start) }
            issues += found.possibleIssues.map { Self.shift($0, by: s.start) }
        }
        return any ? QuickCheckAnswer(original: text, corrections: corrections, possibleIssues: issues) : nil
    }

    /// Whether `text` has an English sentence with no cached answer.
    public func hasUncached(_ text: String) -> Bool {
        EnglishSentences.split(text).contains { $0.isEnglish && $0.length <= config.maxBatchChars && cache[$0.key] == nil }
    }

    public var cachedSentences: Int { cache.count }

    // MARK: - Inside

    func backoff(after failures: Int) -> UInt64 {
        let shift = min(max(failures - 1, 0), 16)
        let wait = config.backoffBaseNanos.multipliedReportingOverflow(by: UInt64(1) << UInt64(shift))
        return wait.overflow ? config.backoffMaxNanos : min(wait.partialValue, config.backoffMaxNanos)
    }

    private mutating func dropInFlight() -> Bool {
        guard inFlight != nil else { return false }
        inFlight = nil
        return true
    }

    private func inFlightIsStale(for text: String) -> Bool {
        guard let inFlight else { return false }
        let keys = Set(EnglishSentences.split(text).map(\.key))
        return inFlight.parts.contains { !keys.contains($0.key) }
    }

    private mutating func makeBatch(for text: String) -> QuickCheckBatch? {
        var seen = Set<UInt64>()
        var parts: [QuickCheckBatch.Part] = []
        var joined: [String] = []
        var length = 0
        for s in EnglishSentences.split(text) where s.isEnglish && cache[s.key] == nil && !seen.contains(s.key) {
            // A sentence longer than a whole call is never sent (the server would refuse it).
            guard s.length <= config.maxBatchChars else { continue }
            let extra = (joined.isEmpty ? 0 : 1) + s.length
            if length + extra > config.maxBatchChars { break }
            seen.insert(s.key)
            parts.append(.init(key: s.key, offset: length + (joined.isEmpty ? 0 : 1), length: s.length))
            joined.append(s.text)
            length += extra
        }
        guard !parts.isEmpty else { return nil }
        defer { nextId += 1 }
        return QuickCheckBatch(id: nextId, text: joined.joined(separator: "\n"), parts: parts)
    }

    /// Splits the answer by sentence. Fixes are placed on the batch's text by the shared rules
    /// (`CorrectionLocator.place`: unsafe and no-op fixes dropped); a fix that crosses two sentences
    /// is dropped. Unsure places are kept only when the server read exactly the batch's text.
    private mutating func store(_ response: QuickCheckResponse, for batch: QuickCheckBatch) {
        let placed = CorrectionLocator.place(response.corrections, serverText: response.original, in: batch.text)
        let issues = response.original == batch.text ? (response.possibleIssues ?? []) : []
        for part in batch.parts {
            let lo = part.offset
            let hi = part.offset + part.length
            let found = Findings(
                corrections: placed.filter { $0.startIndex >= lo && $0.endIndex <= hi }.map {
                    // Group ids are per answer: made unique so two calls' "g1" never join.
                    Self.shift($0, by: -lo, group: $0.groupId.map { "quick\(batch.id)-\($0)" })
                },
                possibleIssues: issues.filter { $0.startIndex >= lo && $0.endIndex <= hi }.map { Self.shift($0, by: -lo) })
            if cache.updateValue(found, forKey: part.key) == nil { cacheOrder.append(part.key) }
        }
        while cacheOrder.count > config.cacheLimit {
            cache[cacheOrder.removeFirst()] = nil
        }
    }

    static func shift(_ c: GrammarCorrection, by d: Int, group: String?? = nil) -> GrammarCorrection {
        GrammarCorrection(errorType: c.errorType, original: c.original, replacement: c.replacement,
                          startIndex: c.startIndex + d, endIndex: c.endIndex + d, explanation: c.explanation,
                          confidence: c.confidence, groupId: group ?? c.groupId)
    }

    static func shift(_ p: QuickCheckAnswer.PossibleIssue, by d: Int) -> QuickCheckAnswer.PossibleIssue {
        QuickCheckAnswer.PossibleIssue(ruleId: p.ruleId, errorType: p.errorType, original: p.original, options: p.options,
                                       startIndex: p.startIndex + d, endIndex: p.endIndex + d, explanation: p.explanation)
    }
}
