package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.TextDocument
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import org.junit.Assert.assertEquals
import org.junit.Test

/** ྄ (the stack key) and ␣ where they meet autocorrect, a selection and Wylie. Same cases as iOS's TibetanStackTests. */
class TibetanStackTest {
    /** Corrects every syllable, so a test sees at once when autocorrect ran. */
    private class AlwaysCorrects : SuggestionEngine {
        override fun suggestions(context: TypingContext): List<Suggestion> = emptyList()
        override fun autocorrection(word: String, context: TypingContext): String? = "བདག"
        override fun learn(word: String) {}
    }

    /** "abc" style selection: the first delete removes it, typing replaces it. */
    private class SelectedDocument(val inner: FakeDocument) : TextDocument by inner {
        override var hasSelection = true
        override fun deleteBackward() { if (hasSelection) hasSelection = false else inner.deleteBackward() }
        override fun insertText(text: String) { hasSelection = false; inner.insertText(text) }
    }

    private fun engine(doc: TextDocument, tibetan: SuggestionEngine? = null): TypingEngine {
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, TypingEngine.Script.TIBETAN.raw)
        return TypingEngine(NoEnglish(), tibetan, store).apply { document = doc }
    }

    private fun TypingEngine.type(vararg keys: String) = keys.forEach { handle(KeyAction.Text(it)) }

    @Test
    fun aSyllableWithAWaitingStackIsNeverReplaced() {
        for (end in listOf(KeyAction.Text("་") to "་", KeyAction.Space to " ")) {
            val doc = FakeDocument()
            val engine = engine(doc, AlwaysCorrects())
            engine.type("བ", "ད", "྄")
            engine.handle(end.first)
            assertEquals("བད྄" + end.second, doc.text)
        }
        // Control: without ྄ the same engine corrects.
        val doc = FakeDocument()
        engine(doc, AlwaysCorrects()).type("བ", "ད", "་")
        assertEquals("བདག་", doc.text)
    }

    @Test
    fun aSubjoinedKeyTakesThePlaceOfTheStackSign() {
        for (key in listOf("ྲ", "ྱ", "ྭ", "ླ")) {
            val doc = FakeDocument()
            engine(doc).type("ས", "྄", key)
            assertEquals("ས$key", doc.text)
        }
    }

    @Test
    fun stackingOverASelectionRemovesTheStackSignToo() {
        val inner = FakeDocument("ས྄")
        engine(SelectedDocument(inner)).type("ག")
        assertEquals("སྒ", inner.text)
    }

    @Test
    fun withWylieOnSpaceStillTypesTheTshegOnTheNumbersPage() {
        val doc = FakeDocument("བོད")
        val engine = engine(doc)
        engine.handle(KeyAction.ToggleWylie)
        engine.handle(KeyAction.Page(KeyboardPage.NUMBERS))
        engine.handle(KeyAction.Space)
        assertEquals("བོད་", doc.text)
    }
}
