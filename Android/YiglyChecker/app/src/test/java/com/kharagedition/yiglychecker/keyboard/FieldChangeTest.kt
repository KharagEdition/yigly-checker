package com.kharagedition.yiglychecker.keyboard

import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.inputmethod.EditorInfo
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardModel
import com.kharagedition.yiglychecker.keyboard.core.NumberPad
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkConstructor
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

/** A web page hands the keyboard from one field to the next without closing it (`restarting`). */
class FieldChangeTest {

    @Before
    fun mainThread() {
        mockkStatic(Looper::class)
        every { Looper.getMainLooper() } returns mockk()
        mockkConstructor(Handler::class)
        every { anyConstructed<Handler>().removeCallbacks(any()) } returns Unit
    }

    @After
    fun tearDown() = unmockkAll()

    /** Typing "ka" in Wylie, then 1 in a number field of the same page: the number field gets 1. */
    private fun numberFieldAfterWylie(textOptions: Int, numberType: Int, numberOptions: Int): String {
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, TypingEngine.Script.TIBETAN.raw)
        store.putBoolean(KeyboardSettings.Key.WYLIE, true)
        val engine = TypingEngine(NoEnglish(), null, store).apply { document = FakeDocument("") }
        val model = KeyboardModel(engine)
        engine.privacy = FieldPrivacy.of(InputType.TYPE_CLASS_TEXT, textOptions)
        model.fieldStarted(null, restarting = false)
        for (c in "ka") engine.handle(KeyAction.Text(c.toString()))
        assertEquals("ka", engine.wylieBuffer)

        val number = FakeDocument("")
        engine.document = number
        engine.privacy = FieldPrivacy.of(numberType, numberOptions)
        model.fieldStarted(NumberPad.of(numberType), restarting = true)
        engine.insertLiteral("1")
        return number.text
    }

    /** Incognito text and number fields have the same privacy, so privacy alone does not tell them apart. */
    @Test
    fun unfinishedWylieDoesNotReachANumberFieldInIncognito() {
        val incognito = EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
        for (type in listOf(InputType.TYPE_CLASS_NUMBER, InputType.TYPE_CLASS_PHONE)) {
            assertEquals(FieldPrivacy.of(InputType.TYPE_CLASS_TEXT, incognito), FieldPrivacy.of(type, incognito))
            assertEquals("1", numberFieldAfterWylie(incognito, type, incognito))
        }
    }

    @Test
    fun unfinishedWylieDoesNotReachAPinField() {
        val pin = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        assertEquals("1", numberFieldAfterWylie(0, pin, 0))
    }
}
