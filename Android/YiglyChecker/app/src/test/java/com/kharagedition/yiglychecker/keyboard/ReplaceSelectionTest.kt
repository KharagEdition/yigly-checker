package com.kharagedition.yiglychecker.keyboard

import android.view.inputmethod.ExtractedText
import android.view.inputmethod.InputConnection
import com.kharagedition.yiglychecker.keyboard.ime.InputConnectionDocument
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** AND-6: a result for a selection is typed only over that same selection. */
class ReplaceSelectionTest {

    private fun connection(selected: String?): InputConnection = mockk(relaxed = true) {
        every { getSelectedText(0) } returns selected
        every { commitText(any(), any()) } returns true
        every { getExtractedText(any(), 0) } returns ExtractedText().apply {
            startOffset = 0
            selectionStart = 13
            selectionEnd = 13
        }
    }

    private fun document(ic: InputConnection) = InputConnectionDocument({ ic }, { null })

    @Test
    fun selectionChangedWhileInFlightWritesNothing() {
        val ic = connection(selected = "another sentence")
        assertFalse(document(ic).replaceSelection(expected = "teh cat", replacement = "the cat"))
        verify(exactly = 0) { ic.commitText(any(), any()) }
    }

    @Test
    fun selectionGoneWritesNothing() {
        val ic = connection(selected = null)
        assertFalse(document(ic).replaceSelection(expected = "teh cat", replacement = "the cat"))
        verify(exactly = 0) { ic.commitText(any(), any()) }
    }

    @Test
    fun sameSelectionIsReplacedAndStaysSelected() {
        val ic = connection(selected = "teh cat")
        assertTrue(document(ic).replaceSelection(expected = "teh cat", replacement = "the cat"))
        verify { ic.commitText("the cat", 1) }
        verify { ic.setSelection(6, 13) }
    }
}
