import XCTest
@testable import YiglyCore

/// The English quick check's call rules (`QuickCheckThrottle`) on a fake clock: never per keystroke,
/// a call at a 2-second pause or after 8 finished words, only changed sentences, cached sentences
/// never sent again, back-off, nothing queued.
final class QuickCheckThrottleTests: XCTestCase {
    private static let ms: UInt64 = 1_000_000
    private static let second: UInt64 = 1_000 * ms

    /// A fake clock and the driver's job: fire when the deadline has passed. Records every batch sent.
    /// The enough-text rule turned off (any length, still finished sentences only): for the tests of
    /// the cache, cancelling and back-off, whose short sentences show those rules more plainly. The
    /// enough-text rule has its own tests ("Enough text") with the real config.
    static var anyLength: QuickCheckThrottle.Config {
        var config = QuickCheckThrottle.Config()
        config.minWords = 1
        return config
    }

    private struct Sim {
        var throttle: QuickCheckThrottle
        var now: UInt64 = 1_000 * QuickCheckThrottleTests.second
        var sent: [QuickCheckBatch] = []
        var cancels = 0

        init(_ config: QuickCheckThrottle.Config = .init()) {
            throttle = QuickCheckThrottle(config: config)
        }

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
        sim.type("She go to school every day.", gap: 100 * Self.ms)
        XCTAssertEqual(sim.sent.count, 0)
        sim.advance(1_700 * Self.ms)  // 1.8 s since the last key
        XCTAssertEqual(sim.sent.count, 0, "not before 2 s")
        sim.advance(200 * Self.ms)
        XCTAssertEqual(sim.sent.map(\.text), ["She go to school every day."])
    }

    func testCallsAfterEightNewWordsWithoutAPause() {
        var sim = Sim()
        sim.type("One two three four five six seven ", gap: 80 * Self.ms)
        XCTAssertEqual(sim.sent.count, 0, "7 words")
        sim.type("eight", from: "One two three four five six seven ", gap: 80 * Self.ms)
        XCTAssertEqual(sim.sent.count, 0, "the 8th word is not finished yet")
        sim.set("One two three four five six seven eight.")
        XCTAssertEqual(sim.sent.count, 1, "the 8th finished word calls at once, with no pause")
        sim.answer()
        // The next 8 words count from this call.
        let base = "One two three four five six seven eight. "
        sim.type("Nine ten eleven twelve thirteen fourteen fifteen. ", from: base, gap: 80 * Self.ms)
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
        var sim = Sim(Self.anyLength)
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
        var sim = Sim(Self.anyLength)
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
        var sim = Sim(Self.anyLength)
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
        var sim = Sim(Self.anyLength)
        sim.set("བཀྲ་ཤིས་བདེ་ལེགས། She go home.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.map(\.text), ["She go home."])
        var tibetan = Sim(Self.anyLength)
        tibetan.set("ང་སློབ་གྲྭ་ལ་འགྲོ་གི་ཡོད།")
        tibetan.advance(3 * Self.second)
        XCTAssertTrue(tibetan.sent.isEmpty, "Tibetan stays with the rules on this device")
    }

    func testABatchKeepsToTheCharacterLimit() {
        var config = Self.anyLength
        config.maxBatchChars = 30
        var sim = Sim(config)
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
        var sim = Sim(Self.anyLength)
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
        var sim = Sim(Self.anyLength)
        sim.set("One two. Three four.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.throttle.inFlight?.text, "One two.\nThree four.")
        sim.answer([GrammarCorrection(errorType: "grammar", original: "two.\nThree", replacement: "two three",
                                      startIndex: 4, endIndex: 14, explanation: "")])
        XCTAssertEqual(sim.throttle.answer(for: "One two. Three four.")?.corrections, [])
    }

    // MARK: - Cancelling, errors

    func testACallIsDroppedWhenItsSentenceChanges() {
        var sim = Sim(Self.anyLength)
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
        var sim = Sim(Self.anyLength)
        sim.set("She go home.")
        sim.advance(2 * Self.second)
        sim.set("She go home. And")
        XCTAssertEqual(sim.cancels, 0, "its sentence is still there")
        sim.answer()
        XCTAssertNotNil(sim.throttle.answer(for: "She go home. And"))
    }

    func testBacksOffAfterAnErrorAndQueuesNothing() {
        var sim = Sim(Self.anyLength)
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
        var sim = Sim(Self.anyLength)
        sim.set("She go home.")
        sim.advance(2 * Self.second)
        sim.set(nil)
        XCTAssertEqual(sim.cancels, 1)
        XCTAssertNil(sim.throttle.deadline)
    }

    // MARK: - Enough text (layer 3: Harper on the server only when it is worth a call)

    func testBelowTheWordThresholdThereIsNoCall() {
        var sim = Sim()
        sim.type("Thanks a lot.")
        sim.advance(30 * Self.second)
        XCTAssertEqual(sim.sent.count, 0, "3 words: the spelling alerts on the device cover it")
        sim.set("She go to the shop.")  // 5 words, finished
        sim.advance(30 * Self.second)
        XCTAssertEqual(sim.sent.count, 0, "5 words: still under 6")
    }

    func testAtTheThresholdThereIsOneCall() {
        var sim = Sim()
        sim.type("She go to the shop today.")  // 6 words
        XCTAssertEqual(sim.sent.count, 0, "not while typing")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.map(\.text), ["She go to the shop today."])
        sim.answer()
        sim.advance(30 * Self.second)
        XCTAssertEqual(sim.sent.count, 1, "one call")
    }

    func testAShortSentenceWaitsAndGoesWithTheNextOnes() {
        var sim = Sim()
        sim.set("Thanks a lot.")
        sim.advance(10 * Self.second)
        XCTAssertEqual(sim.sent.count, 0, "never a lone short sentence")
        sim.set("Thanks a lot. She go to the shop.")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.map(\.text), ["Thanks a lot.\nShe go to the shop."], "3 + 5 words: enough together")
    }

    func testAnUnfinishedSentenceWaitsForTheLongPause() {
        var sim = Sim()
        sim.type("She go to the shop every day and")  // 8 words, no end mark
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.count, 0, "the sentence is still being typed")
        XCTAssertEqual(sim.throttle.deadline, sim.throttle.lastChangeAt + 5 * Self.second, "a timer for the long pause")
        sim.advance(2_800 * Self.ms)  // 4.92 s since the last key
        XCTAssertEqual(sim.sent.count, 0)
        sim.advance(100 * Self.ms)
        XCTAssertEqual(sim.sent.map(\.text), ["She go to the shop every day and"], "sent once typing stopped for 5 s")
    }

    func testTheWordTriggerNeverSendsHalfASentence() {
        var sim = Sim()
        // 16 words in one sentence, typed without a pause: the old rule sent it twice on the way.
        sim.type("When she go to the shop every day she buy some bread and milk for us ")
        XCTAssertEqual(sim.sent.count, 0, "the 8-word trigger waits for the end of the sentence")
        sim.type("all.", from: "When she go to the shop every day she buy some bread and milk for us ")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.count, 1, "one call for the finished sentence")
    }

    func testFinishedSentencesGoAndTheOneBeingTypedWaits() {
        var sim = Sim()
        sim.set("I has a cat and a dog. She go")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.map(\.text), ["I has a cat and a dog."])
        sim.answer()
        sim.advance(30 * Self.second)
        XCTAssertEqual(sim.sent.count, 1, "\"She go\" alone is a short fragment: never sent by itself")
    }

    func testALineBreakOrAClosingQuoteFinishesASentence() {
        var sim = Sim()
        sim.set("She go to the shop today\n")
        sim.advance(2 * Self.second)
        XCTAssertEqual(sim.sent.map(\.text), ["She go to the shop today"])
        var quoted = Sim()
        quoted.set("He said \"she go to the shop.\"")
        quoted.advance(2 * Self.second)
        XCTAssertEqual(quoted.sent.count, 1)
    }

    func testReviewSendsWhatItHasShortOrUnfinished() {
        var sim = Sim()
        sim.apply(sim.throttle.checkNow("She go", now: sim.now))
        XCTAssertEqual(sim.sent.map(\.text), ["She go"], "Review: the AI check reads it anyway")
        sim.answer()
        sim.apply(sim.throttle.checkNow("She go", now: sim.now))
        XCTAssertEqual(sim.sent.count, 1, "cached: not again")
    }

    /// A rough estimate of the saving, not a measurement: one typical session (a short chat reply,
    /// then a longer message with thinking pauses mid-sentence) typed at 150 ms a key, counted with
    /// the old rule (any length, the sentence being typed sent at every 2-second pause and every 8
    /// words) and the new one.
    func testTypicalTypingMakesFewerCalls() {
        func session(_ config: QuickCheckThrottle.Config) -> Int {
            var sim = Sim(config)
            var calls = 0
            func finish() {
                // The server answers at once; then the field is closed or sent.
                sim.advance(6 * Self.second)
                if sim.throttle.inFlight != nil { sim.answer() }
                sim.advance(6 * Self.second)
                if sim.throttle.inFlight != nil { sim.answer() }
                calls += sim.sent.count
                sim.sent = []
                sim.throttle.reset()
            }
            for reply in ["ok", "Thanks!", "See you at 5.", "Sounds good, see you then."] {
                sim.type(reply, gap: 150 * Self.ms)
                finish()
            }
            // A longer message: each piece is typed, then the writer stops to think for 2.5 s.
            let pieces = ["Hi Dorje, I wanted to ", "ask if you can ", "send me the file ", "before Friday. ",
                          "The meeting is ", "on Monday and ", "we need it ", "for the slides. ",
                          "Thanks for ", "your help"]
            var typed = ""
            for piece in pieces {
                sim.type(piece, from: typed, gap: 150 * Self.ms)
                typed += piece
                sim.advance(2_500 * Self.ms)
                if sim.throttle.inFlight != nil { sim.answer() }
            }
            finish()
            return calls
        }
        var old = QuickCheckThrottle.Config()
        old.minWords = 1
        old.unfinishedPauseNanos = 0  // the sentence being typed goes at every pause, as before
        let before = session(old)
        let after = session(QuickCheckThrottle.Config())
        print("QuickCheck typical session: \(before) calls before, \(after) after")
        XCTAssertEqual(before, 14)
        XCTAssertEqual(after, 2, "the two finished long sentences; the short replies and the short unfinished end stay on the device")
    }

    // MARK: - Server busy (503 RULES_BUSY, Retry-After)

    func testRetryAfterLongerThanTheBackOffIsHonoured() {
        // Regression: the client used to wait only its own 5 s, whatever the server asked.
        var sim = Sim()
        sim.set("She go to the shop today.")
        sim.advance(2 * Self.second)
        sim.throttle.failed(sim.throttle.inFlight!, now: sim.now, retryAfterNanos: 30 * Self.second)
        XCTAssertNil(sim.throttle.answer(for: "She go to the shop today."), "busy is not \"no mistakes\"")
        XCTAssertTrue(sim.throttle.hasUncached("She go to the shop today."))
        sim.set("She go to the shop today, I think.")
        sim.advance(10 * Self.second)
        XCTAssertEqual(sim.sent.count, 1, "the server asked for 30 s")
        sim.advance(20 * Self.second)
        XCTAssertEqual(sim.sent.count, 2, "after Retry-After, the text as it is now")
        XCTAssertEqual(sim.sent.last?.text, "She go to the shop today, I think.")
    }

    func testRetryAfterShorterThanTheBackOffKeepsTheBackOffAndIsCapped() {
        var sim = Sim()
        sim.set("She go to the shop today.")
        sim.advance(2 * Self.second)
        sim.throttle.failed(sim.throttle.inFlight!, now: sim.now, retryAfterNanos: 1 * Self.second)
        XCTAssertEqual(sim.throttle.backoffUntil - sim.now, 5 * Self.second, "never shorter than our own back-off")
        sim.set("She go to the shop today again.")
        sim.advance(5 * Self.second)
        sim.throttle.failed(sim.throttle.inFlight!, now: sim.now, retryAfterNanos: 86_400 * Self.second)
        XCTAssertEqual(sim.throttle.backoffUntil - sim.now, 300 * Self.second, "a day is cut to 5 minutes")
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

    func testFinishedAndWords() {
        func last(_ t: String) -> Bool { EnglishSentences.isFinished(EnglishSentences.split(t).last!, in: t) }
        XCTAssertTrue(last("Is it?"))
        XCTAssertTrue(last("Stop!) "))
        XCTAssertTrue(last("He said \u{201C}yes.\u{201D}"))
        XCTAssertTrue(last("a line\n"))
        XCTAssertFalse(last("Hello there"))
        XCTAssertFalse(last("Hello there,"))
        XCTAssertEqual(EnglishSentences.words("one two thr"), 3)
        XCTAssertEqual(EnglishSentences.words("It's 5 o'clock."), 5)
    }
}
