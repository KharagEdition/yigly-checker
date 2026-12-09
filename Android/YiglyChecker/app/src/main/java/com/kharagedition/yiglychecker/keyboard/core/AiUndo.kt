package com.kharagedition.yiglychecker.keyboard.core

import com.kharagedition.yiglychecker.assistant.TextEdit

/**
 * The toolbar's undo after the ✨ panel changed the field (a fix accepted, a rewrite or translation
 * used). Plain Kotlin so the rules are unit-tested:
 *
 * - several AI changes in a row are undone together, back to what the user wrote;
 * - undo is offered only while the field still holds exactly what the AI left (typing anything, or
 *   another field, takes it away), so it never overwrites the user's own later edits;
 * - never while the user has text selected (a delete would take the selection first);
 * - a replaced selection is put back only with the cursor exactly where the AI's text ended.
 * - after one undo it is gone (no redo).
 *
 * Held in memory only.
 */
class AiUndo {
    /** [cursor]: for a replaced selection, the cursor's UTF-16 position in the field right after the edit. */
    data class Change(val before: String, val after: String, val wasSelection: Boolean, val cursor: Int? = null)

    /** How to put the text back. */
    sealed interface Revert {
        /** The whole field is still [TextEdit.before]: replace the changed span. */
        data class Span(val edit: TextEdit) : Revert
        /** A selection was replaced and the cursor sits right after it: delete [remove] (UTF-16), type [insert]. */
        data class Tail(val remove: String, val insert: String) : Revert
    }

    var change: Change? = null
        private set

    /** The panel wrote [after] where [before] was (the whole field, or the selection). */
    fun record(before: String, after: String, wasSelection: Boolean, cursor: Int? = null) {
        val previous = change
        val next = if (previous != null && previous.wasSelection == wasSelection && previous.after == before) {
            previous.copy(after = after, cursor = cursor)
        } else {
            Change(before, after, wasSelection, cursor)
        }
        change = if (next.before == next.after) null else next
    }

    /**
     * What undo would do given the field now, or null when the field changed since the AI's edit.
     * [cursor] is the cursor's UTF-16 position in the field (null when the field cannot say);
     * [hasSelection] is true while the user has text selected.
     */
    fun revert(fieldText: String, textBeforeCursor: String, cursor: Int?, hasSelection: Boolean): Revert? {
        val c = change ?: return null
        if (hasSelection) return null
        return if (c.wasSelection) {
            val sameSpot = c.cursor != null && cursor == c.cursor
            if (c.after.isNotEmpty() && sameSpot && textBeforeCursor.endsWith(c.after)) Revert.Tail(c.after, c.before) else null
        } else {
            if (fieldText == c.after) Revert.Span(TextEdit.between(c.after, c.before)) else null
        }
    }

    fun clear() { change = null }
}
