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
    ///
    /// The host app's cursor and delete semantics are not trusted (they differ
    /// between apps, and some apply a cursor move later): after the move the text
    /// before the cursor must be exactly what we expect, or the move is undone and
    /// nothing is deleted; each delete is checked, and deleting stops at the first
    /// one that removed something else. False then means "not fully applied".
    @discardableResult
    public static func replace(_ range: NSRange, expected: String, with replacement: String,
                               in doc: TextDocument) -> Bool {
        let (text, cursor) = snapshot(of: doc)
        let ns = text as NSString
        guard NSMaxRange(range) <= ns.length,
              ns.substring(with: range).compare(expected) == .orderedSame else { return false }

        // 1. Move the cursor to the end of the range, then check it landed there.
        let end = NSMaxRange(range)
        var moved = 0
        if end > cursor {
            moved = doc.cursorUnits(ns.substring(with: NSRange(location: cursor, length: end - cursor)))
        } else if end < cursor {
            moved = -doc.cursorUnits(ns.substring(with: NSRange(location: end, length: cursor - end)))
        }
        if moved != 0 { doc.moveCursor(by: moved) }
        let prefix = ns.substring(to: range.location)
        let old = ns.substring(with: range)
        guard matches(doc.textBeforeCursor, prefix + old) else {
            if moved != 0 { doc.moveCursor(by: -moved) }
            return false
        }

        // 2. Delete the old span one character at a time, checking each delete.
        var remaining = old
        for _ in 0..<doc.deleteUnits(old) where !remaining.isEmpty {
            doc.deleteBackward()
            remaining.removeLast()
            guard matches(doc.textBeforeCursor, prefix + remaining) else { return false }
        }
        guard remaining.isEmpty else { return false }

        // 3. Type the new one.
        if !replacement.isEmpty { doc.insertText(replacement) }
        return true
    }

    /// The host shows only a window of text near the cursor, which can be shorter or
    /// longer than what we saw, so the two must agree where they overlap. An empty
    /// window while we expect text counts as a mismatch. Compared in UTF-16 units,
    /// not characters, so a window that starts inside a Tibetan stack still matches.
    static func matches(_ actual: String, _ expected: String) -> Bool {
        if actual.isEmpty { return expected.isEmpty }
        return utf16HasSuffix(actual, expected) || utf16HasSuffix(expected, actual)
    }

    private static func utf16HasSuffix(_ text: String, _ suffix: String) -> Bool {
        let a = text.utf16, b = suffix.utf16
        return a.count >= b.count && a.suffix(b.count).elementsEqual(b)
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
