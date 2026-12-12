import Foundation
@testable import YiglyCore

/// A document that behaves like a well-behaved host app: the cursor moves in
/// UTF-16 units and backspace removes one grapheme cluster.
@MainActor
class FakeDocument: TextDocument {
    var text: String
    var cursor: Int  // UTF-16

    init(_ text: String, cursorAtEnd: Bool = true) {
        self.text = text
        self.cursor = cursorAtEnd ? (text as NSString).length : 0
    }

    var isEmptyBeforeCursor: Bool { textBeforeCursor.isEmpty }
    var hasSelection: Bool { false }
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
