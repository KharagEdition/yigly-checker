package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.keyboard.core.AiUndo
import com.kharagedition.yiglychecker.keyboard.core.DocumentEditor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** K7: the toolbar's undo after the ✨ panel changed the text. */
class AiUndoTest {
    private val undo = AiUndo()

    /** Applies [revert] to [doc] the way the keyboard does. */
    private fun apply(revert: AiUndo.Revert, doc: FakeDocument) {
        when (revert) {
            is AiUndo.Revert.Span -> {
                val e = revert.edit
                assertTrue(DocumentEditor.replace(e.start, e.end, e.before.substring(e.start, e.end), e.replacement, doc))
            }
            is AiUndo.Revert.Tail -> {
                repeat(doc.deleteUnits(revert.remove)) { doc.deleteBackward() }
                doc.insertText(revert.insert)
            }
        }
    }

    @Test
    fun undoPutsBackTheWholeFieldAfterARewrite() {
        undo.record("i has a apple", "I have an apple.", wasSelection = false)
        val doc = FakeDocument("I have an apple.")
        val revert = undo.revert(doc.text, doc.textBeforeCursor, doc.cursor, hasSelection = false)!!
        apply(revert, doc)
        assertEquals("i has a apple", doc.text)
    }

    @Test
    fun severalChangesInARowAreUndoneTogether() {
        undo.record("i has a apple", "I has a apple", wasSelection = false)
        undo.record("I has a apple", "I have a apple", wasSelection = false)
        undo.record("I have a apple", "I have an apple", wasSelection = false)
        assertEquals("i has a apple", undo.change?.before)
        val doc = FakeDocument("I have an apple")
        apply(undo.revert(doc.text, doc.textBeforeCursor, doc.cursor, hasSelection = false)!!, doc)
        assertEquals("i has a apple", doc.text)
    }

    @Test
    fun anUnrelatedChangeStartsAFreshUndo() {
        undo.record("one", "One", wasSelection = false)
        undo.record("something else", "Something else", wasSelection = false)
        assertEquals("something else", undo.change?.before)
    }

    @Test
    fun noUndoOnceTheUserTypedMore() {
        undo.record("teh cat", "the cat", wasSelection = false)
        assertNull(undo.revert("the cat sat", "the cat sat", 11, hasSelection = false))
    }

    @Test
    fun noUndoForAChangeThatChangedNothing() {
        undo.record("same", "same", wasSelection = false)
        assertNull(undo.change)
        assertNull(undo.revert("same", "same", 4, hasSelection = false))
    }

    @Test
    fun aReplacedSelectionIsUndoneFromTheCursor() {
        // "hello wrld|" had "wrld" selected and the panel wrote "world".
        undo.record("wrld", "world", wasSelection = true, cursor = 11)
        val doc = FakeDocument("hello world")
        val revert = undo.revert(doc.text, doc.textBeforeCursor, doc.cursor, hasSelection = false)
        assertEquals(AiUndo.Revert.Tail("world", "wrld"), revert)
        apply(revert!!, doc)
        assertEquals("hello wrld", doc.text)
    }

    @Test
    fun aReplacedSelectionIsNotUndoneOnceTheCursorMoved() {
        undo.record("wrld", "world", wasSelection = true, cursor = 11)
        val doc = FakeDocument("hello world")
        doc.moveCursor(-3)
        assertNull(undo.revert(doc.text, doc.textBeforeCursor, doc.cursor, hasSelection = false))
    }

    @Test
    fun undoWorksWithTibetanAndEmoji() {
        undo.record("བཀྲ་ཤིས 😀", "བཀྲ་ཤིས་བདེ་ལེགས། 😀", wasSelection = false)
        val doc = FakeDocument("བཀྲ་ཤིས་བདེ་ལེགས། 😀")
        apply(undo.revert(doc.text, doc.textBeforeCursor, doc.cursor, hasSelection = false)!!, doc)
        assertEquals("བཀྲ་ཤིས 😀", doc.text)
    }

    @Test
    fun clearTakesItAway() {
        undo.record("a", "b", wasSelection = false)
        undo.clear()
        assertNull(undo.revert("b", "b", 1, hasSelection = false))
    }

    @Test
    fun theSpanIsTheSmallestEdit() {
        undo.record("the quick brwn fox", "the quick brown fox", wasSelection = false)
        val revert = undo.revert("the quick brown fox", "the quick brown fox", 19, hasSelection = false) as AiUndo.Revert.Span
        assertEquals(TextEdit.between("the quick brown fox", "the quick brwn fox"), revert.edit)
    }

    @Test
    fun undoWithASelectionActiveIsRefused() {
        undo.record("teh", "the", wasSelection = true, cursor = 3)
        assertNull(undo.revert("the cat", "the", 3, hasSelection = true))
        undo.record("i has", "I have", wasSelection = false)
        assertNull(undo.revert("I have", "I have", 6, hasSelection = true))
    }

    @Test
    fun aReplacedSelectionIsNotUndoneAtAnotherCopyOfTheSameText() {
        // "OK" replaced a selection ending at 2; later the cursor sits after another "OK" at 9.
        undo.record("ok", "OK", wasSelection = true, cursor = 2)
        assertNull(undo.revert("OK, fine OK", "OK, fine OK", 11, hasSelection = false))
        assertEquals(AiUndo.Revert.Tail("OK", "ok"), undo.revert("OK, fine OK", "OK", 2, hasSelection = false))
    }

    @Test
    fun aReplacedSelectionWithoutAKnownCursorIsNotUndone() {
        undo.record("wrld", "world", wasSelection = true, cursor = null)
        assertNull(undo.revert("hello world", "hello world", null, hasSelection = false))
    }

    @Test
    fun theTailIsMeasuredInUtf16SoAVariationSelectorEmojiKeepsTheTextBeforeIt() {
        // One backspace removes ❤ and U+FE0F together, so the revert gives UTF-16 units, not presses.
        val text = "Hi! Love you ❤️"
        undo.record("love u", "Love you ❤️", wasSelection = true, cursor = text.length)
        val tail = undo.revert(text, text, text.length, hasSelection = false) as AiUndo.Revert.Tail
        assertEquals("Love you ❤️".length, tail.remove.length)
        assertEquals("Hi! love u", text.substring(0, text.length - tail.remove.length) + tail.insert)
    }
}
