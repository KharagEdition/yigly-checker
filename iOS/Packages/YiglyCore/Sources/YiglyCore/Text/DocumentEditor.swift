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
    /// The app said that nothing is before the cursor. False when there is text, and when the app
    /// gave no answer: `textBeforeCursor` is then "" although the field may hold text.
    var isEmptyBeforeCursor: Bool { get }
    /// Text is selected: the next `deleteBackward` removes it and nothing before it.
    var hasSelection: Bool { get }
    func moveCursor(by offset: Int)
    func deleteBackward()
    func insertText(_ text: String)

    /// How far `moveCursor` must go to cross `text`.
    func cursorUnits(_ text: String) -> Int
    /// How many `deleteBackward()` calls remove `text`.
    func deleteUnits(_ text: String) -> Int
}

public extension TextDocument {
    var isEmptyBeforeCursor: Bool { textBeforeCursor.isEmpty }
    var hasSelection: Bool { false }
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
    /// nothing is deleted. Each delete must remove part of the old span (a grapheme,
    /// or one scalar of a Tibetan stack: hosts differ); if one removes anything else
    /// or nothing, what was deleted so far is typed back, the cursor goes back, and
    /// the result is false.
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

        // 2. Delete the old span. After each delete, find how much of `prefix + old`
        //    is still before the cursor (`kept`, UTF-16 units): it must shrink, and
        //    stay inside the old span. Otherwise type back everything removed
        //    (also from the prefix, if the host deleted too much) and put the cursor back.
        let all = Array(prefix.utf16) + Array(old.utf16)
        let prefixLength = all.count - old.utf16.count
        var kept = all.count
        var before = Array(doc.textBeforeCursor.utf16)
        while kept > prefixLength {
            doc.deleteBackward()
            let now = Array(doc.textBeforeCursor.utf16)
            // A delete that changed nothing (or that the host reports late) is not progress.
            let found = now == before ? nil
                : stride(from: kept - 1, through: max(0, kept - maxUnitsPerDelete), by: -1)
                    .first { matches(now, all[0..<$0]) }
            before = now
            guard let found, found >= prefixLength else {
                let removed = String(decoding: all[(found ?? kept)...], as: UTF16.self)
                if !removed.isEmpty { doc.insertText(removed) }
                if moved != 0 { doc.moveCursor(by: -moved) }
                return false
            }
            kept = found
        }

        // 3. Type the new one.
        if !replacement.isEmpty { doc.insertText(replacement) }
        return true
    }

    /// The host shows only a window of text near the cursor, which can be shorter or
    /// longer than what we saw, so the two must agree where they overlap. An empty
    /// window while we expect text counts as a mismatch. Compared in UTF-16 units,
    /// not characters, so a window that starts inside a Tibetan stack still matches.
    static func matches(_ actual: String, _ expected: String) -> Bool {
        matches(Array(actual.utf16), Array(expected.utf16)[...])
    }

    static func matches(_ actual: [UInt16], _ expected: ArraySlice<UInt16>) -> Bool {
        if actual.isEmpty { return expected.isEmpty }
        let n = min(actual.count, expected.count)
        return actual.suffix(n).elementsEqual(expected.suffix(n))
    }

    /// The most one `deleteBackward()` may remove (a word, in hosts that delete by word).
    static let maxUnitsPerDelete = 64

    /// Deletes `word` from just before the cursor, one `deleteBackward()` at a time, until the
    /// text before the cursor no longer ends with it. Each delete is checked: hosts remove a
    /// whole Tibetan stack, or one scalar of it, per backspace, so a fixed count of graphemes
    /// either leaves part of the word or eats into the text before it (audit KBD-6).
    /// Returns false when the text before the cursor doesn't end with `word`, or when a delete
    /// made no progress or removed more than the word; then what was removed is typed back.
    @discardableResult
    public static func deleteBeforeCursor(_ word: String, in doc: TextDocument) -> Bool {
        let all = Array(doc.textBeforeCursor.utf16)
        let target = Array(word.utf16)
        guard !target.isEmpty else { return true }
        guard all.count >= target.count, all.suffix(target.count).elementsEqual(target) else { return false }
        let prefixLength = all.count - target.count
        var kept = all.count
        var before = all
        // Each delete must remove at least one unit, so this many is always enough.
        for _ in 0..<target.count where kept > prefixLength {
            doc.deleteBackward()
            let now = Array(doc.textBeforeCursor.utf16)
            let found = now == before ? nil
                : stride(from: kept - 1, through: max(0, kept - maxUnitsPerDelete), by: -1)
                    .first { matches(now, all[0..<$0]) }
            before = now
            guard let found, found >= prefixLength else {
                let removed = String(decoding: all[(found ?? kept)...], as: UTF16.self)
                if !removed.isEmpty { doc.insertText(removed) }
                return false
            }
            kept = found
        }
        return kept == prefixLength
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
