package com.kharagedition.yiglychecker.service

import android.text.InputType
import android.view.inputmethod.EditorInfo
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.KeyboardField
import com.kharagedition.yiglychecker.service.managers.NodeTextHandler
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * KBD-4 / KBD-5 / KBD-16: the floating assistant follows the keyboard's field rules (no-suggestion,
 * incognito, number fields), skips secret fields by view id, and never takes a placeholder for text.
 */
class BubblePrivacyTest {
    private val own = "com.kharagedition.yiglychecker"
    private val text = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE

    private fun mayRead(
        inputType: Int = text,
        viewId: String? = null,
        keyboard: FieldPrivacy? = null
    ) = FieldPolicy.mayRead("com.whatsapp", own, false, emptySet(), false, inputType, viewId, keyboard)

    @After
    fun tearDown() = KeyboardField.finished()

    @Test
    fun noSuggestionFieldIsNotRead() {
        assertFalse(mayRead(InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS))
    }

    @Test
    fun numberPhoneCardAndOtpFieldsAreNotRead() {
        assertFalse(mayRead(InputType.TYPE_CLASS_NUMBER))
        assertFalse(mayRead(InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL))
        assertFalse(mayRead(InputType.TYPE_CLASS_PHONE))
    }

    @Test
    fun secretViewIdsAreNotRead() {
        for (id in listOf("com.bank:id/otp_input", "com.shop:id/card_number", "com.shop:id/cvv", "com.app:id/pin", "com.app:id/oneTimeCode")) {
            assertFalse(id, mayRead(viewId = id))
        }
        for (id in listOf("com.whatsapp:id/entry", "com.app:id/spinner", "com.app:id/opinion", "com.app:id/message_input", null)) {
            assertTrue(id.toString(), mayRead(viewId = id))
        }
    }

    @Test
    fun incognitoFieldSeenByTheKeyboardIsNotRead() {
        KeyboardField.started("com.whatsapp", FieldPrivacy.of(text, EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING))
        assertFalse(mayRead(keyboard = KeyboardField.privacyFor("com.whatsapp")))
        // Another app's field is not affected.
        assertEquals(null, KeyboardField.privacyFor("com.other"))
        KeyboardField.finished()
        assertTrue(mayRead(keyboard = KeyboardField.privacyFor("com.whatsapp")))
    }

    @Test
    fun keyboardNumberRuleMatchesIos() {
        val pin = FieldPrivacy.of(InputType.TYPE_CLASS_NUMBER)
        assertFalse(pin.maySend)
        assertFalse(pin.mayLearn)
        assertTrue(pin.maySuggest)
        assertTrue(FieldPrivacy.of(text).maySend)
    }

    @Test
    fun placeholderIsNotUserText() {
        assertEquals("", NodeTextHandler.actualText("Type a message", null, 0, 0, hint = null, showingHint = true))
        assertEquals("", NodeTextHandler.actualText("Message", null, 0, 0, hint = "Message", showingHint = false))
        assertEquals("", NodeTextHandler.actualText("Search", "Search", 0, 0, hint = null, showingHint = false))
        assertEquals("", NodeTextHandler.actualText("hello", null, -1, -1, hint = null, showingHint = false))
        assertEquals("hello", NodeTextHandler.actualText("hello", null, 5, 5, hint = "Message", showingHint = false))
    }
}
