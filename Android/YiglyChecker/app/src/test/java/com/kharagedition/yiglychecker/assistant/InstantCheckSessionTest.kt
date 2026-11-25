package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The instant check (grammar rules on this device) in [CheckSession]: same semantics as the desktop
 * app's `set_instant` / `accept` (Desktop/src-tauri/src/session.rs). Its fixes show before the AI
 * check, the AI answer replaces them, an answer for old or AI-checked text is ignored, accepting one
 * leaves the text for the AI, and a dismissed one stays away.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class InstantCheckSessionTest {

    private val text = "I has a apple today"

    /** Rules that find "a apple" → "an apple" (and "has" → "have" when [both]). */
    private class FakeRules(var latency: Long = 0, var both: Boolean = false) : InstantCheck {
        val seen = mutableListOf<String>()
        override suspend fun check(text: String): GrammarCheckResponse? {
            seen += text
            if (latency > 0) delay(latency)
            val fixes = mutableListOf<GrammarCorrection>()
            text.indexOf("a apple").takeIf { it >= 0 }?.let { fixes += fix(it, "a apple", "an apple", "grammar") }
            if (both) text.indexOf("has").takeIf { it >= 0 }?.let { fixes += fix(it, "has", "have", "grammar") }
            return GrammarCheckResponse(original = text, corrections = fixes)
        }
    }

    private fun TestScope.session(repo: FakeAssistantRepository, rules: InstantCheck, auto: Boolean = true, instant: Boolean = true) =
        CheckSession(repo, backgroundScope, debounceMillis = 1_000, minChars = 4, instant = rules, instantDelayMillis = 300).also {
            it.autoCheck = auto
            it.instantRules = instant
        }

    private fun TestScope.after(ms: Long) {
        advanceTimeBy(ms)
        runCurrent()
    }

    @Test
    fun `instant fixes show before the AI check and the AI answer replaces them`() = runTest {
        val repo = FakeAssistantRepository().apply { grammar = { response(it, fix(2, "has", "have")) } }
        val s = session(repo, FakeRules())
        s.setText(text)
        after(300)
        val st = s.state.value
        assertEquals(1, st.issues.size)
        assertTrue(st.issues[0].instant)
        assertEquals("an apple", st.issues[0].replacement)
        assertEquals(CheckStatus.IDLE, st.status)
        assertTrue("shown before the AI answers", st.showsIssues)
        assertEquals(0, repo.grammarCalls)

        settle()
        val done = s.state.value
        assertEquals(CheckStatus.READY, done.status)
        assertEquals(listOf("have"), done.issues.map { it.replacement })
        assertTrue(done.issues.none { it.instant })
    }

    @Test
    fun `instant fixes stay on show while the AI check runs`() = runTest {
        val repo = FakeAssistantRepository().apply { latency = 2_000 }
        val s = session(repo, FakeRules())
        s.setText(text)
        after(1_100)
        assertEquals(CheckStatus.CHECKING, s.state.value.status)
        assertTrue(s.state.value.showsIssues)
    }

    @Test
    fun `an instant answer for text the user has typed over is ignored`() = runTest {
        val rules = FakeRules(latency = 500)
        val s = session(FakeAssistantRepository(), rules, auto = false)
        s.setText(text)
        after(400) // the rules are reading `text`
        s.setText("$text and more")
        after(200)
        assertTrue(s.state.value.issues.isEmpty())
        assertFalse(s.setInstant(text, rules.check(text)!!))
        assertTrue(s.state.value.issues.isEmpty())
    }

    @Test
    fun `an instant answer for text the AI has checked is ignored`() = runTest {
        val repo = FakeAssistantRepository()
        val s = session(repo, FakeRules(), auto = false, instant = false)
        s.setText(text)
        s.check()
        settle()
        assertTrue(s.state.value.isAllGood)
        assertFalse(s.setInstant(text, FakeRules().check(text)!!))
        assertTrue(s.state.value.isAllGood)
    }

    @Test
    fun `nothing runs on the device while the setting is off`() = runTest {
        val rules = FakeRules()
        val s = session(FakeAssistantRepository(), rules, auto = false, instant = false)
        s.setText(text)
        settle()
        assertTrue(rules.seen.isEmpty())
        assertTrue(s.state.value.issues.isEmpty())
    }

    @Test
    fun `accepting an instant fix leaves the text for the AI check`() = runTest {
        val repo = FakeAssistantRepository()
        val s = session(repo, FakeRules())
        s.setText(text)
        after(300)
        val newText = s.accept(s.state.value.issues.single().id)
        assertEquals("I has an apple today", newText)
        val st = s.state.value
        assertNotEquals("not marked as checked by the AI", newText, st.checkedText)
        assertEquals(CheckStatus.IDLE, st.status)
        assertEquals(text, st.undoText)
        assertEquals(0, repo.grammarCalls)
        settle()
        assertEquals("the auto-check ran on the new text", 1, repo.grammarCalls)
        assertEquals(newText, s.state.value.checkedText)
    }

    @Test
    fun `accept all with only instant fixes still leaves the text for the AI check`() = runTest {
        val repo = FakeAssistantRepository()
        val s = session(repo, FakeRules(both = true))
        s.setText(text)
        after(300)
        assertEquals(2, s.state.value.issues.size)
        assertEquals("I have an apple today", s.acceptAll())
        assertNull(s.state.value.checkedText)
        settle()
        assertEquals(1, repo.grammarCalls)
        assertEquals("I have an apple today", s.state.value.checkedText)
    }

    @Test
    fun `accepting an instant fix while the AI checks the old text checks the new text`() = runTest {
        // The keyboard: no auto-check, the panel asked for a check, the rules answered first.
        val repo = FakeAssistantRepository().apply { latency = 2_000 }
        val s = session(repo, FakeRules(), auto = false)
        s.setText(text)
        s.check()
        after(300)
        assertEquals(CheckStatus.CHECKING, s.state.value.status)
        val newText = s.accept(s.state.value.issues.single().id)!!
        settle()
        assertEquals(2, repo.grammarCalls)
        val st = s.state.value
        assertEquals(CheckStatus.READY, st.status)
        assertEquals(newText, st.checkedText)
    }

    @Test
    fun `a dismissed instant fix does not come back`() = runTest {
        val rules = FakeRules()
        val s = session(FakeAssistantRepository(), rules, auto = false)
        s.setText(text)
        after(300)
        s.dismiss(s.state.value.issues.single().id)
        assertTrue(s.setInstant(text, rules.check(text)!!))
        assertTrue(s.state.value.issues.isEmpty())
    }

    @Test
    fun `instant fixes pass the same safety filters as AI fixes`() = runTest {
        val s = session(FakeAssistantRepository(), FakeRules(), auto = false, instant = false)
        s.setText(text)
        val bad = GrammarCheckResponse(
            original = text,
            corrections = listOf(
                fix(50, "has", "have"), // not in the text
                fix(8, "apple", "apple"), // no change
                fix(2, "has", "ha‮s") // a hidden bidi character
            )
        )
        assertTrue(s.setInstant(text, bad))
        assertTrue(s.state.value.issues.isEmpty())
    }

    @Test
    fun `the pill shows instant fixes`() = runTest {
        val s = session(FakeAssistantRepository(), FakeRules(), auto = false)
        val pill = PillState(s, backgroundScope)
        s.setText(text)
        after(300)
        assertTrue(pill.content.value is PillContent.Found)
    }

    @Test
    fun `the real Tibetan rules feed the session`() = runTest {
        val rules = TibetanRules({ javaClass.classLoader!!.getResourceAsStream(TibetanRules.BUNDLE_NAME)!!.bufferedReader().use { it.readText() } })
        val tibetan = "དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།"
        val s = session(FakeAssistantRepository(), rules, auto = false, instant = false)
        s.setText(tibetan)
        // The engine runs on its own thread; wait for it outside the test clock.
        val answer = runBlocking { rules.check(tibetan) }!!
        assertTrue(s.setInstant(tibetan, answer))
        val issue = s.state.value.issues.single()
        assertTrue(issue.instant)
        assertEquals("ཀྱི", issue.replacement)
        assertEquals("དཔེ་མཛོད་ཀྱི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།", s.accept(issue.id))
        runBlocking { rules.release() }
    }
}
