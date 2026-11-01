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
        let range = CorrectionLocator.range(of: correction("go", "goes", at: 4), in: text)
        XCTAssertEqual(range, NSRange(location: 7, length: 2))
    }

    func testPicksOccurrenceNearestTheHint() {
        let text = "go and go and go"
        let range = CorrectionLocator.range(of: correction("go", "went", at: 7), in: text)
        XCTAssertEqual(range?.location, 7)
    }

    func testReturnsNilWhenOriginalIsGone() {
        XCTAssertNil(CorrectionLocator.range(of: correction("teh", "the", at: 0), in: "the cat"))
    }

    func testEmptyOriginalIsAnInsertionAtTheHint() {
        let text = "Hello world"
        let range = CorrectionLocator.range(of: correction("", ".", at: 11), in: text)
        XCTAssertEqual(range, NSRange(location: 11, length: 0))
    }

    func testTibetanStackMatchesAcrossNormalizationForms() {
        // U+0F43 (GHA) is excluded from composition, so the server's NFC copy holds
        // U+0F42 U+0FB7 while the document still holds the single code point.
        let text = "ཀ་\u{0F43}ོ་"
        let range = CorrectionLocator.range(of: correction("\u{0F42}\u{0FB7}ོ", "གོ", at: 2), in: text)
        XCTAssertEqual(range, NSRange(location: 2, length: 2))
    }

    func testApplyingAllCorrectionsKeepsSurroundingText() {
        let text = "  i has a apple  "
        let fixed = CorrectionLocator.applying([
            correction("i", "I", at: 0),
            correction("has", "have", at: 2),
            correction("a", "an", at: 6),
        ], to: text)
        XCTAssertEqual(fixed, "  I have an apple  ")
    }
}
