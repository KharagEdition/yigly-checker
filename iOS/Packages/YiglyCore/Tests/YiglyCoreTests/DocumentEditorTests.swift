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

    // MARK: - Hosts that don't behave like FakeDocument (IOS-5)

    @MainActor func testClusterCursorHostIsRefusedAndLeftUntouched() async {
        // The cursor moves by grapheme clusters, so a UTF-16 offset overshoots after ཀྱི.
        let doc = ClusterCursorDocument("ཁོ་ཀྱི་དེབ།", cursorAtEnd: false)
        let range = ("ཁོ་ཀྱི་དེབ།" as NSString).range(of: "ཀྱི")
        let applied = DocumentEditor.replace(range, expected: "ཀྱི", with: "ཀྱིས", in: doc)
        XCTAssertTrue(applied ? doc.text == "ཁོ་ཀྱིས་དེབ།" : doc.text == "ཁོ་ཀྱི་དེབ།",
                      "either replaced correctly or untouched, got \(doc.text)")
        XCTAssertFalse(applied)
        XCTAssertEqual(doc.cursor, 0, "the move is undone")
    }

    @MainActor func testDeferredCursorHostIsRefusedAndLeftUntouched() async {
        // The host applies the cursor move only on the next edit (asynchronously on a device).
        let doc = DeferredCursorDocument("She go to school.", cursorAtEnd: false)
        XCTAssertFalse(DocumentEditor.replace(NSRange(location: 4, length: 2), expected: "go",
                                              with: "goes", in: doc))
        doc.flush()
        XCTAssertEqual(doc.text, "She go to school.")
        XCTAssertEqual(doc.cursor, 0)
    }

    @MainActor func testWordDeleteInsideTheSpanStillWorks() async {
        // Each backspace removes a whole word in this host; every delete stays inside the span.
        let doc = WordDeleteDocument("I has a apple")
        XCTAssertTrue(DocumentEditor.replaceAll(expected: "I has a apple", with: "I have an apple", in: doc))
        XCTAssertEqual(doc.text, "I have an apple")
    }

    @MainActor func testDeleteBeyondTheSpanIsTypedBack() async {
        // Replacing only the "o" of "go": this host's backspace removes "go", one character too many.
        let doc = WordDeleteDocument("She go to school.", cursorAtEnd: false)
        XCTAssertFalse(DocumentEditor.replace(NSRange(location: 5, length: 1), expected: "o", with: "oes", in: doc))
        XCTAssertEqual(doc.text, "She go to school.", "what the host removed is typed back")
        XCTAssertEqual(doc.cursor, 0, "and the cursor goes back")
    }

    @MainActor func testDeleteThatRemovesNothingIsRefused() async {
        let doc = StuckDeleteDocument("She go to school.")
        XCTAssertFalse(DocumentEditor.replaceAll(expected: "She go to school.", with: "She goes to school.", in: doc))
        XCTAssertEqual(doc.text, "She go to school.")
    }

    @MainActor func testScalarDeleteHostReplacesTibetanStack() async {
        // Some hosts delete one Unicode scalar per backspace (ཀྱི is three).
        let doc = ScalarDeleteDocument("ཁོ་ཀྱི་དེབ།", cursorAtEnd: false)
        let range = ("ཁོ་ཀྱི་དེབ།" as NSString).range(of: "ཀྱི")
        XCTAssertTrue(DocumentEditor.replace(range, expected: "ཀྱི", with: "ཀྱིས", in: doc))
        XCTAssertEqual(doc.text, "ཁོ་ཀྱིས་དེབ།")
    }

    @MainActor func testShorterHostWindowStillMatches() async {
        // Hosts may report only part of the text; the overlap must agree.
        XCTAssertTrue(DocumentEditor.matches("to school.", "She went to school."))
        XCTAssertTrue(DocumentEditor.matches("She went to school.", "to school."))
        XCTAssertFalse(DocumentEditor.matches("to college.", "She went to school."))
        XCTAssertFalse(DocumentEditor.matches("", "school"))
        XCTAssertTrue(DocumentEditor.matches("", ""))
    }
}

/// Moves the cursor by grapheme clusters instead of UTF-16 units.
@MainActor
final class ClusterCursorDocument: FakeDocument {
    override func moveCursor(by offset: Int) {
        var index = String.Index(utf16Offset: cursor, in: text)
        for _ in 0..<abs(offset) {
            if offset > 0 { if index < text.endIndex { index = text.index(after: index) } }
            else if index > text.startIndex { index = text.index(before: index) }
        }
        cursor = index.utf16Offset(in: text)
    }
}

/// Applies cursor moves only on `flush()`, like a host that moves the cursor
/// asynchronously: reads right after the move still see the old cursor.
@MainActor
final class DeferredCursorDocument: FakeDocument {
    private var pending = 0
    override func moveCursor(by offset: Int) { pending += offset }
    func flush() {
        super.moveCursor(by: pending)
        pending = 0
    }
}

/// Backspace removes the whole word before the cursor (and the space after it).
@MainActor
final class WordDeleteDocument: FakeDocument {
    override func deleteBackward() {
        var before = textBeforeCursor
        while before.last == " " { before.removeLast() }
        while let last = before.last, last != " " { before.removeLast() }
        let after = textAfterCursor
        text = before + after
        cursor = (before as NSString).length
    }
}

/// Backspace removes one Unicode scalar, not a whole grapheme cluster.
@MainActor
final class ScalarDeleteDocument: FakeDocument {
    override func deleteBackward() {
        var scalars = textBeforeCursor.unicodeScalars
        guard let last = scalars.popLast() else { return }
        text = String(scalars) + textAfterCursor
        cursor -= String(last).utf16.count
    }
}

/// Backspace does nothing (e.g. a read-only region).
@MainActor
final class StuckDeleteDocument: FakeDocument {
    override func deleteBackward() {}
}
