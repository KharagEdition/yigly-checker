package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.predict.PersonalLexicon
import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanLanguageModel
import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanSuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanScript
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanText
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** tibetan-predict.json and tibetan-fixture-parity.json on the small fixture model. */
class TibetanPredictFixtureTest {
    private val fixture = SharedFixtures.json("tibetan-predict.json")
    private val model: TibetanLanguageModel get() = SharedFixtures.fixtureModel

    private fun engine(personal: PersonalLexicon? = null) = TibetanSuggestionEngine(model, personal)

    private fun ctx(before: String): TypingContext = TibetanText.typingContext(before)

    @Test
    fun prefixRangeIsContiguousAndExact() {
        val m = model
        val prefix = fixture.getAsJsonObject("prefixRange").str("prefix")
        val range = m.idRange(prefix)
        assertFalse(range.isEmpty())
        for (id in range) assertTrue(TibetanText.hasPrefix(m.syllable(id), prefix))
        assertFalse(TibetanText.hasPrefix(m.syllable(range.first - 1), prefix))
        if (range.last + 1 < m.vocabularySize) assertFalse(TibetanText.hasPrefix(m.syllable(range.last + 1), prefix))
        assertTrue(m.idRange(fixture.getAsJsonObject("prefixRange").str("empty")).isEmpty())
        assertEquals(range.first, m.id(m.syllable(range.first)))
    }

    /** The Kotlin reader agrees with the Python reference (ylm/model.py), case by case. */
    @Test
    fun parityWithPythonReference() {
        val cases = com.google.gson.JsonParser.parseString(SharedFixtures.text("tibetan-fixture-parity.json")).asJsonArray.objects()
        assertTrue(cases.size > 50)
        val m = model
        val e = engine()
        e.tuning.wordContinuation = 2f  // syllables only, no word extension
        var topMatches = 0
        for (c in cases) {
            val history = c.strings("history")!!
            val ids = history.map { m.id(it) ?: TibetanLanguageModel.UNK }
            val scorer = m.scorer(ids)
            for ((syllable, expected) in c.getAsJsonObject("logprobs").entrySet()) {
                assertEquals("$history $syllable", expected.asFloat, scorer.logProb(m.id(syllable)!!), 1e-3f)
            }
            if (e.ranked(ids, history, "", 3) == c.strings("top3")) topMatches++
            if (e.ranked(ids, history, c.str("prefix"), 3) == c.strings("top3_prefix")) topMatches++
        }
        // Candidate pruning may reorder an exact tie now and then; never more.
        assertTrue("top-3 matches: $topMatches of ${2 * cases.size}", topMatches.toDouble() / (2 * cases.size) >= 0.98)
    }

    @Test
    fun suggestions() {
        val e = engine()
        for (case in fixture.objects("suggestions")) {
            val before = case.str("before")
            val s = e.suggestions(ctx(before))
            case.int("count")?.let { assertEquals("$before: count", it, s.size) }
            case.bool("nonEmpty")?.let { assertFalse("$before: empty", s.isEmpty()) }
            case.strOrNull("allKind")?.let { kind -> assertTrue("$before: kinds $s", s.all { it.kind.name.lowercase() == kind }) }
            case.strOrNull("allHavePrefix")?.let { p -> assertTrue("$before: $s", s.all { TibetanText.hasPrefix(it.text, p) }) }
            case.strOrNull("first")?.let { assertEquals("$before: first", it, s.firstOrNull()?.text) }
            case.bool("firstIsAutocorrect")?.let { assertEquals("$before: autocorrect", it, s.firstOrNull()?.isAutocorrect) }
        }
    }

    @Test
    fun autocorrect() {
        val e = engine()
        for (case in fixture.objects("autocorrect")) {
            assertEquals(case.str("word"), case.strOrNull("expect"), e.autocorrection(case.str("word"), ctx(case.str("before"))))
        }
    }

    @Test
    fun corrections() {
        val e = engine()
        for (case in fixture.objects("corrections")) {
            assertEquals(case.str("typed"), case.str("first"), e.corrections(case.str("typed"), case.strings("history")!!, 1).firstOrNull()?.text)
        }
    }

    @Test
    fun suggestsWholeWordWhenRestIsLikely() {
        val e = engine()
        e.tuning.wordContinuation = 0f
        for (case in fixture.objects("wordExtension")) {
            val s = e.suggestions(ctx(case.str("before")))
            assertTrue("$s", s.any { it.text.contains(TibetanScript.TSHEG) })
        }
    }

    @Test
    fun insistedSyllableIsLeftAlone() {
        val e = engine(PersonalLexicon(freshStore()))
        val learn = fixture.getAsJsonObject("learn")
        val context = ctx(learn.str("before"))
        assertNotNull(e.autocorrection(learn.str("word"), context))
        e.learn(learn.str("word"))
        assertNull(e.autocorrection(learn.str("word"), context))
    }

    @Test
    fun personalHistoryPromotesUsersSyllables() {
        val store = freshStore()
        val personal = PersonalLexicon(store)
        val e = engine(personal)
        val before = e.suggestions(ctx("ང་"))
        // A syllable the model rarely puts after ང.
        val target = model.syllable(model.idRange("ཞ").first)
        repeat(60) {
            e.didCommit("ང", TypingContext("ང"))
            e.didCommit(target, TypingContext(target, listOf("ང")))
        }
        val after = e.suggestions(ctx("ང་"))
        assertFalse(before.map { it.text }.contains(target))
        assertEquals(target, after.first().text)
        personal.save()
        assertTrue(PersonalLexicon(store).probability(target, "ང") > 0)
    }

    @Test
    fun predictionsAreThreeAndKinds() {
        val next = engine().suggestions(ctx("དེ་"))
        assertEquals(3, next.size)
        assertTrue(next.all { it.kind == Suggestion.Kind.PREDICTION })
    }
}
