import XCTest
@testable import YiglyCore

/// K7: the bar's undo after the ✨ panel changed the text (same cases as Android's AiUndoTest.kt,
/// with iOS's text-before-cursor check in place of Android's cursor position).
// Test methods (not the class) are main-actor isolated so Linux test discovery can call them.
final class AiUndoTests: XCTestCase {

    @MainActor
    private func revertNow(_ undo: AiUndo, _ doc: FakeDocument, selection: Bool = false) -> AiUndo.Revert? {
        undo.revert(fieldText: doc.text, textBeforeCursor: doc.textBeforeCursor, hasSelection: selection)
    }

    @MainActor
    func testUndoPutsBackTheWholeFieldAfterARewrite() async {
        var undo = AiUndo()
        undo.record(before: "i has a apple", after: "I have an apple.", wasSelection: false)
        let doc = FakeDocument("I have an apple.")
        let revert = revertNow(undo, doc)
        XCTAssertNotNil(revert)
        XCTAssertTrue(AiUndoWriter.apply(revert!, to: doc))
        XCTAssertEqual(doc.text, "i has a apple")
    }

    @MainActor
    func testSeveralChangesInARowAreUndoneTogether() async {
        var undo = AiUndo()
        undo.record(before: "i has a apple", after: "I has a apple", wasSelection: false)
        undo.record(before: "I has a apple", after: "I have a apple", wasSelection: false)
        undo.record(before: "I have a apple", after: "I have an apple", wasSelection: false)
        let doc = FakeDocument("I have an apple")
        XCTAssertTrue(AiUndoWriter.apply(revertNow(undo, doc)!, to: doc))
        XCTAssertEqual(doc.text, "i has a apple")
    }

    func testAnUnrelatedChangeStartsAFreshUndo() {
        var undo = AiUndo()
        undo.record(before: "one", after: "One", wasSelection: false)
        undo.record(before: "something else", after: "Something else", wasSelection: false)
        XCTAssertEqual(undo.change?.before, "something else")
    }

    func testNoUndoOnceTheUserTypedMore() {
        var undo = AiUndo()
        undo.record(before: "teh cat", after: "the cat", wasSelection: false)
        XCTAssertNil(undo.revert(fieldText: "the cat sat", textBeforeCursor: "the cat sat", hasSelection: false))
    }

    func testNoUndoForAChangeThatChangedNothing() {
        var undo = AiUndo()
        undo.record(before: "same", after: "same", wasSelection: false)
        XCTAssertNil(undo.change)
        XCTAssertNil(undo.revert(fieldText: "same", textBeforeCursor: "same", hasSelection: false))
    }

    @MainActor
    func testAReplacedSelectionIsUndoneFromTheCursor() async {
        var undo = AiUndo()
        let doc = FakeDocument("hello world")
        undo.record(before: "wrld", after: "world", wasSelection: true, beforeCursor: doc.textBeforeCursor)
        let revert = revertNow(undo, doc)
        XCTAssertEqual(revert, .tail(remove: "world", insert: "wrld"))
        XCTAssertTrue(AiUndoWriter.apply(revert!, to: doc))
        XCTAssertEqual(doc.text, "hello wrld")
    }

    @MainActor
    func testAReplacedSelectionIsNotUndoneOnceTheCursorMoved() async {
        var undo = AiUndo()
        let doc = FakeDocument("hello world")
        undo.record(before: "wrld", after: "world", wasSelection: true, beforeCursor: doc.textBeforeCursor)
        doc.moveCursor(by: -2)
        XCTAssertNil(revertNow(undo, doc))
    }

    @MainActor
    func testUndoWorksWithTibetanAndEmoji() async {
        var undo = AiUndo()
        undo.record(before: "བཀྲ་ཤིས 😀", after: "བཀྲ་ཤིས་བདེ་ལེགས། 😀", wasSelection: false)
        let doc = FakeDocument("བཀྲ་ཤིས་བདེ་ལེགས། 😀")
        XCTAssertTrue(AiUndoWriter.apply(revertNow(undo, doc)!, to: doc))
        XCTAssertEqual(doc.text, "བཀྲ་ཤིས 😀")
    }

    func testClearTakesItAway() {
        var undo = AiUndo()
        undo.record(before: "a", after: "b", wasSelection: false)
        undo.clear()
        XCTAssertNil(undo.revert(fieldText: "b", textBeforeCursor: "b", hasSelection: false))
    }

    func testTheSpanIsTheSmallestEdit() {
        var undo = AiUndo()
        undo.record(before: "the quick brwn fox", after: "the quick brown fox", wasSelection: false)
        let revert = undo.revert(fieldText: "the quick brown fox", textBeforeCursor: "the quick brown fox",
                                 hasSelection: false)
        XCTAssertEqual(revert, .span(range: NSRange(location: 12, length: 1), expected: "o", replacement: ""))
    }

    func testSmallestEditNeverSplitsATibetanStack() {
        // "ཀ" and "ཀྱ" share their first scalar but not their first character.
        let edit = AiUndo.smallestEdit(from: "ཀྱི", to: "ཀི")
        XCTAssertEqual(edit.expected, "ཀྱི")
        XCTAssertEqual(edit.replacement, "ཀི")
        XCTAssertEqual(edit.range, NSRange(location: 0, length: "ཀྱི".utf16.count))
    }

    func testUndoWithASelectionActiveIsRefused() {
        var undo = AiUndo()
        undo.record(before: "teh", after: "the", wasSelection: true, beforeCursor: "the")
        XCTAssertNil(undo.revert(fieldText: "the cat", textBeforeCursor: "the", hasSelection: true))
        undo.record(before: "i has", after: "I have", wasSelection: false)
        XCTAssertNil(undo.revert(fieldText: "I have", textBeforeCursor: "I have", hasSelection: true))
    }

    func testAReplacedSelectionIsNotUndoneAtAnotherCopyOfTheSameText() {
        var undo = AiUndo()
        undo.record(before: "ok", after: "OK", wasSelection: true, beforeCursor: "OK")
        XCTAssertNil(undo.revert(fieldText: "OK, fine OK", textBeforeCursor: "OK, fine OK", hasSelection: false))
    }

    @MainActor
    func testAFieldThatRefusesTheEditIsLeftAsItWas() async {
        var undo = AiUndo()
        undo.record(before: "teh cat", after: "the cat", wasSelection: false)
        let revert = undo.revert(fieldText: "the cat", textBeforeCursor: "the cat", hasSelection: false)!
        // The user typed before the undo ran: the span no longer holds what the AI wrote.
        let doc = FakeDocument("tie cat")
        XCTAssertFalse(AiUndoWriter.apply(revert, to: doc))
        XCTAssertEqual(doc.text, "tie cat")
    }
}
