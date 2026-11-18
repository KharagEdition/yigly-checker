package com.kharagedition.yiglychecker.keyboard

import android.view.inputmethod.ExtractedText
import android.view.inputmethod.InputConnection
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.keyboard.ime.InputConnectionDocument
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import io.mockk.verifyOrder
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** KBD-7: the ✨ panel replaces only the changed span, in one batch edit, never the whole field. */
class ReplaceSpanTest {

    private fun connection(text: String, cursor: Int, commitWorks: Boolean = true): InputConnection = mockk(relaxed = true) {
        every { setSelection(any(), any()) } returns true
        every { commitText(any(), any()) } returns commitWorks
        every { getExtractedText(any(), 0) } returns ExtractedText().apply {
            this.text = text
            startOffset = 0
            selectionStart = cursor
            selectionEnd = cursor
        }
    }

    private fun document(ic: InputConnection) = InputConnectionDocument({ ic }, { null })

    @Test
    fun onlyTheSpanIsReplacedAndTheCursorStays() {
        val text = "She dont like teh cat"
        val ic = connection(text, cursor = text.length)
        assertTrue(document(ic).replaceSpan(TextEdit(text, 14, 17, "the")))
        verifyOrder {
            ic.beginBatchEdit()
            ic.setSelection(14, 17)
            ic.commitText("the", 1)
            ic.setSelection(text.length, text.length)
            ic.endBatchEdit()
        }
        verify(exactly = 0) { ic.commitText(text.replace("teh", "the"), any()) }
    }

    @Test
    fun cursorAfterTheSpanMovesWithIt() {
        val text = "dont go"
        val ic = connection(text, cursor = 7)
        assertTrue(document(ic).replaceSpan(TextEdit(text, 0, 4, "don't")))
        verify { ic.setSelection(8, 8) }
    }

    @Test
    fun changedFieldWritesNothing() {
        val ic = connection("She dont like teh cats", cursor = 0)
        assertFalse(document(ic).replaceSpan(TextEdit("She dont like teh cat", 14, 17, "the")))
        verify(exactly = 0) { ic.commitText(any(), any()) }
    }

    @Test
    fun refusedCommitIsReported() {
        val text = "teh"
        val ic = connection(text, cursor = 3, commitWorks = false)
        assertFalse(document(ic).replaceSpan(TextEdit(text, 0, 3, "the")))
        verify { ic.endBatchEdit() }
    }
}
