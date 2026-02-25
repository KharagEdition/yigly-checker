package com.kharagedition.yiglychecker.utils

import org.junit.Test
import org.junit.Assert.*
import java.util.Locale

/**
 * Unit tests for NumberLocalization utility
 */
class NumberLocalizationTest {

    @Test
    fun `localizeNumber returns Arabic numerals for English locale`() {
        val result = NumberLocalization.localizeNumber(123, Locale.ENGLISH)
        assertEquals("123", result)
    }

    @Test
    fun `localizeNumber returns Tibetan numerals for Tibetan locale`() {
        val tibetanLocale = Locale.Builder().setLanguage("bo").build()
        val result = NumberLocalization.localizeNumber(123, tibetanLocale)
        assertEquals("༡༢༣", result)
    }

    @Test
    fun `localizeNumber returns Hindi numerals for Hindi locale`() {
        val hindiLocale = Locale.Builder().setLanguage("hi").build()
        val result = NumberLocalization.localizeNumber(123, hindiLocale)
        assertEquals("१२३", result)
    }

    @Test
    fun `localizeNumber handles zero correctly in Tibetan`() {
        val tibetanLocale = Locale.Builder().setLanguage("bo").build()
        val result = NumberLocalization.localizeNumber(0, tibetanLocale)
        assertEquals("༠", result)
    }

    @Test
    fun `localizeNumber handles zero correctly in Hindi`() {
        val hindiLocale = Locale.Builder().setLanguage("hi").build()
        val result = NumberLocalization.localizeNumber(0, hindiLocale)
        assertEquals("०", result)
    }

    @Test
    fun `localizeNumber handles large numbers in Tibetan`() {
        val tibetanLocale = Locale.Builder().setLanguage("bo").build()
        val result = NumberLocalization.localizeNumber(1000, tibetanLocale)
        assertEquals("༡༠༠༠", result)
    }

    @Test
    fun `localizeNumber handles large numbers in Hindi`() {
        val hindiLocale = Locale.Builder().setLanguage("hi").build()
        val result = NumberLocalization.localizeNumber(1000, hindiLocale)
        assertEquals("१०००", result)
    }

    @Test
    fun `localizeNumber with Long returns correct Tibetan numerals`() {
        val tibetanLocale = Locale.Builder().setLanguage("bo").build()
        val result = NumberLocalization.localizeNumber(456L, tibetanLocale)
        assertEquals("༤༥༦", result)
    }

    @Test
    fun `localizeNumber with Long returns correct Hindi numerals`() {
        val hindiLocale = Locale.Builder().setLanguage("hi").build()
        val result = NumberLocalization.localizeNumber(789L, hindiLocale)
        assertEquals("७८९", result)
    }

    @Test
    fun `localizeNumber with locale string returns correct Tibetan numerals`() {
        val result = NumberLocalization.localizeNumber(99, "bo")
        assertEquals("༩༩", result)
    }

    @Test
    fun `localizeNumber with locale string returns correct Hindi numerals`() {
        val result = NumberLocalization.localizeNumber(88, "hi")
        assertEquals("८८", result)
    }

    @Test
    fun `localizeNumber handles all digits 0-9 in Tibetan`() {
        val tibetanLocale = Locale.Builder().setLanguage("bo").build()
        val result = NumberLocalization.localizeNumber(1023456789, tibetanLocale)
        assertEquals("༡༠༢༣༤༥༦༧༨༩", result)
    }

    @Test
    fun `localizeNumber handles all digits 0-9 in Hindi`() {
        val hindiLocale = Locale.Builder().setLanguage("hi").build()
        val result = NumberLocalization.localizeNumber(1023456789, hindiLocale)
        assertEquals("१०२३४५६७८९", result)
    }

    @Test
    fun `localizeNumber handles single digit numbers in Tibetan`() {
        val tibetanLocale = Locale.Builder().setLanguage("bo").build()
        assertEquals("༠", NumberLocalization.localizeNumber(0, tibetanLocale))
        assertEquals("༡", NumberLocalization.localizeNumber(1, tibetanLocale))
        assertEquals("༢", NumberLocalization.localizeNumber(2, tibetanLocale))
        assertEquals("༣", NumberLocalization.localizeNumber(3, tibetanLocale))
        assertEquals("༤", NumberLocalization.localizeNumber(4, tibetanLocale))
        assertEquals("༥", NumberLocalization.localizeNumber(5, tibetanLocale))
        assertEquals("༦", NumberLocalization.localizeNumber(6, tibetanLocale))
        assertEquals("༧", NumberLocalization.localizeNumber(7, tibetanLocale))
        assertEquals("༨", NumberLocalization.localizeNumber(8, tibetanLocale))
        assertEquals("༩", NumberLocalization.localizeNumber(9, tibetanLocale))
    }

    @Test
    fun `localizeNumber handles single digit numbers in Hindi`() {
        val hindiLocale = Locale.Builder().setLanguage("hi").build()
        assertEquals("०", NumberLocalization.localizeNumber(0, hindiLocale))
        assertEquals("१", NumberLocalization.localizeNumber(1, hindiLocale))
        assertEquals("२", NumberLocalization.localizeNumber(2, hindiLocale))
        assertEquals("३", NumberLocalization.localizeNumber(3, hindiLocale))
        assertEquals("४", NumberLocalization.localizeNumber(4, hindiLocale))
        assertEquals("५", NumberLocalization.localizeNumber(5, hindiLocale))
        assertEquals("६", NumberLocalization.localizeNumber(6, hindiLocale))
        assertEquals("७", NumberLocalization.localizeNumber(7, hindiLocale))
        assertEquals("८", NumberLocalization.localizeNumber(8, hindiLocale))
        assertEquals("९", NumberLocalization.localizeNumber(9, hindiLocale))
    }

    @Test
    fun `localizeNumber returns Arabic numerals for unsupported locales`() {
        val frenchLocale = Locale.Builder().setLanguage("fr").build()
        val result = NumberLocalization.localizeNumber(123, frenchLocale)
        assertEquals("123", result)
    }

    @Test
    fun `localizeNumber returns Arabic numerals for French locale`() {
        val result = NumberLocalization.localizeNumber(123, Locale.FRENCH)
        assertEquals("123", result)
    }
}
