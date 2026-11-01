package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.repository.PlanLimitedAssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanErrorCodes
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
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

    private val free = UserQuota(plan = Plan.FREE, period = UsagePeriod.DAY, limitWords = 2_000, remainingWords = 2_000, maxChars = 500)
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
