package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.ColorContrast
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardColorTheme
import com.kharagedition.yiglychecker.keyboard.core.KeyboardLookSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardTokens
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** The keyboard theme table (docs/design/COLORS.md, "Keyboard themes") and the saved choice. */
class KeyboardColorThemeTest {

    private fun allSets(): List<Pair<String, KeyboardTokens>> = KeyboardColorTheme.entries.flatMap {
        listOf("${it.raw} light" to it.lightSet, "${it.raw} dark" to it.darkSet)
    }

    @Test
    fun theSevenThemesInPickerOrder() {
        assertEquals(
            listOf("paper", "night", "snow", "saffron", "maroon", "turquoise", "juniper"),
            KeyboardColorTheme.entries.map { it.raw }
        )
    }

    @Test
    fun lookupByRawValue() {
        KeyboardColorTheme.entries.forEach { assertSame(it, KeyboardColorTheme.fromRaw(it.raw)) }
    }

    @Test
    fun unknownOrMissingValueIsPaper() {
        assertSame(KeyboardColorTheme.PAPER, KeyboardColorTheme.fromRaw(null))
        assertSame(KeyboardColorTheme.PAPER, KeyboardColorTheme.fromRaw(""))
        assertSame(KeyboardColorTheme.PAPER, KeyboardColorTheme.fromRaw("SAFFRON"))
        assertSame(KeyboardColorTheme.PAPER, KeyboardColorTheme.fromRaw("rainbow"))
    }

    @Test
    fun tokensFollowLightOrDark() {
        KeyboardColorTheme.entries.forEach {
            assertSame(it.lightSet, it.tokens(dark = false))
            assertSame(it.darkSet, it.tokens(dark = true))
        }
    }

    @Test
    fun savedChoiceDefaultsToPaperAndIsRemembered() {
        val store = InMemoryKeyValueStore()
        assertSame(KeyboardColorTheme.PAPER, KeyboardLookSettings(store).theme)
        KeyboardLookSettings(store).theme = KeyboardColorTheme.JUNIPER
        // A fresh reader (the keyboard process) sees the app's choice under the shared key.
        assertSame(KeyboardColorTheme.JUNIPER, KeyboardLookSettings(store).theme)
        assertEquals("juniper", store.getString(KeyboardLookSettings.Key.THEME))
    }

    @Test
    fun paperIsTodaysKeyboard() {
        val light = KeyboardColorTheme.PAPER.lightSet
        val dark = KeyboardColorTheme.PAPER.darkSet
        assertEquals(0xFFD1D4D9, light.ground)
        assertEquals(0xFFFFFFFF, light.key)
        assertEquals(0xFFABB0BA, light.keyFn)
        assertEquals(0xFF1155CC, light.accent)
        assertEquals(0xFF2B2B2D, dark.ground)
        assertEquals(0xFF6B6B6D, dark.key)
        assertEquals(0xFF8AB4F8, dark.accent)
    }

    /** WCAG AA (4.5 : 1) for every text the keyboard draws, Tibetan stacks included. */
    @Test
    fun everySetKeepsKeyTextReadable() {
        val failures = allSets().flatMap { (name, t) ->
            listOf(
                "keyText/key" to ColorContrast.ratio(t.keyText, t.key),
                "keyText/keyFn" to ColorContrast.ratio(t.keyText, t.keyFn),
                "keyText/pressed" to ColorContrast.ratio(t.keyText, t.pressed),
                "keyText/popup" to ColorContrast.ratio(t.keyText, t.popup),
                "keyText/bar" to ColorContrast.ratio(t.keyText, t.bar),
                // Borderless keys (K-series): letters sit straight on the ground.
                "keyText/ground" to ColorContrast.ratio(t.keyText, t.ground),
                // AI bar buttons and bar icons.
                "keySub/ground" to ColorContrast.ratio(t.keySub, t.ground),
                "keySub/bar" to ColorContrast.ratio(t.keySub, t.bar),
                "onAccent/accent" to ColorContrast.ratio(t.onAccent, t.accent)
            ).filter { it.second < 4.5 }.map { "$name ${it.first} = ${"%.2f".format(it.second)}" }
        }
        assertTrue("Below 4.5:1: $failures", failures.isEmpty())
    }

    /** Red marks a mistake and green its fix: no theme may use either as its accent. */
    @Test
    fun accentIsAlwaysABlue() {
        allSets().forEach { (name, t) ->
            val r = (t.accent shr 16) and 0xFF
            val g = (t.accent shr 8) and 0xFF
            val b = t.accent and 0xFF
            assertTrue("$name accent is not blue", b > r && b > g)
        }
    }

    @Test
    fun everyColourIsOpaqueExceptTheShadow() {
        allSets().forEach { (name, t) ->
            listOf(t.ground, t.bar, t.key, t.keyFn, t.keyText, t.keySub, t.pressed, t.accent, t.onAccent, t.popup)
                .forEach { assertEquals("$name has a see-through colour", 0xFFL, (it shr 24) and 0xFF) }
        }
    }

    @Test
    fun contrastMatchesWcagEndPoints() {
        assertEquals(21.0, ColorContrast.ratio(0xFF000000, 0xFFFFFFFF), 0.01)
        assertEquals(1.0, ColorContrast.ratio(0xFF777777, 0xFF777777), 0.0001)
    }
}
