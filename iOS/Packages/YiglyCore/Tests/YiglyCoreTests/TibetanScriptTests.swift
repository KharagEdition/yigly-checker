import XCTest
@testable import YiglyCore

final class TibetanScriptTests: XCTestCase {

    func testSubjoinedConsonantsAreBasePlus0x50() {
        XCTAssertEqual(TibetanScript.subjoined("ཀ"), "\u{0F90}")
        XCTAssertEqual(TibetanScript.subjoined("ག"), "\u{0F92}")
        XCTAssertEqual(TibetanScript.subjoined("ཡ"), "\u{0FB1}")  // ya-btags
        XCTAssertEqual(TibetanScript.subjoined("ར"), "\u{0FB2}")  // ra-btags
        XCTAssertEqual(TibetanScript.subjoined("ལ"), "\u{0FB3}")  // la-btags
    }

    func testSubjoinedSpecialCases() {
        XCTAssertEqual(TibetanScript.subjoined("འ"), "\u{0F71}")  // a-chung, not 0FB0
        XCTAssertEqual(TibetanScript.subjoined("ཝ"), "\u{0FAD}")  // wa-zur, not 0FBA
        XCTAssertEqual(TibetanScript.subjoined("ི"), "\u{0F80}")
        XCTAssertNil(TibetanScript.subjoined("\u{0F43}"), "precomposed letters are never emitted")
        XCTAssertNil(TibetanScript.subjoined("a"))
        XCTAssertNil(TibetanScript.subjoined("།"))
    }

    func testStackingBuildsRealStacks() {
        // བ ས Stack-ག Stack-ར ུ བ ས → བསྒྲུབས (0F56 0F66 0F92 0FB2 0F74 0F56 0F66)
        let typed = "བས" + TibetanScript.subjoined("ག")! + TibetanScript.subjoined("ར")! + "ུ" + "བས"
        XCTAssertEqual(typed, "\u{0F56}\u{0F66}\u{0F92}\u{0FB2}\u{0F74}\u{0F56}\u{0F66}")
        XCTAssertEqual(typed, "བསྒྲུབས")
        let sgra = "ས" + TibetanScript.subjoined("ག")! + TibetanScript.subjoined("ར")!
        XCTAssertEqual(sgra, "སྒྲ")
    }

    func testCanStackOnlyAfterConsonantOrSubjoined() {
        XCTAssertTrue(TibetanScript.canStack(after: "བས"))
        XCTAssertTrue(TibetanScript.canStack(after: "སྒ"))
        XCTAssertFalse(TibetanScript.canStack(after: "ཀི"))
        XCTAssertFalse(TibetanScript.canStack(after: "ཀ་"))
        XCTAssertFalse(TibetanScript.canStack(after: ""))
    }

    func testSpaceTypesTshegOnlyAfterASyllable() {
        XCTAssertTrue(TibetanScript.isAfterSyllable("བཀྲ"))
        XCTAssertTrue(TibetanScript.isAfterSyllable("ཤིས"))
        XCTAssertFalse(TibetanScript.isAfterSyllable("ཤིས་"))
        XCTAssertFalse(TibetanScript.isAfterSyllable("hello"))
        XCTAssertFalse(TibetanScript.isAfterSyllable(""))
    }

    func testShadOrthography() {
        XCTAssertEqual(TibetanScript.shadInsertion(after: "ང").insert, "་།")
        XCTAssertEqual(TibetanScript.shadInsertion(after: "ང").deleteBackward, 0)
        XCTAssertEqual(TibetanScript.shadInsertion(after: "ཀ་").deleteBackward, 1)
        XCTAssertEqual(TibetanScript.shadInsertion(after: "ང་").deleteBackward, 0)
        XCTAssertEqual(TibetanScript.shadInsertion(after: "ཀ").insert, "།")
    }
}
