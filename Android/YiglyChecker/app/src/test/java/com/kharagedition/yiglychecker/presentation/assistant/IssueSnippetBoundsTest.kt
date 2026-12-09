package com.kharagedition.yiglychecker.presentation.assistant

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The context around a fix on its card is cut at a whole letter. Found on the emulator: the card for
 * "ཡིན" → "ཡིན།" started its context on a lone subjoined ྭ (drawn on a dotted circle), because the cut
 * was a fixed number of UTF-16 units back from the word.
 */
class IssueSnippetBoundsTest {

    @Test
    fun `a cut never starts on a Tibetan subjoined letter or vowel sign`() {
        val text = "སློབ་གྲྭར་ཕེབས"
        val onSubjoined = text.indexOf('ྭ') // inside གྲྭ
        assertEquals(text.indexOf("གྲྭ"), clusterStart(text, onSubjoined))
        val onVowel = text.indexOf('ོ') // inside སློ
        assertEquals(0, clusterStart(text, onVowel))
    }

    @Test
    fun `a cut never ends before the marks of the last letter`() {
        val text = "སློབ་གྲྭར"
        val afterGa = text.indexOf("གྲྭ") + 1 // after ག, before ྲ ྭ
        assertEquals(afterGa + 2, clusterEnd(text, afterGa))
    }

    @Test
    fun `a cut never splits an emoji`() {
        val text = "a😀b"
        assertEquals(1, clusterStart(text, 2))
        assertEquals(3, clusterEnd(text, 2))
    }

    @Test
    fun `plain cuts and the ends of the text stay where they are`() {
        val text = "hello world"
        assertEquals(3, clusterStart(text, 3))
        assertEquals(3, clusterEnd(text, 3))
        assertEquals(0, clusterStart(text, 0))
        assertEquals(text.length, clusterEnd(text, text.length))
        assertEquals(0, clusterStart("ྭ", 0))
    }
}
