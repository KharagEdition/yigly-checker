import XCTest
@testable import YiglyCore

/// Spelling alerts in Review and in "Check while typing": shown with the rules' fixes, a choice of
/// words on the card, never applied by "Accept all", replaced by the AI's answer.
@MainActor
final class SpellingReviewTests: XCTestCase {
    private var checker: FakeChecker!
    private var session: ReviewSession!
    private var serverFixes: [GrammarCorrection] = []
    private let speller = FakeSpeller(["recieve": ["receive", "relieve"], "teh": ["the", "tea"]])

    private let text = "I recieve teh gift and she go home"
    private var serverFix: GrammarCorrection { ReviewSessionTests.fix(text, "go", "goes") }

    override func setUp() async throws {
        checker = FakeChecker()
        serverFixes = []
        session = ReviewSession(
            check: { [checker] in try await checker!.check($0) },
            instant: { [weak self, speller] text in
                guard let self else { return nil }
                // As the keyboard does (AssistantModel): the server's English answer, when there is
                // one for this text, and the device's spelling alerts.
                let english = self.serverFixes.isEmpty || text != self.text ? nil
                    : QuickCheckAnswer(original: text, corrections: self.serverFixes, possibleIssues: [])
                let spelling = SpellingAlerts.find(in: text, checker: speller, includeUnfinished: true)
                return InstantAnswer.merge(text, tibetan: nil, english: english, spelling: spelling)
            },
            message: { _ in "The check failed." })
    }

    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    private var shown: [GrammarCorrection] {
        if case .corrections(let list) = session.phase { return list }
        return []
    }

    private func start() async {
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        await settle()
    }

    func testAlertsShowWhileTheAICheckRuns() async {
        await start()
        XCTAssertEqual(shown.map(\.original), ["recieve", "teh"])
        XCTAssertTrue(shown.allSatisfy(session.isInstant))
        XCTAssertTrue(shown.allSatisfy(SpellingAlerts.isAlert))
        XCTAssertEqual(session.banner, .checking)
    }

    func testTheAIAnswerReplacesTheAlerts() async {
        await start()
        let ai = ReviewSessionTests.fix(text, "recieve", "receive", type: "spelling")
        checker.answer(ReviewSessionTests.response(text, [ai]))
        await settle()
        XCTAssertEqual(shown, [ai])
        XCTAssertFalse(shown.contains(where: SpellingAlerts.isAlert))
    }

    func testAlertsStayWhenTheAICheckFails() async {
        await start()
        checker.fail(CheckFailed())
        await settle()
        XCTAssertEqual(shown.map(\.original), ["recieve", "teh"], "offline: the phone's alerts are what is left")
        XCTAssertTrue(session.report.isEmpty, "alerts are never in the AI check's report")
    }

    func testAcceptWritesTheFirstGuess() async {
        await start()
        let doc = FakeDocument(text)
        session.accept(shown[0], in: doc) { doc.text }
        XCTAssertEqual(doc.text, "I receive teh gift and she go home")
    }

    func testChoosingAnotherOptionWritesThatWordAndMovesTheRest() async {
        await start()
        let doc = FakeDocument(text)
        session.accept(shown[0], as: "relieve", in: doc) { doc.text }
        XCTAssertEqual(doc.text, "I relieve teh gift and she go home")
        await settle()
        // The alert after it still lands on its word.
        let teh = shown.first { $0.original == "teh" }!
        session.accept(teh, as: "tea", in: doc) { doc.text }
        XCTAssertEqual(doc.text, "I relieve tea gift and she go home")
    }

    func testAnOptionTheAlertDoesNotHaveIsIgnored() async {
        await start()
        let doc = FakeDocument(text)
        session.accept(shown[0], as: "rm -rf", in: doc) { doc.text }
        XCTAssertEqual(doc.text, "I receive teh gift and she go home", "only the alert's own words can be written")
    }

    func testAnOptionOnAFixThatIsNotAnAlertIsIgnored() async {
        serverFixes = [serverFix]
        await start()
        let doc = FakeDocument(text)
        let go = shown.first { $0.original == "go" }!
        session.accept(go, as: "went", in: doc) { doc.text }
        XCTAssertEqual(doc.text, "I recieve teh gift and she goes home")
    }

    func testAcceptAllLeavesTheAlertsAlone() async {
        serverFixes = [serverFix]
        await start()
        XCTAssertEqual(shown.map(\.original), ["recieve", "teh", "go"])
        XCTAssertTrue(session.hasSureFixes)
        let doc = FakeDocument(text)
        session.acceptAll(replace: { _, fixed in
            doc.text = fixed
            return true
        }, currentText: { doc.text })
        XCTAssertEqual(doc.text, "I recieve teh gift and she goes home", "no guess is written in bulk")
        await settle()
        XCTAssertEqual(shown.map(\.original), ["recieve", "teh"], "the alerts are read again on the new text")
        let teh = shown[1]
        session.accept(teh, in: doc) { doc.text }
        XCTAssertEqual(doc.text, "I recieve the gift and she goes home")
    }

    func testAcceptAllWithOnlyAlertsDoesNothing() async {
        await start()
        XCTAssertFalse(session.hasSureFixes)
        var wrote = false
        session.acceptAll(replace: { _, _ in
            wrote = true
            return true
        }, currentText: { nil })
        XCTAssertFalse(wrote)
        XCTAssertEqual(shown.map(\.original), ["recieve", "teh"])
    }

    func testADismissedAlertDoesNotComeBack() async {
        await start()
        session.dismiss(shown[0])
        XCTAssertEqual(shown.map(\.original), ["teh"])
        let doc = FakeDocument(text)
        session.accept(shown[0], in: doc) { doc.text }  // the rules read the text again
        await settle()
        XCTAssertFalse(shown.contains { $0.original == "recieve" })
    }

    // MARK: - Check while typing (the ✨ count)

    private func typing(english: EnglishQuickCheck? = nil,
                        filter: @escaping (GrammarCheckResponse) -> GrammarCheckResponse = { $0 }) -> TypingRules {
        let rules = TypingRules(
            instant: { _ in nil }, english: english,
            spelling: { [speller] in SpellingAlerts.find(in: $0, checker: speller, includeUnfinished: false) },
            filter: filter, pause: { _ in await Task.yield() })
        rules.enabled = true
        return rules
    }

    func testTheCountShowsAlertsAfterAPauseAndNeverTheWordBeingTyped() async {
        let rules = typing()
        rules.textChanged("I recieve teh")
        XCTAssertEqual(rules.count, 0, "not before the pause")
        await settle()
        XCTAssertEqual(rules.count, 1, "`teh` is still being typed")
        rules.textChanged("I recieve teh ")
        XCTAssertEqual(rules.count, 1, "the old number stands until the pause")
        await settle()
        XCTAssertEqual(rules.count, 2)
        XCTAssertEqual(speller.asked.filter { $0 == "recieve" }.count, 2, "once per pause, not per key")
    }

    func testOffReadsNothing() async {
        let rules = typing()
        rules.enabled = false
        rules.textChanged("I recieve teh gift")
        await settle()
        XCTAssertEqual(rules.count, 0)
        XCTAssertEqual(speller.asked, [])
    }

    func testAPrivateFieldClearsTheCount() async {
        let rules = typing()
        rules.textChanged("I recieve it")
        await settle()
        XCTAssertEqual(rules.count, 1)
        rules.textChanged(nil)
        XCTAssertEqual(rules.count, 0)
    }

    func testTheDictionaryFilterAppliesToTheCount() async {
        let rules = typing(filter: { PersonalDictionary.filter($0, words: ["recieve"]) })
        rules.textChanged("I recieve teh gift")
        await settle()
        XCTAssertEqual(rules.count, 1)
    }

    func testAnAlertAndTheServersFixForTheSameWordCountOnce() async {
        let text = "I recieve teh gift."
        let english = EnglishQuickCheck(
            send: { sent, _ in
                QuickCheckResponse(original: sent, corrections: [QuickCheckThrottleTests.fix(sent, "teh", "the")])
            },
            now: { 0 }, sleep: { _ in try await Task.sleep(nanoseconds: 60_000_000_000) })
        let rules = typing(english: english)
        rules.textChanged(text)
        await settle()
        XCTAssertEqual(rules.count, 2, "before the server answers: two alerts")
        _ = await english.check(text)
        await settle()
        XCTAssertEqual(rules.count, 2, "the server's fix replaces the alert on `teh`: still two")
    }

    func testAlertsCountWhileTheServerIsBusy() async {
        struct Busy: Error {}
        let english = EnglishQuickCheck(send: { _, _ in throw Busy() }, now: { 0 },
                                        sleep: { _ in try await Task.sleep(nanoseconds: 60_000_000_000) })
        let rules = typing(english: english)
        let text = "I recieve teh gift."
        rules.textChanged(text)
        await settle()
        _ = await english.check(text)
        await settle()
        XCTAssertEqual(rules.count, 2, "503 RULES_BUSY or offline: the phone's alerts stay")
    }
}
