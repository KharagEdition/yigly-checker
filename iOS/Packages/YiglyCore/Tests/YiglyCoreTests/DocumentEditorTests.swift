import XCTest
@testable import YiglyCore

// Test methods (not the class) are main-actor isolated so Linux test discovery can call them.
final class DocumentEditorTests: XCTestCase {

    @MainActor func testReplacesSpanBeforeCursor() async {
        let doc = FakeDocument("She go to school.")
        XCTAssertTrue(DocumentEditor.replace(NSRange(location: 4, length: 2), expected: "go",
                                             with: "goes", in: doc))
        XCTAssertEqual(doc.text, "She goes to school.")
        XCTAssertEqual(doc.cursor, 8, "cursor ends after the replacement")
    }

    @MainActor func testReplacesSpanAfterCursor() async {
        let doc = FakeDocument("She go to school.", cursorAtEnd: false)
        XCTAssertTrue(DocumentEditor.replace(NSRange(location: 4, length: 2), expected: "go",
                                             with: "goes", in: doc))
        XCTAssertEqual(doc.text, "She goes to school.")
    }

    @MainActor func testRefusesWhenTextChanged() async {
        let doc = FakeDocument("She went to school.")
        XCTAssertFalse(DocumentEditor.replace(NSRange(location: 4, length: 2), expected: "go",
                                              with: "goes", in: doc))
        XCTAssertEqual(doc.text, "She went to school.")
    }

    @MainActor func testReplacesTibetanSyllable() async {
        let doc = FakeDocument("ཁོ་ཀྱི་དེབ།")
        let range = ("ཁོ་ཀྱི་དེབ།" as NSString).range(of: "ཁོ་ཀྱི")
        XCTAssertTrue(DocumentEditor.replace(range, expected: "ཁོ་ཀྱི", with: "ཁོའི", in: doc))
        XCTAssertEqual(doc.text, "ཁོའི་དེབ།")
    }

    @MainActor func testReplaceAll() async {
        let doc = FakeDocument("i has a apple")
        XCTAssertTrue(DocumentEditor.replaceAll(expected: "i has a apple", with: "I have an apple", in: doc))
        XCTAssertEqual(doc.text, "I have an apple")
    }
}
