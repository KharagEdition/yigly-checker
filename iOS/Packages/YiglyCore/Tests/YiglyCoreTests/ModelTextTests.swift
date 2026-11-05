import XCTest
@testable import YiglyCore

/// Model text is cleaned before the keyboard shows or inserts it (IOS-6).
final class ModelTextTests: XCTestCase {

    func testNewlinesBecomeSpacesWhenTheSourceHadNone() {
        XCTAssertEqual(ModelText.clean("Hi\nthere\r\nfriend\u{2028}!", replacing: "hello"), "Hi there friend !")
    }

    func testNewlinesStayWhenTheSourceHadThem() {
        XCTAssertEqual(ModelText.clean("Hi\r\nthere", replacing: "one\ntwo"), "Hi\nthere")
    }

    func testBidiAndInvisibleCharactersAreRemoved() {
        let text = "pay\u{202E}lmth.exe\u{2066}x\u{2069}\u{200B}\u{FEFF}\u{200F}"
        XCTAssertEqual(ModelText.clean(text, replacing: "a"), "paylmth.exex")
    }

    func testControlCharactersAreRemovedButTabAndJoinersStay() {
        let family = "👨\u{200D}👩\u{200D}👧"
        XCTAssertEqual(ModelText.clean("a\u{0}b\u{7}c\u{1B}[0m\td\(family)", replacing: "x"), "abc[0m\td\(family)")
    }

    func testTagAndOtherFormatCharactersAreRemovedButFlagsStay() {
        let hiddenTags = "ok" + String(String.UnicodeScalarView("hi".unicodeScalars.map {
            Unicode.Scalar($0.value + 0xE0000)!
        }))
        XCTAssertEqual(ModelText.clean(hiddenTags + "\u{00AD}\u{180E}\u{FFF9}", replacing: "x"), "ok")
        let scotland = "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}"
        XCTAssertEqual(ModelText.clean("go \(scotland)!", replacing: "x"), "go \(scotland)!")
    }

    func testTibetanIsUntouched() {
        XCTAssertEqual(ModelText.clean("ཁོའི་དེབ།", replacing: "ཁོ་ཀྱི་དེབ།"), "ཁོའི་དེབ།")
    }

    func testLengthIsCappedRelativeToTheSource() {
        XCTAssertEqual(ModelText.clean(String(repeating: "a", count: 5000), replacing: "short").count, 1000)
        XCTAssertEqual(ModelText.clean(String(repeating: "a", count: 9000), replacing: String(repeating: "b", count: 2000)).count, 8000)
        XCTAssertEqual(ModelText.clean("abcdef", allowNewlines: false, maxLength: 3), "abc")
    }

    func testCorrectionReplacementIsCleaned() {
        let c = GrammarCorrection(errorType: "grammar", original: "go", replacement: "goes\n\u{202E}",
                                  startIndex: 4, endIndex: 6, explanation: "Agreement.")
        XCTAssertEqual(c.cleaned.replacement, "goes ")
        XCTAssertEqual(c.cleaned.original, "go")
    }

    func testRewriteVersionsAreCleaned() throws {
        var state = AssistantRewriteState()
        state.open(preferred: .formal, text: "hello")
        let request = try XCTUnwrap(state.tap(.formal, text: "hello"))
        state.finish(request, texts: ["Hi\nthere\u{202E}"])
        XCTAssertEqual(state.chosenText, "Hi there")
    }
}
