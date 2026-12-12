package com.kharagedition.yiglychecker.keyboard.ime

import android.view.inputmethod.EditorInfo
import android.view.inputmethod.ExtractedTextRequest
import android.view.inputmethod.InputConnection
import com.kharagedition.yiglychecker.keyboard.core.ReturnKey
import com.kharagedition.yiglychecker.keyboard.core.TextDocument

/**
 * The field being edited, seen through the current `InputConnection` as the core's [TextDocument]
 * (the Android counterpart of iOS `ProxyDocument` over `UITextDocumentProxy`).
 *
 * - The cursor moves in UTF-16 units; backspace removes one code point, so a vowel sign or a
 *   subjoined letter comes off on its own.
 * - Inserting "\n" performs the field's editor action (Search, Send, Go…) when it has one, as the
 *   Return key does on the stock keyboard.
 */
class InputConnectionDocument(
    private val connection: () -> InputConnection?,
    private val editorInfo: () -> EditorInfo?
) : TextDocument {
    private companion object {
        /** How much context the engines look at (the iOS proxy also sees a window, not the field). */
        const val LOOKBACK = 1000
        const val LOOKAHEAD = 1000
    }

    override val textBeforeCursor: String
        get() = connection()?.getTextBeforeCursor(LOOKBACK, 0)?.toString() ?: ""

    override val isEmptyBeforeCursor: Boolean
        get() = connection()?.getTextBeforeCursor(1, 0)?.isEmpty() == true

    override val textAfterCursor: String
        get() = connection()?.getTextAfterCursor(LOOKAHEAD, 0)?.toString() ?: ""

    /** The text the user selected in the field, if any. */
    val selectedText: String?
        get() = connection()?.getSelectedText(0)?.toString()?.takeIf { it.isNotEmpty() }

    override val hasSelection: Boolean get() = selectedText != null

    override fun moveCursor(offset: Int) {
        val ic = connection() ?: return
        val extracted = ic.getExtractedText(ExtractedTextRequest(), 0)
        val position = if (extracted != null) extracted.startOffset + extracted.selectionEnd
        else ic.getTextBeforeCursor(Int.MAX_VALUE / 2, 0)?.length ?: return
        val target = maxOf(0, position + offset)
        ic.setSelection(target, target)
    }

    override fun deleteBackward() {
        val ic = connection() ?: return
        // Delete the selection first, as a backspace does.
        val selected = ic.getSelectedText(0)
        if (!selected.isNullOrEmpty()) { ic.commitText("", 1); return }
        val before = ic.getTextBeforeCursor(2, 0)?.toString() ?: return
        if (before.isEmpty()) return
        val last = before.codePointBefore(before.length)
        // An emoji with a variation selector (heart + U+FE0F) goes in one press.
        if (last == 0xFE0F) {
            val two = ic.getTextBeforeCursor(3, 0)?.toString() ?: before
            ic.deleteSurroundingText(if (two.length >= 2) 1 + Character.charCount(two.codePointBefore(two.length - 1)) else 1, 0)
            return
        }
        ic.deleteSurroundingText(Character.charCount(last), 0)
    }

    override fun insertText(text: String) {
        val ic = connection() ?: return
        if (text == "\n") {
            val action = editorAction()
            if (action != null) { ic.performEditorAction(action); return }
        }
        ic.commitText(text, 1)
    }

    /** The editor action the Return key should perform, or null to insert a line break ([ReturnKey]). */
    private fun editorAction(): Int? {
        val info = editorInfo() ?: return null
        return ReturnKey.editorAction(info.imeOptions)
    }

    /** The cursor's UTF-16 position in the whole field, or null when the editor does not say. */
    val cursorPosition: Int?
        get() {
            val extracted = connection()?.getExtractedText(ExtractedTextRequest(), 0) ?: return null
            return extracted.startOffset + extracted.selectionEnd
        }

    /**
     * Replaces the [remove] right before the cursor with [insert] in one edit, if it is still there
     * and nothing is selected. Measured in UTF-16 units, not key presses (an emoji with U+FE0F goes
     * in one backspace, so counting presses would eat a character of the user's text).
     */
    fun replaceBeforeCursor(remove: String, insert: String): Boolean {
        val ic = connection() ?: return false
        ic.beginBatchEdit()
        try {
            if (!ic.getSelectedText(0).isNullOrEmpty()) return false
            if (ic.getTextBeforeCursor(remove.length, 0)?.toString() != remove) return false
            ic.deleteSurroundingText(remove.length, 0)
            ic.commitText(insert, 1)
            return true
        } finally {
            ic.endBatchEdit()
        }
    }

    // MARK: Whole-field access for the ✨ panel

    /** The whole field's text, or the window around the cursor when the app won't give the whole field. */
    fun visibleText(): String {
        val ic = connection() ?: return ""
        val extracted = ic.getExtractedText(ExtractedTextRequest(), 0)
        return extracted?.text?.toString() ?: (textBeforeCursor + textAfterCursor)
    }

    /**
     * Replaces the whole field with [replacement], in one edit, if it still holds [expected].
     * Returns false, changing nothing, when the text changed in between.
     */
    fun replaceWhole(expected: String, replacement: String): Boolean {
        val ic = connection() ?: return false
        val extracted = ic.getExtractedText(ExtractedTextRequest(), 0)
        if (extracted != null) {
            if (extracted.text?.toString() != expected) return false
            ic.beginBatchEdit()
            ic.setSelection(extracted.startOffset, extracted.startOffset + expected.length)
            ic.commitText(replacement, 1)
            ic.endBatchEdit()
            return true
        }
        // No extracted text: edit the window we can see, key by key.
        return com.kharagedition.yiglychecker.keyboard.core.DocumentEditor.replaceAll(expected, replacement, this)
    }

    /**
     * Writes [edit] into the field: only [TextEdit.start, TextEdit.end) of the field is replaced, in
     * one batch edit, and only if the field still holds [TextEdit.before]. The cursor stays where it
     * was (moved by the change when it was after it). Returns false, changing nothing, when the text
     * changed in between or the app refused the edit.
     */
    fun replaceSpan(edit: com.kharagedition.yiglychecker.assistant.TextEdit): Boolean {
        val ic = connection() ?: return false
        val extracted = ic.getExtractedText(ExtractedTextRequest(), 0)
        if (extracted == null) {
            // No extracted text: edit the window we can see, key by key, if it is the same text.
            val visible = textBeforeCursor + textAfterCursor
            if (visible != edit.before) return false
            return com.kharagedition.yiglychecker.keyboard.core.DocumentEditor.replace(
                edit.start, edit.end, edit.before.substring(edit.start, edit.end), edit.replacement, this
            )
        }
        if (extracted.text?.toString() != edit.before) return false
        val base = extracted.startOffset
        val cursor = extracted.selectionEnd
        val delta = edit.replacement.length - (edit.end - edit.start)
        val newCursor = when {
            cursor >= edit.end -> cursor + delta
            cursor <= edit.start -> cursor
            else -> edit.start + edit.replacement.length
        }
        ic.beginBatchEdit()
        try {
            if (!ic.setSelection(base + edit.start, base + edit.end)) return false
            if (!ic.commitText(edit.replacement, 1)) return false
            ic.setSelection(base + newCursor, base + newCursor)
        } finally {
            ic.endBatchEdit()
        }
        return true
    }

    /**
     * Types [replacement] over the selection if it still is [expected]. Returns false, changing
     * nothing, when the user selected something else (or nothing) while the result was on its way.
     * The selection is gone afterwards, so a second fix to the same text is refused rather than
     * typed in again at the cursor.
     */
    fun replaceSelection(expected: String, replacement: String): Boolean {
        val ic = connection() ?: return false
        if (ic.getSelectedText(0)?.toString() != expected) return false
        return ic.commitText(replacement, 1)
    }
}
