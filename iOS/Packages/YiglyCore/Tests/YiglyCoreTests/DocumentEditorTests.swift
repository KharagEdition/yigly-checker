import XCTest
@testable import YiglyCore

/// A document that behaves like a well-behaved host app: the cursor moves in
/// UTF-16 units and backspace removes one grapheme cluster.
@MainActor
private final class FakeDocument: TextDocument {
    var text: String
    var cursor: Int  // UTF-16

    init(_ text: String, cursorAtEnd: Bool = true) {
        self.text = text
        self.cursor = cursorAtEnd ? (text as NSString).length : 0
    }

    var textBeforeCursor: String { (text as NSString).substring(to: cursor) }
    var textAfterCursor: String { (text as NSString).substring(from: cursor) }

    func moveCursor(by offset: Int) {
        cursor = min(max(0, cursor + offset), (text as NSString).length)
    }

    func deleteBackward() {
        let before = textBeforeCursor
        guard let last = before.last else { return }
        let removed = String(last).utf16.count
        text = String(before.dropLast()) + textAfterCursor
        cursor -= removed
    }

    func insertText(_ inserted: String) {
        text = textBeforeCursor + inserted + textAfterCursor
        cursor += inserted.utf16.count
    }
}

@MainActor
final class DocumentEditorTests: XCTestCase {

    func testReplacesSpanBeforeCursor() {
        let doc = FakeDocument("She go to school.")
        XCTAssertTrue(DocumentEditor.replace(NSRange(location: 4, length: 2), expected: "go",
                                             with: "goes", in: doc))
        XCTAssertEqual(doc.text, "She goes to school.")
        XCTAssertEqual(doc.cursor, 8, "cursor ends after the replacement")
    }

    func testReplacesSpanAfterCursor() {
        let doc = FakeDocument("She go to school.", cursorAtEnd: false)
        XCTAssertTrue(DocumentEditor.replace(NSRange(location: 4, length: 2), expected: "go",
                                             with: "goes", in: doc))
        XCTAssertEqual(doc.text, "She goes to school.")
    }

    func testRefusesWhenTextChanged() {
        let doc = FakeDocument("She went to school.")
        XCTAssertFalse(DocumentEditor.replace(NSRange(location: 4, length: 2), expected: "go",
                                              with: "goes", in: doc))
        XCTAssertEqual(doc.text, "She went to school.")
    }

    func testReplacesTibetanSyllable() {
        let doc = FakeDocument("ཁོ་ཀྱི་དེབ།")
        let range = ("ཁོ་ཀྱི་དེབ།" as NSString).range(of: "ཁོ་ཀྱི")
        XCTAssertTrue(DocumentEditor.replace(range, expected: "ཁོ་ཀྱི", with: "ཁོའི", in: doc))
        XCTAssertEqual(doc.text, "ཁོའི་དེབ།")
    }

    func testReplaceAll() {
        let doc = FakeDocument("i has a apple")
        XCTAssertTrue(DocumentEditor.replaceAll(expected: "i has a apple", with: "I have an apple", in: doc))
        XCTAssertEqual(doc.text, "I have an apple")
    }
}
