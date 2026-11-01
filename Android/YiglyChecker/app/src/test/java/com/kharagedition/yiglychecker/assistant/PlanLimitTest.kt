package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.repository.PlanLimitedAssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanErrorCodes
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.WordExtras
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The plan's characters-per-request is checked before any request, and plan refusals reach the UI state. */
@OptIn(ExperimentalCoroutinesApi::class)
class PlanLimitTest {

    private val free = UserQuota(plan = Plan.FREE, period = UsagePeriod.DAY, limitWords = 5_000, remainingWords = 5_000, maxChars = 500)
    private val long = "word ".repeat(120) // 600 characters
    private val short = "She dont like teh cat"

    private fun TestScope.controller(repo: com.kharagedition.yiglychecker.data.repository.AssistantRepository): AssistantController {
        val session = CheckSession(repo, backgroundScope)
        return AssistantController(repo, session, backgroundScope, isPaid = { true })
    }

    @Test
    fun `text longer than maxChars is refused without calling the api`() = runTest {
        val fake = FakeAssistantRepository()
        val repo = PlanLimitedAssistantRepository(fake) { free }

        val grammar = repo.checkGrammar(long) as ApiResult.Error
        repo.adjustTone(long, "formal")
        repo.humanize(long, "natural")
        repo.translate(long, "tibetan", "english")

        assertEquals(413, grammar.code)
        assertEquals(PlanErrorCodes.TEXT_TOO_LONG, grammar.errorCode)
        assertEquals(PlanLimitError.TextTooLong(500, 600, Plan.FREE), PlanLimitError.from(grammar))
        assertEquals(0, fake.grammarCalls + fake.toneCalls + fake.humanizeCalls + fake.translateCalls)
    }

    @Test
    fun `text within maxChars is sent`() = runTest {
        val fake = FakeAssistantRepository()
        val repo = PlanLimitedAssistantRepository(fake) { free }
        assertTrue(repo.checkGrammar(short) is ApiResult.Success)
        assertTrue(repo.checkGrammar("a".repeat(500)) is ApiResult.Success)
        assertEquals(2, fake.grammarCalls)
    }

    @Test
    fun `no cap or unknown plan sends everything`() = runTest {
        val fake = FakeAssistantRepository()
        assertTrue(PlanLimitedAssistantRepository(fake) { UserQuota(plan = Plan.PREMIUM, unlimited = true) }.checkGrammar(long) is ApiResult.Success)
        assertTrue(PlanLimitedAssistantRepository(fake) { null }.checkGrammar(long) is ApiResult.Success)
        assertEquals(2, fake.grammarCalls)
    }

    @Test
    fun `generate counts the context the server receives`() = runTest {
        val repo = PlanLimitedAssistantRepository(FakeAssistantRepository()) { free }
        val events = repo.generateContent(prompt = "Write more", context = "x".repeat(495), maxLength = 100).toList()
        assertTrue(events.single() is SseEvent.Error)
        assertTrue((events.single() as SseEvent.Error).message.startsWith("Free plan checks up to 500 characters"))
    }

    @Test
    fun `a too-long text shows the plan notice in the review tab`() = runTest {
        val c = controller(PlanLimitedAssistantRepository(FakeAssistantRepository()) { free })
        c.session.setText(long)
        c.onSheetOpened()
        runCurrent()

        val s = c.session.state.value
        assertEquals(CheckStatus.ERROR, s.status)
        assertEquals(PlanLimitError.TextTooLong(500, 600, Plan.FREE), s.planError)
    }

    @Test
    fun `server WORD_LIMIT_REACHED reaches the review, rewrite and translate states`() = runTest {
        val limit = ApiResult.Error(
            message = "You have used all 2,000 words for today.",
            code = 429,
            errorCode = "WORD_LIMIT_REACHED",
            details = mapOf("limit" to 2000.0, "used" to 2000.0, "resetAt" to "2026-11-03T00:00:00.000Z", "plan" to "free")
        )
        val fake = FakeAssistantRepository().apply {
            grammar = { limit }
            tone = { _, _ -> limit }
            translation = { _, _, _ -> limit }
        }
        val c = controller(fake)
        c.session.setText(short)
        c.onSheetOpened()
        runCurrent()
        val expected = PlanLimitError.WordLimitReached(limit = 2000, used = 2000, resetAt = "2026-11-03T00:00:00.000Z", plan = Plan.FREE)
        assertEquals(expected, c.session.state.value.planError)

        c.openTab(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.FORMAL)
        runCurrent()
        assertEquals(expected, c.rewrite.value.planError)

        c.openTab(AssistantTab.TRANSLATE)
        runCurrent()
        assertEquals(expected, c.translate.value.planError)
    }

    // ── Words for Rewrite/Tone, Translate and Write (Free's extras) ─────────

    private val extrasRefusal = ApiResult.Error(
        message = "Your plan includes 200 words a day for Rewrite, Translate and Write.",
        code = 429,
        errorCode = "WORD_LIMIT_REACHED",
        details = mapOf("plan" to "free", "scope" to "extras", "used" to 200.0, "limit" to 200.0, "resetAt" to "2999-01-01T00:00:00.000Z")
    )
    private val extrasLock = PlanLimitError.ExtrasLimitReached(limit = 200, used = 200, resetAt = "2999-01-01T00:00:00.000Z", plan = Plan.FREE)
    private val extrasUsedUp = free.copy(
        remainingWords = 4_000,
        resetAt = "2999-01-01T00:00:00.000Z",
        extras = WordExtras(used = 200, limit = 200, remaining = 0, isExceeded = true)
    )

    @Test
    fun `used-up extras lock tone, translate and generate but not grammar`() = runTest {
        val fake = FakeAssistantRepository()
        val repo = PlanLimitedAssistantRepository(fake) { extrasUsedUp }

        val tone = repo.adjustTone(short, "formal") as ApiResult.Error
        val translation = repo.translate(short, "tibetan", "english") as ApiResult.Error
        val generated = repo.generateContent("Write a poem", null, 100).toList().single()

        assertEquals(extrasLock, PlanLimitError.from(tone))
        assertEquals(extrasLock, PlanLimitError.from(translation))
        assertTrue(generated is SseEvent.Error)
        assertEquals(0, fake.toneCalls + fake.translateCalls)
        assertTrue(repo.checkGrammar(short) is ApiResult.Success)
        assertEquals(1, fake.grammarCalls)
    }

    @Test
    fun `a 429 with scope extras locks the next calls and is reported`() = runTest {
        val fake = FakeAssistantRepository().apply { tone = { _, _ -> extrasRefusal } }
        val reported = mutableListOf<PlanLimitError.ExtrasLimitReached>()
        val repo = PlanLimitedAssistantRepository(fake, onExtrasUsedUp = { reported += it }) { free }

        assertEquals(extrasLock, PlanLimitError.from(repo.adjustTone(short, "formal") as ApiResult.Error))
        assertEquals(listOf(extrasLock), reported)

        // Not sent: the server already said no for today.
        assertTrue(repo.translate(short, "tibetan", "english") is ApiResult.Error)
        assertEquals(1, fake.toneCalls)
        assertEquals(0, fake.translateCalls)
        assertTrue(repo.checkGrammar(short) is ApiResult.Success)

        // The cached quota remembers it.
        assertTrue(free.withExtrasUsedUp(extrasLock).extrasUsedUp())
    }

    @Test
    fun `a past extras refusal no longer locks`() = runTest {
        val old = extrasRefusal.copy(details = extrasRefusal.details + ("resetAt" to "2000-01-01T00:00:00.000Z"))
        val fake = FakeAssistantRepository()
        val normalTone = fake.tone
        fake.tone = { t, m -> if (fake.toneCalls == 1) old else normalTone(t, m) }
        val repo = PlanLimitedAssistantRepository(fake) { free }
        repo.adjustTone(short, "formal")
        assertTrue(repo.adjustTone(short, "formal") is ApiResult.Success)
        assertEquals(2, fake.toneCalls)
    }

    @Test
    fun `controller shows the extras lock without calling the api, and improve still works`() = runTest {
        val fake = FakeAssistantRepository()
        val session = CheckSession(fake, backgroundScope)
        val c = AssistantController(fake, session, backgroundScope, isPaid = { false }, extrasLocked = { extrasLock })
        c.session.setText(short)
        c.onSheetOpened()
        runCurrent()

        c.openTab(AssistantTab.REWRITE)
        runCurrent()
        assertNull(c.rewrite.value.planError) // Improve = grammar fixes
        assertTrue(c.rewrite.value.current != null)

        c.selectRewriteMode(RewriteMode.FORMAL)
        runCurrent()
        assertEquals(extrasLock, c.rewrite.value.planError)
        assertTrue(c.rewrite.value.error!!.contains("grammar checks still work"))

        c.openTab(AssistantTab.TRANSLATE)
        runCurrent()
        assertEquals(extrasLock, c.translate.value.planError)
        assertEquals(0, fake.toneCalls + fake.translateCalls)
        assertTrue(fake.grammarCalls > 0)
    }

    @Test
    fun `a 429 with scope extras locks translate in the same session`() = runTest {
        val fake = FakeAssistantRepository().apply { tone = { _, _ -> extrasRefusal } }
        val c = controller(fake)
        c.session.setText(short)
        c.onSheetOpened()
        runCurrent()

        c.openTab(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.FORMAL)
        runCurrent()
        assertEquals(extrasLock, c.rewrite.value.planError)
        assertEquals(extrasLock, c.extrasLock())

        c.openTab(AssistantTab.TRANSLATE)
        runCurrent()
        assertEquals(extrasLock, c.translate.value.planError)
        assertEquals(0, fake.translateCalls)
    }

    @Test
    fun `old TOKEN_QUOTA_EXCEEDED is shown as a word limit`() = runTest {
        val fake = FakeAssistantRepository().apply {
            grammar = { ApiResult.Error("Daily token quota exceeded", 429, "TOKEN_QUOTA_EXCEEDED") }
        }
        val c = controller(fake)
        c.session.setText(short)
        c.onSheetOpened()
        runCurrent()
        assertEquals(PlanLimitError.WordLimitReached(), c.session.state.value.planError)
    }

    @Test
    fun `other errors are not plan errors`() = runTest {
        val fake = FakeAssistantRepository().apply { grammar = { ApiResult.Error("Server error", 500) } }
        val c = controller(fake)
        c.session.setText(short)
        c.onSheetOpened()
        runCurrent()
        assertEquals(CheckStatus.ERROR, c.session.state.value.status)
        assertNull(c.session.state.value.planError)
    }
}
