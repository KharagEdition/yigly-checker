package com.kharagedition.yiglychecker.keyboard.core

// Port of YiglyCore/Text/DocumentEditor.swift.

/**
 * The part of the input connection the keyboard needs, abstracted so the logic can be unit-tested
 * with a fake document.
 *
 * A keyboard only sees text near the cursor. On Android the document works in UTF-16 units for the
 * cursor and deletes one code point per [deleteBackward] (so a vowel sign or a subjoined letter
 * comes off on its own, as on the stock Tibetan keyboards).
 */
interface TextDocument {
    val textBeforeCursor: String
    val textAfterCursor: String
    /**
     * The app said that nothing is before the cursor. False when there is text, and when the app gave
     * no answer (the field is not connected yet, or it did not answer in time): [textBeforeCursor] is
     * then "" although the field may hold text. One question with one answer, never "did you answer?"
     * next to an earlier "": an app that was busy for the first and quick for the second would pass
     * for an empty field.
     */
    val isEmptyBeforeCursor: Boolean get() = textBeforeCursor.isEmpty()
    /** Text is selected: the next [deleteBackward] removes it and nothing before it. */
    val hasSelection: Boolean get() = false
    fun moveCursor(offset: Int)
    fun deleteBackward()
    fun insertText(text: String)

    /** How far [moveCursor] must go to cross [text]. */
    fun cursorUnits(text: String): Int = text.length

    /** How many [deleteBackward] calls remove [text]. */
    fun deleteUnits(text: String): Int = text.codePointCount(0, text.length)
}

object DocumentEditor {
    data class Snapshot(val text: String, val cursor: Int)

    /** The text the keyboard can currently see, with the cursor's UTF-16 position in it. */
    fun snapshot(doc: TextDocument): Snapshot {
        val before = doc.textBeforeCursor
        return Snapshot(before + doc.textAfterCursor, before.length)
    }

    /**
     * Replaces [start, end) (UTF-16, relative to [snapshot]) with [replacement]. Returns false,
     * changing nothing, if the visible text no longer contains [expected] at that range.
     */
    fun replace(start: Int, end: Int, expected: String, replacement: String, doc: TextDocument): Boolean {
        val (text, cursor) = snapshot(doc)
        if (end > text.length || start > end || text.substring(start, end) != expected) return false
        if (end > cursor) doc.moveCursor(doc.cursorUnits(text.substring(cursor, end)))
        else if (end < cursor) doc.moveCursor(-doc.cursorUnits(text.substring(end, cursor)))
        val old = text.substring(start, end)
        repeat(doc.deleteUnits(old)) { doc.deleteBackward() }
        if (replacement.isNotEmpty()) doc.insertText(replacement)
        return true
    }

    /** Replaces everything the keyboard can see. */
    fun replaceAll(expected: String, replacement: String, doc: TextDocument): Boolean {
        val (text, _) = snapshot(doc)
        return replace(0, text.length, expected, replacement, doc)
    }
}
