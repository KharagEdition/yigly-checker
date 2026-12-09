import Foundation

/// A `TextDocument` over a string the app owns (the in-app editor's text), so Review's Accept,
/// Accept all and Use work on it exactly as they do in the keyboard (`ReviewSession.accept`,
/// `DocumentEditor.replace`). The cursor moves in UTF-16 units and backspace removes one
/// character, like a well-behaved host app; the whole text is always visible.
@MainActor
public final class TextBuffer: TextDocument {
    public private(set) var text: String
    /// UTF-16 offset.
    public private(set) var cursor: Int

    /// The cursor starts at the end of the text.
    public init(_ text: String) {
        self.text = text
        self.cursor = text.utf16.count
    }

    public var textBeforeCursor: String { (text as NSString).substring(to: cursor) }
    public var textAfterCursor: String { (text as NSString).substring(from: cursor) }

    public func moveCursor(by offset: Int) {
        cursor = min(max(0, cursor + offset), text.utf16.count)
    }

    public func deleteBackward() {
        let before = textBeforeCursor
        guard let last = before.last else { return }
        text = String(before.dropLast()) + textAfterCursor
        cursor -= String(last).utf16.count
    }

    public func insertText(_ inserted: String) {
        text = textBeforeCursor + inserted + textAfterCursor
        cursor += inserted.utf16.count
    }

    /// Replaces everything (Use on a rewrite, translation or humanized text of the whole document).
    public func setText(_ newText: String) {
        text = newText
        cursor = newText.utf16.count
    }
}
