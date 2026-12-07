package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.EmojiSkinTone
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** K6: long-press a hand or person emoji to choose a skin tone; the choice is remembered. */
class EmojiSkinToneTest {

    @Test
    fun handsAndPeopleTakeATone() {
        for (emoji in listOf("👍", "👋", "🙏", "💪", "✌", "☝", "👩", "🧑", "🤞", "🫶")) {
            assertTrue(emoji, EmojiSkinTone.takesTone(emoji))
        }
    }

    @Test
    fun facesAnimalsAndSymbolsDoNot() {
        for (emoji in listOf("😀", "🐶", "🍎", "❤️", "☸️", "🔥", "", "ཀ", "a")) {
            assertFalse(emoji, EmojiSkinTone.takesTone(emoji))
        }
    }

    @Test
    fun applyAddsTheModifier() {
        assertEquals("👍🏽", EmojiSkinTone.apply("👍", EmojiSkinTone.MEDIUM))
        assertEquals("👍🏿", EmojiSkinTone.apply("👍", EmojiSkinTone.DARK))
        assertEquals("👍", EmojiSkinTone.apply("👍", EmojiSkinTone.DEFAULT))
    }

    @Test
    fun applyReplacesAToneAlreadyThere() {
        val light = EmojiSkinTone.apply("🙏", EmojiSkinTone.LIGHT)
        assertEquals("🙏🏾", EmojiSkinTone.apply(light, EmojiSkinTone.MEDIUM_DARK))
        assertEquals("🙏", EmojiSkinTone.apply(light, EmojiSkinTone.DEFAULT))
    }

    @Test
    fun applyDropsTheVariationSelectorOnTextStyleBases() {
        assertEquals("✌🏻", EmojiSkinTone.apply("✌️", EmojiSkinTone.LIGHT))
    }

    @Test
    fun emojiWithoutAToneAreUnchanged() {
        assertEquals("😀", EmojiSkinTone.apply("😀", EmojiSkinTone.DARK))
        assertEquals("❤️", EmojiSkinTone.apply("❤️", EmojiSkinTone.DARK))
    }

    @Test
    fun theChoiceIsRememberedAndDefaultsToYellow() {
        val store = freshStore()
        assertEquals(EmojiSkinTone.DEFAULT, KeyboardSettings(store).emojiSkinTone)
        KeyboardSettings(store).emojiSkinTone = EmojiSkinTone.MEDIUM_LIGHT
        assertEquals(EmojiSkinTone.MEDIUM_LIGHT, KeyboardSettings(store).emojiSkinTone)
        store.putString(KeyboardSettings.Key.EMOJI_SKIN_TONE, "purple")
        assertEquals(EmojiSkinTone.DEFAULT, KeyboardSettings(store).emojiSkinTone)
    }

    @Test
    fun recentsKeepOneCopyOfAnEmojiWhateverItsTone() {
        val s = KeyboardSettings(freshStore())
        s.useEmoji("👍")
        s.useEmoji("😀")
        s.useEmoji(EmojiSkinTone.apply("👍", EmojiSkinTone.DARK))
        assertEquals(listOf("👍🏿", "😀"), s.recentEmoji)
    }
}
