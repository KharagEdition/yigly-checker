package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.keyboard.core.AiBar
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** K1: the one-tap AI buttons in the suggestion bar, and where they must not show. */
class AiBarTest {
    private val password = FieldPrivacy(isPassword = true, noLearning = false, noSuggestions = false)
    private val incognito = FieldPrivacy(isPassword = false, noLearning = true, noSuggestions = false)
    private val noSuggestions = FieldPrivacy(isPassword = false, noLearning = false, noSuggestions = true)

    @Test
    fun defaultIsCheckRewriteTranslate() {
        assertEquals(listOf(AiAction.CHECK, AiAction.REWRITE, AiAction.TRANSLATE), KeyboardSettings(freshStore()).aiButtons)
    }

    @Test
    fun shownInOrdinaryFields() {
        assertEquals(AiBar.DEFAULT, AiBar.shown(AiBar.DEFAULT, FieldPrivacy.NORMAL, typingWylie = false))
    }

    @Test
    fun hiddenInPasswordFields() {
        assertTrue(AiBar.shown(AiBar.DEFAULT, password, typingWylie = false).isEmpty())
    }

    @Test
    fun hiddenInIncognitoAndNumberFields() {
        assertTrue(AiBar.shown(AiBar.DEFAULT, incognito, typingWylie = false).isEmpty())
        val pin = FieldPrivacy.of(inputType = FieldPrivacy.TYPE_CLASS_NUMBER)
        assertTrue(AiBar.shown(AiBar.DEFAULT, pin, typingWylie = false).isEmpty())
    }

    /** Regression: a game's chat box sets the no-suggestions flag; the AI was off there. */
    @Test
    fun shownInNoSuggestionFields() {
        assertEquals(AiBar.DEFAULT, AiBar.shown(AiBar.DEFAULT, noSuggestions, typingWylie = false))
    }

    @Test
    fun hiddenWhileAWylieSyllableIsBeingTyped() {
        assertTrue(AiBar.shown(AiBar.DEFAULT, FieldPrivacy.NORMAL, typingWylie = true).isEmpty())
    }

    @Test
    fun labelsOnlyWhenTheBarHasNoWords() {
        assertTrue(AiBar.showsLabels(0))
        assertFalse(AiBar.showsLabels(1))
        assertFalse(AiBar.showsLabels(3))
    }

    @Test
    fun theSavedOrderIsKept() {
        val s = KeyboardSettings(freshStore())
        s.aiButtons = listOf(AiAction.TRANSLATE, AiAction.CHECK)
        assertEquals(listOf(AiAction.TRANSLATE, AiAction.CHECK), KeyboardSettings(s.store).aiButtons)
    }

    @Test
    fun anEmptyChoiceHidesTheButtons() {
        val s = KeyboardSettings(freshStore())
        s.aiButtons = emptyList()
        assertEquals(emptyList<AiAction>(), s.aiButtons)
        assertTrue(AiBar.shown(s.aiButtons, FieldPrivacy.NORMAL, typingWylie = false).isEmpty())
    }

    @Test
    fun parseDropsUnknownAndRepeatedNamesAndKeepsAtMostThree() {
        assertEquals(listOf(AiAction.REWRITE, AiAction.CHECK), AiBar.parse("rewrite,reply,rewrite, check"))
        assertEquals(3, AiBar.parse("check,rewrite,humanize,translate").size)
        assertEquals(AiBar.DEFAULT, AiBar.parse(null))
        assertEquals(emptyList<AiAction>(), AiBar.parse(""))
    }

    @Test
    fun formatRoundTrips() {
        val list = listOf(AiAction.HUMANIZE, AiAction.TRANSLATE)
        assertEquals(list, AiBar.parse(AiBar.format(list)))
    }
}
