import XCTest
@testable import YiglyCore

final class SuggestionTests: XCTestCase {

    func testTypingContextMidWord() {
        let ctx = TypingContext(textBeforeCursor: "I think we shoul")
        XCTAssertEqual(ctx.currentWord, "shoul")
        XCTAssertEqual(ctx.previousWords, ["think", "we"])
    }

    func testTypingContextAfterSpace() {
        let ctx = TypingContext(textBeforeCursor: "Hello there, ")
        XCTAssertEqual(ctx.currentWord, "")
        XCTAssertEqual(ctx.previousWords, ["Hello", "there"])
    }

    func testTypingContextDetectsSentenceStart() {
        XCTAssertTrue(TypingContext(textBeforeCursor: "").startsSentence)
        XCTAssertTrue(TypingContext(textBeforeCursor: "Done. Th").startsSentence)
        XCTAssertTrue(TypingContext(textBeforeCursor: "Really?! ").startsSentence)
        XCTAssertTrue(TypingContext(textBeforeCursor: "Hi\n").startsSentence)
        XCTAssertFalse(TypingContext(textBeforeCursor: "Hello there, ").startsSentence)
        XCTAssertFalse(TypingContext(textBeforeCursor: "I think we shoul").startsSentence)
    }

    func testTypingContextKeepsApostrophes() {
        XCTAssertEqual(TypingContext(textBeforeCursor: "I don't").currentWord, "don't")
    }

    func testWordCaseMatchesTypedPattern() {
        XCTAssertEqual(WordCase.match("the", to: "Teh"), "The")
        XCTAssertEqual(WordCase.match("the", to: "TEH"), "THE")
        XCTAssertEqual(WordCase.match("the", to: "teh"), "the")
        XCTAssertEqual(WordCase.match("I", to: "i"), "I")
    }

    func testEditDistanceCountsTranspositionAsOne() {
        XCTAssertEqual(EditDistance.between("teh", "the"), 1)
        XCTAssertEqual(EditDistance.between("recieve", "receive"), 1)
        XCTAssertEqual(EditDistance.between("kitten", "sitting"), 3)
        XCTAssertEqual(EditDistance.between("", "abc"), 3)
    }
}
