import XCTest
@testable import YiglyCore

final class CorrectionLocatorTests: XCTestCase {

    private func correction(_ original: String, _ replacement: String, at start: Int) -> GrammarCorrection {
        GrammarCorrection(errorType: "grammar", original: original, replacement: replacement,
                          startIndex: start, endIndex: start + (original as NSString).length,
                          explanation: "")
    }

    func testFindsOriginalAtHint() {
        let text = "She go to school."
        let range = CorrectionLocator.range(of: correction("go", "goes", at: 4), in: text)
        XCTAssertEqual(range, NSRange(location: 4, length: 2))
    }

    func testAccountsForLeadingWhitespaceTheServerTrimmed() {
        // Server saw "She go to school." (trimmed), so "go" is at 4 there, 7 here.
        let text = "   She go to school."
        let placed = CorrectionLocator.place([correction("go", "goes", at: 4)], serverText: "She go to school.", in: text)
        XCTAssertEqual(placed.map(\.startIndex), [7])
        XCTAssertEqual(CorrectionLocator.range(of: placed[0], in: text), NSRange(location: 7, length: 2))
    }

    /// A server that answers on the text as sent (not trimmed) needs no undoing.
    func testServerTextAsSentIsTakenAsIs() {
        let text = "   She go to school."
        let placed = CorrectionLocator.place([correction("go", "goes", at: 7)], serverText: text, in: text)
        XCTAssertEqual(placed.map(\.startIndex), [7])
    }

    func testPicksOccurrenceNearestTheHint() {
        let text = "go and go and go"
        let range = CorrectionLocator.range(of: correction("go", "went", at: 7), in: text)
        XCTAssertEqual(range?.location, 7)
    }

    /// AND-IOS-9: before, the offset was only a hint and an occurrence anywhere was taken.
    func testAFixIsNotFoundFartherThan40UnitsAway() {
        let text = String(repeating: "x", count: 60) + " teh"
        XCTAssertNil(CorrectionLocator.range(of: correction("teh", "the", at: 0), in: text))
        XCTAssertEqual(CorrectionLocator.range(of: correction("teh", "the", at: 30), in: text)?.location, 61)
    }

    /// Offsets come from the server: absurd ones are dropped, never a crash.
    func testHugeOffsetsAreDroppedWithoutOverflow() {
        let text = "  I has a apple"
        let huge = GrammarCorrection(errorType: "grammar", original: "has", replacement: "have",
                                     startIndex: Int.max - 1, endIndex: Int.max, explanation: "")
        XCTAssertTrue(CorrectionLocator.place([huge], serverText: "I has a apple", in: text).isEmpty)
        XCTAssertNil(CorrectionLocator.range(of: huge, in: text))
    }

    func testReturnsNilWhenOriginalIsGone() {
        XCTAssertNil(CorrectionLocator.range(of: correction("teh", "the", at: 0), in: "the cat"))
    }

    func testEmptyOriginalIsAnInsertionAtTheHint() {
        let text = "Hello world"
        let range = CorrectionLocator.range(of: correction("", ".", at: 11), in: text)
        XCTAssertEqual(range, NSRange(location: 11, length: 0))
    }

    /// AND-IOS-9: ཱི (U+0F73) is one letter here and two (U+0F71 U+0F72) in the server's NFC copy.
    func testPrecomposedTibetanVowelBeforeTheFix() {
        let text = "\u{0F40}\u{0F73}\u{0F0B}\u{0F64}\u{0F72}\u{0F66}"
        let server = "\u{0F40}\u{0F71}\u{0F72}\u{0F0B}\u{0F64}\u{0F72}\u{0F66}"
        let placed = CorrectionLocator.place(
            [correction("\u{0F64}\u{0F72}\u{0F66}", "\u{0F64}\u{0F7A}\u{0F66}", at: 4)], serverText: server, in: text)
        XCTAssertEqual(placed.map(\.startIndex), [3])
        assertScalarsEqual(CorrectionLocator.applying(placed, to: text),
                           "\u{0F40}\u{0F73}\u{0F0B}\u{0F64}\u{0F7A}\u{0F66}", "applied")
    }

    func testTibetanStackMatchesAcrossNormalizationForms() {
        // U+0F43 (GHA) is excluded from composition, so the server's NFC copy holds
        // U+0F42 U+0FB7 while the document still holds the single code point.
        let text = "ཀ་\u{0F43}ོ་"
        let server = "ཀ་\u{0F42}\u{0FB7}ོ་"
        let placed = CorrectionLocator.place([correction("\u{0F42}\u{0FB7}ོ", "གོ", at: 2)], serverText: server, in: text)
        XCTAssertEqual(placed.count, 1)
        XCTAssertEqual(placed.first.flatMap { CorrectionLocator.range(of: $0, in: text) }, NSRange(location: 2, length: 2))
    }

    func testApplyingAllCorrectionsKeepsSurroundingText() {
        let text = "  i has a apple  "
        let placed = CorrectionLocator.place([
            correction("i", "I", at: 0),
            correction("has", "have", at: 2),
            correction("a", "an", at: 6),
        ], serverText: "i has a apple", in: text)
        XCTAssertEqual(CorrectionLocator.applying(placed, to: text), "  I have an apple  ")
    }

    func testOverlappingFixesKeepTheEarlierOne() {
        let fixed = CorrectionLocator.applying([
            correction("as ", "x", at: 3),
            correction("has", "have", at: 2),
        ], to: "I has a apple")
        XCTAssertEqual(fixed, "I have a apple")
    }

    func testNoOpAndBulletRemovingFixesAreDropped() {
        let text = "Notes:\n\u{2022}This is teh list"
        let placed = CorrectionLocator.place([
            correction("\u{2022}This", "This", at: 7),
            correction("is", "is", at: 12),
            correction("teh", "the", at: 16),
        ], serverText: text, in: text)
        XCTAssertEqual(placed.map(\.original), ["teh"])
    }
}
