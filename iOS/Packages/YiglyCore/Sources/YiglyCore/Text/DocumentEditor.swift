import Foundation

/// The part of `UITextDocumentProxy` the editor needs, abstracted so the logic
/// can be unit-tested on macOS with a fake document.
///
/// A keyboard only sees text near the cursor, and how many "characters"
/// `adjustTextPosition(byCharacterOffset:)` moves and `deleteBackward()` removes
/// differs between host apps (UTF-16 units vs grapheme clusters, especially
/// for emoji and Tibetan stacks). The two `units` functions make that explicit;
/// calibrate them on a device.
@MainActor
public protocol TextDocument: AnyObject {
    var textBeforeCursor: String { get }
    var textAfterCursor: String { get }
    func moveCursor(by offset: Int)
    func deleteBackward()
    func insertText(_ text: String)

    /// How far `moveCursor` must go to cross `text`.
    func cursorUnits(_ text: String) -> Int
    /// How many `deleteBackward()` calls remove `text`.
    func deleteUnits(_ text: String) -> Int
}

public extension TextDocument {
    func cursorUnits(_ text: String) -> Int { text.utf16.count }
    func deleteUnits(_ text: String) -> Int { text.count }
}

@MainActor
public enum DocumentEditor {

    /// The text the keyboard can currently see, with the cursor's UTF-16 position in it.
    public static func snapshot(of doc: TextDocument) -> (text: String, cursor: Int) {
        let before = doc.textBeforeCursor
        return (before + doc.textAfterCursor, before.utf16.count)
    }

    /// Replaces `range` (UTF-16, relative to `snapshot(of:)`) with `replacement`.
    /// Returns false, changing nothing, if the visible text no longer contains
    /// `expected` at that range (the user typed in between, or the host app
    /// shows a different window of text).
    @discardableResult
    public static func replace(_ range: NSRange, expected: String, with replacement: String,
                               in doc: TextDocument) -> Bool {
        let (text, cursor) = snapshot(of: doc)
        let ns = text as NSString
        guard NSMaxRange(range) <= ns.length,
              ns.substring(with: range).compare(expected) == .orderedSame else { return false }

        // 1. Move the cursor to the end of the range.
        let end = NSMaxRange(range)
        if end > cursor {
            doc.moveCursor(by: doc.cursorUnits(ns.substring(with: NSRange(location: cursor, length: end - cursor))))
        } else if end < cursor {
            doc.moveCursor(by: -doc.cursorUnits(ns.substring(with: NSRange(location: end, length: cursor - end))))
        }
        // 2. Delete the old span, 3. type the new one.
        let old = ns.substring(with: range)
        for _ in 0..<doc.deleteUnits(old) { doc.deleteBackward() }
        if !replacement.isEmpty { doc.insertText(replacement) }
        return true
    }

    /// Replaces everything the keyboard can see (used for "apply all", tone,
    /// humanize and translate when nothing is selected).
    @discardableResult
    public static func replaceAll(expected: String, with replacement: String, in doc: TextDocument) -> Bool {
        let (text, _) = snapshot(of: doc)
        return replace(NSRange(location: 0, length: (text as NSString).length),
                       expected: expected, with: replacement, in: doc)
    }
}
