import XCTest
@testable import YiglyCore

/// A grammar check the test answers by hand, so it can look at the session while a check runs.
@MainActor
final class FakeChecker {
    struct Pending {
        let text: String
        let reply: CheckedContinuation<GrammarCheckResponse, Error>
    }

    private(set) var pending: [Pending] = []
    private(set) var sent: [String] = []

    func check(_ text: String) async throws -> GrammarCheckResponse {
        sent.append(text)
        return try await withCheckedThrowingContinuation { pending.append(Pending(text: text, reply: $0)) }
    }

    /// Waits until a check is waiting for its answer.
    func waitForRequest(file: StaticString = #filePath, line: UInt = #line) async {
        for _ in 0..<200 where pending.isEmpty { await Task.yield() }
        XCTAssertFalse(pending.isEmpty, "no check was sent", file: file, line: line)
    }

    func answer(_ response: GrammarCheckResponse) {
        pending.removeFirst().reply.resume(returning: response)
    }

    func fail(_ error: Error) {
        pending.removeFirst().reply.resume(throwing: error)
    }
}

struct CheckFailed: LocalizedError {
    var errorDescription: String? { "The check failed." }
}

/// The ✨ panel's Review tab (`ReviewSession`), as the keyboard drives it.
@MainActor
final class ReviewSessionTests: XCTestCase {
    private var checker: FakeChecker!
    private var events: [(AnalyticsEvent, [String: PropValue])] = []
    private var failures = 0
    private var session: ReviewSession!

    override func setUp() async throws {
        checker = FakeChecker()
        events = []
        failures = 0
        session = ReviewSession(
            check: { [checker] in try await checker!.check($0) },
            events: { [weak self] in self?.events.append(($0, $1)) },
            message: { ($0 as? LocalizedError)?.errorDescription ?? "Something went wrong." },
            failed: { [weak self] _ in self?.failures += 1 })
    }

    static func response(_ text: String, _ corrections: [GrammarCorrection], language: String = "en",
                         requestId: String? = "req-1") -> GrammarCheckResponse {
        GrammarCheckResponse(original: text, corrected: text, isCorrect: corrections.isEmpty, language: language,
                             corrections: corrections, engine: "llm+diff", meta: nil,
                             call: requestId.map { AICall(requestId: $0, model: "m") })
    }

    static func fix(_ text: String, _ original: String, _ replacement: String,
                    type: String = "grammar") -> GrammarCorrection {
        let at = (text as NSString).range(of: original)
        return GrammarCorrection(errorType: type, original: original, replacement: replacement,
                                 startIndex: at.location, endIndex: NSMaxRange(at), explanation: "")
    }

    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    private func check(_ text: String, selection: Bool = false, answer corrections: [GrammarCorrection]) async {
        session.start(AssistantSource(text: text, isSelection: selection))
        await checker.waitForRequest()
        checker.answer(Self.response(text, corrections))
        await settle()
    }

    private var shown: [GrammarCorrection] {
        if case .corrections(let list) = session.phase { return list }
        return []
    }

    // MARK: - The check

    func testACheckShowsLoadingThenThePlacedFixes() async {
        let text = "She go to school."
        var changes = 0
        session.onChange = { changes += 1 }
        session.start(AssistantSource(text: text, isSelection: false))
        XCTAssertEqual(session.phase, .loading)
        XCTAssertTrue(session.canApplySingle)
        await checker.waitForRequest()
        XCTAssertEqual(checker.sent, [text])
        checker.answer(Self.response(text, [Self.fix(text, "go", "goes")]))
        await settle()

        XCTAssertEqual(shown.map(\.replacement), ["goes"])
        XCTAssertEqual(session.checkedText, text)
        XCTAssertEqual(session.call?.requestId, "req-1")
        XCTAssertEqual(session.output?.language, "en")
        XCTAssertEqual(session.runs, 1)
        XCTAssertEqual(changes, 2, "loading, then the fixes")
        XCTAssertEqual(events.map(\.0), [.checkRequested, .suggestionShown])
        XCTAssertEqual(events[0].1["trigger"], "keyboard")
        XCTAssertEqual(events[0].1["language"], "en")
        XCTAssertEqual(events[0].1["text_chars"], .int(text.count))
        XCTAssertEqual(events[1].1["count"], .int(1))
    }

    func testTibetanTextIsReportedAsBo() async {
        await check("ང་སློབ་གྲྭར་འགྲོ་གི་ཡིན།", answer: [])
        XCTAssertEqual(events.first?.1["language"], "bo")
    }

    func testNoFixesIsAllGoodAndSendsNoShownEvent() async {
        await check("All fine here.", answer: [])
        XCTAssertEqual(session.phase, .allGood)
        XCTAssertEqual(events.map(\.0), [.checkRequested])
    }

    func testUnsafeFixesAreDroppedLikeEveryAnswer() async {
        let text = "One two three."
        // A no-op fix and one with a hidden character: CorrectionLocator.place drops both.
        await check(text, answer: [Self.fix(text, "two", "two"), Self.fix(text, "three", "thr\u{200B}ee")])
        XCTAssertEqual(session.phase, .allGood)
    }

    func testAFailedCheckSaysWhyAndIsNotRetriedByItself() async {
        let text = "Some text here."
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        checker.fail(CheckFailed())
        await settle()
        XCTAssertEqual(session.phase, .failed("The check failed."))
        XCTAssertEqual(failures, 1)
        XCTAssertEqual(session.checkedText, text)
        // Opening the panel again on the same text does not check again; "Try again" (start) does.
        XCTAssertFalse(session.shouldCheck(text))
    }

    func testShouldCheckNewTextOnlyWhenNothingRuns() async {
        XCTAssertTrue(session.shouldCheck("New text"))
        XCTAssertFalse(session.shouldCheck("   "))
        XCTAssertFalse(session.shouldCheck(nil))
        session.start(AssistantSource(text: "New text", isSelection: false))
        XCTAssertFalse(session.shouldCheck("Other text"), "a check is running")
        await checker.waitForRequest()
        checker.answer(Self.response("New text", []))
        await settle()
        XCTAssertFalse(session.shouldCheck("New text"))
        XCTAssertTrue(session.shouldCheck("Other text"))
    }

    func testCancelStopsWaitingAndIgnoresTheAnswer() async {
        let text = "She go to school."
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        session.cancel()
        XCTAssertEqual(session.phase, .idle)
        checker.answer(Self.response(text, [Self.fix(text, "go", "goes")]))
        await settle()
        XCTAssertEqual(session.phase, .idle)
        XCTAssertNil(session.checkedText)
        XCTAssertTrue(session.shouldCheck(text), "a stopped check can run again")
    }

    func testACancelledCheckThatFailsShowsNothing() async {
        session.start(AssistantSource(text: "Some text.", isSelection: false))
        await checker.waitForRequest()
        session.cancel()
        checker.fail(CheckFailed())
        await settle()
        XCTAssertEqual(session.phase, .idle)
        XCTAssertEqual(failures, 0)
    }

    func testANewCheckReplacesTheOneRunning() async {
        session.start(AssistantSource(text: "First text.", isSelection: false))
        await checker.waitForRequest()
        session.start(AssistantSource(text: "Second text.", isSelection: false))
        await checker.waitForRequest()
        checker.answer(Self.response("First text.", [Self.fix("First text.", "First", "1st")]))
        await settle()
        XCTAssertEqual(session.phase, .loading, "the old answer is not shown")
        checker.answer(Self.response("Second text.", []))
        await settle()
        XCTAssertEqual(session.phase, .allGood)
        XCTAssertEqual(session.checkedText, "Second text.")
        XCTAssertEqual(session.runs, 2)
    }

    func testResetForgetsTheCheckedText() async {
        await check("Some text here.", answer: [])
        session.reset()
        XCTAssertEqual(session.phase, .idle)
        XCTAssertTrue(session.shouldCheck("Some text here."))
    }

    // MARK: - Acting on fixes

    func testAcceptOneThenAcceptAllWritesBothAndReportsThem() async {
        let text = "She go to school and he go home."
        let doc = FakeDocument(text)
        let first = Self.fix(text, "She go", "She goes")
        let second = Self.fix(text, "and he go", "and he goes")
        await check(text, answer: [first, second])

        session.accept(shown[0], in: doc) { doc.text }
        XCTAssertEqual(doc.text, "She goes to school and he go home.")
        XCTAssertEqual(shown.count, 1)
        XCTAssertEqual(session.checkedText, doc.text, "the cards left still apply: Review keeps them")

        var replaced: (AssistantSource, String)?
        session.acceptAll(replace: { source, fixed in
            replaced = (source, fixed)
            doc.text = fixed
            return true
        }, currentText: { doc.text })
        XCTAssertEqual(replaced?.0, AssistantSource(text: "She goes to school and he go home.", isSelection: false))
        XCTAssertEqual(doc.text, "She goes to school and he goes home.")
        XCTAssertEqual(session.phase, .allGood)
        XCTAssertEqual(session.report.map(\.status), [.accepted, .accepted])
        XCTAssertEqual(events.map(\.0), [.checkRequested, .suggestionShown, .suggestionAccepted, .suggestionAccepted])
        XCTAssertEqual(events.last?.1["type"], "grammar")
        XCTAssertEqual(events.last?.1["language"], "en")
    }

    func testAcceptWhenTheTextChangedSaysSo() async {
        let text = "She go to school."
        await check(text, answer: [Self.fix(text, "go", "goes")])
        let doc = FakeDocument("Something else entirely.")
        session.accept(shown[0], in: doc) { doc.text }
        XCTAssertEqual(session.phase, .failed(ReviewSession.textChanged))
        XCTAssertEqual(doc.text, "Something else entirely.")
    }

    func testAcceptAllRefusedByTheFieldSaysTheTextChanged() async {
        let text = "She go to school."
        await check(text, answer: [Self.fix(text, "go", "goes")])
        session.acceptAll(replace: { _, _ in false }, currentText: { nil })
        XCTAssertEqual(session.phase, .failed(ReviewSession.textChanged))
        XCTAssertEqual(session.report.map(\.status), [.pending])
    }

    func testDismissTheLastFixIsAllGoodAndReported() async {
        let text = "She go to school."
        await check(text, answer: [Self.fix(text, "go", "goes")])
        session.dismiss(shown[0])
        XCTAssertEqual(session.phase, .allGood)
        XCTAssertEqual(session.report.map(\.status), [.dismissed])
        XCTAssertEqual(events.last?.0, .suggestionRejected)
    }

    func testASelectionOnlyOffersAcceptAll() async {
        await check("She go to school.", selection: true, answer: [])
        XCTAssertFalse(session.canApplySingle)
    }

    func testNothingToActOnOutsideTheFixes() async {
        let doc = FakeDocument("Text")
        let fix = Self.fix("Text", "Text", "Test")
        session.accept(fix, in: doc) { doc.text }
        session.dismiss(fix)
        session.acceptAll(replace: { _, _ in XCTFail("nothing to replace"); return true }, currentText: { nil })
        XCTAssertEqual(session.phase, .idle)
        XCTAssertEqual(doc.text, "Text")
        XCTAssertTrue(events.isEmpty)
    }
}
