import XCTest
@testable import YiglyCore

/// The English quick check's call rules (`QuickCheckThrottle`) on a fake clock: never per keystroke,
/// a call at a 2-second pause or after 8 finished words, only changed sentences, cached sentences
/// never sent again, back-off, nothing queued.
final class QuickCheckThrottleTests: XCTestCase {
    private static let ms: UInt64 = 1_000_000
    private static let second: UInt64 = 1_000 * ms

    /// A fake clock and the driver's job: fire when the deadline has passed. Records every batch sent.
    private struct Sim {
        var throttle = QuickCheckThrottle()
        var now: UInt64 = 1_000 * QuickCheckThrottleTests.second
        var sent: [QuickCheckBatch] = []
        var cancels = 0

        mutating func apply(_ step: QuickCheckThrottle.Step) {
            switch step {
            case .none: break
            case .cancel: cancels += 1
            case .send(let batch, let cancelling):
                if cancelling { cancels += 1 }
                sent.append(batch)
            }
        }

        /// The clock moves on; the timer fires if its deadline has passed.
        mutating func advance(_ nanos: UInt64) {
            now += nanos
            if let deadline = throttle.deadline, now >= deadline { apply(throttle.fire(now: now)) }
        }

        mutating func set(_ text: String?) { apply(throttle.textChanged(text, now: now)) }

        /// Types `text` one character at a time, `gap` apart (the timer runs between keys).
        mutating func type(_ text: String, from start: String = "", gap: UInt64 = 120 * QuickCheckThrottleTests.ms) {
            var typed = start
            for ch in text {
                typed.append(ch)
                set(typed)
                advance(gap)
            }
        }

        /// The call on its way answers with `corrections` (offsets in the batch's text).
        mutating func answer(_ corrections: [GrammarCorrection] = [], issues: [QuickCheckAnswer.PossibleIssue]? = nil) {
            guard let batch = throttle.inFlight else { return XCTFail("no call on its way") }
            throttle.completed(batch, with: QuickCheckResponse(original: batch.text, corrections: corrections, possibleIssues: issues), now: now)
        }
    }

    static func fix(_ text: String, _ original: String, _ replacement: String) -> GrammarCorrection {
        let at = (text as NSString).range(of: original)
        return GrammarCorrection(errorType: "grammar", original: original, replacement: replacement,
                                 startIndex: at.location, endIndex: NSMaxRange(at), explanation: "")
    }

    // MARK: - When it calls

    func testNoCallPerKeystroke() {
        var sim = Sim()
        sim.type("She go to school")  // 4 words, typed at 120 ms a key: no pause, under 8 words
        XCTAssertEqual(sim.sent.count, 0, "typing never calls")
    }

    func testCallsAfterATwoSecondPause() {
        var sim = Sim()
        sim.type("She go to school.", gap: 100 * Self.ms)
        XCTAssertEqual(sim.sent.count, 0)
        sim.advance(1_700 * Self.ms)  // 1.8 s since the last key
        XCTAssertEqual(sim.sent.count, 0, "not before 2 s")
        sim.advance(200 * Self.ms)
        XCTAssertEqual(sim.sent.map(\.text), ["She go to school."])
    }

    func testCallsAfterEightNewWordsWithoutAPause() {
        var sim = Sim()
        sim.type("one two three four five six seven ", gap: 80 * Self.ms)
        XCTAssertEqual(sim.sent.count, 0, "7 words")
        sim.type("eight", from: "one two three four five six seven ", gap: 80 * Self.ms)
        XCTAssertEqual(sim.sent.count, 0, "the 8th word is not finished yet")
        sim.set("one two three four five six seven eight ")
        XCTAssertEqual(sim.sent.count, 1, "the 8th finished word calls at once, with no pause")
        sim.answer()
        // The next 8 words count from this call.
        let base = "one two three four five six seven eight "
        sim.type("nine ten eleven twelve thirteen fourteen fifteen ", from: base, gap: 80 * Self.ms)
        XCTAssertEqual(sim.sent.count, 1)
    }

    func testHundredsOfKeystrokesMakeFewCalls() {
        var sim = Sim()
        let paragraph = String(repeating: "The quick brown fox jumps over the lazy dog. ", count: 6)  // 54 words, 270 keys
        sim.type(paragraph, gap: 100 * Self.ms)
        XCTAssertLessThanOrEqual(sim.sent.count, paragraph.split(separator: " ").count / 8 + 1)
        XCTAssertLessThan(sim.sent.count, 10, "a few calls for \(paragraph.count) keystrokes")
    }

    // MARK: - What it sends

    func testUnchangedTextMakesNoCall() {
        var sim = Sim()
        sim.set("I has a cat.")
        sim.advance(2 * Self.second)
        sim.answer()
        XCTAssertEqual(sim.sent.count, 1)
        sim.set("I has a cat.")
        sim.advance(5 * Self.second)
        XCTAssertEqual(sim.throttle.fire(now: sim.now), .none, "nothing new: no call")
        XCTAssertEqual(sim.sent.count, 1)
    }

    func testOnlyChangedSentencesAreSent() {
        var sim = Sim()
        sim.set("I has a cat. She go home.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.last?.text, "I has a cat.\nShe go home.")
        sim.answer()
        sim.set("I has a cat. She go home today.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.last?.text, "She go home today.", "the first sentence is cached")
        sim.answer()
        sim.set("I has a cat. She go home today. Then we eat.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.last?.text, "Then we eat.")
        XCTAssertEqual(sim.sent.count, 3)
    }

    func testACachedSentenceIsNeverSentAgain() {
        var sim = Sim()
        sim.set("She go home.")
        sim.advance(2 * Self.second)
        sim.answer()
        sim.set("She go home now.")
        sim.advance(2 * Self.second)
        sim.answer()
        sim.set("She go home.")  // undo: back to a sentence already read
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.count, 2, "cache hit: no call")
        // Moved, or typed again elsewhere: the same sentence, the same key.
        sim.set("Hello there. She go home.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.last?.text, "Hello there.")
    }

    func testTibetanIsNeverSent() {
        var sim = Sim()
        sim.set("བཀྲ་ཤིས་བདེ་ལེགས། She go home.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.map(\.text), ["She go home."])
        var tibetan = Sim()
        tibetan.set("ང་སློབ་གྲྭ་ལ་འགྲོ་གི་ཡོད།")
        tibetan.advance(3 * Self.second)
        XCTAssertTrue(tibetan.sent.isEmpty, "Tibetan stays with the rules on this device")
    }

    func testABatchKeepsToTheCharacterLimit() {
        var config = QuickCheckThrottle.Config()
        config.maxBatchChars = 30
        var sim = Sim(throttle: QuickCheckThrottle(config: config))
        sim.set("First short one. Second short one. " + String(repeating: "x", count: 40) + " long.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.last?.text, "First short one.", "the next sentence would pass 30")
        sim.answer()
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.last?.text, "Second short one.", "the rest goes after the next pause")
        sim.answer()
        sim.advance(5 * Self.second)
        XCTAssertEqual(sim.sent.count, 2, "a sentence longer than a whole call is never sent")
    }

    // MARK: - Answers

    func testAnswersArePlacedOnTheWholeText() throws {
        var sim = Sim()
        sim.set("I has a cat. She go home.")
        sim.advance(2 * Self.second)
        let batch = sim.throttle.inFlight!.text
        let issue = QuickCheckAnswer.PossibleIssue(ruleId: "harper:spelling", errorType: "spelling", original: "cat",
                                                   options: ["cot", "cut"], startIndex: 8, endIndex: 11, explanation: "")
        sim.answer([Self.fix(batch, "has", "have"), Self.fix(batch, "go", "goes")], issues: [issue])
        let text = "Hello. I has a cat. She go home."
        sim.set(text)
        let answer = try XCTUnwrap(sim.throttle.answer(for: text))
        XCTAssertEqual(answer.corrections.map { (text as NSString).substring(with: NSRange(location: $0.startIndex, length: $0.endIndex - $0.startIndex)) },
                       ["has", "go"])
        XCTAssertEqual(answer.possibleIssues.map(\.options), [["cot", "cut"]])
        XCTAssertEqual((text as NSString).substring(with: NSRange(location: answer.possibleIssues[0].startIndex, length: 3)), "cat")
    }

    func testAFixAcrossTwoSentencesIsDropped() {
        var sim = Sim()
        sim.set("One two. Three four.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.throttle.inFlight?.text, "One two.\nThree four.")
        sim.answer([GrammarCorrection(errorType: "grammar", original: "two.\nThree", replacement: "two three",
                                      startIndex: 4, endIndex: 14, explanation: "")])
        XCTAssertEqual(sim.throttle.answer(for: "One two. Three four.")?.corrections, [])
    }

    // MARK: - Cancelling, errors

    func testACallIsDroppedWhenItsSentenceChanges() {
        var sim = Sim()
        sim.set("She go home.")
        sim.advance(2 * Self.second)
        let old = sim.throttle.inFlight!
        sim.set("She go home now.")
        XCTAssertEqual(sim.cancels, 1)
        XCTAssertFalse(sim.throttle.completed(old, with: QuickCheckResponse(original: old.text, corrections: []), now: sim.now),
                       "its late answer is ignored")
        XCTAssertNil(sim.throttle.answer(for: "She go home."))
    }

    func testACallIsKeptWhenOnlyANewSentenceIsTyped() {
        var sim = Sim()
        sim.set("She go home.")
        sim.advance(2 * Self.second)
        sim.set("She go home. And")
        XCTAssertEqual(sim.cancels, 0, "its sentence is still there")
        sim.answer()
        XCTAssertNotNil(sim.throttle.answer(for: "She go home. And"))
    }

    func testBacksOffAfterAnErrorAndQueuesNothing() {
        var sim = Sim()
        sim.set("She go home.")
        sim.advance(2 * Self.second)
        sim.throttle.failed(sim.throttle.inFlight!, now: sim.now)
        XCTAssertNil(sim.throttle.deadline, "nothing is retried by itself (offline: no queue)")
        sim.set("She go home now.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.count, 1, "still backing off (5 s)")
        sim.advance(3 * Self.second)
        XCTAssertEqual(sim.sent.count, 2, "after the back-off, the text as it is now")
        XCTAssertEqual(sim.sent.last?.text, "She go home now.")
        sim.throttle.failed(sim.throttle.inFlight!, now: sim.now)
        XCTAssertEqual(sim.throttle.backoffUntil - sim.now, 10 * Self.second, "doubles")
        XCTAssertEqual(sim.throttle.backoff(after: 30), 300 * Self.second, "capped at 5 minutes")
        sim.set("She go home now!")
        sim.advance(10 * Self.second)
        XCTAssertEqual(sim.sent.count, 3)
        sim.answer()
        XCTAssertEqual(sim.throttle.backoffUntil, 0, "an answer ends the back-off")
    }

    func testNilTextCancelsAndForgets() {
        var sim = Sim()
        sim.set("She go home.")
        sim.advance(2 * Self.second)
        sim.set(nil)
        XCTAssertEqual(sim.cancels, 1)
        XCTAssertNil(sim.throttle.deadline)
    }

    // MARK: - Sentences

    func testSentenceSplit() {
        let s = EnglishSentences.split("Hi there!  How are you?\nFine... ཀ་ཁ། ok 3.5 times")
        XCTAssertEqual(s.map(\.text), ["Hi there!", "How are you?", "Fine...", "ཀ་ཁ།", "ok 3.5 times"])
        XCTAssertEqual(s.map(\.isEnglish), [true, true, true, false, true])
        XCTAssertEqual(s[1].start, 11)
        XCTAssertEqual(EnglishSentences.split("Same.").first?.key, EnglishSentences.split("x. Same.").last?.key)
        XCTAssertEqual(EnglishSentences.finishedWords("one two thr"), 2)
        XCTAssertEqual(EnglishSentences.finishedWords("one two three."), 3)
    }
}
