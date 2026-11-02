package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackIssue
import com.kharagedition.yiglychecker.data.feedback.FeedbackRating
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import com.kharagedition.yiglychecker.data.remote.dto.AiMeta
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class FeedbackSessionTest {

    private val sent = mutableListOf<FeedbackRequest>()
    private val events = mutableListOf<Pair<String, Map<String, Any?>>>()
    private val sink = object : EventSink {
        override fun track(event: String, props: Map<String, Any?>, screen: String?) {
            events += event to props
        }
    }

    private fun TestScope.feedback(accept: () -> Boolean = { true }) = FeedbackSession(
        scope = backgroundScope,
        send = { sent += it; accept() },
        events = sink,
        anonId = { "anon-1" },
        appVersion = "1.30-dev"
    )

    private val target = FeedbackTarget(
        feature = FeedbackFeature.TONE,
        screen = "editor",
        requestId = "req-1",
        inputText = "hi there",
        outputText = "Greetings.",
        model = "m",
        tone = "formal"
    )

    @Test
    fun `thumbs up sends at once, says thanks for 2 seconds, and only once`() = runTest {
        val f = feedback()
        f.thumbsUp(target)
        runCurrent()
        assertEquals(1, sent.size)
        assertEquals("up", sent[0].rating)
        assertEquals("req-1", sent[0].requestId)
        assertEquals("anon-1", sent[0].anonId)
        assertEquals("Greetings.", sent[0].outputText)
        assertEquals(FeedbackRating.UP, f.ratings.value[target.key])
        assertEquals(target.key, f.thanks.value)

        advanceTimeBy(FeedbackSession.THANKS_MS + 1)
        runCurrent()
        assertNull(f.thanks.value)

        f.thumbsUp(target)
        f.thumbsDown(target)
        runCurrent()
        assertEquals(1, sent.size)
        assertNull(f.draft.value)
    }

    @Test
    fun `thumbs down opens the sheet and sends nothing yet`() = runTest {
        val f = feedback()
        f.thumbsDown(target)
        runCurrent()
        assertTrue(sent.isEmpty())
        val d = f.draft.value!!
        assertEquals(FeedbackEntry.THUMBS_DOWN, d.entry)
        assertEquals(FeedbackRating.DOWN, f.ratings.value[target.key])
        assertTrue(events.any { it.first == "feedback_opened" && it.second["entry"] == "thumbs_down" && it.second["feature"] == "tone" })
    }

    @Test
    fun `send after thumbs down is one request with issues and comment`() = runTest {
        val f = feedback()
        f.thumbsDown(target)
        f.toggleIssue(FeedbackIssue.UNNATURAL)
        f.toggleIssue(FeedbackIssue.WRONG_LANGUAGE)
        f.toggleIssue(FeedbackIssue.WRONG_LANGUAGE)
        f.setComment("Too stiff")
        f.submit()
        runCurrent()

        assertNull(f.draft.value)
        val r = sent.single()
        assertEquals("down", r.rating)
        assertEquals(listOf("unnatural"), r.issues)
        assertEquals("Too stiff", r.comment)
        assertEquals("formal", r.tone)
        assertEquals("hi there", r.inputText)
        assertEquals(1, f.sent.value)

        // Nothing is left to dismiss: still one record.
        f.dismiss()
        runCurrent()
        assertEquals(1, sent.size)
        assertFalse(events.any { it.first == "feedback_dismissed" })
    }

    @Test
    fun `dismissing after thumbs down still sends the bare thumbs down, once`() = runTest {
        val f = feedback()
        f.thumbsDown(target)
        f.toggleIssue(FeedbackIssue.UNNATURAL)
        f.setComment("never sent")
        f.dismiss()
        f.dismiss()
        runCurrent()

        val r = sent.single()
        assertEquals("down", r.rating)
        assertNull(r.issues)
        assertNull(r.comment)
        assertNull(f.draft.value)
        assertEquals(1, events.count { it.first == "feedback_dismissed" })
    }

    @Test
    fun `a failed send keeps the sheet open with what was typed`() = runTest {
        var ok = false
        val f = feedback(accept = { ok })
        f.thumbsDown(target)
        f.setComment("Keep me")
        f.submit()
        runCurrent()

        val d = f.draft.value!!
        assertTrue(d.failed)
        assertFalse(d.sending)
        assertEquals("Keep me", d.comment)

        // Typing again clears the error; the second Send works.
        f.setComment("Keep me!")
        assertFalse(f.draft.value!!.failed)
        ok = true
        f.submit()
        runCurrent()
        assertNull(f.draft.value)
        assertEquals(2, sent.size)
        assertEquals("Keep me!", sent.last().comment)
    }

    @Test
    fun `wrong suggestion opens with wrong correction ticked and sends the suggestion`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { ApiResult.Success(response(it, fix(4, "dont", "don't")).data.copy(meta = AiMeta("gemini", "google")), "req-g") }
        val f = feedback()
        val session = CheckSession(repo, backgroundScope)
        val c = AssistantController(repo, session, backgroundScope, feedback = f)
        session.setText("She dont like it")
        c.onSheetOpened()
        settle()

        val issue = session.state.value.issues.single()
        f.wrongSuggestion(c.suggestionTarget(issue))
        val d = f.draft.value!!
        assertEquals(FeedbackEntry.SUGGESTION, d.entry)
        assertEquals(setOf(FeedbackIssue.WRONG_CORRECTION), d.issues)
        f.submit()
        runCurrent()

        val r = sent.single()
        assertEquals("grammar", r.feature)
        assertEquals("down", r.rating)
        assertEquals(listOf("wrong_correction"), r.issues)
        assertEquals("dont", r.suggestion!!.original)
        assertEquals("don't", r.suggestion!!.replacement)
        assertEquals("She dont like it", r.inputText)
        assertEquals("req-g", r.requestId)
        assertEquals("gemini", r.model)
        assertEquals("en", r.language)
        assertTrue(events.any { it.first == "feedback_opened" && it.second["entry"] == "suggestion" })
    }

    @Test
    fun `cancelling a wrong suggestion sends nothing`() = runTest {
        val f = feedback()
        f.wrongSuggestion(target)
        f.dismiss()
        runCurrent()
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `report a problem needs a comment, has no rating and sends text only when ticked`() = runTest {
        val f = feedback()
        f.reportProblem(FeedbackTarget(FeedbackFeature.GENERAL, "profile", inputText = "my draft"))
        val d = f.draft.value!!
        assertEquals(FeedbackFeature.GENERAL.issues, d.issueChoices)
        assertFalse(d.canSend)
        f.submit()
        runCurrent()
        assertTrue(sent.isEmpty())

        f.setFeature(FeedbackFeature.TRANSLATION)
        f.toggleIssue(FeedbackIssue.APP_BUG)
        f.setComment("The copy button did nothing")
        assertTrue(f.draft.value!!.canSend)
        f.submit()
        runCurrent()

        val r = sent.single()
        assertEquals("translation", r.feature)
        assertNull(r.rating)
        assertEquals(listOf("app_bug"), r.issues)
        assertNull(r.inputText)
        assertEquals("profile", r.screen)
    }

    @Test
    fun `report a problem includes the text when ticked`() = runTest {
        val f = feedback()
        f.reportProblem(FeedbackTarget(FeedbackFeature.GENERAL, "profile", inputText = "my draft"))
        f.setComment("Slow")
        f.setIncludeText(true)
        f.submit()
        runCurrent()
        assertEquals("my draft", sent.single().inputText)
        // Closing Report a problem never sends anything by itself.
        f.reportProblem(FeedbackTarget(FeedbackFeature.GENERAL, "profile"))
        f.dismiss()
        runCurrent()
        assertEquals(1, sent.size)
    }

    @Test
    fun `the prompt is counted once per result`() = runTest {
        val f = feedback()
        f.promptShown(target)
        f.promptShown(target)
        f.promptShown(target.copy(variant = "v1"))
        assertEquals(2, events.count { it.first == "feedback_prompt_shown" })
    }

    @Test
    fun `results keep the request id and model of the call behind them`() = runTest {
        val repo = FakeAssistantRepository()
        repo.translation = { text, target, source ->
            ApiResult.Success(TranslateResponse(original = text, translated = "$source>$target", meta = AiMeta("claude-x", "anthropic")), "req-t")
        }
        repo.tone = { text, t ->
            ApiResult.Success(
                com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse(original = text, tone = t, variations = listOf("a", "b", "c")),
                "req-r"
            )
        }
        val session = CheckSession(repo, backgroundScope)
        val c = AssistantController(repo, session, backgroundScope, feedback = feedback())
        session.setText("Hello there")
        c.onSheetOpened(AssistantTab.TRANSLATE)
        settle()

        val t = c.translateTarget()!!
        assertEquals("req-t", t.requestId)
        assertEquals("claude-x", t.model)
        assertEquals("anthropic", t.provider)
        assertEquals("en", t.sourceLanguage)
        assertEquals("bo", t.targetLanguage)
        assertEquals("Hello there", t.inputText)

        c.openTab(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        val v1 = c.rewriteTarget(1)!!
        assertEquals("req-r", v1.requestId)
        assertEquals("b", v1.outputText)
        assertEquals("formal", v1.tone)
        assertEquals(FeedbackFeature.TONE, v1.feature)
        assertNotNull(c.rewriteTarget(0))
        assertNull(c.rewriteTarget(3))
        assertFalse(c.rewriteTarget(0)!!.key == v1.key)
    }
}
