import Foundation
import XCTest
@testable import YiglyCore

/// The rule fixtures every client must pass (`shared/rule-fixtures`), next to the keyboard ones.
enum RuleFixtures {
    static var root: URL {
        // SharedFixtures.directory is <repo>/shared/keyboard-fixtures.
        SharedFixtures.directory.deletingLastPathComponent()
    }

    static func json(_ name: String) throws -> JSON {
        let data = try Data(contentsOf: root.appendingPathComponent("rule-fixtures/\(name)"))
        return JSON(try JSONSerialization.jsonObject(with: data))
    }

    /// `tibetan-quick-check.json`: what `tibetanQuickCheck` must answer for each text.
    static func quickCheckCases() throws -> [(id: String, text: String, answer: [String: Any])] {
        try json("tibetan-quick-check.json")["cases"]!.array.map { c in
            let text = c["text"]?.string ?? ""
            let raw = c.value as! [String: Any]
            return (c["id"]!.string!, text, ["original": text, "corrections": raw["corrections"]!,
                                             "possibleIssues": raw["possibleIssues"]!])
        }
    }

    /// The bundle the phones run (built by tools/rules-bundle, checked against the TypeScript in CI).
    static func bundleSource() throws -> String {
        try String(contentsOf: root.appendingPathComponent("rules-bundle/yigly-rules.min.js"), encoding: .utf8)
    }
}

/// An engine that answers from a table, counts its calls and refuses to be used from two places at once.
final class FakeRulesEngine: RulesEngine, @unchecked Sendable {
    var answers: [String: String] = [:]
    var failNext = false
    private(set) var calls: [(function: String, text: String)] = []
    private var busy = false

    func call(_ function: String, _ text: String) -> String? {
        precondition(!busy, "the engine was used from two places at once")
        busy = true
        defer { busy = false }
        calls.append((function, text))
        if failNext {
            failNext = false
            return nil
        }
        return answers[text]
    }
}

final class TibetanRulesTests: XCTestCase {
    private func json(_ object: Any) -> String {
        String(data: try! JSONSerialization.data(withJSONObject: object), encoding: .utf8)!
    }

    // MARK: - The fixture, through the Swift half

    /// Every case of the shared fixture, answered by an engine that gives exactly the expected JSON:
    /// the Swift side decodes it, keeps it, and every fix sits on its text at its UTF-16 offsets.
    func testEveryFixtureAnswerIsReadAndSitsOnItsText() async throws {
        let cases = try RuleFixtures.quickCheckCases()
        XCTAssertGreaterThan(cases.count, 150)
        let engine = FakeRulesEngine()
        for c in cases { engine.answers[c.text] = json(c.answer) }
        let rules = TibetanRules { engine }

        var fixes = 0, unsure = 0
        for c in cases {
            let expected = c.answer["corrections"] as! [Any]
            let answer = await rules.quickCheck(c.text)
            guard TibetanRules.worthChecking(c.text) else {
                // Empty, spaces, English only, too long: nothing is asked and nothing expected.
                XCTAssertNil(answer, c.id)
                XCTAssertTrue(expected.isEmpty, c.id)
                continue
            }
            let got = try XCTUnwrap(answer, c.id)
            XCTAssertEqual(got.corrections.count, expected.count, c.id)
            let ns = c.text as NSString
            for fix in got.corrections {
                XCTAssertEqual(ns.substring(with: NSRange(location: fix.startIndex, length: fix.endIndex - fix.startIndex)),
                               fix.original, "\(c.id): \(fix.original) is not at its offsets")
            }
            for issue in got.possibleIssues {
                XCTAssertEqual(ns.substring(with: NSRange(location: issue.startIndex, length: issue.endIndex - issue.startIndex)),
                               issue.original, "\(c.id): unsure \(issue.original) is not at its offsets")
                XCTAssertFalse(issue.options.isEmpty, c.id)
            }
            // The panel places fixes with the same rules as an AI answer: none of the rules' fixes is lost.
            let placed = CorrectionLocator.place(got.corrections, serverText: c.text, in: c.text)
            XCTAssertEqual(placed.count, got.corrections.count, "\(c.id): a rules fix was dropped by the locator")

            let checked = await rules.check(c.text)
            let response = try XCTUnwrap(checked, c.id)
            XCTAssertEqual(response.corrections, got.corrections, c.id)
            XCTAssertEqual(response.engine, "rules")
            XCTAssertEqual(response.language, "bo")
            XCTAssertEqual(response.original, c.text)
            XCTAssertEqual(response.corrected, CorrectionLocator.applying(got.corrections, to: c.text), c.id)
            fixes += got.corrections.count
            unsure += got.possibleIssues.count
        }
        XCTAssertGreaterThan(fixes, 300)
        XCTAssertGreaterThan(unsure, 30)
    }

    func testTheEmojiCaseKeepsUTF16Offsets() async throws {
        let c = try XCTUnwrap(RuleFixtures.quickCheckCases().first { $0.id == "mixed-emoji-and-digits" })
        let engine = FakeRulesEngine()
        engine.answers[c.text] = json(c.answer)
        let answer = await TibetanRules { engine }.quickCheck(c.text)
        let got = try XCTUnwrap(answer)
        XCTAssertFalse(got.corrections.isEmpty)
        // 🙏 is two UTF-16 units: every offset is after it.
        XCTAssertTrue(got.corrections.allSatisfy { $0.startIndex >= 2 })
    }

    // MARK: - What is never asked

    func testTextWithNoTibetanOrTooLongNeverReachesTheEngine() async {
        let engine = FakeRulesEngine()
        let rules = TibetanRules { engine }
        let none = await rules.quickCheck("She go to school.")
        let blank = await rules.quickCheck("   ")
        let long = await rules.quickCheck(String(repeating: "ཀ་", count: 2501))
        XCTAssertNil(none)
        XCTAssertNil(blank)
        XCTAssertNil(long)
        XCTAssertTrue(engine.calls.isEmpty)
        XCTAssertFalse(rules.isLoaded, "nothing was loaded for them")
    }

    func testAnAnswerForOtherTextOrBadJSONIsDropped() async {
        let engine = FakeRulesEngine()
        engine.answers["ཀ་ཁ"] = json(["original": "ག་ང", "corrections": [], "possibleIssues": []])
        engine.answers["ཅ་ཆ"] = "not json"
        let rules = TibetanRules { engine }
        let other = await rules.quickCheck("ཀ་ཁ")
        let bad = await rules.quickCheck("ཅ་ཆ")
        XCTAssertNil(other)
        XCTAssertNil(bad)
    }

    // MARK: - Loading, failing, freeing

    func testTheEngineIsMadeOnceAndKept() async {
        var made = 0
        let engine = FakeRulesEngine()
        engine.answers["ཀ་ཁ"] = json(["original": "ཀ་ཁ", "corrections": [], "possibleIssues": []])
        let rules = TibetanRules {
            made += 1
            return engine
        }
        XCTAssertEqual(rules.loadMillis, -1)
        for _ in 0..<3 { _ = await rules.quickCheck("ཀ་ཁ") }
        XCTAssertEqual(made, 1)
        XCTAssertTrue(rules.isLoaded)
        XCTAssertGreaterThanOrEqual(rules.loadMillis, 0)
    }

    func testAScriptErrorDropsTheEngineAndTheNextCheckMakesANewOne() async {
        var made = 0
        let engine = FakeRulesEngine()
        engine.answers["ཀ་ཁ"] = json(["original": "ཀ་ཁ", "corrections": [], "possibleIssues": []])
        let rules = TibetanRules {
            made += 1
            return engine
        }
        engine.failNext = true
        let failed = await rules.quickCheck("ཀ་ཁ")
        XCTAssertNil(failed)
        XCTAssertFalse(rules.isLoaded)
        let next = await rules.quickCheck("ཀ་ཁ")
        XCTAssertNotNil(next)
        XCTAssertEqual(made, 2)
    }

    func testCallsThatKeepFailingStopTheRulesAfterThreeInARow() async {
        var made = 0
        let engine = FakeRulesEngine()  // no answers: every call fails
        let rules = TibetanRules {
            made += 1
            return engine
        }
        for i in 0..<6 {
            let answer = await rules.quickCheck("ཀ་ཁ་\(i)")
            XCTAssertNil(answer)
        }
        XCTAssertEqual(engine.calls.count, TibetanRules.maxCallFailures)
        XCTAssertEqual(made, TibetanRules.maxCallFailures, "no endless reloads")
    }

    func testASuccessResetsTheFailureCount() async {
        let engine = FakeRulesEngine()
        engine.answers["ཀ་ཁ"] = json(["original": "ཀ་ཁ", "corrections": [], "possibleIssues": []])
        let rules = TibetanRules { engine }
        for _ in 0..<5 {
            engine.failNext = true
            let failed = await rules.quickCheck("ཀ་ཁ")
            let ok = await rules.quickCheck("ཀ་ཁ")
            XCTAssertNil(failed)
            XCTAssertNotNil(ok)
        }
    }

    func testAnEngineThatCannotLoadIsTriedThreeTimesThenLeftAlone() async {
        var tries = 0
        let rules = TibetanRules {
            tries += 1
            throw RulesEngineError.bundleMissing
        }
        for _ in 0..<6 {
            let answer = await rules.check("ཀ་ཁ")
            XCTAssertNil(answer)
        }
        XCTAssertEqual(tries, TibetanRules.maxLoadFailures)
    }

    func testReleaseFreesTheEngineAndTheNextCheckLoadsAgain() async {
        var made = 0
        let engine = FakeRulesEngine()
        engine.answers["ཀ་ཁ"] = json(["original": "ཀ་ཁ", "corrections": [], "possibleIssues": []])
        let rules = TibetanRules {
            made += 1
            return engine
        }
        _ = await rules.quickCheck("ཀ་ཁ")
        rules.release()
        XCTAssertFalse(rules.isLoaded)
        _ = await rules.quickCheck("ཀ་ཁ")
        XCTAssertEqual(made, 2)
    }

    func testChecksFromManyTasksAreServedOneAtATime() async {
        let engine = FakeRulesEngine()
        let texts = (0..<40).map { "ཀ་ཁ་\($0)" }
        for t in texts { engine.answers[t] = json(["original": t, "corrections": [], "possibleIssues": []]) }
        let rules = TibetanRules { engine }
        let answered = await withTaskGroup(of: Bool.self) { group in
            for t in texts { group.addTask { await rules.quickCheck(t) != nil } }
            return await group.reduce(0) { $0 + ($1 ? 1 : 0) }
        }
        XCTAssertEqual(answered, texts.count)
        XCTAssertEqual(engine.calls.count, texts.count)
    }
}

#if canImport(JavaScriptCore)
/// The real bundle in a real JavaScriptCore context. These run on macOS (`swift test` on a Mac,
/// or the Xcode test action); on Linux there is no JavaScriptCore and they compile out, so the
/// iOS CI job (Linux) does not run them.
final class JSCRulesEngineTests: XCTestCase {
    private func engine() throws -> JSCRulesEngine {
        try JSCRulesEngine(source: RuleFixtures.bundleSource())
    }

    /// Same answer as the extension's basicCheck on every fixture case, byte for byte once parsed.
    func testTheBundleGivesTheFixtureAnswersInJavaScriptCore() throws {
        let engine = try engine()
        for c in try RuleFixtures.quickCheckCases() {
            let json = try XCTUnwrap(engine.call("tibetanQuickCheck", c.text), c.id)
            let got = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? NSDictionary, c.id)
            XCTAssertEqual(got, c.answer as NSDictionary, c.id)
        }
    }

    func testTheBundleSplitsByScriptAsTheContractSays() throws {
        let engine = try engine()
        for c in try RuleFixtures.json("script-split.json")["cases"]!.array {
            let id = c["id"]!.string!
            let json = try XCTUnwrap(engine.call("split", c["text"]!.string!), id)
            let runs = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [[String: Any]], id)
            let got = runs.map { [$0["script"] as! String, $0["text"] as! String] }
            let want = c["runs"]!.array.map { $0.strings! }
            XCTAssertEqual(got, want, id)
        }
    }

    func testTibetanRulesOnTheRealBundle() async throws {
        let c = try XCTUnwrap(RuleFixtures.quickCheckCases().first { $0.id == "mixed-emoji-and-digits" })
        let source = try RuleFixtures.bundleSource()
        let rules = TibetanRules { try JSCRulesEngine(source: source) }
        let checked = await rules.quickCheck(c.text)
        let answer = try XCTUnwrap(checked)
        XCTAssertEqual(answer.corrections.count, (c.answer["corrections"] as! [Any]).count)
    }

    func testABundleThatThrowsOrSetsNothingDoesNotLoad() {
        XCTAssertThrowsError(try JSCRulesEngine(source: "throw new Error('x')"))
        XCTAssertThrowsError(try JSCRulesEngine(source: "var a = 1;"))
    }

    func testAThrowingFunctionAnswersNil() throws {
        let engine = try JSCRulesEngine(source: "globalThis.YiglyRules = { boom: function(){ throw new Error('x') }, num: function(){ return 1 } };")
        XCTAssertNil(engine.call("boom", "ཀ"))
        XCTAssertNil(engine.call("num", "ཀ"), "only strings are answers")
        XCTAssertNil(engine.call("missing", "ཀ"))
    }

    func testTheTextIsAValueNotCode() throws {
        let engine = try JSCRulesEngine(source: "globalThis.YiglyRules = { echo: function(s){ return s } };")
        let text = "\"); globalThis.pwned = 1; (\"ཀ 🙏"
        XCTAssertEqual(engine.call("echo", text), text)
    }
}
#endif
