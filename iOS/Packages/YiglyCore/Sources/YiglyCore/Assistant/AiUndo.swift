import Foundation

/// The bar's undo after the ✨ panel changed the field (a fix accepted, a rewrite, translation or
/// reply used) — K7, port of Android's `AiUndo.kt`. Plain Swift so the rules are unit-tested:
///
/// - several AI changes in a row are undone together, back to what the user wrote;
/// - undo is offered only while the field still holds exactly what the AI left (typing anything,
///   or another field, takes it away), so it never overwrites the user's own later edits;
/// - never while the user has text selected (typing would replace the selection first);
/// - a replaced selection is put back only with the text before the cursor exactly as the AI left
///   it (iOS gives no absolute cursor position, so the text before the cursor stands in for it);
/// - after one undo it is gone (no redo).
///
/// Held in memory only.
public struct AiUndo: Sendable {
    public struct Change: Equatable, Sendable {
        /// The visible text (or the selection) before the panel's first change in the run.
        public let before: String
        /// The visible text (or what replaced the selection) after the last change.
        public let after: String
        public let wasSelection: Bool
        /// For a replaced selection: `textBeforeCursor` right after the edit.
        public let beforeCursor: String?
    }

    /// How to put the text back.
    public enum Revert: Equatable, Sendable {
        /// The visible text is still the AI's: replace `range` (UTF-16, in the visible text), which
        /// holds `expected`, with `replacement`.
        case span(range: NSRange, expected: String, replacement: String)
        /// A selection was replaced and the cursor sits right after it: delete `remove`, type `insert`.
        case tail(remove: String, insert: String)
    }

    public private(set) var change: Change?

    public init() {}

    /// The panel wrote `after` where `before` was (the visible text, or the selection).
    /// `beforeCursor`: for a selection, the text before the cursor right after the edit.
    public mutating func record(before: String, after: String, wasSelection: Bool, beforeCursor: String? = nil) {
        let next: Change
        if let previous = change, previous.wasSelection == wasSelection, previous.after == before {
            next = Change(before: previous.before, after: after, wasSelection: wasSelection, beforeCursor: beforeCursor)
        } else {
            next = Change(before: before, after: after, wasSelection: wasSelection, beforeCursor: beforeCursor)
        }
        change = next.before == next.after ? nil : next
    }

    /// What undo would do given the field now, or nil when the field changed since the AI's edit.
    public func revert(fieldText: String, textBeforeCursor: String, hasSelection: Bool) -> Revert? {
        guard let change, !hasSelection else { return nil }
        if change.wasSelection {
            guard !change.after.isEmpty, let recorded = change.beforeCursor, textBeforeCursor == recorded,
                  textBeforeCursor.hasSuffix(change.after) else { return nil }
            return .tail(remove: change.after, insert: change.before)
        }
        guard fieldText == change.after else { return nil }
        let edit = Self.smallestEdit(from: change.after, to: change.before)
        return .span(range: edit.range, expected: edit.expected, replacement: edit.replacement)
    }

    public mutating func clear() { change = nil }

    /// The smallest span of `old` to replace to get `new`: the common start and end are kept, cut
    /// at whole characters (a Tibetan stack or an emoji is never split). `range` is UTF-16 in `old`.
    public static func smallestEdit(from old: String, to new: String) -> (range: NSRange, expected: String, replacement: String) {
        let a = Array(old), b = Array(new)
        var start = 0
        while start < a.count, start < b.count, a[start] == b[start] { start += 1 }
        var endA = a.count, endB = b.count
        while endA > start, endB > start, a[endA - 1] == b[endB - 1] { endA -= 1; endB -= 1 }
        let prefix = String(a[0..<start])
        let expected = String(a[start..<endA])
        let replacement = String(b[start..<endB])
        return (NSRange(location: prefix.utf16.count, length: expected.utf16.count), expected, replacement)
    }
}

/// Writes an `AiUndo.Revert` into the field, checked the same way as the panel's own edits.
@MainActor
public enum AiUndoWriter {
    /// False, after putting back anything it removed, when the field did not take the edit.
    @discardableResult
    public static func apply(_ revert: AiUndo.Revert, to doc: TextDocument) -> Bool {
        switch revert {
        case .span(let range, let expected, let replacement):
            return DocumentEditor.replace(range, expected: expected, with: replacement, in: doc)
        case .tail(let remove, let insert):
            guard DocumentEditor.deleteBeforeCursor(remove, in: doc) else { return false }
            if !insert.isEmpty { doc.insertText(insert) }
            return true
        }
    }
}
