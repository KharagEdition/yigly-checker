package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.assistant.dictionary.BundleDictionaryEngine
import com.kharagedition.yiglychecker.assistant.dictionary.OfferAnswer
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.dictionary.FakeDictionaryServer
import com.kharagedition.yiglychecker.data.dictionary.MemoryDictionaryStore
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The personal dictionary in [CheckSession], through the real rules bundle: words sent with the AI
 * check, every answer filtered, "Add to dictionary" removing the cards on the word (and Undo), and
 * the offer after repeated Dismiss.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class DictionarySessionTest {

    private val text = "We went to Samye and then Samye's library on foot."

    private class Setup(val session: CheckSession, val dictionary: PersonalDictionary, val repo: FakeAssistantRepository, val rules: TibetanRules)

    private fun TestScope.setup(words: List<String> = emptyList(), instant: InstantCheck? = null, configure: FakeAssistantRepository.() -> Unit = {}): Setup {
        val rules = TibetanRules(
            { javaClass.classLoader!!.getResourceAsStream(TibetanRules.BUNDLE_NAME)!!.bufferedReader().use { it.readText() } },
            dispatcher = StandardTestDispatcher(testScheduler)
        )
        var now = 1_000_000L
        val dictionary = PersonalDictionary(
            store = MemoryDictionaryStore().apply { this.words = words },
            engine = BundleDictionaryEngine(rules),
            remote = FakeDictionaryServer(),
            signedIn = { false },
            scope = backgroundScope,
            clock = { now++ }
        )
        val repo = FakeAssistantRepository().apply(configure)
        val session = CheckSession(repo, backgroundScope, instant = instant, instantDelayMillis = 300, dictionary = dictionary)
        return Setup(session, dictionary, repo, rules)
    }

    /** "Samye" → "same" at each place (one possessive in [text]), and "foot" → "feet" when it is there. */
    private fun answer(t: String) = response(
        t,
        *(Regex("Samye").findAll(t).map { fix(it.range.first, "Samye", "same") } +
            Regex("foot").findAll(t).map { fix(it.range.first, "foot", "feet", "grammar") }).toList().toTypedArray()
    )

    @Test
    fun `the AI check is sent only the words in the text, and cards on them are never shown`() = runTest {
        val s = setup(words = listOf("Lhasa", "Samye", "momo")) { grammar = { answer(it) } }
        s.session.setText(text)
        s.session.check()
        settle()
        assertEquals(listOf(listOf("Samye")), s.repo.dictionarySent)
        assertEquals(listOf("feet"), s.session.state.value.issues.map { it.replacement })
        s.rules.release()
    }

    @Test
    fun `with no words the check is sent as before`() = runTest {
        val s = setup { grammar = { answer(it) } }
        s.session.setText(text)
        s.session.check()
        settle()
        assertTrue(s.repo.dictionarySent.isEmpty())
        assertEquals(3, s.session.state.value.issues.size)
        s.rules.release()
    }

    @Test
    fun `Add to dictionary takes away every card on the word at once, and Undo brings them back`() = runTest {
        val s = setup { grammar = { answer(it) } }
        s.session.setText(text)
        s.session.check()
        settle()
        val issues = s.session.state.value.issues
        assertEquals(listOf("Samye", "Samye", "foot"), issues.map { it.dictionaryWord })
        assertTrue(issues.none { it.offerAdd })

        s.session.addToDictionary(issues.first().id)
        settle()
        val after = s.session.state.value
        assertEquals(listOf("feet"), after.issues.map { it.replacement })
        assertEquals("Samye", after.addedWord)
        assertEquals(listOf("Samye"), s.dictionary.list.value)
        assertEquals("no new check", 1, s.repo.grammarCalls)

        s.session.undoAdd()
        settle()
        assertEquals(3, s.session.state.value.issues.size)
        assertNull(s.session.state.value.addedWord)
        assertTrue(s.dictionary.list.value.isEmpty())
        s.rules.release()
    }

    @Test
    fun `a card on two words or a sentence has no Add to dictionary`() = runTest {
        val t = "I has went to the shop today"
        val s = setup { grammar = { response(it, fix(2, "has went", "went")) } }
        s.session.setText(t)
        s.session.check()
        settle()
        assertNull(s.session.state.value.issues.single().dictionaryWord)
        s.rules.release()
    }

    @Test
    fun `three dismissals of a word in different fields make the next card offer it`() = runTest {
        val s = setup { grammar = { answer(it) } }
        val fields = listOf("Off to Samye today.", "Samye is far away.", "Back from Samye now.")
        for (field in fields) {
            s.session.fieldChanged(field)
            s.session.check()
            settle()
            val card = s.session.state.value.issues.first { it.dictionaryWord == "Samye" }
            assertFalse(card.offerAdd)
            s.session.dismiss(card.id)
            settle()
        }
        s.session.fieldChanged(text)
        s.session.check()
        settle()
        val offered = s.session.state.value.issues.filter { it.dictionaryWord == "Samye" }
        assertTrue(offered.isNotEmpty() && offered.all { it.offerAdd })
        assertFalse("not for another word", s.session.state.value.issues.single { it.dictionaryWord == "foot" }.offerAdd)

        // Not now: the question goes, and comes back only after 3 more.
        s.session.answerOffer(offered.first().id, OfferAnswer.NOT_NOW)
        settle()
        assertTrue(s.session.state.value.issues.none { it.offerAdd })
        assertTrue(s.dictionary.list.value.isEmpty())
        s.rules.release()
    }

    @Test
    fun `dismissing again in the same field counts once, and Wrong suggestion counts`() = runTest {
        val s = setup { grammar = { answer(it) } }
        s.session.setText(text)
        s.session.check()
        settle()
        s.session.state.value.issues.filter { it.dictionaryWord == "Samye" }.forEach { s.session.dismiss(it.id) }
        settle()
        assertFalse(s.dictionary.shouldOffer("Samye"))

        for (field in listOf("Samye one.", "Samye two.")) {
            s.session.fieldChanged(field)
            s.session.check()
            settle()
            s.session.noteWrong(s.session.state.value.issues.first().id)
            settle()
        }
        assertTrue(s.dictionary.shouldOffer("Samye"))
        assertTrue("the reported card stays and now offers", s.session.state.value.issues.first().offerAdd)
        s.rules.release()
    }

    @Test
    fun `Add on the offer adds the word`() = runTest {
        val s = setup { grammar = { answer(it) } }
        repeat(3) { i ->
            s.session.fieldChanged("Samye number $i.")
            s.session.check()
            settle()
            s.session.dismiss(s.session.state.value.issues.first().id)
            settle()
        }
        s.session.fieldChanged(text)
        s.session.check()
        settle()
        val card = s.session.state.value.issues.first { it.offerAdd }
        s.session.answerOffer(card.id, OfferAnswer.ADD)
        settle()
        assertEquals(listOf("Samye"), s.dictionary.list.value)
        assertEquals(listOf("feet"), s.session.state.value.issues.map { it.replacement })
        assertFalse("counted no more", s.dictionary.shouldOffer("Samye"))
        s.rules.release()
    }

    @Test
    fun `no dictionary actions where nothing may be learned`() = runTest {
        val s = setup { grammar = { answer(it) } }
        s.session.dictionaryActions = false
        s.session.setText(text)
        s.session.check()
        settle()
        val issues = s.session.state.value.issues
        assertTrue(issues.all { it.dictionaryWord == null && !it.offerAdd })
        s.session.dismiss(issues.first().id)
        settle()
        assertFalse(s.dictionary.shouldOffer("Samye"))
        s.rules.release()
    }

    @Test
    fun `the instant check gets the words, and its answer is filtered too`() = runTest {
        val seen = mutableListOf<List<String>>()
        val rules = object : InstantCheck {
            override suspend fun check(text: String): GrammarCheckResponse? = check(text, emptyList())
            override suspend fun check(text: String, words: List<String>): GrammarCheckResponse? {
                seen += words
                // Rules that ignore the words: the session's filter still removes the card.
                return GrammarCheckResponse(original = text, corrections = listOf(fix(text.indexOf("Samye"), "Samye", "same")))
            }
        }
        val s = setup(words = listOf("Samye"), instant = rules)
        s.session.instantRules = true
        s.session.setText(text)
        settle()
        assertEquals(listOf(listOf("Samye")), seen)
        assertTrue(s.session.state.value.issues.isEmpty())
        s.rules.release()
    }

    @Test
    fun `the real Tibetan rules leave a dictionary word alone`() = runTest {
        val tibetan = "དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།"
        val s = setup(words = listOf("གི")) { grammar = { response(it) } }
        val bundle = TibetanRules(
            { javaClass.classLoader!!.getResourceAsStream(TibetanRules.BUNDLE_NAME)!!.bufferedReader().use { it.readText() } },
            dispatcher = StandardTestDispatcher(testScheduler)
        )
        val session = CheckSession(FakeAssistantRepository(), backgroundScope, minChars = 1, instant = bundle, instantDelayMillis = 300, dictionary = s.dictionary)
        session.instantRules = true
        session.setText(tibetan)
        settle()
        assertTrue(session.state.value.issues.isEmpty())
        s.dictionary.remove("གི")
        session.setText("$tibetan ")
        settle()
        assertEquals("ཀྱི", session.state.value.issues.single().replacement)
        bundle.release()
        s.rules.release()
    }
}
