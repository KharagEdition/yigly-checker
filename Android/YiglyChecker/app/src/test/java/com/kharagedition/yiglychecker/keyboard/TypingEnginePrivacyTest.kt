package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.core.predict.CommitObserving
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Password, incognito and no-suggestion fields: the engine learns nothing and suggests only where allowed. */
class TypingEnginePrivacyTest {
    private val password = FieldPrivacy(isPassword = true, noLearning = false, noSuggestions = false)
    private val incognito = FieldPrivacy(isPassword = false, noLearning = true, noSuggestions = false)
    private val noSuggestions = FieldPrivacy(isPassword = false, noLearning = false, noSuggestions = true)

    private companion object {
        const val PREFIX = "so "
    }

    private class English(val engine: TypingEngine, val doc: FakeDocument, val fake: FakeEnglish)

    private fun english(privacy: FieldPrivacy): English {
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, TypingEngine.Script.ENGLISH.raw)
        val fake = FakeEnglish()
        val engine = TypingEngine(fake, null, store)
        // Mid-sentence, so auto-capitalization stays out of the way.
        val doc = FakeDocument(PREFIX)
        engine.document = doc
        engine.privacy = privacy
        engine.refresh()
        return English(engine, doc, fake)
    }

    private fun TypingEngine.type(text: String) = text.forEach { handle(KeyAction.Text(it.toString())) }

    /** Types "teh ", which FakeEnglish autocorrects to "the ", then backspaces to undo it. */
    private fun undoAutocorrect(run: English) {
        run.engine.type("teh")
        run.engine.handle(KeyAction.Space)
        run.engine.handle(KeyAction.Backspace)
    }

    @Test
    fun ordinaryFieldLearnsTheUndoneWord() {
        val run = english(FieldPrivacy.NORMAL)
        undoAutocorrect(run)
        assertEquals(PREFIX + "teh", run.doc.text)
        assertEquals(listOf("teh"), run.fake.learned)
    }

    @Test
    fun passwordFieldNeverAutocorrectsSuggestsOrLearns() {
        val run = english(password)
        run.engine.type("hunter")
        assertTrue(run.engine.suggestions.isEmpty())
        run.engine.choose(Suggestion("hunter", Suggestion.Kind.VERBATIM))
        run.engine.type("teh")
        run.engine.handle(KeyAction.Space)
        assertTrue(run.doc.text, run.doc.text.endsWith("teh "))
        run.engine.handle(KeyAction.Backspace)
        assertTrue(run.fake.learned.isEmpty())
    }

    @Test
    fun incognitoFieldStillCorrectsButLearnsNothing() {
        val run = english(incognito)
        run.engine.type("hel")
        assertEquals(listOf("hel"), run.engine.suggestions.map { it.text })
        run.engine.choose(Suggestion("hel", Suggestion.Kind.VERBATIM))
        run.doc.text = PREFIX
        run.doc.cursor = PREFIX.length
        undoAutocorrect(run)
        assertEquals(PREFIX + "teh", run.doc.text)
        assertTrue(run.fake.learned.isEmpty())
    }

    @Test
    fun noSuggestionsFieldShowsTheBarButNeverAutocorrectsOrLearns() {
        val run = english(noSuggestions)
        run.engine.type("teh")
        assertEquals(listOf("teh"), run.engine.suggestions.map { it.text })
        run.engine.handle(KeyAction.Space)
        assertEquals(PREFIX + "teh ", run.doc.text)
        run.engine.type("hel")
        run.engine.choose(Suggestion("hel", Suggestion.Kind.VERBATIM))
        assertEquals(PREFIX + "teh hel ", run.doc.text)
        assertTrue(run.fake.learned.isEmpty())
    }

    @Test
    fun noSuggestionsFieldMarksNoWordAsTheAutocorrection() {
        val marking = object : SuggestionEngine {
            override fun suggestions(context: TypingContext) =
                if (context.currentWord.isEmpty()) emptyList()
                else listOf(Suggestion("the", Suggestion.Kind.CORRECTION, isAutocorrect = true), Suggestion(context.currentWord, Suggestion.Kind.VERBATIM))
            override fun autocorrection(word: String, context: TypingContext): String? = "the"
            override fun learn(word: String) {}
        }
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, TypingEngine.Script.ENGLISH.raw)
        val engine = TypingEngine(marking, null, store)
        engine.document = FakeDocument(PREFIX)
        engine.privacy = noSuggestions
        engine.type("teh")
        assertEquals(listOf("the", "teh"), engine.suggestions.map { it.text })
        assertTrue(engine.suggestions.none { it.isAutocorrect })
        engine.privacy = FieldPrivacy.NORMAL
        engine.refresh()
        assertTrue("control: an ordinary field keeps the mark", engine.suggestions.first().isAutocorrect)
    }

    /** Tibetan engine stand-in that records what the personal lexicon would learn. */
    private class RecordingTibetan : SuggestionEngine, CommitObserving {
        val committed = ArrayList<String>()
        val learned = ArrayList<String>()
        override fun suggestions(context: TypingContext): List<Suggestion> = emptyList()
        override fun autocorrection(word: String, context: TypingContext): String? = null
        override fun learn(word: String) { learned.add(word) }
        override fun didCommit(syllable: String, context: TypingContext) { committed.add(syllable) }
    }

    private fun tibetanCommits(privacy: FieldPrivacy): RecordingTibetan {
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, TypingEngine.Script.TIBETAN.raw)
        val tibetan = RecordingTibetan()
        val engine = TypingEngine(NoEnglish(), tibetan, store)
        engine.document = FakeDocument()
        engine.privacy = privacy
        engine.handle(KeyAction.Text("ཀ")) // KA
        engine.handle(KeyAction.Space)
        engine.choose(Suggestion("ཁ", Suggestion.Kind.VERBATIM)) // KHA
        return tibetan
    }

    @Test
    fun tibetanSyllablesAreRecordedOnlyInOrdinaryFields() {
        val normal = tibetanCommits(FieldPrivacy.NORMAL)
        assertEquals(listOf("ཀ", "ཁ"), normal.committed)
        assertEquals(listOf("ཁ"), normal.learned)
        for (privacy in listOf(password, incognito, noSuggestions)) {
            val run = tibetanCommits(privacy)
            assertTrue(privacy.toString(), run.committed.isEmpty())
            assertTrue(privacy.toString(), run.learned.isEmpty())
        }
    }
}
