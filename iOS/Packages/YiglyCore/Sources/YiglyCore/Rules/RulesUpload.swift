import Foundation
#if canImport(Network)
import Network
#endif

/// Rules results upload (owner decision 2026-12-02; docs/analytics/ANALYTICS-PLAN.md §4.2): when the
/// user is signed in and ONLINE, the FINAL text the rules on this device checked is sent with the rules'
/// results to `POST /v1/rules/results`, so the server can compare the rules with the AI. Offline or
/// signed out nothing is sent and nothing is kept for later.
///
/// The contract and the reference logic are `shared/basic-check/rules-upload.ts` (web, extension,
/// desktop); this is the same logic in Swift and passes the same fixture
/// (`shared/rule-fixtures/rules-upload.json`). Offsets are UTF-16 code units, as everywhere in the
/// grammar answers, so the text is walked through its `utf16` view, never through `String.Index`.
public enum RulesUpload {
    /// Quiet time after the last rules run before the field's text counts as final.
    public static let idleSeconds: TimeInterval = 12
    /// Items per request (the server refuses more).
    public static let maxItems = 20
    /// Fixes per item (the server refuses more; extra fixes are left out).
    public static let maxFixes = 200
    /// UTF-16 units per paragraph (trimmed); a longer paragraph is not sent.
    public static let maxChars = 5000
    /// Options per flag.
    public static let maxOptions = 10
    /// Paragraphs remembered as sent per field (oldest forgotten first).
    static let sentPerField = 500
    /// Fields remembered (oldest forgotten first).
    static let maxFields = 50

    public enum Trigger: String, Encodable, Sendable {
        case idle, blur, accept, close
        case aiCheck = "ai_check"
    }

    public enum Language: String, Encodable, Sendable {
        case en, bo
    }

    public struct Fix: Encodable, Equatable, Sendable {
        public enum Kind: String, Encodable, Sendable {
            /// A sure correction.
            case fix
            /// A possible issue (a Tibetan rule is unsure).
            case flag
        }

        public var start: Int
        public var end: Int
        public var original: String
        public var replacement: String
        /// The Tibetan rule id; nil when unknown (sent as JSON null).
        public var ruleId: String?
        public var errorType: String
        public var kind: Kind
        /// Flags only.
        public var options: [String]?

        public init(start: Int, end: Int, original: String, replacement: String, ruleId: String?,
                    errorType: String, kind: Kind, options: [String]? = nil) {
            self.start = start
            self.end = end
            self.original = original
            self.replacement = replacement
            self.ruleId = ruleId
            self.errorType = errorType
            self.kind = kind
            self.options = options
        }

        enum CodingKeys: String, CodingKey {
            case start, end, original, replacement, ruleId, errorType, kind, options
        }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(start, forKey: .start)
            try c.encode(end, forKey: .end)
            try c.encode(original, forKey: .original)
            try c.encode(replacement, forKey: .replacement)
            // `ruleId` is nullable, not optional, in the contract: always present.
            try c.encode(ruleId, forKey: .ruleId)
            try c.encode(errorType, forKey: .errorType)
            try c.encode(kind, forKey: .kind)
            try c.encodeIfPresent(options, forKey: .options)
        }
    }

    public struct Item: Encodable, Equatable, Sendable {
        public var text: String
        public var language: Language
        public var engine: String
        public var engineVersion: String?
        public var fieldId: String?
        public var trigger: Trigger
        public var fixes: [Fix]
    }

    public struct Batch: Encodable, Equatable, Sendable {
        public var platform: String
        public var appVersion: String?
        public var items: [Item]
    }

    /// A paragraph of a text: `[start, end)` of the whole text in UTF-16 units, without its line breaks.
    public struct Paragraph: Equatable, Sendable {
        public var text: String
        public var start: Int
        public var end: Int
    }

    // MARK: - Pure logic (rules-upload.ts)

    /// Splits on CRLF, CR, LF, U+2028 and U+2029; blank paragraphs are left out.
    public static func paragraphs(of text: String) -> [Paragraph] {
        let units = Array(text.utf16)
        var out: [Paragraph] = []
        var at = 0
        var i = 0
        func add(_ end: Int) {
            let slice = String(decoding: units[at..<end], as: UTF16.self)
            if !jsTrimmed(slice).isEmpty { out.append(Paragraph(text: slice, start: at, end: end)) }
        }
        while i < units.count {
            let u = units[i]
            if u == 0x0D || u == 0x0A || u == 0x2028 || u == 0x2029 {
                add(i)
                i += (u == 0x0D && i + 1 < units.count && units[i + 1] == 0x0A) ? 2 : 1
                at = i
            } else {
                i += 1
            }
        }
        add(units.count)
        return out
    }

    /// Tibetan when the paragraph has at least as many Tibetan characters (U+0F00–0FFF) as Latin
    /// letters, and at least one.
    public static func language(of text: String) -> Language {
        var bo = 0
        var en = 0
        for u in text.utf16 {
            if (0x0F00...0x0FFF).contains(u) { bo += 1 }
            else if (0x41...0x5A).contains(u) || (0x61...0x7A).contains(u) { en += 1 }
        }
        return bo > 0 && bo >= en ? .bo : .en
    }

    /// The engine that read a paragraph: the Tibetan rules or Harper (as the basic check splits them).
    public static func defaultEngine(_ language: Language) -> String {
        language == .bo ? "tibetan-rules" : "harper"
    }

    /// Sure fixes and unsure places as upload fixes, on the offsets of the text they were made for.
    public static func fixes(corrections: [GrammarCorrection],
                             possibleIssues: [QuickCheckAnswer.PossibleIssue] = []) -> [Fix] {
        corrections.map {
            Fix(start: $0.startIndex, end: $0.endIndex, original: $0.original, replacement: $0.replacement,
                ruleId: nil, errorType: $0.errorType, kind: .fix)
        } + possibleIssues.map {
            Fix(start: $0.startIndex, end: $0.endIndex, original: $0.original,
                replacement: $0.options.first ?? "", ruleId: $0.ruleId, errorType: $0.errorType,
                kind: .flag, options: Array($0.options.prefix(maxOptions)))
        }
    }

    /// The rules' whole answer as upload fixes.
    public static func fixes(from answer: QuickCheckAnswer) -> [Fix] {
        fixes(corrections: answer.corrections, possibleIssues: answer.possibleIssues)
    }

    /// The fixes inside `paragraph`, moved to its own offsets. A fix crossing its edge is left out.
    /// Sorted by start, then end; at most `maxFixes`.
    public static func fixes(_ fixes: [Fix], in paragraph: Paragraph) -> [Fix] {
        let inside = fixes
            .filter { $0.start >= paragraph.start && $0.end <= paragraph.end && $0.start <= $0.end }
            .map { fix -> Fix in
                var moved = fix
                moved.start -= paragraph.start
                moved.end -= paragraph.start
                return moved
            }
        // Stable, like Array.prototype.sort.
        let sorted = inside.enumerated().sorted {
            ($0.element.start, $0.element.end, $0.offset) < ($1.element.start, $1.element.end, $1.offset)
        }.map(\.element)
        return Array(sorted.prefix(maxFixes))
    }

    /// The items to send for `text` (fixes on the whole text's offsets), skipping paragraphs in `sent`
    /// and paragraphs over `maxChars`. Pure (`itemsToSend`).
    public static func items(text: String, fixes: [Fix], sent: Set<String>, trigger: Trigger,
                             fieldId: String? = nil,
                             engineVersion: ((Language) -> String?)? = nil) -> [Item] {
        paragraphs(of: text).compactMap { p in
            guard !sent.contains(p.text), jsTrimmed(p.text).utf16.count <= maxChars else { return nil }
            let language = language(of: p.text)
            let version = engineVersion?(language).flatMap { $0.isEmpty ? nil : $0 }
            return Item(text: p.text, language: language, engine: defaultEngine(language),
                        engineVersion: version, fieldId: fieldId, trigger: trigger,
                        fixes: Self.fixes(fixes, in: p))
        }
    }

    /// `String.prototype.trim`: the characters JavaScript counts as white space and line terminators.
    static func jsTrimmed(_ s: String) -> String {
        let scalars = s.unicodeScalars
        guard let first = scalars.firstIndex(where: { !isJSSpace($0) }),
              let last = scalars.lastIndex(where: { !isJSSpace($0) }) else { return "" }
        return String(scalars[first...last])
    }

    private static func isJSSpace(_ c: Unicode.Scalar) -> Bool {
        switch c.value {
        case 0x09...0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
            return true
        default:
            return false
        }
    }
}

/// Collects each field's latest rules answer and sends the field's final text once it settles
/// (`createRulesUploader` in rules-upload.ts):
///
/// - after every local rules run the client calls `update`; nothing is sent then;
/// - the text is sent `RulesUpload.idleSeconds` after the last `update`, or at once on `settle`
///   (left the field: `.blur`; an AI check of the same text: `.aiCheck`; `.accept`; `.close`);
/// - only paragraphs not sent before for that field;
/// - not signed in or offline at the moment of sending: the text is dropped. A failed request is
///   dropped too. No queue, no retry, no background task.
///
/// `fieldId` is the client's own opaque id for a field ([A-Za-z0-9_-]{1,64}); never a URL or a name.
@MainActor
public final class RulesUploader {
    public typealias Send = @Sendable (RulesUpload.Batch) async throws -> Void
    /// Runs `work` after the given seconds and returns a function that cancels it.
    public typealias Schedule = (TimeInterval, @escaping @MainActor () -> Void) -> () -> Void

    private struct Field {
        var text = ""
        var fixes: [RulesUpload.Fix] = []
        var cancelTimer: (() -> Void)?
        var timerToken = 0
        var sent: Set<String> = []
        var sentOrder: [String] = []
    }

    private let platform: String
    private let appVersion: String?
    private let engineVersion: ((RulesUpload.Language) -> String?)?
    private let languages: Set<RulesUpload.Language>
    private let send: Send
    private let isOnline: () -> Bool
    private let isSignedIn: () -> Bool
    private let idleSeconds: TimeInterval
    private let schedule: Schedule
    private var fields: [String: Field] = [:]
    /// Field ids, oldest first.
    private var order: [String] = []
    private var nextToken = 0

    /// - Parameters:
    ///   - languages: the paragraphs this client's rules really read. iOS runs only the Tibetan rules
    ///     on the device, so the keyboard passes `[.bo]`: an English paragraph was not checked here and
    ///     is never sent as if Harper had read it.
    ///   - send: one batch to `POST /v1/rules/results` (`APIClient.uploadRulesResults`). Errors are ignored.
    ///   - isOnline / isSignedIn: asked at the moment of sending; false drops the text.
    ///   - schedule: the idle timer (tests pass a manual one).
    public init(platform: String = "ios", appVersion: String? = nil,
                engineVersion: ((RulesUpload.Language) -> String?)? = nil,
                languages: Set<RulesUpload.Language> = [.en, .bo],
                send: @escaping Send, isOnline: @escaping () -> Bool, isSignedIn: @escaping () -> Bool,
                idleSeconds: TimeInterval = RulesUpload.idleSeconds,
                schedule: @escaping Schedule = RulesUploader.taskSchedule) {
        self.platform = platform
        self.appVersion = appVersion
        self.engineVersion = engineVersion
        self.languages = languages
        self.send = send
        self.isOnline = isOnline
        self.isSignedIn = isSignedIn
        self.idleSeconds = idleSeconds
        self.schedule = schedule
    }

    /// The default timer: a task that sleeps, cancelled with the task.
    public static let taskSchedule: Schedule = { seconds, work in
        let task = Task { @MainActor in
            do { try await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000)) } catch { return }
            guard !Task.isCancelled else { return }
            work()
        }
        return { task.cancel() }
    }

    /// The rules just read `text` in `fieldId` (after every local run). Restarts the idle timer.
    /// `answer` counts only when it is for exactly this text.
    public func update(_ fieldId: String, text: String, answer: QuickCheckAnswer?) {
        let fixes = answer.map { $0.original == text ? RulesUpload.fixes(from: $0) : [] } ?? []
        update(fieldId, text: text, fixes: fixes)
    }

    /// As `update(_:text:answer:)`, with the fixes already made (offsets into `text`).
    public func update(_ fieldId: String, text: String, fixes: [RulesUpload.Fix]) {
        var field = state(of: fieldId)
        field.cancelTimer?()
        field.cancelTimer = nil
        field.text = text
        field.fixes = fixes
        if !RulesUpload.jsTrimmed(text).isEmpty {
            nextToken += 1
            let token = nextToken
            field.timerToken = token
            field.cancelTimer = schedule(idleSeconds) { [weak self] in
                // A timer that was replaced meanwhile does nothing.
                guard let self, self.fields[fieldId]?.timerToken == token else { return }
                self.sendField(fieldId, .idle)
            }
        }
        fields[fieldId] = field
    }

    /// The field's text is final now (blur, AI check, accept, close). The text is taken at once; the
    /// task resolves to the number of items sent.
    @discardableResult
    public func settle(_ fieldId: String, _ trigger: RulesUpload.Trigger) -> Task<Int, Never> {
        sendField(fieldId, trigger)
    }

    /// Every field with a pending text is final now (the keyboard or the app is going away).
    @discardableResult
    public func settleAll(_ trigger: RulesUpload.Trigger) -> Task<Int, Never> {
        let tasks = order.map { sendField($0, trigger) }
        return Task { @MainActor in
            var total = 0
            for task in tasks { total += await task.value }
            return total
        }
    }

    /// Drops a field's pending text and memory, or every field's (sign-out, field gone).
    public func forget(_ fieldId: String? = nil) {
        for id in order where fieldId == nil || id == fieldId {
            fields[id]?.cancelTimer?()
            fields[id] = nil
        }
        order.removeAll { fields[$0] == nil }
    }

    /// The field's text waiting to be sent ("" for none). Tests.
    func pending(_ fieldId: String) -> String { fields[fieldId]?.text ?? "" }

    // MARK: - Private

    private func state(of fieldId: String) -> Field {
        if let field = fields[fieldId] { return field }
        order.append(fieldId)
        while order.count > RulesUpload.maxFields {
            let oldest = order.removeFirst()
            fields[oldest]?.cancelTimer?()
            fields[oldest] = nil
        }
        fields[fieldId] = Field()
        return Field()
    }

    private func sendField(_ fieldId: String, _ trigger: RulesUpload.Trigger) -> Task<Int, Never> {
        guard var field = fields[fieldId] else { return Task { 0 } }
        field.cancelTimer?()
        field.cancelTimer = nil
        field.timerToken = 0
        let text = field.text
        let fixes = field.fixes
        // Taken: whatever happens next, this text is not sent again unless it changes.
        field.text = ""
        field.fixes = []
        defer { fields[fieldId] = field }
        guard !RulesUpload.jsTrimmed(text).isEmpty, isSignedIn(), isOnline() else { return Task { 0 } }
        let items = RulesUpload.items(text: text, fixes: fixes, sent: field.sent, trigger: trigger,
                                      fieldId: fieldId, engineVersion: engineVersion)
            .filter { languages.contains($0.language) }
        guard !items.isEmpty else { return Task { 0 } }
        for item in items where !field.sent.contains(item.text) {
            field.sent.insert(item.text)
            field.sentOrder.append(item.text)
            if field.sentOrder.count > RulesUpload.sentPerField {
                field.sent.remove(field.sentOrder.removeFirst())
            }
        }
        let batches = stride(from: 0, to: items.count, by: RulesUpload.maxItems).map {
            RulesUpload.Batch(platform: platform, appVersion: appVersion,
                              items: Array(items[$0..<min($0 + RulesUpload.maxItems, items.count)]))
        }
        let send = self.send
        return Task {
            for batch in batches {
                // Dropped on failure: no retry, no queue.
                try? await send(batch)
            }
            return items.count
        }
    }
}

#if canImport(Network)
/// Whether the device has a network path now (`NWPathMonitor`), for `RulesUploader.isOnline`.
/// Starts monitoring when made; about nothing in memory.
public final class NetworkStatus: @unchecked Sendable {
    private let monitor = NWPathMonitor()
    private let lock = NSLock()
    private var satisfied: Bool?

    public init() {
        monitor.pathUpdateHandler = { [weak self] path in
            guard let self else { return }
            self.lock.lock()
            self.satisfied = path.status == .satisfied
            self.lock.unlock()
        }
        monitor.start(queue: DispatchQueue(label: "com.kharagedition.yigly.network-status", qos: .utility))
    }

    deinit { monitor.cancel() }

    /// Online now. Before the first update the monitor's current path is asked.
    public var isOnline: Bool {
        lock.lock()
        let known = satisfied
        lock.unlock()
        return known ?? (monitor.currentPath.status == .satisfied)
    }
}
#endif
