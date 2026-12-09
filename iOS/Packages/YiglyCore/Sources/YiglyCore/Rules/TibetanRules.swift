import Foundation

/// What the on-device rules bundle answers (`YiglyRules.tibetanQuickCheck`,
/// shared/basic-check/quick.ts): the shape of a `grammar/check-v2` answer, offsets in UTF-16 units of
/// `original`. Never sent anywhere.
public struct QuickCheckAnswer: Decodable, Equatable, Sendable {
    public let original: String
    public let corrections: [GrammarCorrection]
    public let possibleIssues: [PossibleIssue]

    /// A place a Tibetan rule is unsure about: nothing changed; `options` are replacements, best first.
    public struct PossibleIssue: Decodable, Equatable, Sendable {
        public let ruleId: String
        public let errorType: String
        public let original: String
        public let options: [String]
        public let startIndex: Int
        public let endIndex: Int
        public let explanation: String

        enum CodingKeys: String, CodingKey {
            case ruleId = "rule_id"
            case errorType = "error_type"
            case original, options
            case startIndex = "start_index"
            case endIndex = "end_index"
            case explanation
        }
    }
}

/// Runs one function of the rules bundle on one string and returns the string it answers. The
/// text goes in as a value, never as code. Implemented with JavaScriptCore on Apple platforms
/// (`JSCRulesEngine`); tests use a fake.
public protocol RulesEngine: AnyObject {
    /// `YiglyRules.<function>(text)`, or nil when the script threw.
    func call(_ function: String, _ text: String) -> String?
}

/// The Tibetan grammar rules, run on this device: the same TypeScript the extension, web app,
/// desktop app and Android run (shared/basic-check/quick.ts, which reads the backend's Tibetan
/// engine), bundled into one JS file by tools/rules-bundle (`shared/rules-bundle/yigly-rules.min.js`)
/// and run here in JavaScriptCore. Nothing is ported to Swift, so a rule fixed in the backend is fixed
/// here on the next bundle build. This plays the part of Android's `TibetanRules.kt`.
///
/// Only the Tibetan runs of a text are read (the shared script splitter); English and other scripts
/// get nothing here. The text never leaves the device and nothing is stored or logged.
///
/// The engine is made on first use, on this type's own serial queue (a JS context is used from one
/// queue only), and kept until `release()` (the keyboard calls it on a memory warning and when it
/// goes away): about 1–2 MB, measured on Android; measure it in the iOS keyboard with Instruments.
/// If the engine cannot load, the rules give up quietly after `maxLoadFailures` tries and the AI
/// check carries on as before.
public final class TibetanRules: @unchecked Sendable {
    /// Longest text read: the same limit as the extension's basic check and the grammar check.
    public static let maxChars = 5000
    public static let maxLoadFailures = 3
    /// Calls that fail in a row (the script threw) before the rules stop for this process: with
    /// "Check while typing" a text that always throws would otherwise reload the bundle on every pause.
    public static let maxCallFailures = 3
    /// The bundle's name in the app or keyboard bundle (`<name>.js`).
    public static let bundleResource = "yigly-rules.min"

    /// Makes a ready engine (the bundle loaded), or throws.
    public typealias MakeEngine = () throws -> RulesEngine

    private let makeEngine: MakeEngine
    private let queue = DispatchQueue(label: "com.kharagedition.yigly.rules", qos: .userInitiated)
    // Only touched on `queue`.
    private var engine: RulesEngine?
    private var loadFailures = 0
    private var callFailures = 0
    private var lastLoadMillis = -1

    public init(makeEngine: @escaping MakeEngine) {
        self.makeEngine = makeEngine
    }

    /// The sure fixes for `text` as a grammar check answer (`engine: "rules"`), or nil when there is
    /// nothing to say (no Tibetan, too long) or the engine is unavailable. Unsure places are left out:
    /// the panel has no card for an option list yet (Android leaves them out too).
    public func check(_ text: String) async -> GrammarCheckResponse? {
        await quickCheck(text).map(Self.response(for:))
    }

    /// The sure fixes of a whole answer as a grammar check answer (`engine: "rules"`); unsure places
    /// are left out. For callers that need both (the keyboard also uploads the whole answer).
    public static func response(for answer: QuickCheckAnswer) -> GrammarCheckResponse {
        GrammarCheckResponse(
            original: answer.original, corrected: CorrectionLocator.applying(answer.corrections, to: answer.original),
            isCorrect: answer.corrections.isEmpty, language: "bo", corrections: answer.corrections,
            engine: engineName, meta: nil)
    }

    /// The bundle's whole answer (sure fixes and unsure places), or nil for text with no Tibetan,
    /// text over `maxChars`, an answer for other text, or when the engine failed.
    public func quickCheck(_ text: String) async -> QuickCheckAnswer? {
        guard Self.worthChecking(text), let json = await call("tibetanQuickCheck", text),
              let answer = try? JSONDecoder().decode(QuickCheckAnswer.self, from: Data(json.utf8)),
              answer.original == text else { return nil }
        return answer
    }

    /// The bundle's script split of `text` as JSON (the shared/rule-fixtures/script-split.json contract).
    public func split(_ text: String) async -> String? {
        await call("split", text)
    }

    /// How long the last load took (making the engine and running the bundle), in ms; -1 before one.
    public var loadMillis: Int { queue.sync { lastLoadMillis } }

    /// Whether an engine is loaded now.
    public var isLoaded: Bool { queue.sync { engine != nil } }

    /// Frees the engine (memory warning, keyboard gone); the next check loads it again.
    public func release() {
        queue.async { self.engine = nil }
    }

    /// `engine` of a rules answer, as the server writes it.
    public static let engineName = "rules"

    /// Text the rules could say something about: not blank, not too long, with a Tibetan letter.
    public static func worthChecking(_ text: String) -> Bool {
        text.utf16.count <= maxChars && hasTibetan(text)
    }

    /// Any character of the Tibetan block (U+0F00–0FFF).
    public static func hasTibetan(_ text: String) -> Bool {
        text.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) }
    }

    /// `YiglyRules.<function>(text)` on this type's queue and engine; `EnglishRules` shares them, so
    /// the keyboard holds one JS context for both languages.
    func call(_ function: String, _ text: String) async -> String? {
        await withCheckedContinuation { done in
            queue.async {
                guard self.callFailures < Self.maxCallFailures, let engine = self.loadedEngine() else {
                    return done.resume(returning: nil)
                }
                let answer = engine.call(function, text)
                if answer == nil {
                    // A broken context is dropped; the next call starts a fresh one.
                    self.engine = nil
                    self.callFailures += 1
                } else {
                    self.callFailures = 0
                }
                done.resume(returning: answer)
            }
        }
    }

    /// On `queue`.
    private func loadedEngine() -> RulesEngine? {
        if let engine { return engine }
        guard loadFailures < Self.maxLoadFailures else { return nil }
        let started = DispatchTime.now().uptimeNanoseconds
        do {
            let made = try makeEngine()
            lastLoadMillis = Int((DispatchTime.now().uptimeNanoseconds - started) / 1_000_000)
            engine = made
            return made
        } catch {
            loadFailures += 1
            return nil
        }
    }
}

public enum RulesEngineError: Error, Equatable {
    /// The bundle file is not in the app or keyboard bundle.
    case bundleMissing
    /// Running the bundle threw, or it did not set `YiglyRules`.
    case loadFailed(String)
    /// No JS engine on this platform (Linux).
    case unavailable
}
