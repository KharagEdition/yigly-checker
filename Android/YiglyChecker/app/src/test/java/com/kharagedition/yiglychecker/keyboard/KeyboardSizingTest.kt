package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.KeyboardSizing
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSizing.Body
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The keyboard's heights. Portrait numbers are the ones the keyboard always had (and iOS
 * KeyboardSizingTests check); landscape is compact and capped at half the screen.
 */
class KeyboardSizingTest {
    private val eps = 0.01f

    /** A 1080 × 2400 phone at 420 dpi turned sideways: about 411 dp tall. */
    private val phoneLandscape = 411f

    @Test
    fun portraitIsUnchanged() {
        assertEquals(208f, KeyboardSizing(pageRows = 4, letterPageRows = 4).keysHeight, eps)
        assertEquals(302f, KeyboardSizing(pageRows = 5, letterPageRows = 5).totalHeight, eps)
        assertEquals(56f * 5 + 8, KeyboardSizing(scale = 1.12f, pageRows = 5, letterPageRows = 5).keysHeight, eps)
        val letters = KeyboardSizing(numberRow = true, pageRows = 5, pageHasNumberRow = true, letterPageRows = 4)
        assertEquals(200f + 41f + 8f, letters.keysHeight, eps)
        val numbers = KeyboardSizing(numberRow = true, pageRows = 4, letterPageRows = 4)
        assertEquals(letters.keysHeight, numbers.keysHeight, eps)
        assertEquals(241f / 200f, numbers.stretch, eps)
        val assistant = KeyboardSizing(pageRows = 4, letterPageRows = 4, body = Body.ASSISTANT)
        assertEquals(44f + 258f + 120f, assistant.totalHeight, eps)
        assertEquals(44f, assistant.barHeight, eps)
        assertEquals(5f, assistant.keyVerticalInset, eps)
        assertEquals(1f, assistant.labelScale, eps)
    }

    @Test
    fun englishSymbolPagesStartWithANumberRow() {
        assertTrue(KeyboardSizing.pageHasNumberRow(KeyboardPage.LETTERS, english = true, numberRowSetting = true))
        assertFalse(KeyboardSizing.pageHasNumberRow(KeyboardPage.LETTERS, english = true, numberRowSetting = false))
        for (page in listOf(KeyboardPage.NUMBERS, KeyboardPage.SYMBOLS)) {
            assertTrue(KeyboardSizing.pageHasNumberRow(page, english = true, numberRowSetting = false))
            assertTrue(KeyboardSizing.pageHasNumberRow(page, english = true, numberRowSetting = true))
            assertFalse(KeyboardSizing.pageHasNumberRow(page, english = false, numberRowSetting = true))
        }
    }

    @Test
    fun symbolPagesHaveTheLetterPagesRowsWhenTheNumberRowIsOn() {
        // Same rows as the letters (digits + 4): the same heights, nothing stretched, in both orientations.
        for (land in listOf(null, phoneLandscape)) {
            val symbols = KeyboardSizing(numberRow = true, pageRows = 5, pageHasNumberRow = true, letterPageRows = 4, landscapeScreenHeight = land)
            assertEquals(symbols.pageHeight, symbols.keysHeight, eps)
            assertEquals(1f, symbols.stretch, eps)
        }
    }

    @Test
    fun symbolPagesFitTheLetterPageWhenTheNumberRowIsOff() {
        val letters = KeyboardSizing(pageRows = 4, letterPageRows = 4)
        val symbols = KeyboardSizing(pageRows = 5, pageHasNumberRow = true, letterPageRows = 4)
        assertEquals(letters.keysHeight, symbols.keysHeight, eps)
        assertEquals(200f / 241f, symbols.stretch, eps)
        val landscape = symbols.copy(landscapeScreenHeight = phoneLandscape)
        assertEquals(letters.copy(landscapeScreenHeight = phoneLandscape).totalHeight, landscape.totalHeight, eps)
    }

    @Test
    fun landscapeUsesCompactRowsAndAThinnerBar() {
        val s = KeyboardSizing(pageRows = 4, letterPageRows = 4, landscapeScreenHeight = phoneLandscape)
        assertEquals(36f, s.barHeight, eps)
        assertEquals(38f, s.rowHeight, eps)
        assertEquals(36f + 38f * 4 + 8f, s.totalHeight, eps)
        assertEquals(3f, s.keyVerticalInset, eps)
        assertEquals(1.2f, s.labelScale, eps)
    }

    @Test
    fun landscapeNeverCoversMoreThanHalfTheScreen() {
        val cases = listOf(
            KeyboardSizing(numberRow = true, pageRows = 5, pageHasNumberRow = true, letterPageRows = 4, landscapeScreenHeight = phoneLandscape),
            KeyboardSizing(scale = 1.14f, numberRow = true, pageRows = 6, pageHasNumberRow = true, letterPageRows = 5, landscapeScreenHeight = phoneLandscape),
            KeyboardSizing(pageRows = 4, letterPageRows = 4, body = Body.ASSISTANT, landscapeScreenHeight = phoneLandscape),
            KeyboardSizing(pageRows = 4, letterPageRows = 4, body = Body.EMOJI, landscapeScreenHeight = phoneLandscape)
        )
        for (s in cases) assertTrue("$s: ${s.totalHeight}", s.totalHeight <= phoneLandscape / 2 + eps)
    }

    @Test
    fun theAssistantPanelGetsNoExtraHeightInLandscape() {
        val keys = KeyboardSizing(pageRows = 5, letterPageRows = 5, landscapeScreenHeight = phoneLandscape)
        val panel = keys.copy(body = Body.ASSISTANT)
        assertEquals(keys.totalHeight, panel.totalHeight, eps)
    }

    @Test
    fun theHeightSettingStillScalesWithinTheCap() {
        fun total(scale: Float) = KeyboardSizing(scale = scale, pageRows = 4, letterPageRows = 4, landscapeScreenHeight = phoneLandscape).totalHeight
        assertTrue(total(0.82f) < total(1f))
        assertTrue(total(1f) <= total(1.14f))
        assertTrue(total(1.14f) <= phoneLandscape / 2 + eps)
    }
}
