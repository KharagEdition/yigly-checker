import XCTest
@testable import YiglyCore

/// The AI was down and the server answered with its grammar rules (`fallback: "rules"`): Review
/// shows it as finished with Retry, as Android's `aiUnavailable`.
@MainActor
final class AIUnavailableReviewTests: XCTestCase {
    private var checker: FakeChecker!
    private var rules: FakeInstant!
    private var failures = 0
    private var events: [AnalyticsEvent] = []
    private var session: ReviewSession!

    private let text = "དཔེ་མཛོད་གི་ནང་ལ་ལས་ཁུངས་གྱི་ཚོགས་འདུ། She go home."
    private var device: GrammarCorrection { ReviewSessionTests.fix(text, "གི", "ཀྱི") }
    private var english: GrammarCorrection { ReviewSessionTests.fix(text, "She go", "She goes") }

    override func setUp() async throws {
        checker = FakeChecker()
        rules = FakeInstant()
        failures = 0
        events = []
        session = ReviewSession(
            check: { [checker] in try await checker!.check($0) },
            instant: { [rules] in await rules!.check($0) },
            events: { [weak self] event, _ in self?.events.append(event) },
            message: { _ in "failed" },
            failed: { [weak self] _ in self?.failures += 1 })
    }

    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    private func rulesAnswer(_ text: String, _ fixes: [GrammarCorrection]) -> GrammarCheckResponse {
        var r = ReviewSessionTests.response(text, fixes, language: "bo", requestId: nil)
        r.fallback = "rules"
        return r
    }

    private var shown: [GrammarCorrection] {
        if case .corrections(let list) = session.phase { return list }
        return []
    }

    private func checkAndFallBack(_ fixes: [GrammarCorrection]) async {
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        await settle()
        checker.answer(rulesAnswer(text, fixes))
        await settle()
    }

    func testTheServersRulesFixesShowUnderAIUnavailable() async {
        rules.fixes[text] = [device]
        await checkAndFallBack([device, english])
        XCTAssertEqual(shown.count, 2)
        XCTAssertTrue(shown.allSatisfy(session.isInstant))
        XCTAssertEqual(session.banner, .aiUnavailable)
        XCTAssertTrue(session.aiUnavailable)
        XCTAssertFalse(session.hasAIAnswer, "no report, no thumbs")
        XCTAssertFalse(session.isChecking, "finished, not Checking…")
        XCTAssertTrue(session.report.isEmpty)
        XCTAssertEqual(failures, 0)
        XCTAssertFalse(events.contains(.suggestionShown))
    }

    func testTheDeviceRulesAnsweringLateDoNotLandOnTheServersAnswer() async {
        rules.fixes[text] = [device]
        rules.hold = true  // the first load of the bundle is slow
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        checker.answer(rulesAnswer(text, []))
        await settle()
        rules.release()
        await settle()
        XCTAssertEqual(session.phase, .aiUnavailable)
    }

    func testServerRulesFixesKeepTheirLanguageForFeedback() async {
        let answer = GrammarCheckResponse(original: text, corrected: text, isCorrect: false, language: "en",
                                      corrections: [english], engine: "rules", meta: nil, fallback: "rules",
                                      call: AICall(requestId: "req-9"))
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        checker.answer(answer)
        await settle()
        XCTAssertTrue(session.isServerRules(english))
        XCTAssertEqual(session.output?.language, "en")
        XCTAssertEqual(session.call?.requestId, "req-9")
    }

    func testNothingFoundIsFinishedWithRetryAndNotRetriedByItself() async {
        await checkAndFallBack([])
        XCTAssertEqual(session.phase, .aiUnavailable)
        XCTAssertNil(session.banner)
        XCTAssertFalse(session.shouldCheck(text), "reopening the tab does not send it again")
        XCTAssertEqual(checker.sent.count, 1)
        // Retry asks the AI again.
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        XCTAssertEqual(checker.sent.count, 2)
        XCTAssertFalse(session.aiUnavailable)
    }

    func testAcceptingTheLastFixAfterAFallbackDoesNotCheckAgain() async {
        await checkAndFallBack([english])
        let doc = FakeDocument(text)
        session.accept(english, in: doc) { doc.text }
        await settle()
        XCTAssertTrue(doc.text.hasSuffix("She goes home."))
        XCTAssertEqual(session.phase, .aiUnavailable)
        XCTAssertEqual(checker.sent.count, 1, "never retried by itself")
    }

    func testTheDeviceRulesReadingAgainKeepTheServersFixes() async {
        await checkAndFallBack([device, english])
        let after = text.replacingOccurrences(of: "མཛོད་གི", with: "མཛོད་ཀྱི")
        rules.fixes[after] = []  // the device's rules find nothing more in the Tibetan
        let doc = FakeDocument(text)
        session.accept(device, in: doc) { doc.text }
        await settle()
        XCTAssertEqual(rules.read.last, after)
        XCTAssertEqual(shown.map(\.replacement), ["She goes"], "the server's English fix stays")
        XCTAssertEqual(session.banner, .aiUnavailable)
        session.accept(shown[0], in: doc) { doc.text }
        XCTAssertTrue(doc.text.hasSuffix("She goes home."))
    }

    func testAFallbackForTextChangedMeanwhileIsDroppedAndTheFollowUpRuns() async {
        rules.fixes[text] = [device]
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        await settle()
        let doc = FakeDocument(text)
        session.accept(device, in: doc) { doc.text }
        checker.answer(rulesAnswer(text, [english]))
        await checker.waitForRequest()
        XCTAssertFalse(session.aiUnavailable, "that answer was for the old text")
        XCTAssertEqual(checker.sent.count, 2)
    }
}
