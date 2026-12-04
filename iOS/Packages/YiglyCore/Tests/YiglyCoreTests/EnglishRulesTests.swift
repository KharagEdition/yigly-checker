import Foundation
import XCTest
@testable import YiglyCore

/// The iOS keyboard's own English rules (`EnglishRules`, layer 2): the Swift half with a fake engine
/// (the rules themselves are JS, tested in Node against shared/rule-fixtures/english-rules.json),
/// merged into the instant answer, counted on ✨ and shown in Review.
final class EnglishRulesTests: XCTestCase {
    /// `english-rules.json`: each case's text and the bundle's answer for it, as the bundle writes it.
    static func cases() throws -> [(id: String, text: String, answer: String, fixes: Int)] {
        try RuleFixtures.json("english-rules.json")["cases"]!.array.map { c in
            let text = c["text"]!.string!
            let fixes = c["fixes"]!.array.map { f -> [String: Any] in
                ["rule_id": f["rule"]!.string!, "error_type": "grammar", "original": f["original"]!.string!,
                 "replacement": f["replacement"]!.string!, "start_index": f["start"]!.int!, "end_index": f["end"]!.int!,
                 "explanation": "x", "confidence": 0.9]
            }
            return (c["id"]!.string!, text, json(["original": text, "corrections": fixes]), fixes.count)
        }
    }

    static func json(_ object: Any) -> String {
        String(data: try! JSONSerialization.data(withJSONObject: object), encoding: .utf8)!
    }

    /// A bundle answer for `text` with one fix.
    static func answer(_ text: String, _ original: String, _ replacement: String) -> String {
        let at = (text as NSString).range(of: original)
        return json(["original": text, "corrections": [[
            "rule_id": "a-an", "error_type": "grammar", "original": original, "replacement": replacement,
            "start_index": at.location, "end_index": NSMaxRange(at), "explanation": "x", "confidence": 0.9]]])
    }

    // MARK: - The fixture, through the Swift half

    func testEveryFixtureAnswerIsReadAndSitsOnItsText() async throws {
        let cases = try Self.cases()
        XCTAssertGreaterThan(cases.count, 40)
        let engine = FakeRulesEngine()
        for c in cases { engine.answers[c.text] = c.answer }
        let rules = EnglishRules(sharing: TibetanRules { engine })
        var total = 0
        for c in cases {
            let fixes = await rules.fixes(c.text, includeUnfinished: true)
            guard EnglishRules.worthChecking(c.text) else {
                XCTAssertEqual(c.fixes, 0, c.id)
                continue
            }
            XCTAssertEqual(fixes.count, c.fixes, c.id)
            let units = Array(c.text.utf16)
            for f in fixes {
                XCTAssertEqual(String(decoding: units[f.startIndex..<f.endIndex], as: UTF16.self), f.original, c.id)
                XCTAssertNil(f.options, "a sure fix, not a choice")
            }
            total += fixes.count
        }
        XCTAssertGreaterThan(total, 30)
        XCTAssertEqual(Set(engine.calls.map(\.function)), [EnglishRules.function])
    }

    func testEmojiOffsetsAreUTF16() async throws {
        let c = try XCTUnwrap(Self.cases().first { $0.id == "emoji-utf16" })
        let engine = FakeRulesEngine()
        engine.answers[c.text] = c.answer
        let fixes = await EnglishRules(sharing: TibetanRules { engine }).fixes(c.text, includeUnfinished: true)
        XCTAssertEqual(fixes.first?.startIndex, 10, "😊 is two UTF-16 units")
        XCTAssertEqual(CorrectionLocator.applying(fixes, to: c.text), "😊 I have an apple 😊 and the cat. 👍🏽 it is ok.")
    }

    // MARK: - What is read

    func testTheWordBeingTypedIsNotRead() async {
        let engine = FakeRulesEngine()
        let rules = EnglishRules(sharing: TibetanRules { engine })
        _ = await rules.fixes("You have a un", includeUnfinished: false)
        _ = await rules.fixes("You have a unicorn ", includeUnfinished: false)
        _ = await rules.fixes("You have a un", includeUnfinished: true)
        XCTAssertEqual(engine.calls.map(\.text), ["You have a ", "You have a unicorn ", "You have a un"])
    }

    func testNothingToReadMeansNoCall() async {
        let engine = FakeRulesEngine()
        let rules = EnglishRules(sharing: TibetanRules { engine })
        for text in ["", "   ", "བཀྲ་ཤིས་བདེ་ལེགས།", "123 😊", String(repeating: "a ", count: 2501), "word"] {
            let fixes = await rules.fixes(text, includeUnfinished: false)
            XCTAssertEqual(fixes, [], text)
        }
        XCTAssertEqual(engine.calls.count, 0, "\"word\" is still being typed: nothing finished to read")
    }

    func testABadAnswerGivesNothing() {
        let text = "I have a apple and you know."
        XCTAssertEqual(EnglishRules.decode(Self.answer(text, "a", "an"), for: text).count, 1)
        XCTAssertEqual(EnglishRules.decode(Self.answer(text, "a", "an"), for: text + " "), [], "an answer for other text")
        XCTAssertEqual(EnglishRules.decode("not json", for: text), [])
        let shifted = Self.json(["original": text, "corrections": [[
            "error_type": "grammar", "original": "a", "replacement": "an", "start_index": 0, "end_index": 1, "explanation": ""]]])
        XCTAssertEqual(EnglishRules.decode(shifted, for: text), [], "`original` is not its span")
        let outside = Self.json(["original": text, "corrections": [[
            "error_type": "grammar", "original": "a", "replacement": "an", "start_index": 90, "end_index": 91, "explanation": ""]]])
        XCTAssertEqual(EnglishRules.decode(outside, for: text), [])
        let hidden = Self.json(["original": text, "corrections": [[
            "error_type": "grammar", "original": "a", "replacement": "an\u{202E}", "start_index": 7, "end_index": 8, "explanation": ""]]])
        XCTAssertEqual(EnglishRules.decode(hidden, for: text), [], "the shared safety filters apply")
    }

    func testAThrowingEngineGivesNothing() async {
        let engine = FakeRulesEngine()
        engine.failNext = true
        let fixes = await EnglishRules(sharing: TibetanRules { engine }).fixes("I have a apple. ", includeUnfinished: true)
        XCTAssertEqual(fixes, [])
    }

    func testTibetanAndEnglishShareOneEngine() async {
        var made = 0
        let engine = FakeRulesEngine()
        let tibetan = TibetanRules {
            made += 1
            return engine
        }
        let english = EnglishRules(sharing: tibetan)
        // (A nil answer is a failure, after which the engine is made again: answer both.)
        engine.answers["བཀྲ་ཤིས་བདེ་ལེགས།"] = Self.json(["original": "བཀྲ་ཤིས་བདེ་ལེགས།", "corrections": [], "possibleIssues": []])
        engine.answers["I have a apple. "] = Self.answer("I have a apple. ", "a", "an")
        _ = await tibetan.quickCheck("བཀྲ་ཤིས་བདེ་ལེགས།")
        _ = await english.fixes("I have a apple. ", includeUnfinished: true)
        XCTAssertEqual(made, 1, "one JS context for both languages")
        XCTAssertEqual(engine.calls.map(\.function), ["tibetanQuickCheck", EnglishRules.function])
    }

    // MARK: - Merged (InstantAnswer.merge)

    private let text = "I saw a apple and teh the the cat."
    /// A fix on `original` (the article "a" is the one before "apple", not the one in "saw").
    private func fix(_ original: String, _ replacement: String) -> GrammarCorrection {
        guard original == "a" else { return QuickCheckThrottleTests.fix(text, original, replacement) }
        return GrammarCorrection(errorType: "grammar", original: "a", replacement: replacement,
                                 startIndex: 6, endIndex: 7, explanation: "")
    }

    func testOwnFixesAreSureFixesInTheAnswer() throws {
        let merged = try XCTUnwrap(InstantAnswer.merge(text, tibetan: nil, english: nil, englishRules: [fix("a", "an")]))
        XCTAssertEqual(merged.language, "en")
        XCTAssertEqual(merged.corrected, "I saw an apple and teh the the cat.")
        XCTAssertFalse(merged.isCorrect)
        XCTAssertNil(InstantAnswer.merge(text, tibetan: nil, english: nil, englishRules: []))
    }

    func testTheServersFixOnTheSameSpanWins() throws {
        let server = QuickCheckAnswer(original: text, corrections: [fix("the the", "the")], possibleIssues: [])
        let own = [fix("the the", "the"), fix("a", "an")]
        let merged = try XCTUnwrap(InstantAnswer.merge(text, tibetan: nil, english: server, englishRules: own))
        XCTAssertEqual(merged.corrections.map(\.original), ["a", "the the"], "one fix per span")
        // A server fix that only overlaps also wins.
        let wider = QuickCheckAnswer(original: text, corrections: [fix("a apple", "an apple")], possibleIssues: [])
        let both = try XCTUnwrap(InstantAnswer.merge(text, tibetan: nil, english: wider, englishRules: own))
        XCTAssertEqual(both.corrections.map(\.original), ["a apple", "the the"])
    }

    func testAStaleServerAnswerDoesNotHideOwnFixes() throws {
        let stale = QuickCheckAnswer(original: "other", corrections: [], possibleIssues: [])
        let merged = try XCTUnwrap(InstantAnswer.merge(text, tibetan: nil, english: stale, englishRules: [fix("a", "an")]))
        XCTAssertEqual(merged.corrections.map(\.original), ["a"])
    }

    func testAnAlertOnAnOwnFixIsDropped() throws {
        let alert = GrammarCorrection(errorType: "spelling", original: "apple", replacement: "apply",
                                      startIndex: 8, endIndex: 13, explanation: "", options: ["apply"])
        let alertOnOwn = GrammarCorrection(errorType: "spelling", original: "the the", replacement: "then",
                                           startIndex: 22, endIndex: 29, explanation: "", options: ["then"])
        let merged = try XCTUnwrap(InstantAnswer.merge(text, tibetan: nil, english: nil, englishRules: [fix("the the", "the")],
                                                       spelling: [alert, alertOnOwn]))
        XCTAssertEqual(merged.corrections.map(\.original), ["apple", "the the"])
        XCTAssertEqual(merged.corrections.map(SpellingAlerts.isAlert), [true, false])
        XCTAssertEqual(merged.corrected, "I saw a apple and teh the cat.", "never the alert's guess")
    }

    func testATibetanFixWins() throws {
        let mixed = "བཀྲ་ཤིས the the"
        let bo = GrammarCheckResponse(original: mixed, corrected: mixed, isCorrect: false, language: "bo",
                                      corrections: [QuickCheckThrottleTests.fix(mixed, "ཤིས the", "ཤིས། the")],
                                      engine: "rules", meta: nil)
        let own = [QuickCheckThrottleTests.fix(mixed, "the the", "the")]
        let merged = try XCTUnwrap(InstantAnswer.merge(mixed, tibetan: bo, english: nil, englishRules: own))
        XCTAssertEqual(merged.corrections.map(\.original), ["ཤིས the"])
        XCTAssertEqual(merged.language, "bo")
    }

    func testTheLanguageOfADeviceFix() {
        XCTAssertEqual(InstantAnswer.language(of: fix("a", "an")), "en")
        XCTAssertEqual(InstantAnswer.language(of: GrammarCorrection(errorType: "punctuation", original: "  ", replacement: " ",
                                                                    startIndex: 0, endIndex: 2, explanation: "")), "en")
        XCTAssertEqual(InstantAnswer.language(of: GrammarCorrection(errorType: "punctuation", original: "ཤིས", replacement: "ཤིས།",
                                                                    startIndex: 0, endIndex: 3, explanation: "")), "bo")
        XCTAssertEqual(InstantAnswer.language(of: GrammarCorrection(errorType: "spelling", original: "teh", replacement: "the",
                                                                    startIndex: 0, endIndex: 3, explanation: "", options: ["the"])), "en")
    }

    #if canImport(JavaScriptCore)
    /// The real bundle in JavaScriptCore (macOS only): every case of the fixture.
    func testTheRealBundleAnswersTheFixture() async throws {
        let source = try RuleFixtures.bundleSource()
        let rules = EnglishRules(sharing: TibetanRules { try JSCRulesEngine(source: source) })
        for c in try Self.cases() {
            let fixes = await rules.fixes(c.text, includeUnfinished: true)
            XCTAssertEqual(fixes.count, c.fixes, c.id)
        }
    }
    #endif
}

/// The device's English fixes on ✨ ("Check while typing") and in Review.
@MainActor
final class EnglishRulesTypingTests: XCTestCase {
    /// Fake rules: "a apple" → "an apple" wherever it is, and what they were asked.
    private var asked: [String] = []
    private func ownFixes(_ text: String) -> [GrammarCorrection] {
        asked.append(text)
        let ns = text as NSString
        var out: [GrammarCorrection] = []
        var from = 0
        while true {
            let at = ns.range(of: "a apple", range: NSRange(location: from, length: ns.length - from))
            guard at.location != NSNotFound else { break }
            out.append(GrammarCorrection(errorType: "grammar", original: "a", replacement: "an",
                                         startIndex: at.location, endIndex: at.location + 1, explanation: ""))
            from = NSMaxRange(at)
        }
        return out
    }

    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    private func typing(filter: @escaping (GrammarCheckResponse) -> GrammarCheckResponse = { $0 }) -> TypingRules {
        let rules = TypingRules(instant: { _ in nil }, englishRules: { [weak self] in self?.ownFixes($0) ?? [] },
                                filter: filter, pause: { _ in await Task.yield() })
        rules.enabled = true
        return rules
    }

    func testTheCountShowsOwnFixesAfterThePause() async {
        let rules = typing()
        rules.textChanged("I have a apple and a apple ")
        XCTAssertEqual(rules.count, 0, "not before the pause")
        await settle()
        XCTAssertEqual(rules.count, 2)
        rules.textChanged("I have a apple and a apple t")
        XCTAssertEqual(rules.count, 2, "the old number stands until the pause: no flicker")
        await settle()
        XCTAssertEqual(rules.count, 2)
        XCTAssertEqual(asked.count, 2, "once per pause, not per key")
    }

    func testOffOrPrivateReadsNothing() async {
        let rules = typing()
        rules.textChanged("I have a apple ")
        await settle()
        XCTAssertEqual(rules.count, 1)
        rules.textChanged(nil)
        XCTAssertEqual(rules.count, 0, "a private field clears the count")
        rules.enabled = false
        rules.textChanged("I have a apple and a apple ")
        await settle()
        XCTAssertEqual(rules.count, 0)
        XCTAssertEqual(asked.count, 1)
    }

    func testTheDictionaryFilterAppliesToOwnFixes() async {
        let rules = typing(filter: { r in
            GrammarCheckResponse(original: r.original, corrected: r.corrected, isCorrect: r.isCorrect, language: r.language,
                                 corrections: r.corrections.filter { $0.startIndex > 10 }, engine: r.engine, meta: nil)
        })
        rules.textChanged("I have a apple and a apple ")
        await settle()
        XCTAssertEqual(rules.count, 1)
    }

    func testOwnFixesAndAlertsCountOnceEach() async {
        let speller = FakeSpeller(["teh": ["the"]])
        let rules = TypingRules(
            instant: { _ in nil },
            spelling: { SpellingAlerts.find(in: $0, checker: speller, includeUnfinished: false) },
            englishRules: { [weak self] in self?.ownFixes($0) ?? [] }, pause: { _ in await Task.yield() })
        rules.enabled = true
        rules.textChanged("I have a apple and teh cat ")
        await settle()
        XCTAssertEqual(rules.count, 2)
    }

    // MARK: - Review

    func testReviewShowsOwnFixesAndAcceptAllAppliesThemButNotAlerts() async {
        let text = "I have a apple and teh cat."
        let speller = FakeSpeller(["teh": ["the", "tea"]])
        let checker = FakeChecker()
        let session = ReviewSession(
            check: { try await checker.check($0) },
            instant: { [weak self] text in
                // As the keyboard does (AssistantModel).
                let own = self?.ownFixes(text) ?? []
                let spelling = SpellingAlerts.find(in: text, checker: speller, includeUnfinished: true)
                return InstantAnswer.merge(text, tibetan: nil, english: nil, englishRules: own, spelling: spelling)
            },
            message: { _ in "The check failed." })
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        await settle()
        guard case .corrections(let shown) = session.phase else { return XCTFail("no cards while the AI runs") }
        XCTAssertEqual(shown.map(\.original), ["a", "teh"])
        XCTAssertTrue(shown.allSatisfy(session.isInstant))
        XCTAssertTrue(session.hasSureFixes)
        let doc = FakeDocument(text)
        session.acceptAll(replace: { _, fixed in
            doc.text = fixed
            return true
        }, currentText: { doc.text })
        XCTAssertEqual(doc.text, "I have an apple and teh cat.", "the sure fix is applied, the alert is left")
    }
}
