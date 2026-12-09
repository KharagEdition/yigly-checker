package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.remote.dto.FairUseInfo
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.data.feedback.SuggestionStatus
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.google.gson.Gson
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

    // ── Found by testing on the emulator and review (2026-11-25) ────────────────────────────

    /** The server's answer when the AI is down (PR #271): its grammar rules, marked as such. */
    private fun rulesFallback(text: String, vararg fixes: GrammarCorrection) = ApiResult.Success(
        GrammarCheckResponse(original = text, corrections = fixes.toList(), engine = "rules", fallback = "rules"),
        "req-fallback"
    )

    @Test
    fun `the server's rules answer when the AI is down shows like instant fixes and leaves the text unchecked`() = runTest {
        val repo = FakeAssistantRepository().apply { grammar = { rulesFallback(it, fix(6, "a apple", "an apple", "grammar")) } }
        val s = session(repo, FakeRules(), auto = false, instant = false)
        s.setText(text)
        s.check()
        settle()
        val st = s.state.value
        assertEquals(listOf("an apple"), st.issues.map { it.replacement })
        assertTrue("shown as the rules' fix, not the AI's", st.issues.single().instant)
        assertTrue(st.showsIssues)
        assertFalse("not 'all good': the AI has not read it", st.isAllGood)
        assertEquals(CheckStatus.IDLE, st.status)
        assertNull("the AI has not checked it", st.checkedText)
        assertNull("nothing to rate as an AI check", st.requestId)
        // Check asks the AI again (the text is not up to date).
        s.check()
        settle()
        assertEquals(2, repo.grammarCalls)
    }

    @Test
    fun `accepting a fix from the server's rules answer leaves the text for the AI`() = runTest {
        val repo = FakeAssistantRepository().apply { grammar = { rulesFallback(it, fix(6, "a apple", "an apple", "grammar")) } }
        val s = session(repo, FakeRules(), auto = false, instant = false)
        s.setText(text)
        s.check()
        settle()
        val fixed = s.accept(s.state.value.issues.single().id)
        assertEquals("I has an apple today", fixed)
        assertNotEquals(fixed, s.state.value.checkedText)
        assertFalse(s.state.value.isAllGood)
    }

    @Test
    fun `a rules answer with nothing found is not 'all good'`() = runTest {
        val repo = FakeAssistantRepository().apply { grammar = { rulesFallback(it) } }
        val s = session(repo, FakeRules(), auto = false, instant = false)
        s.setText(text)
        s.check()
        settle()
        assertFalse(s.state.value.isAllGood)
        assertNull(s.state.value.checkedText)
        // Finished, not "Checking…" for ever: the panel shows "AI check unavailable" with a Retry.
        assertEquals(CheckStatus.IDLE, s.state.value.status)
        assertTrue(s.state.value.aiUnavailable)
        settle()
        assertEquals("no automatic retry", 1, repo.grammarCalls)
    }

    // Owner's request 2026-11-26: past Premium's fair-use limit the panel says when AI is back.
    @Test
    fun `a fair-use rules answer keeps the time AI is back and the next check clears it`() = runTest {
        val resetAt = "2026-11-30T18:40:00.000Z"
        var limited = true
        val repo = FakeAssistantRepository().apply {
            grammar = {
                if (limited) ApiResult.Success(
                    GrammarCheckResponse(
                        original = it, corrections = emptyList(), engine = "rules", fallback = "rules",
                        fairUse = FairUseInfo(limited = true, resetAt = resetAt)
                    ),
                    "req-fair-use"
                ) else rulesFallback(it)
            }
        }
        val s = session(repo, FakeRules(), auto = false, instant = false)
        s.setText(text)
        s.check()
        settle()
        assertTrue(s.state.value.aiUnavailable)
        assertEquals(resetAt, s.state.value.aiBackAt)
        // The AI went down instead: no time.
        limited = false
        s.check()
        settle()
        assertTrue(s.state.value.aiUnavailable)
        assertNull(s.state.value.aiBackAt)
    }

    @Test
    fun `fairUseUntil only for a limited answer with a time`() {
        assertEquals("t", GrammarCheckResponse(fairUse = FairUseInfo(limited = true, resetAt = "t")).fairUseUntil)
        assertNull(GrammarCheckResponse(fairUse = FairUseInfo(limited = false, resetAt = "t")).fairUseUntil)
        assertNull(GrammarCheckResponse(fairUse = FairUseInfo(limited = true, resetAt = null)).fairUseUntil)
        assertNull(GrammarCheckResponse().fairUseUntil)
    }

    // ── Found by review (2026-11-26) ────────────────────────────────────────────────────────

    @Test
    fun `keyboard - accepting the last instant fix after the AI check failed checks again once`() = runTest {
        // Root cause: accepting an instant fix sets IDLE and only re-checked with auto-check on or a
        // check running. The keyboard has auto-check off, so after an offline error the panel was left
        // with no fixes, no answer and nothing running: "Checking…" for ever.
        val repo = FakeAssistantRepository().apply { grammar = { ApiResult.Error("Failed to connect") } }
        val s = session(repo, FakeRules(), auto = false)
        s.setText(text)
        s.check()
        settle()
        assertEquals(CheckStatus.ERROR, s.state.value.status)
        assertEquals(1, repo.grammarCalls)
        s.accept(s.state.value.issues.single().id)
        settle()
        val st = s.state.value
        assertEquals("one more attempt, then the error again (no loop offline)", 2, repo.grammarCalls)
        assertEquals(CheckStatus.ERROR, st.status)
        assertTrue(st.issues.isEmpty())
    }

    @Test
    fun `keyboard - the check after the last instant fix answers when back online`() = runTest {
        var online = false
        val repo = FakeAssistantRepository().apply {
            grammar = { if (online) response(it) else ApiResult.Error("Failed to connect") }
        }
        val s = session(repo, FakeRules(), auto = false)
        s.setText(text)
        s.check()
        settle()
        online = true
        val fixed = s.accept(s.state.value.issues.single().id)
        settle()
        assertTrue(s.state.value.isAllGood)
        assertEquals(fixed, s.state.value.checkedText)
    }

    @Test
    fun `keyboard - dismissing the last instant fix after accepting one checks the text`() = runTest {
        val repo = FakeAssistantRepository().apply { grammar = { ApiResult.Error("Failed to connect") } }
        val s = session(repo, FakeRules(both = true), auto = false)
        s.setText(text)
        s.check()
        settle()
        val ids = s.state.value.issues.map { it.id }
        assertEquals(2, ids.size)
        s.accept(ids[0])
        assertEquals("an instant fix is left: nothing sent yet", 1, repo.grammarCalls)
        // The device rules re-read the new text 300 ms later and find the other fix again.
        settle()
        val left = s.state.value.issues.single()
        assertEquals(CheckStatus.IDLE, s.state.value.status)
        s.dismiss(left.id)
        settle()
        assertEquals(2, repo.grammarCalls)
        assertEquals(CheckStatus.ERROR, s.state.value.status)
    }

    @Test
    fun `accepting the last fix of the server's rules answer does not retry the AI by itself`() = runTest {
        val repo = FakeAssistantRepository().apply { grammar = { rulesFallback(it, fix(6, "a apple", "an apple", "grammar")) } }
        val s = session(repo, FakeRules(), auto = false, instant = false)
        s.setText(text)
        s.check()
        settle()
        s.accept(s.state.value.issues.single().id)
        settle()
        assertEquals(1, repo.grammarCalls)
        assertTrue("shown as finished with a Retry", s.state.value.aiUnavailable)
        assertTrue(s.state.value.issues.isEmpty())
        s.check() // Retry
        settle()
        assertEquals(2, repo.grammarCalls)
    }

    @Test
    fun `the device rules keep the server's rules fixes in mixed text`() = runTest {
        // Root cause: setInstant replaced every instant fix, so 300 ms after accepting one fix of the
        // server's answer the device rules (which find only "a apple") wiped the server's other fixes.
        val repo = FakeAssistantRepository().apply {
            grammar = { rulesFallback(it, fix(2, "has", "have", "grammar"), fix(14, "today", "today.", "punctuation")) }
        }
        val s = session(repo, FakeRules(), auto = false)
        s.setText(text)
        s.check()
        settle()
        // The server's answer came first; the device rules (300 ms) added theirs beside it.
        assertEquals(listOf("have", "an apple", "today."), s.state.value.issues.map { it.replacement })
        assertTrue(s.state.value.issues.all { it.instant })
        assertEquals(listOf(true, false, true), s.state.value.issues.map { it.serverRules })
        val fixed = s.accept(s.state.value.issues.first().id)
        assertEquals("I have a apple today", fixed)
        settle() // the device rules read the new text
        val st = s.state.value
        assertEquals(listOf("an apple", "today."), st.issues.map { it.replacement })
        assertEquals("today", fixed!!.substring(st.issues[1].start, st.issues[1].end))
        assertEquals(listOf(false, true), st.issues.map { it.serverRules })
        assertEquals("no automatic retry", 1, repo.grammarCalls)
    }

    @Test
    fun `the fallback fields are read from the server's JSON`() {
        val json = """{"original":"x","corrections":[],"engine":"rules","fallback":"rules","meta":{"model":"rules"}}"""
        val r = Gson().fromJson(json, GrammarCheckResponse::class.java)
        assertTrue(r.isRulesFallback)
        val ai = Gson().fromJson("""{"original":"x","corrections":[],"meta":{"model":"gemini"}}""", GrammarCheckResponse::class.java)
        assertFalse(ai.isRulesFallback)
    }

    @Test
    fun `instant fixes stay when the AI check fails (offline)`() = runTest {
        // Root cause: the error branch cleared every issue, so on a phone with no network the rules'
        // fixes vanished as soon as the auto-check failed (seen on the emulator, about 2 s after typing).
        val repo = FakeAssistantRepository().apply { grammar = { ApiResult.Error("Failed to connect") } }
        val s = session(repo, FakeRules())
        s.setText(text)
        settle()
        val st = s.state.value
        assertEquals(CheckStatus.ERROR, st.status)
        assertEquals(listOf("an apple"), st.issues.map { it.replacement })
        assertTrue(st.showsIssues)
        assertEquals("I has an apple today", s.accept(st.issues.single().id))
    }

    @Test
    fun `the check report and its outcomes leave out the rules' fixes`() = runTest {
        val repo = FakeAssistantRepository().apply { latency = 5_000 }
        val s = session(repo, FakeRules(both = true), auto = false)
        s.setText(text)
        after(300)
        val ids = s.state.value.issues.map { it.id }
        assertEquals(2, ids.size)
        s.dismiss(ids[0])
        assertTrue("never reached the AI", s.suggestionReport().isEmpty())
        s.accept(ids[1])
        assertTrue(s.suggestionReport().none { it.status == SuggestionStatus.ACCEPTED.api })
    }

    @Test
    fun `wrong suggestion on a rules fix is reported as the rules', not the last AI check's`() = runTest {
        val repo = FakeAssistantRepository().apply {
            grammar = { ApiResult.Success(GrammarCheckResponse(original = it, meta = com.kharagedition.yiglychecker.data.remote.dto.AiMeta("gemini", "google")), "req-ai") }
        }
        val s = session(repo, FakeRules(), auto = false)
        val c = AssistantController(repo, s, backgroundScope)
        s.setText(text)
        s.check()
        settle() // the AI found nothing: request id and model are the AI's
        s.setText("$text again")
        after(300)
        val target = c.suggestionTarget(s.state.value.issues.single { it.instant })
        assertNull(target.requestId)
        assertEquals("rules", target.model)
        assertNull(target.provider)
    }

    // ── A cancelled check is still charged (2026-11-26) ─────────────────────────────────────
    // The server keeps the words of a request the client drops (backend word-quota.middleware.ts,
    // BE-3). Accepting an instant fix used to cancel the running AI check and send a new one, so the
    // user paid twice (and again for each accept with auto-check on). Same fix as the desktop app
    // (session.rs `accepting_two_instant_fixes_during_a_check_lets_it_finish_and_sends_one_more`).

    /** An AI answer that only fits the text as typed: "today" → "tonight". Never right for later text. */
    private fun staleFixRepo() = FakeAssistantRepository().apply {
        latency = 3_000
        grammar = { t -> if (t == text) response(t, fix(t.indexOf("today"), "today", "tonight")) else response(t) }
    }

    @Test
    fun `accepting two instant fixes during a check lets it finish and sends one more`() = runTest {
        val repo = staleFixRepo()
        val s = session(repo, FakeRules(both = true))
        s.setText(text)
        after(1_100) // rules answered at 300 ms, the auto-check is on its way since 1 000 ms
        assertEquals(CheckStatus.CHECKING, s.state.value.status)
        assertEquals(2, s.state.value.issues.size)
        s.accept(s.state.value.issues[0].id)
        after(1_600) // more than the auto-check's wait apart
        s.accept(s.state.value.issues.first { it.instant }.id)
        assertEquals("I have an apple today", s.state.value.text)
        settle()
        settle()
        assertEquals("the running check and one follow-up", 2, repo.grammarCalls)
        assertEquals("the running check was not cancelled half-way", 2, repo.grammarFinished)
        val st = s.state.value
        assertEquals(CheckStatus.READY, st.status)
        assertEquals("I have an apple today", st.checkedText)
        assertTrue("the old text's answer is not shown", st.issues.none { it.replacement == "tonight" })
    }

    @Test
    fun `dismissing an instant fix during a check does not stop it either`() = runTest {
        // The keyboard: no auto-check, its panel asked for a check, the rules answered first.
        val repo = staleFixRepo()
        val s = session(repo, FakeRules(both = true), auto = false)
        s.setText(text)
        s.check()
        after(300)
        assertEquals(CheckStatus.CHECKING, s.state.value.status)
        val ids = s.state.value.issues.map { it.id }
        s.accept(ids[1])
        s.dismiss(ids[0])
        settle()
        settle()
        assertEquals("the running check and one follow-up", 2, repo.grammarCalls)
        assertEquals(2, repo.grammarFinished)
        val st = s.state.value
        assertEquals(CheckStatus.READY, st.status)
        assertEquals("I has an apple today", st.checkedText)
        assertTrue(st.issues.isEmpty())
    }

    @Test
    fun `an auto-check left running after auto-check was turned off sends no follow-up`() = runTest {
        val repo = staleFixRepo()
        val s = session(repo, FakeRules(both = true))
        s.setText(text)
        after(1_100)
        assertEquals(CheckStatus.CHECKING, s.state.value.status)
        s.autoCheck = false // nobody asked for this check: it was the auto-check
        s.accept(s.state.value.issues[1].id)
        settle()
        settle()
        assertEquals("nothing sent after the running check", 1, repo.grammarCalls)
        assertEquals(1, repo.grammarFinished)
        val st = s.state.value
        assertEquals(CheckStatus.IDLE, st.status)
        assertNull(st.checkedText)
        assertTrue("the old text's answer is not shown", st.issues.none { it.replacement == "tonight" })
        assertEquals("the other instant fix is still on offer", listOf("have"), st.issues.map { it.replacement })
    }
}
