package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.VoiceInput
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** K7: the 🎤 key switches to the phone's voice keyboard, and is hidden when there is none. */
class VoiceInputTest {
    private val own = "com.kharagedition.yiglychecker"
    private val yigly = VoiceInput.Ime("$own/.keyboard.ime.YiglyInputMethodService", own, listOf("keyboard", "voice"))
    private val gboard = VoiceInput.Ime("com.google.android.inputmethod.latin/.LatinIME", "com.google.android.inputmethod.latin", listOf("keyboard", "keyboard"))
    private val googleVoice = VoiceInput.Ime("com.google.android.googlequicksearchbox/.VoiceInputMethodService", "com.google.android.googlequicksearchbox", listOf("keyboard", "voice"))

    @Test
    fun picksTheVoiceSubtypeOfAnotherKeyboard() {
        assertEquals(VoiceInput.Target(googleVoice.id, 1), VoiceInput.pick(listOf(yigly, gboard, googleVoice), own))
    }

    @Test
    fun noVoiceKeyboardMeansNoKey() {
        val target = VoiceInput.pick(listOf(gboard), own)
        assertNull(target)
        assertFalse(VoiceInput.showsKey(target, FieldPrivacy.NORMAL))
    }

    @Test
    fun yiglyItselfIsNeverPicked() {
        assertNull(VoiceInput.pick(listOf(yigly), own))
    }

    @Test
    fun theModeIsMatchedWhateverItsCase() {
        val odd = VoiceInput.Ime("x/.Voice", "x", listOf("VOICE"))
        assertEquals(VoiceInput.Target("x/.Voice", 0), VoiceInput.pick(listOf(odd), own))
    }

    @Test
    fun keyShowsInOrdinaryFieldsButNotInPasswords() {
        val target = VoiceInput.pick(listOf(googleVoice), own)
        assertTrue(VoiceInput.showsKey(target, FieldPrivacy.NORMAL))
        assertFalse(VoiceInput.showsKey(target, FieldPrivacy(isPassword = true, noLearning = false, noSuggestions = false)))
    }
}
