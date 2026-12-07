package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferences
import com.kharagedition.yiglychecker.data.remote.dto.CustomTone
import com.kharagedition.yiglychecker.data.remote.dto.MyAssistant
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** My tones in Rewrite and My assistants in More (A4, A5, Premium). */
@OptIn(ExperimentalCoroutinesApi::class)
class MyAiTest {

    private val text = "Thanks for the order, it ships tomorrow."
    private val myTone = CustomTone("tn_1", "Customers", "polite, short")
    private val helper = MyAssistant("as_1", "Captions", "caption", "", presetId = "caption")

    private class Recorder : EventSink {
        val events = mutableListOf<Pair<String, Map<String, Any?>>>()
        override fun track(event: String, props: Map<String, Any?>, screen: String?) {
            events += event to props
        }
    }

    private fun repo() = FakeAssistantRepository().apply {
        prefs = AiPreferences(tones = listOf(myTone), grammarNotes = "British spelling", assistants = listOf(helper), premium = true)
    }

    private fun TestScope.controller(
        repo: FakeAssistantRepository,
        paid: Boolean = true,
        events: EventSink = EventSink.None,
        extrasLocked: () -> PlanLimitError.ExtrasLimitReached? = { null }
    ): AssistantController {
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        return AssistantController(
            repo, session, backgroundScope,
            isPaid = { paid },
            extrasLocked = extrasLocked,
            startMode = { RewriteMode.FORMAL },
            events = events,
            screen = AssistantController.SCREEN_ASSISTANT
        )
    }

    private fun TestScope.open(c: AssistantController, tab: AssistantTab) {
        c.session.setText(text)
        c.onSheetOpened(tab)
        runCurrent()
    }

    @Test
    fun `opening Rewrite loads My tones once and sends no text`() = runTest {
        val repo = repo()
        val c = controller(repo)
        open(c, AssistantTab.REWRITE)
        c.openTab(AssistantTab.MORE)
        runCurrent()
        assertEquals(1, repo.prefsCalls)
        assertEquals(listOf("Customers"), c.myAi.value.tones.map { it.name })
        assertEquals(listOf("Captions"), c.myAi.value.assistants.map { it.name })
        assertTrue(repo.customToneCalls.isEmpty())
        assertTrue(repo.runCalls.isEmpty())

        // Opening the sheet again reads them again (they may have changed in Profile).
        open(c, AssistantTab.REWRITE)
        assertEquals(2, repo.prefsCalls)
    }

    @Test
    fun `a free account loads nothing and gets the Upgrade notice, with nothing sent`() = runTest {
        val repo = repo()
        val c = controller(repo, paid = false)
        open(c, AssistantTab.REWRITE)
        assertEquals(0, repo.prefsCalls)
        c.showMyTonesUpgrade()
        assertTrue(c.rewrite.value.premiumRequired)
        c.selectCustomTone(myTone)
        runCurrent()
        assertTrue(c.rewrite.value.premiumRequired)

        c.openTab(AssistantTab.MORE)
        c.showMyAssistantsUpgrade()
        assertTrue(c.more.value.premiumRequired)
        c.selectMyAssistant(helper)
        runCurrent()
        assertTrue(repo.customToneCalls.isEmpty())
        assertTrue(repo.runCalls.isEmpty())
        assertTrue(repo.prefsSaved.isEmpty())
    }

    @Test
    fun `a tone chip rewrites in that tone, cached, and 3 more asks fresh`() = runTest {
        val repo = repo()
        val c = controller(repo)
        open(c, AssistantTab.REWRITE)
        c.selectCustomTone(myTone)
        runCurrent()
        assertEquals(listOf(FakeAssistantRepository.CustomToneCall(text, "tn_1", false)), repo.customToneCalls)
        assertEquals("tn_1", c.rewrite.value.customToneId)
        assertEquals(listOf("tn_1-1", "tn_1-2", "tn_1-3"), c.rewrite.value.results)

        // Back to a built-in tile and again: the custom versions come from the cache.
        c.selectRewriteMode(RewriteMode.FORMAL)
        runCurrent()
        assertNull(c.rewrite.value.customToneId)
        c.selectCustomTone(myTone)
        runCurrent()
        assertEquals(1, repo.customToneCalls.size)

        c.moreVersions()
        runCurrent()
        assertEquals(true, repo.customToneCalls.last().fresh)
        assertEquals(0, repo.toneCalls - 1) // only the FORMAL tile went to /tone/adjust
    }

    @Test
    fun `Use writes the chosen custom version and retry runs the custom tone again`() = runTest {
        val repo = repo()
        var calls = 0
        repo.customToneResult = { calls++; if (calls == 1) ApiResult.Error("Can't reach Yigly.") else ApiResult.Success(com.kharagedition.yiglychecker.data.remote.dto.CustomToneResponse(variations = listOf("Polite.")), "r") }
        val c = controller(repo)
        open(c, AssistantTab.REWRITE)
        c.selectCustomTone(myTone)
        runCurrent()
        assertEquals("Can't reach Yigly.", c.rewrite.value.error)
        c.retryRewrite()
        runCurrent()
        assertEquals(2, repo.customToneCalls.size)
        assertEquals("Polite.", c.useRewrite())
    }

    @Test
    fun `PREMIUM_REQUIRED from the server shows the Upgrade notice`() = runTest {
        val repo = repo()
        repo.customToneResult = { ApiResult.Error("My tones is available on the Premium plan.", 403, "PREMIUM_REQUIRED") }
        repo.runResult = { ApiResult.Error("My assistants is available on the Premium plan.", 403, "PREMIUM_REQUIRED") }
        val c = controller(repo)
        open(c, AssistantTab.REWRITE)
        c.selectCustomTone(myTone)
        runCurrent()
        assertTrue(c.rewrite.value.premiumRequired)
        assertNull(c.rewrite.value.error)

        c.openTab(AssistantTab.MORE)
        c.selectMyAssistant(helper)
        runCurrent()
        assertTrue(c.more.value.premiumRequired)
        assertNull(c.more.value.error)
    }

    @Test
    fun `the extras lock holds My tones and My assistants before sending`() = runTest {
        val lock = PlanLimitError.ExtrasLimitReached(limit = 200, used = 200, resetAt = "2999-01-01T00:00:00.000Z", plan = Plan.PREMIUM)
        val repo = repo()
        val c = controller(repo, extrasLocked = { lock })
        open(c, AssistantTab.REWRITE)
        c.selectCustomTone(myTone)
        runCurrent()
        assertEquals(lock, c.rewrite.value.planError)
        c.openTab(AssistantTab.MORE)
        c.selectMyAssistant(helper)
        runCurrent()
        assertEquals(lock, c.more.value.planError)
        assertTrue(repo.customToneCalls.isEmpty())
        assertTrue(repo.runCalls.isEmpty())
    }

    @Test
    fun `an assistant runs by id, shows one card, and Use replaces the text`() = runTest {
        val repo = repo()
        val c = controller(repo)
        open(c, AssistantTab.MORE)
        c.selectMyAssistant(helper)
        runCurrent()
        assertEquals(listOf(FakeAssistantRepository.RunCall(text, "as_1", null)), repo.runCalls)
        assertEquals(listOf("ran-as_1"), c.more.value.results)
        assertNull(c.more.value.action)
        assertEquals("ran-as_1", c.useAssist())

        // A built-in tile afterwards is no longer the assistant.
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()
        assertNull(c.more.value.assistantId)
        assertEquals(AssistAction.SUMMARY, c.more.value.action)
    }

    @Test
    fun `assistant results are cached per assistant and cleared when the text changes`() = runTest {
        val repo = repo()
        val c = controller(repo)
        open(c, AssistantTab.MORE)
        c.selectMyAssistant(helper)
        runCurrent()
        c.selectAssist(AssistAction.SUMMARY, "en")
        runCurrent()
        c.selectMyAssistant(helper)
        runCurrent()
        assertEquals(1, repo.runCalls.size)
        c.onTextChanged()
        c.selectMyAssistant(helper)
        runCurrent()
        assertEquals(2, repo.runCalls.size)
    }

    @Test
    fun `422 from an assistant shows the coming-soon notice`() = runTest {
        val repo = repo()
        repo.runResult = { ApiResult.Error("My assistants in Tibetan is coming soon.", 422, "LANGUAGE_NOT_AVAILABLE") }
        val c = controller(repo)
        open(c, AssistantTab.MORE)
        c.selectMyAssistant(helper)
        runCurrent()
        assertTrue(c.more.value.notAvailable)
    }

    @Test
    fun `feedback says custom and never carries the user's tone or assistant name`() = runTest {
        val repo = repo()
        val c = controller(repo)
        open(c, AssistantTab.REWRITE)
        c.selectCustomTone(myTone)
        runCurrent()
        val t = c.rewriteTarget(0)!!
        assertEquals(FeedbackFeature.TONE, t.feature)
        assertEquals("custom", t.tone)

        c.openTab(AssistantTab.MORE)
        c.selectMyAssistant(helper)
        runCurrent()
        val a = c.assistTarget(0)!!
        assertEquals(FeedbackFeature.ASSIST, a.feature)
        val body = FeedbackRequest.build(a, null, comment = null)
        assertEquals("custom", body.variant)
        assertFalse(body.toString().contains("Customers"))
        assertFalse(body.toString().contains("Captions"))
    }

    @Test
    fun `events name the action only, never the tone, assistant or text`() = runTest {
        val repo = repo()
        val events = Recorder()
        val c = controller(repo, events = events)
        open(c, AssistantTab.REWRITE)
        c.selectCustomTone(myTone)
        runCurrent()
        c.useRewrite()
        c.openTab(AssistantTab.MORE)
        c.selectMyAssistant(helper)
        runCurrent()
        c.onAssistCopied()
        val actions = events.events.filter { it.first == "assistant_sheet_action" }.map { it.second["action"] }
        assertTrue(actions.containsAll(listOf("my_tone", "use_rewrite", "my_assistant", "copy_my_assistant")))
        val all = events.events.joinToString { it.toString() }
        listOf("Customers", "Captions", "polite", text).forEach { assertFalse(it, all.contains(it)) }
    }

    @Test
    fun `signing out forgets My tones and My assistants`() = runTest {
        val repo = repo()
        val c = controller(repo)
        open(c, AssistantTab.REWRITE)
        assertTrue(c.myAi.value.loaded)
        c.forgetAccount()
        assertTrue(c.myAi.value.tones.isEmpty())
        assertFalse(c.myAi.value.loaded)
    }
}
