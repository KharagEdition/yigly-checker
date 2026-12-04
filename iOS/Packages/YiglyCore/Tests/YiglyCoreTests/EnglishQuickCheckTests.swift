import XCTest
@testable import YiglyCore

/// The fake server for the English quick check: records what was sent, answers "go" → "goes".
final class FakeQuickServer: @unchecked Sendable {
    private let lock = NSLock()
    private var _sent: [(text: String, words: [String])] = []
    var failWith: Error?

    var sent: [(text: String, words: [String])] {
        lock.lock()
        defer { lock.unlock() }
        return _sent
    }

    private func record(_ text: String, _ words: [String]) -> Error? {
        lock.lock()
        defer { lock.unlock() }
        _sent.append((text, words))
        return failWith
    }

    func send(_ text: String, _ words: [String]) async throws -> QuickCheckResponse {
        if let fail = record(text, words) { throw fail }
        let fixes = text.contains(" go ") ? [QuickCheckThrottleTests.fix(text, "go", "goes")] : []
        return QuickCheckResponse(original: text, corrections: fixes)
    }
}

/// `EnglishQuickCheck` (the driver: timer and calls) and how the keyboard reads it, on a fake clock.
@MainActor
final class EnglishQuickCheckTests: XCTestCase {
    private var server: FakeQuickServer!
    private var clock: UInt64 = 1_000_000_000_000
    private var english: EnglishQuickCheck!

    override func setUp() async throws {
        server = FakeQuickServer()
        clock = 1_000_000_000_000
        english = makeChecker()
    }

    override func tearDown() async throws {
        english.reset()
    }

    private func makeChecker(words: @escaping (String) -> [String] = { _ in [] }) -> EnglishQuickCheck {
        EnglishQuickCheck(send: { [server] in try await server!.send($0, $1) }, words: words,
                          now: { [unowned self] in self.clock },
                          // The real timer never wakes in tests: the test moves the clock and calls tick().
                          sleep: { _ in try await Task.sleep(nanoseconds: 3_600_000_000_000) })
    }

    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    private func advance(seconds: Double) async {
        clock += UInt64(seconds * 1_000_000_000)
        english.tick()
        await settle()
    }

    func testTypingCallsOnlyAtThePause() async {
        var typed = ""
        for ch in "She go to school every day." {
            typed.append(ch)
            english.textChanged(typed)
            await advance(seconds: 0.15)
        }
        XCTAssertEqual(server.sent.count, 0, "no call per keystroke")
        await advance(seconds: 1.0)
        XCTAssertEqual(server.sent.count, 0, "1.15 s is not a pause")
        await advance(seconds: 1.0)
        XCTAssertEqual(server.sent.map(\.text), ["She go to school every day."])
        XCTAssertEqual(english.answer(for: "She go to school every day.")?.corrections.map(\.replacement), ["goes"])
    }

    func testOnAnswerTellsTheKeyboard() async {
        var answers = 0
        english.onAnswer = { answers += 1 }
        english.textChanged("She go home after school today.")
        await advance(seconds: 2)
        XCTAssertEqual(answers, 1)
    }

    func testThePanelChecksAtOnceAndTheCacheAnswersAfter() async {
        let first = await english.check("She go home. I am here.")
        XCTAssertEqual(server.sent.count, 1)
        XCTAssertEqual(first?.corrections.map(\.original), ["go"])
        let again = await english.check("She go home. I am here.")
        XCTAssertEqual(server.sent.count, 1, "cache hit: no call")
        XCTAssertEqual(again, first)
        _ = await english.check("She go home. I am here. We go now.")
        XCTAssertEqual(server.sent.last?.text, "We go now.", "only the new sentence")
    }

    func testTheDictionaryWordsInTheSentGoWithIt() async {
        english = makeChecker(words: { text in text.contains("Samye") ? ["Samye"] : [] })
        _ = await english.check("We go to Samye.")
        XCTAssertEqual(server.sent.first?.words, ["Samye"])
    }

    func testAnErrorBacksOffAndNothingIsResent() async {
        server.failWith = APIError.server(code: "RATE_LIMITED", message: "Slow down", status: 429)
        _ = await english.check("She go home.")
        XCTAssertEqual(server.sent.count, 1)
        server.failWith = nil
        english.textChanged("She go home now after school.")
        await advance(seconds: 2)
        XCTAssertEqual(server.sent.count, 1, "backing off")
        await advance(seconds: 60)
        XCTAssertEqual(server.sent.count, 2, "after the back-off, the text as it is now; nothing queued")
        XCTAssertEqual(server.sent.last?.text, "She go home now after school.")
    }

    func testTypingSendsNothingBelowSixWordsButReviewDoes() async {
        english.textChanged("She go home.")
        await advance(seconds: 2)
        await advance(seconds: 30)
        XCTAssertEqual(server.sent.count, 0, "3 words: no server call while typing")
        let answer = await english.check("She go home.")
        XCTAssertEqual(server.sent.map(\.text), ["She go home."], "Review sends what it has")
        XCTAssertEqual(answer?.corrections.map(\.replacement), ["goes"])
    }

    func testReviewSendsTheSentenceStillBeingTyped() async {
        // Regression guard: Review used to go through the typing rule first, which now holds back the
        // unfinished sentence, so it would have answered without it.
        let text = "When she go to the shop every day she buy"
        _ = await english.check(text)
        XCTAssertEqual(server.sent.map(\.text), [text])
    }

    func testServerBusyBacksOffForRetryAfterAndCachesNothing() async {
        server.failWith = RulesBusyError(retryAfterSeconds: 30,
                                         error: .server(code: "RULES_BUSY", message: "busy", status: 503))
        let busy = await english.check("She go home after school today.")
        XCTAssertNil(busy, "a busy server is not \"no mistakes\"")
        XCTAssertNil(english.answer(for: "She go home after school today."))
        server.failWith = nil
        english.textChanged("She go home after school today, I think.")
        await advance(seconds: 2)
        await advance(seconds: 10)
        XCTAssertEqual(server.sent.count, 1, "no call before Retry-After (30 s), though our own back-off is 5 s")
        await advance(seconds: 20)
        XCTAssertEqual(server.sent.count, 2)
        XCTAssertEqual(server.sent.last?.text, "She go home after school today, I think.")
    }

    func testResetStopsTheTimer() async {
        english.textChanged("She go home.")
        english.reset()
        await advance(seconds: 5)
        XCTAssertEqual(server.sent.count, 0)
    }

    // MARK: - The keyboard's count and Review's instant answer

    func testCheckWhileTypingCountsEnglishFixes() async {
        let typing = TypingRules(instant: { _ in nil }, english: english, pause: { _ in await Task.yield() })
        typing.enabled = true
        typing.textChanged("She go home after school today.")
        await settle()
        XCTAssertEqual(typing.count, 0, "before the pause")
        await advance(seconds: 2)
        XCTAssertEqual(typing.count, 1)
        typing.textChanged("She go home after school today. And")
        await settle()
        XCTAssertEqual(typing.count, 1, "the cached sentence keeps counting while the next is typed")
        typing.enabled = false
        XCTAssertEqual(typing.count, 0)
    }

    func testCheckWhileTypingHonoursTheDictionary() async {
        let typing = TypingRules(instant: { _ in nil }, english: english,
                                 filter: { PersonalDictionary.filter($0, words: ["go"]) }, pause: { _ in })
        typing.enabled = true
        typing.textChanged("She go home after school today.")
        await advance(seconds: 2)
        XCTAssertEqual(server.sent.count, 1)
        XCTAssertEqual(typing.count, 0, "a fix on a dictionary word is not counted")
    }

    func testAPrivateFieldSendsNothing() async {
        let typing = TypingRules(instant: { _ in nil }, english: english, pause: { _ in })
        typing.enabled = true
        typing.textChanged(nil)
        await advance(seconds: 5)
        XCTAssertTrue(server.sent.isEmpty)
    }

    func testInstantAnswerMergesTibetanAndEnglish() async {
        let text = "ཁོང་གི་ཡིན། She go home."
        let bo = GrammarCheckResponse(original: text, corrected: text, isCorrect: false, language: "bo",
                                      corrections: [QuickCheckThrottleTests.fix(text, "གི", "ཀྱི")], engine: "rules", meta: nil)
        let en = QuickCheckAnswer(original: text, corrections: [QuickCheckThrottleTests.fix(text, "go", "goes")], possibleIssues: [])
        let merged = InstantAnswer.merge(text, tibetan: bo, english: en)
        XCTAssertEqual(merged?.corrections.map(\.replacement), ["ཀྱི", "goes"])
        XCTAssertEqual(InstantAnswer.merge(text, tibetan: nil, english: en)?.language, "en")
        XCTAssertNil(InstantAnswer.merge(text, tibetan: nil, english: nil))
        let stale = QuickCheckAnswer(original: "other", corrections: [], possibleIssues: [])
        XCTAssertNil(InstantAnswer.merge(text, tibetan: nil, english: stale), "an answer for other text is not used")
    }
}
