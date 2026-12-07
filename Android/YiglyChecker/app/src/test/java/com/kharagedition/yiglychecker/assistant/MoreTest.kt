package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.remote.dto.AiMeta
import com.kharagedition.yiglychecker.data.remote.dto.AssistCapabilities
import com.kharagedition.yiglychecker.data.remote.dto.AssistResponse
import com.kharagedition.yiglychecker.data.repository.PlanLimitedAssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.WordExtras
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The More tab (A2): Summary, Continue, Explain, Honorific tiles. */
@OptIn(ExperimentalCoroutinesApi::class)
class MoreTest {

    private val text = "The meeting moved to Friday because the hall was booked."
    private val tibetan = "ཁྱོད་ག་པར་འགྲོ་གི་ཡོད།"

    private fun TestScope.controller(
        repo: FakeAssistantRepository,
        extrasLocked: () -> PlanLimitError.ExtrasLimitReached? = { null }
    ): AssistantController {
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        return AssistantController(repo, session, backgroundScope, extrasLocked = extrasLocked)
    }

    private fun TestScope.openMore(c: AssistantController, field: String = text) {
        c.session.setText(field)
        c.onSheetOpened(AssistantTab.MORE)
        runCurrent()
    }

    @Test
    fun `more is the last tab`() {
        assertEquals(AssistantTab.MORE, AssistantTab.entries.last())
        assertEquals(AssistantTab.TRANSLATE.ordinal + 1, AssistantTab.MORE.ordinal)
    }

    @Test
    fun `opening the sheet asks for capabilities only, and opening more sends no text`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        openMore(c)
        assertEquals(1, repo.capabilityCalls)
        assertEquals(0, repo.assistCalls.size)
        assertNull(c.more.value.action)
    }

    @Test
    fun `the honorific tile shows only when the server says so, and a failure hides it`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        openMore(c)
        assertEquals(listOf(AssistAction.SUMMARY, AssistAction.CONTINUE, AssistAction.EXPLAIN), c.more.value.actions)

        repo.capabilityResult = { ApiResult.Success(AssistCapabilities(tibetan = true, honorific = true)) }
        c.onSheetOpened(AssistantTab.MORE)
        runCurrent()
        assertEquals(AssistAction.entries, c.more.value.actions)

        repo.capabilityResult = { ApiResult.Error("offline") }
        c.onSheetOpened(AssistantTab.MORE)
        runCurrent()
        assertFalse(AssistAction.HONORIFIC in c.more.value.actions)
    }

    @Test
    fun `summary sends the text once and use replaces it`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        openMore(c)
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()

        assertEquals(FakeAssistantRepository.AssistCall("summary", text, false, null, null), repo.assistCalls.single())
        assertEquals("summary-1", c.more.value.current)

        // Back to the same tile: shown again, no second request.
        c.selectAssist(AssistAction.EXPLAIN, "en")
        runCurrent()
        c.selectAssist(AssistAction.SUMMARY, "en")
        assertEquals(2, repo.assistCalls.size)
        assertEquals("summary-1", c.more.value.current)

        val edits = mutableListOf<TextEdit>()
        assertEquals("summary-1", c.useAssist { edits += it; true })
        assertEquals("summary-1", c.session.state.value.text)
        assertEquals(text, edits.single().before)
    }

    @Test
    fun `continue offers three cards, three more is fresh, and use adds after the text`() = runTest {
        val repo = FakeAssistantRepository()
        repo.assistResult = { call -> ApiResult.Success(AssistResponse(action = call.action, results = listOf("Next A.", "Next B.", "Next C."))) }
        val c = controller(repo)
        openMore(c)
        c.selectAssist(AssistAction.CONTINUE, "en")
        runCurrent()
        assertEquals(3, c.more.value.results.size)
        c.moreContinuations()
        runCurrent()
        assertEquals(listOf(false, true), repo.assistCalls.map { it.fresh })

        c.selectAssistResult(1)
        val edits = mutableListOf<TextEdit>()
        val written = c.useAssist { edits += it; true }
        assertEquals("$text Next B.", written)
        // Only an insertion at the end: the user's text is left as it was.
        assertEquals(text.length, edits.single().start)
        assertEquals(text.length, edits.single().end)
    }

    @Test
    fun `continuation joins Tibetan and spaced text sensibly`() {
        assertEquals("a b", appendContinuation("a", "b"))
        assertEquals("a b", appendContinuation("a ", "b"))
        assertEquals("a\nb", appendContinuation("a\n", "  b"))
        assertEquals("ཀ་ཁ", appendContinuation("ཀ་", "ཁ"))
        assertEquals("ཀ། ཁ", appendContinuation("ཀ།", "ཁ"))
        assertEquals("b", appendContinuation("", "b"))
    }

    @Test
    fun `explain sends the UI language and offers copy only`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        openMore(c, field = tibetan)
        c.selectAssist(AssistAction.EXPLAIN, "bo")
        runCurrent()
        assertEquals("bo", repo.assistCalls.single().explainIn)
        assertNull(repo.assistCalls.single().direction)
        assertFalse(AssistAction.EXPLAIN.canUse)
        assertNull(c.useAssist { true })
        assertEquals(tibetan, c.session.state.value.text)
    }

    @Test
    fun `honorific sends the direction and changing it runs again`() = runTest {
        val repo = FakeAssistantRepository()
        repo.capabilityResult = { ApiResult.Success(AssistCapabilities(tibetan = true, honorific = true)) }
        val c = controller(repo)
        openMore(c, field = tibetan)
        c.selectAssist(AssistAction.HONORIFIC, "en")
        runCurrent()
        c.setHonorificDirection(HonorificDirection.TO_PLAIN, "en")
        runCurrent()
        assertEquals(listOf("to_honorific", "to_plain"), repo.assistCalls.map { it.direction })
        assertEquals("honorific-1", c.useAssist { true })
    }

    @Test
    fun `FEATURE_NOT_AVAILABLE hides the honorific tile`() = runTest {
        val repo = FakeAssistantRepository()
        repo.capabilityResult = { ApiResult.Success(AssistCapabilities(honorific = true)) }
        repo.assistResult = { ApiResult.Error("Honorific is not available yet.", 403, "FEATURE_NOT_AVAILABLE") }
        val c = controller(repo)
        openMore(c, field = tibetan)
        c.selectAssist(AssistAction.HONORIFIC, "en")
        runCurrent()
        assertFalse(AssistAction.HONORIFIC in c.more.value.actions)
        assertNull(c.more.value.action)
        assertNull(c.more.value.error)
    }

    @Test
    fun `LANGUAGE_NOT_AVAILABLE shows the coming-soon notice`() = runTest {
        val repo = FakeAssistantRepository()
        repo.assistResult = { ApiResult.Error("Summary in Tibetan is coming soon.", 422, "LANGUAGE_NOT_AVAILABLE", mapOf("language" to "bo")) }
        val c = controller(repo)
        openMore(c, field = tibetan)
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()
        assertTrue(c.more.value.notAvailable)
        assertNull(c.more.value.error)
    }

    @Test
    fun `words used up lock every tile before anything is sent`() = runTest {
        val lock = PlanLimitError.ExtrasLimitReached(limit = 200, used = 200, resetAt = "2999-01-01T00:00:00.000Z", plan = Plan.FREE)
        val repo = FakeAssistantRepository()
        val c = controller(repo, extrasLocked = { lock })
        openMore(c)
        assertEquals(lock, c.more.value.planError)
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()
        assertEquals(0, repo.assistCalls.size)
    }

    @Test
    fun `the plan repository refuses assist when the extras are used up`() = runTest {
        val fake = FakeAssistantRepository()
        val free = UserQuota(plan = Plan.FREE, period = UsagePeriod.DAY, limitWords = 5_000, remainingWords = 5_000, maxChars = 500)
        val usedUp = free.copy(resetAt = "2999-01-01T00:00:00.000Z", extras = WordExtras(used = 200, limit = 200, remaining = 0, isExceeded = true))
        val refused = PlanLimitedAssistantRepository(fake) { usedUp }.assist("summary", text) as ApiResult.Error
        assertTrue(PlanLimitError.from(refused) is PlanLimitError.ExtrasLimitReached)
        assertEquals(0, fake.assistCalls.size)
        // Capabilities carry no text and are never locked.
        PlanLimitedAssistantRepository(fake) { usedUp }.capabilities()
        assertEquals(1, fake.capabilityCalls)
    }

    @Test
    fun `nothing is sent for an empty field`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        openMore(c, field = "  ")
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()
        assertEquals(0, repo.assistCalls.size)
    }

    @Test
    fun `a text change drops the results`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        openMore(c)
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()
        c.onTextChanged()
        assertTrue(c.more.value.results.isEmpty())
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()
        assertEquals(2, repo.assistCalls.size)
    }

    @Test
    fun `feedback is feature assist with the action as variant`() = runTest {
        val repo = FakeAssistantRepository()
        repo.assistResult = { ApiResult.Success(AssistResponse(action = "summary", results = listOf("Short."), meta = AiMeta(model = "m")), "req-a") }
        val c = controller(repo)
        openMore(c)
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()

        val t = c.assistTarget(0)!!
        assertEquals(FeedbackFeature.ASSIST, t.feature)
        assertEquals("req-a", t.requestId)
        val body = FeedbackRequest.build(t, null, comment = "too short")
        assertEquals("assist", body.feature)
        assertEquals("summary", body.variant)
    }
}
