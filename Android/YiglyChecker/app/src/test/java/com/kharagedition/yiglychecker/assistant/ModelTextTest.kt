package com.kharagedition.yiglychecker.assistant

import org.junit.Assert.assertEquals
import org.junit.Test

/** KBD-3 / AND-IOS-8: the same cases as iOS `ModelTextTests.swift`, so both platforms clean alike. */
class ModelTextTest {

    @Test
    fun `newlines become spaces when the source had none`() {
        assertEquals("Hi there friend !", ModelText.clean("Hi\nthere\r\nfriend !", replacing = "hello"))
    }

    @Test
    fun `newlines stay when the source had them`() {
        assertEquals("Hi\nthere", ModelText.clean("Hi\r\nthere", replacing = "one\ntwo"))
    }

    @Test
    fun `bidi and invisible characters are removed`() {
        val text = "pay‮lmth.exe⁦x⁩​﻿‏"
        assertEquals("paylmth.exex", ModelText.clean(text, replacing = "a"))
    }

    @Test
    fun `control characters are removed but tab and joiners stay`() {
        val family = "👨‍👩‍👧"
        assertEquals("abc[0m\td$family", ModelText.clean("a\u0000b\u0007c\u001B[0m\td$family", replacing = "x"))
    }

    @Test
    fun `tag and other format characters are removed but flags stay`() {
        val hiddenTags = "ok" + "hi".map { String(Character.toChars(it.code + 0xE0000)) }.joinToString("")
        assertEquals("ok", ModelText.clean(hiddenTags + "­᠎￹", replacing = "x"))
        val scotland = String(Character.toChars(0x1F3F4)) +
            listOf(0xE0067, 0xE0062, 0xE0073, 0xE0063, 0xE0074, 0xE007F).joinToString("") { String(Character.toChars(it)) }
        assertEquals("go $scotland!", ModelText.clean("go $scotland!", replacing = "x"))
    }

    @Test
    fun `tibetan is untouched`() {
        assertEquals("ཁོའི་དེབ།", ModelText.clean("ཁོའི་དེབ།", replacing = "ཁོ་ཀྱི་དེབ།"))
    }

    @Test
    fun `length is capped relative to the source`() {
        assertEquals(1000, ModelText.clean("a".repeat(5000), replacing = "short").length)
        assertEquals(8000, ModelText.clean("a".repeat(9000), replacing = "b".repeat(2000)).length)
        assertEquals("abc", ModelText.clean("abcdef", allowNewlines = false, maxLength = 3))
    }
}
