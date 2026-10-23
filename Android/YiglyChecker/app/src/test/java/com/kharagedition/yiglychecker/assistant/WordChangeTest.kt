package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.domain.model.IssueType
import org.junit.Assert.assertEquals
import org.junit.Test

class WordChangeTest {

    private fun issue(start: Int, end: Int, original: String, replacement: String) =
        ReviewIssue(0, IssueType.SPELLING, start, end, original, replacement, "")

    @Test
    fun `an inserted apostrophe shows the whole word`() {
        val text = "She dont like it"
        val w = issue(7, 7, "", "'").wordChange(text) // the API reports only the apostrophe
        assertEquals("dont", w.before)
        assertEquals("don't", w.after)
        assertEquals(4, w.start)
        assertEquals(8, w.end)
    }

    @Test
    fun `a replaced word is shown as is`() {
        val text = "like teh cat"
        val w = issue(5, 8, "teh", "the").wordChange(text)
        assertEquals("teh", w.before)
        assertEquals("the", w.after)
    }

    @Test
    fun `a change inside a word expands to the word`() {
        val text = "a recieve b"
        val w = issue(5, 7, "ie", "ei").wordChange(text)
        assertEquals("recieve", w.before)
        assertEquals("receive", w.after)
    }

    @Test
    fun `a tibetan tsheg insertion expands to the syllable group`() {
        val text = "ཁྱེད་རངསྐུ་གཟུགས་"
        val at = text.indexOf("རང") + 2 // right after རང
        val w = issue(at, at, "", "་").wordChange(text)
        assertEquals("རངསྐུ", w.before)
        assertEquals("རང་སྐུ", w.after)
    }

    @Test
    fun `punctuation ends a word`() {
        val text = "Hello, wrold!"
        val w = issue(7, 12, "wrold", "world").wordChange(text)
        assertEquals("wrold", w.before)
        assertEquals("world", w.after)
    }

    @Test
    fun `out of range offsets do not crash`() {
        val w = issue(50, 60, "x", "y").wordChange("short")
        assertEquals("shorty", w.after)
    }
}
