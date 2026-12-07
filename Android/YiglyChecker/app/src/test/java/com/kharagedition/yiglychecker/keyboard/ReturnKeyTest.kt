package com.kharagedition.yiglychecker.keyboard

import android.view.inputmethod.EditorInfo
import android.text.InputType
import android.view.inputmethod.InputConnection
import com.kharagedition.yiglychecker.keyboard.core.ReturnKey
import com.kharagedition.yiglychecker.keyboard.ime.InputConnectionDocument
import io.mockk.mockk
import io.mockk.verify
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The Return key's one rule for its label and its action (LatinIME's). Regression: a multi-line
 * field with IME_ACTION_SEARCH (the Play Store's search box) showed "search" but typed a line break.
 */
class ReturnKeyTest {

    @Test
    fun constantsMatchTheFramework() {
        assertEquals(EditorInfo.IME_MASK_ACTION, ReturnKey.IME_MASK_ACTION)
        assertEquals(EditorInfo.IME_ACTION_UNSPECIFIED, ReturnKey.IME_ACTION_UNSPECIFIED)
        assertEquals(EditorInfo.IME_ACTION_NONE, ReturnKey.IME_ACTION_NONE)
        assertEquals(EditorInfo.IME_ACTION_GO, ReturnKey.IME_ACTION_GO)
        assertEquals(EditorInfo.IME_ACTION_SEARCH, ReturnKey.IME_ACTION_SEARCH)
        assertEquals(EditorInfo.IME_ACTION_SEND, ReturnKey.IME_ACTION_SEND)
        assertEquals(EditorInfo.IME_ACTION_NEXT, ReturnKey.IME_ACTION_NEXT)
        assertEquals(EditorInfo.IME_ACTION_DONE, ReturnKey.IME_ACTION_DONE)
        assertEquals(EditorInfo.IME_ACTION_PREVIOUS, ReturnKey.IME_ACTION_PREVIOUS)
        assertEquals(EditorInfo.IME_FLAG_NO_ENTER_ACTION, ReturnKey.IME_FLAG_NO_ENTER_ACTION)
    }

    @Test
    fun multiLineSearchFieldSearches() {
        // imeOptions carry no multi-line bit: the action decides, whatever the input type.
        val options = EditorInfo.IME_ACTION_SEARCH
        assertEquals(EditorInfo.IME_ACTION_SEARCH, ReturnKey.editorAction(options))
        assertEquals("search", ReturnKey.label(options))
    }

    @Test
    fun noEnterActionTypesALineBreak() {
        // What an ordinary multi-line TextView sets, whatever action it also names.
        for (action in listOf(EditorInfo.IME_ACTION_SEARCH, EditorInfo.IME_ACTION_SEND, EditorInfo.IME_ACTION_DONE, EditorInfo.IME_ACTION_UNSPECIFIED)) {
            val options = action or EditorInfo.IME_FLAG_NO_ENTER_ACTION
            assertNull(ReturnKey.editorAction(options))
            assertEquals("return", ReturnKey.label(options))
        }
    }

    @Test
    fun noActionTypesALineBreak() {
        for (options in listOf(EditorInfo.IME_ACTION_NONE, EditorInfo.IME_ACTION_UNSPECIFIED, 0)) {
            assertNull(ReturnKey.editorAction(options))
            assertEquals("return", ReturnKey.label(options))
        }
    }

    @Test
    fun everyActionHasItsLabelAndOtherFlagsDoNotMatter() {
        val cases = mapOf(
            EditorInfo.IME_ACTION_GO to "go",
            EditorInfo.IME_ACTION_SEARCH to "search",
            EditorInfo.IME_ACTION_SEND to "send",
            EditorInfo.IME_ACTION_NEXT to "next",
            EditorInfo.IME_ACTION_DONE to "done",
            EditorInfo.IME_ACTION_PREVIOUS to "prev"
        )
        for ((action, label) in cases) {
            val options = action or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            assertEquals(action, ReturnKey.editorAction(options))
            assertEquals(label, ReturnKey.label(options))
        }
    }

    /** Return through the field: the document performs the action or types the line break. */
    private fun pressReturn(inputType: Int, imeOptions: Int): InputConnection {
        val ic: InputConnection = mockk(relaxed = true)
        val info = EditorInfo().apply { this.inputType = inputType; this.imeOptions = imeOptions }
        InputConnectionDocument({ ic }, { info }).insertText("\n")
        return ic
    }

    @Test
    fun returnInAMultiLineSearchBoxPerformsSearch() {
        val ic = pressReturn(InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE, EditorInfo.IME_ACTION_SEARCH)
        verify { ic.performEditorAction(EditorInfo.IME_ACTION_SEARCH) }
        verify(exactly = 0) { ic.commitText(any(), any()) }
    }

    @Test
    fun returnInAnOrdinaryMultiLineFieldTypesALineBreak() {
        val ic = pressReturn(
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE,
            EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_ENTER_ACTION
        )
        verify { ic.commitText("\n", 1) }
        verify(exactly = 0) { ic.performEditorAction(any()) }
    }
}
