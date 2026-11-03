package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.english.KeyboardGeometry
import com.kharagedition.yiglychecker.keyboard.core.english.LatinEnglishEngine
import com.kharagedition.yiglychecker.keyboard.core.english.LearnedWords
import com.kharagedition.yiglychecker.keyboard.core.english.Lexicon
import com.kharagedition.yiglychecker.keyboard.core.english.ProximityState
import com.kharagedition.yiglychecker.keyboard.core.english.ProximityType
import com.kharagedition.yiglychecker.keyboard.core.english.TouchPoint
import com.kharagedition.yiglychecker.keyboard.core.english.TrieBuilder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** english.json: the LatinIME-based engine against the real bundled dictionary. */
class EnglishFixtureTest {
    private val fixture = SharedFixtures.json("english.json")
    private lateinit var store: com.kharagedition.yiglychecker.keyboard.core.KeyValueStore
    private lateinit var engine: LatinEnglishEngine

    @Before
    fun setUp() {
        store = freshStore()
        engine = LatinEnglishEngine(SharedFixtures.englishLexicon, LearnedWords(store))
    }

    private fun bar(text: String): List<Suggestion> = engine.suggestions(TypingContext.of(text))

    private fun fix(word: String, after: String = ""): String? = engine.autocorrection(word, TypingContext.of(after + word))

    @Test
    fun autocorrect() {
        for (case in fixture.objects("autocorrect")) {
            assertEquals(case.str("word"), case.strOrNull("expect"), fix(case.str("word")))
        }
    }

    @Test
    fun bar() {
        for (case in fixture.objects("bar")) {
            val before = case.str("before")
            val s = bar(before)
            val texts = s.map { it.text }
            case.strOrNull("autocorrectText")?.let { assertEquals("$before: autocorrect", it, s.firstOrNull { x -> x.isAutocorrect }?.text) }
            case.strings("containsAny")?.let { any -> assertTrue("$before: $texts", any.any { texts.contains(it) }) }
            case.strOrNull("contains")?.let { assertTrue("$before: $texts", texts.contains(it)) }
            case.strOrNull("first")?.let { assertEquals("$before: first of $texts", it, texts.firstOrNull()) }
            case.strOrNull("firstKind")?.let { assertEquals("$before: first kind", it, s.firstOrNull()?.kind?.name?.lowercase()) }
            case.strOrNull("second")?.let { assertEquals("$before: second of $texts", it, texts.getOrNull(1)) }
            case.bool("secondIsAutocorrect")?.let { assertEquals("$before: second autocorrect", it, s.getOrNull(1)?.isAutocorrect) }
            case.int("maxCount")?.let { assertTrue("$before: count ${s.size}", s.size <= it) }
            case.strOrNull("restKind")?.let { k -> assertTrue("$before: $s", s.drop(1).all { it.kind.name.lowercase() == k }) }
            case.strOrNull("allKind")?.let { k -> assertTrue("$before: $s", s.all { it.kind.name.lowercase() == k }) }
            case.bool("nonEmpty")?.let { assertFalse("$before: empty", s.isEmpty()) }
            case.bool("allCapitalized")?.let { assertTrue("$before: $texts", texts.all { it.first().isUpperCase() }) }
            case.bool("empty")?.let { assertTrue("$before: $texts", s.isEmpty()) }
        }
    }

    @Test
    fun learnedWordIsKeptCompletedAndCorrected() {
        val l = fixture.getAsJsonObject("learned")
        val word = l.str("word")
        assertFalse(engine.isValid(word))
        engine.learn(word)
        assertTrue(engine.isValid(word))
        assertNull(fix(word))
        assertTrue(bar(l.str("completionOf")).map { it.text }.contains(word))
        assertTrue(bar(l.str("correctionOf")).map { it.text }.contains(word))
        // Stored, so a new engine knows it too.
        val again = LatinEnglishEngine(SharedFixtures.englishLexicon, LearnedWords(store))
        assertNull(again.autocorrection(word, TypingContext.of(word)))
    }

    @Test
    fun extraWordSourceOnlyCoversUnknownLetters() {
        engine.isKnownWord = { it == "Zyxwar" || it == "paris" }
        assertNull(fix("Zyxwar"))              // not in the dictionary: trusted
        assertEquals("Paris", fix("paris"))    // dictionary knows these letters: it decides
    }

    @Test
    fun geometryNeighboursFollowTheLayout() {
        val g = fixture.getAsJsonObject("geometry")
        val state = ProximityState(g.strings("typed")!!.map { TouchPoint(it[0]) }, KeyboardGeometry.qwerty)
        for ((index, letters) in g.getAsJsonObject("proximity").entrySet()) {
            for (n in letters.asString) assertEquals("$n", ProximityType.PROXIMITY, state.proximityType(index.toInt(), n.code))
        }
        for ((index, letters) in g.getAsJsonObject("substitution").entrySet()) {
            for (n in letters.asString) assertEquals("$n", ProximityType.SUBSTITUTION, state.proximityType(index.toInt(), n.code))
        }
        for ((index, letters) in g.getAsJsonObject("additionalProximity").entrySet()) {
            for (n in letters.asString) assertEquals("$n", ProximityType.ADDITIONAL_PROXIMITY, state.proximityType(index.toInt(), n.code))
        }
        for (case in g.objects("pointToKeyLength")) {
            assertEquals(case.double("expect")!!.toFloat(), state.pointToKeyLength(case.int("index")!!, case.str("key")[0].code), 1e-6f)
        }
        val edge = g.getAsJsonObject("edgeTouch")
        val centre = ProximityState(listOf(TouchPoint(edge.str("character")[0])), KeyboardGeometry.qwerty)
        val shifted = ProximityState(listOf(TouchPoint(edge.str("character")[0], edge.double("x"), edge.double("y"))), KeyboardGeometry.qwerty)
        val target = edge.str("closerTo")[0].code
        assertTrue(shifted.pointToKeyLength(0, target) < centre.pointToKeyLength(0, target))
    }

    @Test
    fun userDictionaryRoundTrip() {
        val u = fixture.getAsJsonObject("userDictionary")
        val entries = u.getAsJsonArray("entries").map { val a = it.asJsonArray; Pair(a[0].asString, a[1].asInt) }
        val lexicon = Lexicon.fromBytes(TrieBuilder.build(entries))
        for ((key, expected) in u.getAsJsonObject("lookups").entrySet()) {
            assertEquals(key, expected.stringsOrNull(), lexicon.words(Lexicon.key(key)).map { it.text })
        }
    }

    @Test
    fun bundledDictionaryContents() {
        val d = fixture.getAsJsonObject("dictionary")
        val lexicon = SharedFixtures.englishLexicon
        assertTrue(lexicon.wordCount > d.int("minWordCount")!!)
        assertEquals(d.int("probabilityOfThe"), lexicon.words(Lexicon.key("the")).first().probability)
        assertFalse(lexicon.bigrams(null).isEmpty())
        assertTrue(lexicon.byteCount < d.int("maxBytes")!!)
    }

    @Test
    fun speed() {
        val words = listOf("teh", "becuase", "hwllo", "mornin", "keybaord", "definately", "the", "acommodate")
        val start = System.nanoTime()
        var count = 0
        repeat(3) {
            for (word in words) for (end in 1 until word.length) {
                engine.suggestions(TypingContext.of("I think " + word.substring(0, end)))
                count++
            }
        }
        val perQuery = (System.nanoTime() - start) / 1e6 / count
        println("LatinEnglishEngine: %.1f ms/query over %d queries".format(perQuery, count))
    }
}
