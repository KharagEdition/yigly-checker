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
    fun `out of range offsets do not crash and do not splice the fix into the text`() {
        val w = issue(50, 60, "x", "y").wordChange("short")
        assertEquals("x", w.before)
        assertEquals("y", w.after)
    }

    // ── Offsets that do not match the text (the "iosiOS" / "canyouu" cards) ──

    private fun issueN(id: Int, start: Int, end: Int, original: String, replacement: String) =
        ReviewIssue(id, IssueType.SPELLING, start, end, original, replacement, "")

    @Test
    fun `a fix whose offset drifted is shown where its word really is`() {
        val text = "can u work on ios  app."
        // Off by two, as if two characters had moved: the API says 16..19 but "ios" is at 14..17.
        val w = issueN(0, 16, 19, "ios", "iOS").wordChange(text)
        assertEquals("ios", w.before)
        assertEquals("iOS", w.after)
        assertEquals(14, w.start)
    }

    @Test
    fun `a fix whose word is gone shows the bare change instead of splicing it in`() {
        val text = "nothing to see here"
        val w = issueN(0, 3, 6, "ios", "iOS").wordChange(text)
        assertEquals("ios", w.before)
        assertEquals("iOS", w.after)
    }

    @Test
    fun `anchoring moves drifted fixes onto their words and drops lost or overlapping ones`() {
        val text = "so qe can have other friends doing test on ios."
        val issues = listOf(
            issueN(0, 5, 7, "qe", "we"),          // drifted by +2
            issueN(1, 40, 43, "ios", "iOS"),      // drifted by -3
            issueN(2, 10, 15, "zzz", "yyy"),      // not in the text
            issueN(3, 3, 5, "qe", "we")           // the same word again
        )
        val anchored = ReviewIssue.anchor(issues, text)
        assertEquals(listOf(0, 1), anchored.map { it.id })
        assertEquals(3, anchored[0].start)
        assertEquals("qe", text.substring(anchored[0].start, anchored[0].end))
        assertEquals("ios", text.substring(anchored[1].start, anchored[1].end))
    }

    @Test
    fun `the nearest occurrence wins when a word appears twice`() {
        val text = "on ios and on ios"
        val r = issueN(0, 13, 16, "ios", "iOS").locateIn(text)
        assertEquals(14, r!!.first)
    }
}
