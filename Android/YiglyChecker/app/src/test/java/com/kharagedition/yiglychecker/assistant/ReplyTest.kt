package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.remote.dto.AiMeta
import com.kharagedition.yiglychecker.data.remote.dto.ReplyResponse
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

/** The Reply tab (A1): nothing sent before Write replies, replies per mood, plan locks, 422, Use. */
@OptIn(ExperimentalCoroutinesApi::class)
class ReplyTest {

    private val message = "Can you come to the meeting tomorrow at 10?"

    private class Recorder : EventSink {
        val events = mutableListOf<Pair<String, Map<String, Any?>>>()
        override fun track(event: String, props: Map<String, Any?>, screen: String?) {
            events += event to props
        }
    }

    private fun TestScope.controller(
        repo: com.kharagedition.yiglychecker.data.repository.AssistantRepository,
        selected: String? = null,
        events: EventSink = EventSink.None,
        screen: String = AssistantController.SCREEN_EDITOR,
        extrasLocked: () -> PlanLimitError.ExtrasLimitReached? = { null }
    ): AssistantController {
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        return AssistantController(
            repo, session, backgroundScope,
            extrasLocked = extrasLocked,
            events = events,
            screen = screen,
            selectedText = { selected }
        )
    }

    private fun AssistantController.openReply(field: String = "") {
        session.setText(field)
        onSheetOpened(AssistantTab.REPLY)
    }

    @Test
    fun `opening reply, typing, pasting and picking a mood send nothing`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.pasteReplyMessage(message + " (pasted)")
        c.setReplyIntent("say yes")
        c.selectReplyMood(ReplyMood.POSITIVE)
        runCurrent()

        assertEquals(0, repo.replyCalls.size)
        assertEquals(0, repo.grammarCalls)
        assertEquals(message + " (pasted)", c.reply.value.message)
        assertTrue(c.reply.value.canWrite)
        assertNull(c.reply.value.current)
    }

    @Test
    fun `the message starts empty without a selection and from the selection when there is one`() = runTest {
        val none = controller(FakeAssistantRepository())
        none.openReply(field = "my own draft")
        assertEquals("", none.reply.value.message) // never the field's own text
        assertFalse(none.reply.value.fromSelection)

        val withSelection = controller(FakeAssistantRepository(), selected = "  $message  ")
        withSelection.openReply()
        assertEquals(message, withSelection.reply.value.message)
        assertTrue(withSelection.reply.value.fromSelection)
    }

    @Test
    fun `write replies sends the message, mood and intent once and shows three cards`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.selectReplyMood(ReplyMood.DECLINE)
        c.setReplyIntent("  I am busy  ")
        c.writeReplies()
        runCurrent()

        assertEquals(listOf(FakeAssistantRepository.ReplyCall(message, "decline", "I am busy", false)), repo.replyCalls)
        assertEquals(listOf("decline-1", "decline-2", "decline-3"), c.reply.value.replies)
        assertEquals("decline-1", c.reply.value.current) // the first card is chosen
        assertFalse(c.reply.value.loading)

        // Tapping again for the same mood does not send it twice.
        c.writeReplies()
        runCurrent()
        assertEquals(1, repo.replyCalls.size)
        assertFalse(c.reply.value.canWrite)
    }

    @Test
    fun `a blank intent is left out and the default mood is neutral`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.setReplyIntent("   ")
        c.writeReplies()
        runCurrent()
        assertEquals(FakeAssistantRepository.ReplyCall(message, "neutral", null, false), repo.replyCalls.single())
    }

    @Test
    fun `nothing is sent without a message`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage("   ")
        assertFalse(c.reply.value.canWrite)
        c.writeReplies()
        runCurrent()
        assertEquals(0, repo.replyCalls.size)
    }

    @Test
    fun `replies are kept per mood and switching back shows them without a request`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.writeReplies()
        runCurrent()
        c.selectReplyMood(ReplyMood.POSITIVE)
        assertNull("a new mood waits for Write replies", c.reply.value.current)
        c.writeReplies()
        runCurrent()
        assertEquals("positive-1", c.reply.value.current)

        c.selectReplyMood(ReplyMood.NEUTRAL)
        assertEquals(listOf("neutral-1", "neutral-2", "neutral-3"), c.reply.value.replies)
        assertEquals(2, repo.replyCalls.size)
    }

    @Test
    fun `three more asks for fresh replies in the same mood`() = runTest {
        val repo = FakeAssistantRepository()
        var round = 0
        repo.replyResult = { call -> round++; ApiResult.Success(ReplyResponse(mood = call.mood, replies = listOf("r$round-a", "r$round-b"))) }
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.moreReplies() // nothing yet to have "more" of
        runCurrent()
        assertEquals(0, repo.replyCalls.size)

        c.writeReplies()
        runCurrent()
        c.selectReply(1)
        c.moreReplies()
        runCurrent()

        assertEquals(listOf(false, true), repo.replyCalls.map { it.fresh })
        assertEquals(listOf("r2-a", "r2-b"), c.reply.value.replies)
        assertEquals(0, c.reply.value.index)
    }

    @Test
    fun `a new message or intent drops the old replies`() = runTest {
        val c = controller(FakeAssistantRepository())
        c.openReply()
        c.setReplyMessage(message)
        c.writeReplies()
        runCurrent()
        c.setReplyIntent("say no")
        assertTrue(c.reply.value.replies.isEmpty())
        c.writeReplies()
        runCurrent()
        c.setReplyMessage("Another message")
        assertTrue(c.reply.value.results.isEmpty())
        assertEquals("say no", c.reply.value.intent)
    }

    @Test
    fun `message and intent are capped at what the server takes`() = runTest {
        val c = controller(FakeAssistantRepository())
        c.openReply()
        c.setReplyMessage("a".repeat(MAX_REPLY_MESSAGE + 10))
        c.setReplyIntent("b".repeat(MAX_REPLY_INTENT + 10))
        assertEquals(MAX_REPLY_MESSAGE, c.reply.value.message.length)
        assertEquals(MAX_REPLY_INTENT, c.reply.value.intent.length)
    }

    @Test
    fun `paste ignores an empty clipboard`() = runTest {
        val c = controller(FakeAssistantRepository())
        c.openReply()
        c.setReplyMessage(message)
        c.pasteReplyMessage(null)
        c.pasteReplyMessage("  ")
        assertEquals(message, c.reply.value.message)
    }

    @Test
    fun `LANGUAGE_NOT_AVAILABLE shows the coming-soon notice without an error or retry`() = runTest {
        val repo = FakeAssistantRepository()
        repo.replyResult = {
            ApiResult.Error(
                "Reply in Tibetan is coming soon.", 422, AssistantController.LANGUAGE_NOT_AVAILABLE,
                mapOf("language" to "bo")
            )
        }
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage("ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།")
        c.writeReplies()
        runCurrent()

        val r = c.reply.value
        assertTrue(r.notAvailable)
        assertNull(r.error)
        assertNull(r.planError)
        assertFalse(r.loading)
    }

    @Test
    fun `words used up lock reply before anything is sent`() = runTest {
        val lock = PlanLimitError.ExtrasLimitReached(limit = 200, used = 200, resetAt = "2999-01-01T00:00:00.000Z", plan = Plan.FREE)
        val repo = FakeAssistantRepository()
        val c = controller(repo, extrasLocked = { lock })
        c.openReply()
        assertEquals(lock, c.reply.value.planError) // shown on open, no request
        c.setReplyMessage(message)
        assertEquals(lock, c.reply.value.planError)
        c.writeReplies()
        runCurrent()
        assertEquals(0, repo.replyCalls.size)
    }

    @Test
    fun `a 429 with scope extras shows the notice and locks the next reply`() = runTest {
        val refusal = ApiResult.Error(
            message = "Your plan includes 200 words a day for Rewrite, Translate and Write.",
            code = 429,
            errorCode = "WORD_LIMIT_REACHED",
            details = mapOf("plan" to "free", "scope" to "extras", "used" to 200.0, "limit" to 200.0, "resetAt" to "2999-01-01T00:00:00.000Z")
        )
        val repo = FakeAssistantRepository().apply { replyResult = { refusal } }
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.writeReplies()
        runCurrent()
        assertTrue(c.reply.value.planError is PlanLimitError.ExtrasLimitReached)

        c.selectReplyMood(ReplyMood.POSITIVE)
        c.writeReplies()
        runCurrent()
        assertEquals(1, repo.replyCalls.size)
        assertTrue(c.extrasLock() != null)
    }

    @Test
    fun `the plan repository refuses reply when the extras are used up or the text is too long`() = runTest {
        val fake = FakeAssistantRepository()
        val free = UserQuota(plan = Plan.FREE, period = UsagePeriod.DAY, limitWords = 5_000, remainingWords = 5_000, maxChars = 500)
        val usedUp = free.copy(resetAt = "2999-01-01T00:00:00.000Z", extras = WordExtras(used = 200, limit = 200, remaining = 0, isExceeded = true))

        val locked = PlanLimitedAssistantRepository(fake) { usedUp }.reply(message, "neutral", null) as ApiResult.Error
        assertTrue(PlanLimitError.from(locked) is PlanLimitError.ExtrasLimitReached)
        val tooLong = PlanLimitedAssistantRepository(fake) { free }.reply("word ".repeat(120), "neutral", null) as ApiResult.Error
        assertTrue(PlanLimitError.from(tooLong) is PlanLimitError.TextTooLong)
        assertEquals(0, fake.replyCalls.size)

        assertTrue(PlanLimitedAssistantRepository(fake) { free }.reply(message, "neutral", null) is ApiResult.Success)
        assertEquals(1, fake.replyCalls.size)
    }

    @Test
    fun `other errors show with a retry, and an empty answer is an error`() = runTest {
        val repo = FakeAssistantRepository()
        repo.replyResult = { ApiResult.Error("AI is busy", 503, "AI_UNAVAILABLE") }
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.writeReplies()
        runCurrent()
        assertEquals("AI is busy", c.reply.value.error)
        assertNull(c.reply.value.planError)

        repo.replyResult = { ApiResult.Success(ReplyResponse(replies = listOf("  ", ""))) }
        c.retryReply()
        runCurrent()
        assertEquals(AssistantErrors.GENERIC, c.reply.value.error)
        assertTrue(c.reply.value.replies.isEmpty())
    }

    @Test
    fun `use writes the chosen reply over the text being worked on`() = runTest {
        val c = controller(FakeAssistantRepository())
        c.openReply(field = "draft")
        c.setReplyMessage(message)
        c.writeReplies()
        runCurrent()
        c.selectReply(2)

        val edits = mutableListOf<TextEdit>()
        val written = c.useReply { edits += it; true }

        assertEquals("neutral-3", written)
        assertEquals("neutral-3", c.session.state.value.text)
        assertEquals("draft", edits.single().before)
        assertEquals("neutral-3", edits.single().after)
    }

    @Test
    fun `use into an empty field inserts the reply, and a refused write changes nothing`() = runTest {
        val c = controller(FakeAssistantRepository())
        c.openReply(field = "")
        c.setReplyMessage(message)
        assertNull(c.useReply { true }) // no reply yet
        c.writeReplies()
        runCurrent()

        assertNull(c.useReply { false })
        assertEquals("", c.session.state.value.text)
        assertEquals("neutral-1", c.useReply { true })
    }

    @Test
    fun `feedback on a reply names the feature, mood and model`() = runTest {
        val repo = FakeAssistantRepository()
        repo.replyResult = { ApiResult.Success(ReplyResponse(replies = listOf("Sure!"), meta = AiMeta(model = "m1", provider = "p1")), "req-9") }
        val c = controller(repo)
        c.openReply()
        c.setReplyMessage(message)
        c.selectReplyMood(ReplyMood.POSITIVE)
        c.writeReplies()
        runCurrent()

        val t = c.replyTarget(0)!!
        assertEquals(FeedbackFeature.REPLY, t.feature)
        assertEquals("reply", t.feature.api)
        assertEquals("req-9", t.requestId)
        assertEquals(message, t.inputText)
        assertEquals("Sure!", t.outputText)
        assertEquals("positive", t.tone)
        assertEquals("m1", t.model)
        assertNull(c.replyTarget(1))
    }

    @Test
    fun `the floating assistant counts reply actions only as assistant_sheet_action`() = runTest {
        val events = Recorder()
        val c = controller(FakeAssistantRepository(), events = events, screen = AssistantController.SCREEN_ASSISTANT)
        c.openReply()
        c.pasteReplyMessage(message)
        c.selectReplyMood(ReplyMood.RESPECTFUL)
        c.writeReplies()
        runCurrent()
        c.useReply()

        val names = events.events.map { it.first }.toSet()
        assertEquals(setOf("assistant_sheet_action"), names)
        val actions = events.events.map { it.second["action"] }
        assertTrue(actions.containsAll(listOf("tab_reply", "reply_paste", "reply_mood_respectful", "reply_write", "use_reply")))
        // No message text in any event.
        assertFalse(events.events.any { (_, props) -> props.values.any { it.toString().contains("meeting") } })
    }

    @Test
    fun `copying a reply is counted as text_copied for reply, without the text`() = runTest {
        val events = Recorder()
        val c = controller(FakeAssistantRepository(), events = events)
        c.onReplyCopied()
        assertEquals("text_copied" to mapOf<String, Any?>("feature" to "reply"), events.events.single())
    }

    @Test
    fun `opening the sheet again and signing out forget the reply`() = runTest {
        val c = controller(FakeAssistantRepository())
        c.openReply()
        c.setReplyMessage(message)
        c.writeReplies()
        runCurrent()
        c.onSheetOpened(AssistantTab.REVIEW)
        assertEquals(ReplyState(), c.reply.value)

        c.openTab(AssistantTab.REPLY)
        c.setReplyMessage(message)
        c.forgetAccount()
        assertEquals(ReplyState(), c.reply.value)
    }
}
