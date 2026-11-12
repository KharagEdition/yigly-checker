package com.kharagedition.yiglychecker.assistant

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TextDiffTest {

    @Test
    fun `tokenize keeps every character`() {
        val text = "ཁྱེད་རང་སྐུ་གཟུགས། She said hi\nbye"
        assertEquals(text, TextDiff.tokenize(text).joinToString(""))
    }

    @Test
    fun `tibetan splits after each tsheg and shad`() {
        assertEquals(listOf("ཁྱེད་", "རང་", "ཡིན།"), TextDiff.tokenize("ཁྱེད་རང་ཡིན།"))
    }

    @Test
    fun `identical text has no changes`() {
        assertTrue(TextDiff.changedRanges("ཁྱེད་རང་", "ཁྱེད་རང་").isEmpty())
    }

    @Test
    fun `a replaced tibetan syllable is the only change`() {
        val old = "ཁྱེད་རང་གཟགས་བདེ་པོ།"
        val new = "ཁྱེད་རང་གཟུགས་བདེ་པོ།"
        val ranges = TextDiff.changedRanges(old, new)
        assertEquals(1, ranges.size)
        assertEquals("གཟུགས་", new.substring(ranges[0].first, ranges[0].last + 1))
    }

    @Test
    fun `an english word change is highlighted with its space`() {
        val ranges = TextDiff.changedRanges("She dont know", "She doesn't know")
        assertEquals(1, ranges.size)
        assertEquals("doesn't ", "She doesn't know".substring(ranges[0].first, ranges[0].last + 1))
    }

    @Test
    fun `adjacent changes merge into one range`() {
        val ranges = TextDiff.changedRanges("a b c d", "a x y d")
        assertEquals(1, ranges.size)
        assertEquals("x y ", "a x y d".substring(ranges[0].first, ranges[0].last + 1))
    }

    @Test
    fun `pure insertion is highlighted`() {
        val ranges = TextDiff.changedRanges("go home", "go back home")
        assertEquals("back ", "go back home".substring(ranges[0].first, ranges[0].last + 1))
    }

    @Test
    fun `very large inputs are skipped instead of freezing`() {
        val a = "word ".repeat(3000)
        val b = "other ".repeat(3000)
        assertTrue(TextDiff.changedRanges(a, b).isEmpty())
    }
}
