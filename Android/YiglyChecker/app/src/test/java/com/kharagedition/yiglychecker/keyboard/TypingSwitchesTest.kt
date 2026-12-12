package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** K4: "Double space adds a full stop", "Backspace undoes autocorrect", "Capitalise the first word", each on and off. */
class TypingSwitchesTest {

    private class Run(val engine: TypingEngine, val doc: FakeDocument, val fake: FakeEnglish, val settings: KeyboardSettings)

    private fun english(text: String = "", configure: KeyboardSettings.() -> Unit = {}): Run {
        val store: KeyValueStore = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, TypingEngine.Script.ENGLISH.raw)
        val settings = KeyboardSettings(store)
        settings.configure()
        val fake = FakeEnglish()
        val engine = TypingEngine(fake, null, store)
        val doc = FakeDocument(text)
        engine.document = doc
        engine.refresh()
        return Run(engine, doc, fake, settings)
    }

    private fun TypingEngine.type(text: String) = text.forEach {
        handle(if (it == ' ') KeyAction.Space else KeyAction.Text(it.toString()))
    }

    @Test
    fun allSwitchesDefaultToOnLikeBefore() {
        val s = KeyboardSettings(freshStore())
        assertTrue(s.doubleSpacePeriod)
        assertTrue(s.backspaceUndoesAutocorrect)
        assertTrue(s.autoCapitalize)
    }

    @Test
    fun switchesAreStored() {
        val store = freshStore()
        KeyboardSettings(store).apply { doubleSpacePeriod = false; backspaceUndoesAutocorrect = false; autoCapitalize = false }
        val again = KeyboardSettings(store)
        assertEquals(false, again.doubleSpacePeriod)
        assertEquals(false, again.backspaceUndoesAutocorrect)
        assertEquals(false, again.autoCapitalize)
    }

    // Double space

    @Test
    fun doubleSpaceOnTypesAFullStop() {
        val run = english("so ")
        run.engine.type("ok  ")
        assertEquals("so ok. ", run.doc.text)
    }

    @Test
    fun doubleSpaceOffTypesTwoSpaces() {
        val run = english("so ") { doubleSpacePeriod = false }
        run.engine.type("ok  ")
        assertEquals("so ok  ", run.doc.text)
    }

    // Backspace undo

    @Test
    fun backspaceOnUndoesTheAutocorrection() {
        val run = english("so ")
        run.engine.type("teh ")
        assertEquals("so the ", run.doc.text)
        run.engine.handle(KeyAction.Backspace)
        assertEquals("so teh", run.doc.text)
        assertEquals(listOf("teh"), run.fake.learned)
    }

    @Test
    fun backspaceOffDeletesOneCharacterAndLearnsNothing() {
        val run = english("so ") { backspaceUndoesAutocorrect = false }
        run.engine.type("teh ")
        assertEquals("so the ", run.doc.text)
        run.engine.handle(KeyAction.Backspace)
        assertEquals("so the", run.doc.text)
        assertEquals(emptyList<String>(), run.fake.learned)
    }

    @Test
    fun switchingBackspaceUndoOffStillLeavesAutocorrectOn() {
        val run = english("so ") { backspaceUndoesAutocorrect = false }
        run.engine.type("teh ")
        assertEquals("so the ", run.doc.text)
    }

    // Capitals

    @Test
    fun capitaliseOnStartsTheFieldAndEachSentenceWithShift() {
        val run = english()
        assertEquals(TypingEngine.Shift.ONCE, run.engine.shift)
        run.engine.type("hi. there")
        assertEquals("Hi. There", run.doc.text)
    }

    @Test
    fun capitaliseOffTypesLowercase() {
        val run = english { autoCapitalize = false }
        assertEquals(TypingEngine.Shift.OFF, run.engine.shift)
        run.engine.type("hi. there")
        assertEquals("hi. there", run.doc.text)
    }

    @Test
    fun capitaliseOffAfterADoubleSpaceFullStop() {
        val run = english("so ") { autoCapitalize = false }
        run.engine.type("ok  next")
        assertEquals("so ok. next", run.doc.text)
    }

    @Test
    fun capitaliseOffStillLetsTheUserPressShift() {
        val run = english { autoCapitalize = false }
        run.engine.handle(KeyAction.Shift)
        run.engine.type("hi")
        assertEquals("Hi", run.doc.text)
    }

    @Test
    fun aChangeInTheAppAppliesOnTheNextKey() {
        val run = english("so ")
        run.settings.doubleSpacePeriod = false
        run.engine.type("ok  ")
        assertEquals("so ok  ", run.doc.text)
    }

    @Test
    fun wylieSecondSpaceStillTurnsATshegIntoASpaceWithDoubleSpaceOff() {
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, TypingEngine.Script.TIBETAN.raw)
        store.putBoolean(KeyboardSettings.Key.WYLIE, true)
        KeyboardSettings(store).doubleSpacePeriod = false
        val engine = TypingEngine(FakeEnglish(), null, store)
        val doc = FakeDocument("")
        engine.document = doc
        "ka".forEach { engine.handle(KeyAction.Text(it.toString())) }
        engine.handle(KeyAction.Space)
        assertEquals("ཀ་", doc.text)
        engine.handle(KeyAction.Space)
        assertEquals("ཀ ", doc.text)
    }
}
