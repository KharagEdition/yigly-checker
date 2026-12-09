package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.KeyTextSize
import com.kharagedition.yiglychecker.keyboard.core.KeyboardHeight
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSizing
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** K2: height slider (with the Short/Normal/Tall migration), landscape height, key text size, borderless keys. */
class KeyboardSizeSettingsTest {

    private fun settingsWith(height: String? = null): KeyboardSettings {
        val store = freshStore()
        if (height != null) store.putString(KeyboardSettings.Key.KEYBOARD_HEIGHT, height)
        return KeyboardSettings(store)
    }

    @Test
    fun oldChipValuesMigrateTo88_100_112() {
        assertEquals(88, settingsWith("short").keyboardHeight)
        assertEquals(100, settingsWith("normal").keyboardHeight)
        assertEquals(112, settingsWith("tall").keyboardHeight)
    }

    @Test
    fun migratedValuesKeepTheOldScales() {
        assertEquals(0.88f, settingsWith("short").heightScale(landscape = false), 1e-6f)
        assertEquals(1f, settingsWith("normal").heightScale(landscape = false), 1e-6f)
        assertEquals(1.12f, settingsWith("tall").heightScale(landscape = false), 1e-6f)
    }

    @Test
    fun nothingSavedOrGarbageIsTheDefault() {
        assertEquals(100, settingsWith(null).keyboardHeight)
        assertEquals(100, settingsWith("huge").keyboardHeight)
        assertEquals(100, settingsWith("").keyboardHeight)
    }

    @Test
    fun heightIsKeptBetween80And130() {
        assertEquals(KeyboardHeight.MIN, settingsWith("20").keyboardHeight)
        assertEquals(KeyboardHeight.MAX, settingsWith("300").keyboardHeight)
        assertEquals(106, settingsWith("106").keyboardHeight)
        val s = settingsWith()
        s.keyboardHeight = 10
        assertEquals(80, s.keyboardHeight)
        s.keyboardHeight = 500
        assertEquals(130, s.keyboardHeight)
    }

    @Test
    fun aMigratedValueIsSavedAsANumberOnTheNextChange() {
        val s = settingsWith("tall")
        s.keyboardHeight = s.keyboardHeight
        assertEquals("112", s.store.getString(KeyboardSettings.Key.KEYBOARD_HEIGHT))
    }

    @Test
    fun landscapeHeightIsSeparateFromPortrait() {
        val s = settingsWith("tall")
        // Not set yet: landscape follows portrait, as before (a Tall keyboard stays tall on update).
        assertEquals(112, s.landscapeHeight)
        assertEquals(1.12f, s.heightScale(landscape = true), 1e-6f)
        s.landscapeHeight = 84
        assertEquals(112, s.keyboardHeight)
        assertEquals(0.84f, s.heightScale(landscape = true), 1e-6f)
        s.landscapeHeight = 999
        assertEquals(KeyboardHeight.MAX, s.landscapeHeight)
    }

    @Test
    fun keyTextSizeDefaultsTo100AndStaysInItsRange() {
        val s = settingsWith()
        assertEquals(KeyTextSize.DEFAULT, s.keyTextSize)
        s.keyTextSize = 125
        assertEquals(125, s.keyTextSize)
        s.keyTextSize = 10
        assertEquals(KeyTextSize.MIN, s.keyTextSize)
        s.keyTextSize = 1000
        assertEquals(KeyTextSize.MAX, s.keyTextSize)
        s.store.putString(KeyboardSettings.Key.KEY_TEXT_SIZE, "abc")
        assertEquals(KeyTextSize.DEFAULT, s.keyTextSize)
    }

    @Test
    fun borderlessIsOffUntilTurnedOn() {
        val s = settingsWith()
        assertFalse(s.borderlessKeys)
        s.borderlessKeys = true
        assertTrue(KeyboardSettings(s.store).borderlessKeys)
    }

    @Test
    fun theTallestLandscapeSettingStillStaysUnderHalfTheScreen() {
        val sizing = KeyboardSizing(scale = KeyboardHeight.MAX / 100f, pageRows = 4, letterPageRows = 4, landscapeScreenHeight = 360f)
        assertTrue(sizing.totalHeight <= 360f * KeyboardSizing.LANDSCAPE_MAX_SHARE + 0.01f)
    }

    @Test
    fun portraitRowsFollowTheSliderEnds() {
        assertEquals(40f, KeyboardSizing(scale = 0.8f, pageRows = 4, letterPageRows = 4).rowHeight, 1e-4f)
        assertEquals(65f, KeyboardSizing(scale = 1.3f, pageRows = 4, letterPageRows = 4).rowHeight, 1e-4f)
    }
}
