import XCTest
@testable import YiglyCore

/// The rules on this device, answered from a table (immediately) or held until the test lets them go.
@MainActor
final class FakeInstant {
    var fixes: [String: [GrammarCorrection]] = [:]
    var hold = false
    private(set) var read: [String] = []
    private var held: [CheckedContinuation<Void, Never>] = []

    func check(_ text: String) async -> GrammarCheckResponse? {
        read.append(text)
        if hold { await withCheckedContinuation { held.append($0) } }
        guard let list = fixes[text] else { return nil }
        return GrammarCheckResponse(original: text, corrected: text, isCorrect: list.isEmpty, language: "bo",
                                    corrections: list, engine: "rules", meta: nil)
    }

    func release() {
        hold = false
        held.forEach { $0.resume() }
        held = []
    }
}

/// Review with the Tibetan rules on this device (the instant check): the same states as Android's
/// `CheckSession` (InstantCheckSessionTest.kt).
@MainActor
final class InstantReviewTests: XCTestCase {
    private var checker: FakeChecker!
    private var rules: FakeInstant!
    private var failures = 0
    private var session: ReviewSession!

    // Two Tibetan mistakes the rules find: the genitive after ད and after ས.
    private let text = "དཔེ་མཛོད་གི་ནང་ལ་ལས་ཁུངས་གྱི་ཚོགས་འདུ།"
    private var first: GrammarCorrection { ReviewSessionTests.fix(text, "གི", "ཀྱི") }
    private var second: GrammarCorrection { ReviewSessionTests.fix(text, "གྱི", "ཀྱི") }
    private var afterFirst: String { text.replacingOccurrences(of: "མཛོད་གི", with: "མཛོད་ཀྱི") }
    private var afterBoth: String { afterFirst.replacingOccurrences(of: "ཁུངས་གྱི", with: "ཁུངས་ཀྱི") }

    override func setUp() async throws {
        checker = FakeChecker()
        rules = FakeInstant()
        failures = 0
        session = ReviewSession(
            check: { [checker] in try await checker!.check($0) },
            instant: { [rules] in await rules!.check($0) },
            message: { ($0 as? LocalizedError)?.errorDescription ?? "Something went wrong." },
            failed: { [weak self] _ in self?.failures += 1 })
        rules.fixes[text] = [first, second]
    }

    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    private var shown: [GrammarCorrection] {
        if case .corrections(let list) = session.phase { return list }
        return []
    }

    private func startWithRules() async {
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        await settle()
    }

    // MARK: - Shown first, replaced by the AI

    func testTheRulesFixesShowWhileTheAICheckRuns() async {
        await startWithRules()
        XCTAssertEqual(shown.map(\.replacement), ["ཀྱི", "ཀྱི"])
        XCTAssertTrue(shown.allSatisfy(session.isInstant))
        XCTAssertEqual(session.banner, .checking)
        XCTAssertTrue(session.isChecking)
        XCTAssertFalse(session.hasAIAnswer)
        XCTAssertFalse(session.shouldCheck(text), "the AI check is still on its way")
        XCTAssertEqual(rules.read, [text])
    }

    func testTheAIAnswerReplacesTheRulesFixes() async {
        await startWithRules()
        let ai = ReviewSessionTests.fix(text, "ནང་ལ", "ནང་དུ")
        checker.answer(ReviewSessionTests.response(text, [ai], language: "bo"))
        await settle()
        XCTAssertEqual(shown, [ai])
        XCTAssertFalse(session.isInstant(ai))
        XCTAssertNil(session.banner)
        XCTAssertTrue(session.hasAIAnswer)
        XCTAssertEqual(session.checkedText, text)
    }

    func testAnAllGoodAnswerClearsTheRulesFixes() async {
        await startWithRules()
        checker.answer(ReviewSessionTests.response(text, []))
        await settle()
        XCTAssertEqual(session.phase, .allGood)
        XCTAssertNil(session.banner)
    }

    func testRulesThatAnswerAfterTheAIAreIgnored() async {
        rules.hold = true
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        checker.answer(ReviewSessionTests.response(text, []))
        await settle()
        rules.release()
        await settle()
        XCTAssertEqual(session.phase, .allGood)
    }

    func testNoRulesAnswerLeavesLoading() async {
        rules.fixes = [:]
        await startWithRules()
        XCTAssertEqual(session.phase, .loading)
        XCTAssertNil(session.banner)
    }

    // MARK: - The AI check fails

    func testTheRulesFixesStayWhenTheAICheckFails() async {
        await startWithRules()
        checker.fail(CheckFailed())
        await settle()
        XCTAssertEqual(shown.count, 2)
        XCTAssertEqual(session.banner, .failed("The check failed."))
        XCTAssertEqual(failures, 1)
        XCTAssertTrue(session.report.isEmpty, "the rules' fixes are not the AI's answer")
        XCTAssertFalse(session.hasAIAnswer)
    }

    func testRulesThatAnswerAfterAFailureShowUnderTheError() async {
        rules.hold = true
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        checker.fail(CheckFailed())
        await settle()
        XCTAssertEqual(session.phase, .failed("The check failed."))
        rules.release()
        await settle()
        XCTAssertEqual(shown.count, 2)
        XCTAssertEqual(session.banner, .failed("The check failed."))
    }

    func testTryAgainKeepsTheRulesFixesWhileTheAIReads() async {
        await startWithRules()
        checker.fail(CheckFailed())
        await settle()
        session.start(AssistantSource(text: text, isSelection: false))
        XCTAssertEqual(session.banner, .checking)
        XCTAssertEqual(shown.count, 2)
        await checker.waitForRequest()
        XCTAssertEqual(checker.sent, [text, text])
    }

    func testDismissingTheLastRulesFixAfterAFailureShowsTheErrorAndSendsNothing() async {
        rules.fixes[text] = [first]
        await startWithRules()
        checker.fail(CheckFailed())
        await settle()
        session.dismiss(first)
        await settle()
        XCTAssertEqual(session.phase, .failed("The check failed."))
        XCTAssertNil(session.banner)
        XCTAssertEqual(checker.sent.count, 1)
    }

    func testAcceptingTheLastRulesFixAfterAFailureChecksTheNewTextOnce() async {
        rules.fixes[text] = [first]
        await startWithRules()
        checker.fail(CheckFailed())
        await settle()
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        await checker.waitForRequest()
        XCTAssertEqual(doc.text, afterFirst)
        XCTAssertEqual(checker.sent, [text, afterFirst])
        XCTAssertEqual(session.phase, .loading)
    }

    // MARK: - Accepting while the AI check runs (no double charge)

    func testAcceptingARulesFixDoesNotCancelTheRunningCheckAndOneCheckFollows() async {
        await startWithRules()
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        await settle()
        XCTAssertEqual(doc.text, afterFirst)
        XCTAssertEqual(checker.pending.count, 1, "the running check is left to finish")
        XCTAssertEqual(checker.sent, [text])
        XCTAssertEqual(session.banner, .checking)
        XCTAssertEqual(shown.count, 1)
        XCTAssertNotEqual(session.checkedText, afterFirst, "the AI has not read the new text")

        // The old check answers: its fixes are for the old text, so they are not shown.
        checker.answer(ReviewSessionTests.response(text, [ReviewSessionTests.fix(text, "ནང་ལ", "ནང་དུ")]))
        await checker.waitForRequest()
        XCTAssertEqual(checker.sent, [text, afterFirst])
        XCTAssertFalse(session.hasAIAnswer)
        checker.answer(ReviewSessionTests.response(afterFirst, []))
        await settle()
        XCTAssertEqual(session.phase, .allGood)
        XCTAssertEqual(session.checkedText, afterFirst)
    }

    func testAcceptingSeveralRulesFixesDuringACheckStillGivesOneFollowUp() async {
        await startWithRules()
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        session.accept(second, in: doc) { doc.text }
        await settle()
        XCTAssertEqual(doc.text, afterBoth)
        XCTAssertEqual(session.phase, .loading, "nothing left to show: waiting for the AI")
        checker.answer(ReviewSessionTests.response(text, []))
        await checker.waitForRequest()
        checker.answer(ReviewSessionTests.response(afterBoth, []))
        await settle()
        XCTAssertEqual(checker.sent, [text, afterBoth])
        XCTAssertEqual(session.phase, .allGood)
    }

    func testAFailedOldCheckAfterAnAcceptStillGivesTheFollowUp() async {
        await startWithRules()
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        checker.fail(CheckFailed())
        await checker.waitForRequest()
        XCTAssertEqual(checker.sent, [text, afterFirst])
        XCTAssertEqual(failures, 0, "the old check's error is not shown")
    }

    func testAcceptAllRulesFixesDuringACheckWritesThemAndFollowsUpOnce() async {
        await startWithRules()
        let doc = FakeDocument(text)
        session.acceptAll(replace: { source, fixed in
            XCTAssertEqual(source.text, self.text)
            doc.text = fixed
            return true
        }, currentText: { doc.text })
        await settle()
        XCTAssertEqual(doc.text, afterBoth)
        XCTAssertEqual(checker.sent, [text])
        checker.answer(ReviewSessionTests.response(text, []))
        await checker.waitForRequest()
        XCTAssertEqual(checker.sent, [text, afterBoth])
    }

    func testTheRulesReadTheTextAgainAfterAnAccept() async {
        await startWithRules()
        rules.fixes[afterFirst] = [ReviewSessionTests.fix(afterFirst, "གྱི", "ཀྱི")]
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        await settle()
        XCTAssertEqual(rules.read, [text, afterFirst])
        XCTAssertEqual(shown.count, 1)
        // Placed on the new text: accepting it writes the right spot.
        session.accept(shown[0], in: doc) { doc.text }
        await settle()
        XCTAssertEqual(doc.text, afterBoth)
    }

    // MARK: - Dismissing, cancelling, reporting

    func testADismissedRulesFixDoesNotComeBack() async {
        await startWithRules()
        rules.fixes[afterFirst] = [ReviewSessionTests.fix(afterFirst, "གྱི", "ཀྱི")]
        session.dismiss(second)
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        await settle()
        XCTAssertTrue(shown.isEmpty)
        XCTAssertEqual(session.phase, .loading)
    }

    func testTheAIAnswerDoesNotBringBackADismissedFix() async {
        await startWithRules()
        session.dismiss(first)
        checker.answer(ReviewSessionTests.response(text, [first, ReviewSessionTests.fix(text, "ནང་ལ", "ནང་དུ")]))
        await settle()
        XCTAssertEqual(shown.map(\.replacement), ["ནང་དུ"])
    }

    func testAFollowUpOverTheLengthLimitSaysSoInsteadOfSending() async {
        // A limit just under the text: the first check comes from the panel (which checks it), the
        // follow-up from the session.
        session = ReviewSession(
            check: { [checker] in try await checker!.check($0) },
            instant: { [rules] in await rules!.check($0) },
            maxLength: text.count - 1,
            message: { _ in "x" })
        rules.fixes[text] = [first]
        await startWithRules()
        checker.fail(CheckFailed())
        await settle()
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        await settle()
        XCTAssertEqual(session.phase, .failed(ReviewSession.tooLong(text.count - 1)))
        XCTAssertEqual(checker.sent, [text])
    }

    func testDismissingTheLastRulesFixWhileTheAIRunsWaitsForIt() async {
        rules.fixes[text] = [first]
        await startWithRules()
        session.dismiss(first)
        XCTAssertEqual(session.phase, .loading)
        XCTAssertEqual(checker.sent.count, 1)
    }

    func testCancelDropsTheRulesFixesWithTheCheck() async {
        await startWithRules()
        session.cancel()
        XCTAssertEqual(session.phase, .idle)
        XCTAssertNil(session.banner)
        XCTAssertFalse(session.isChecking)
    }

    func testRulesFixesAreReportedApartFromTheAICheck() async {
        var events: [(AnalyticsEvent, [String: PropValue])] = []
        session = ReviewSession(
            check: { [checker] in try await checker!.check($0) },
            instant: { [rules] in await rules!.check($0) },
            events: { events.append(($0, $1)) },
            message: { _ in "x" })
        await startWithRules()
        let doc = FakeDocument(text)
        session.accept(first, in: doc) { doc.text }
        XCTAssertEqual(events.map(\.0), [.checkRequested, .suggestionAccepted])
        XCTAssertEqual(events.last?.1["language"], "bo")
        XCTAssertTrue(session.report.isEmpty)
    }
}
