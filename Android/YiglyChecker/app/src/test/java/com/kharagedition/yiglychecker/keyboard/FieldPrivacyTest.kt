package com.kharagedition.yiglychecker.keyboard

import android.text.InputType
import android.view.inputmethod.EditorInfo
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FieldPrivacyTest {

    @Test
    fun constantsAreTheFrameworks() {
        assertEquals(InputType.TYPE_MASK_CLASS, FieldPrivacy.TYPE_MASK_CLASS)
        assertEquals(InputType.TYPE_MASK_VARIATION, FieldPrivacy.TYPE_MASK_VARIATION)
        assertEquals(InputType.TYPE_CLASS_TEXT, FieldPrivacy.TYPE_CLASS_TEXT)
        assertEquals(InputType.TYPE_CLASS_NUMBER, FieldPrivacy.TYPE_CLASS_NUMBER)
        assertEquals(InputType.TYPE_TEXT_VARIATION_PASSWORD, FieldPrivacy.TYPE_TEXT_VARIATION_PASSWORD)
        assertEquals(InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD, FieldPrivacy.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)
        assertEquals(InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD, FieldPrivacy.TYPE_TEXT_VARIATION_WEB_PASSWORD)
        assertEquals(InputType.TYPE_TEXT_VARIATION_URI, FieldPrivacy.TYPE_TEXT_VARIATION_URI)
        assertEquals(InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS, FieldPrivacy.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        assertEquals(InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS, FieldPrivacy.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS)
        assertEquals(InputType.TYPE_NUMBER_VARIATION_PASSWORD, FieldPrivacy.TYPE_NUMBER_VARIATION_PASSWORD)
        assertEquals(InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS, FieldPrivacy.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
        assertEquals(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING, FieldPrivacy.IME_FLAG_NO_PERSONALIZED_LEARNING)
    }

    @Test
    fun ordinaryTextFieldAllowsEverything() {
        for (type in listOf(
            InputType.TYPE_CLASS_TEXT,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_SHORT_MESSAGE
        )) {
            val p = FieldPrivacy.of(type, EditorInfo.IME_ACTION_SEND)
            // Only the automatic capital is different in an email field.
            val email = type and InputType.TYPE_MASK_VARIATION == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            assertEquals(FieldPrivacy.NORMAL.copy(isAddress = email), p)
            assertTrue(p.mayLearn && p.maySuggest && p.mayAutocorrect && p.maySend)
        }
    }

    @Test
    fun everyPasswordVariationIsPrivate() {
        for (type in listOf(
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        )) {
            val p = FieldPrivacy.of(type)
            assertTrue("0x${type.toString(16)}", p.isPassword)
            assertFalse(p.mayLearn)
            assertFalse(p.maySuggest)
            assertFalse(p.mayAutocorrect)
            assertFalse(p.maySend)
            assertFalse(p.maySendOnTap)
        }
    }

    @Test
    fun sameVariationBitsInOtherClassesAreNotPasswords() {
        // 0x10 is a number password but a date in the datetime class; 0x80 means nothing for phone.
        assertFalse(FieldPrivacy.isPasswordType(InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_DATE))
        assertFalse(FieldPrivacy.isPasswordType(InputType.TYPE_CLASS_PHONE or 0x80))
        assertFalse(FieldPrivacy.isPasswordType(InputType.TYPE_CLASS_NUMBER))
        assertFalse(FieldPrivacy.isPasswordType(InputType.TYPE_NULL))
    }

    @Test
    fun noPersonalizedLearningKeepsSuggestionsButLearnsAndSendsNothing() {
        val p = FieldPrivacy.of(InputType.TYPE_CLASS_TEXT, EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING or EditorInfo.IME_ACTION_GO)
        assertTrue(p.noLearning)
        assertFalse(p.mayLearn)
        assertTrue(p.maySuggest)
        assertTrue(p.mayAutocorrect)
        assertFalse(p.maySend)
        assertFalse(p.maySendOnTap)
    }

    @Test
    fun noSuggestionsFlagKeepsTheBarAndSendsOnlyOnATap() {
        // Game chat boxes and some AI apps set the flag; the bar still shows (on-device words only).
        for (type in listOf(
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        )) {
            val p = FieldPrivacy.of(type)
            assertTrue(p.noSuggestions)
            assertTrue(p.maySuggest)
            assertFalse(p.mayAutocorrect)
            assertFalse(p.mayLearn)
            assertFalse("nothing is sent by itself", p.maySend)
            assertTrue("the user tapped an AI action", p.maySendOnTap)
        }
    }

    @Test
    fun aPasswordWithTheNoSuggestionsFlagStillShowsNothing() {
        val p = FieldPrivacy.of(InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
        assertFalse(p.maySuggest || p.mayAutocorrect || p.mayLearn || p.maySend || p.maySendOnTap)
    }
}
