package com.kharagedition.yiglychecker.assistant

import com.google.gson.Gson
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.DocumentRef
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackIssue
import com.kharagedition.yiglychecker.data.feedback.FeedbackRating
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import com.kharagedition.yiglychecker.data.feedback.SuggestionReport
import com.kharagedition.yiglychecker.data.feedback.SuggestionStatus
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The full report on a grammar check and thumbs after every check
 * (docs/design/FEEDBACK-AND-TRACKING.md, 1.5).
 */
@OptIn(ExperimentalCoroutinesApi::class)
class CheckReportTest {

    private val text = "She dont like teh cat"
    private val sent = mutableListOf<FeedbackRequest>()
    private val events = mutableListOf<Pair<String, Map<String, Any?>>>()
    private val sink = object : EventSink {
        override fun track(event: String, props: Map<String, Any?>, screen: String?) {
            events += event to props
        }
    }

    private fun twoFixes(repo: FakeAssistantRepository) {
        repo.grammar = { response(it, fix(4, "dont", "don't", "punctuation"), fix(14, "teh", "the")) }
    }

    private fun TestScope.controller(
        repo: FakeAssistantRepository,
        document: DocumentRef? = DocumentRef("doc-1", "My letter")
    ): AssistantController {
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        val feedback = FeedbackSession(backgroundScope, send = { sent += it; true }, events = sink)
        return AssistantController(repo, session, backgroundScope, screen = "editor", feedback = feedback, document = { document })
    }

    private fun AssistantController.checked(text: String): AssistantController {
        session.setText(text)
        onSheetOpened(AssistantTab.REVIEW)
        return this
    }

    private fun json(r: FeedbackRequest) = JsonParser.parseString(Gson().toJson(r)).asJsonObject

    // ── The per-document log of suggestions ─────────────────────────────

    @Test
    fun `the report lists pending, accepted and dismissed suggestions of the check`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(4, "dont", "don't", "punctuation"), fix(14, "teh", "the"), fix(18, "cat", "cats")) }
        val c = controller(repo).checked(text)
        settle()

        c.session.accept(0)
        c.session.dismiss(1)

        val report = c.session.suggestionReport()
        assertEquals(
            listOf(
                SuggestionReport("cat", "cats", "spelling", SuggestionStatus.PENDING),
                SuggestionReport("dont", "don't", "punctuation", SuggestionStatus.ACCEPTED),
                SuggestionReport("teh", "the", "spelling", SuggestionStatus.DISMISSED)
            ),
            report
        )
    }

    @Test
    fun `accept all marks every applied suggestion accepted and the thumbs stay`() = runTest {
        val repo = FakeAssistantRepository()
        twoFixes(repo)
        val c = controller(repo).checked(text)
        settle()

        assertEquals("She don't like the cat", c.session.acceptAll())
        assertTrue(c.session.state.value.isAllGood)
        assertEquals(setOf("accepted"), c.session.suggestionReport().map { it.status }.toSet())
        assertEquals(2, c.session.suggestionReport().size)
        // A finished check with nothing left still has thumbs and a report.
        assertNotNull(c.grammarTarget())
        assertNotNull(c.checkReportTarget())
    }

    @Test
    fun `the log survives a re-check of the same document and is cleared by reset`() = runTest {
        val repo = FakeAssistantRepository()
        twoFixes(repo)
        val c = controller(repo).checked(text)
        settle()
        c.session.dismiss(0)

        // The user types on, and the next check finds the other fix again.
        repo.grammar = { response(it, fix(14, "teh", "the")) }
        c.session.setText("$text!")
        c.session.check()
        settle()

        assertEquals(
            listOf(
                SuggestionReport("teh", "the", "spelling", SuggestionStatus.PENDING),
                SuggestionReport("dont", "don't", "punctuation", SuggestionStatus.DISMISSED)
            ),
            c.session.suggestionReport()
        )

        c.session.reset()
        assertTrue(c.session.suggestionReport().isEmpty())
    }

    // ── Thumbs after every finished check ───────────────────────────────

    @Test
    fun `a check that found nothing still has a target, with its request id`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { ApiResult.Success(GrammarCheckResponse(original = it, corrected = it, corrections = emptyList()), requestId = "req-empty") }
        val c = controller(repo).checked(text)
        settle()

        val target = c.grammarTarget()
        assertNotNull(target)
        assertEquals("req-empty", target!!.requestId)
        assertEquals(text, target.inputText)
        assertEquals("doc-1", target.document?.id)
        assertTrue(c.checkReportTarget()!!.suggestions!!.isEmpty())
    }

    @Test
    fun `check now with nothing new to send keeps the finished check and its thumbs`() = runTest {
        val repo = FakeAssistantRepository()
        twoFixes(repo)
        val c = controller(repo).checked(text)
        settle()
        assertEquals(1, repo.grammarCalls)

        c.session.check()
        settle()
        assertEquals(1, repo.grammarCalls)
        assertNotNull(c.grammarTarget())
    }

    @Test
    fun `there is no target while a check is running or after the text changed`() = runTest {
        val repo = FakeAssistantRepository()
        twoFixes(repo)
        val c = controller(repo)
        assertNull(c.grammarTarget())
        c.checked(text)
        settle()
        assertNotNull(c.grammarTarget())
        c.session.setText("$text and more")
        assertNull(c.grammarTarget())
        assertNull(c.checkReportTarget())
    }

    // ── The report sheet ────────────────────────────────────────────────

    @Test
    fun `the check report has missed error first, needs a comment, and starts with the text`() = runTest {
        val repo = FakeAssistantRepository()
        twoFixes(repo)
        val c = controller(repo).checked(text)
        settle()

        c.feedback!!.reportCheck(c.checkReportTarget()!!)
        val d = c.feedback!!.draft.value!!
        assertEquals(FeedbackEntry.CHECK, d.entry)
        assertEquals(FeedbackIssue.MISSED_ERROR, d.issueChoices.first())
        assertEquals(FeedbackFeature.GRAMMAR.issues.toSet(), d.issueChoices.toSet())
        assertEquals(text, d.expectedText)
        assertNull(d.rating)
        assertFalse(d.canSend) // "What happened?" is required
        assertTrue(events.any { it.first == "feedback_opened" && it.second["entry"] == "check" })

        c.feedback!!.submit()
        runCurrent()
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `sending the report carries text, document, every suggestion with its status and the corrected text`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = {
            ApiResult.Success(
                GrammarCheckResponse(original = it, corrected = it, corrections = listOf(fix(4, "dont", "don't", "punctuation"), fix(14, "teh", "the"))),
                requestId = "req-7"
            )
        }
        val c = controller(repo).checked(text)
        settle()
        c.session.accept(0) // "dont" → "don't"

        val f = c.feedback!!
        f.reportCheck(c.checkReportTarget()!!)
        f.toggleIssue(FeedbackIssue.MISSED_ERROR)
        f.setComment("'cat' should be 'cats' too")
        f.setExpectedText("She don't like the cats")
        f.submit()
        runCurrent()

        assertEquals(1, sent.size)
        val r = sent.single()
        assertEquals("grammar", r.feature)
        assertNull(r.rating)
        assertEquals("req-7", r.requestId)
        assertEquals(listOf("missed_error"), r.issues)
        assertEquals("She don't like teh cat", r.inputText)
        assertEquals("She don't like the cats", r.expectedText)
        assertEquals("doc-1", r.documentId)
        assertEquals("My letter", r.documentTitle)
        assertEquals("en", r.language)
        assertEquals("editor", r.screen)
        assertEquals(
            listOf(
                SuggestionReport("teh", "the", "spelling", SuggestionStatus.PENDING),
                SuggestionReport("dont", "don't", "punctuation", SuggestionStatus.ACCEPTED)
            ),
            r.suggestions
        )

        val j = json(r)
        assertFalse(j.has("rating"))
        assertEquals("pending", j["suggestions"].asJsonArray[0].asJsonObject["status"].asString)
        assertEquals("accepted", j["suggestions"].asJsonArray[1].asJsonObject["status"].asString)
        assertNull(f.draft.value)
    }

    @Test
    fun `the report can be sent after the check was already rated, and cancelling it sends nothing`() = runTest {
        val repo = FakeAssistantRepository()
        twoFixes(repo)
        val c = controller(repo).checked(text)
        settle()
        val f = c.feedback!!
        f.thumbsUp(c.grammarTarget()!!)
        runCurrent()
        assertEquals(1, sent.size)

        f.reportCheck(c.checkReportTarget()!!)
        assertNotNull(f.draft.value)
        f.setComment("never mind")
        f.dismiss()
        assertNull(f.draft.value)
        assertEquals(1, sent.size)

        f.reportCheck(c.checkReportTarget()!!)
        f.setComment("It missed a mistake")
        f.submit()
        runCurrent()
        assertEquals(2, sent.size)
        assertEquals("It missed a mistake", sent.last().comment)
        assertEquals(FeedbackRating.UP, f.ratings.value[c.grammarTarget()!!.key])
    }

    // ── Request building ────────────────────────────────────────────────

    @Test
    fun `a new unsaved draft sends no document fields`() = runTest {
        val repo = FakeAssistantRepository()
        twoFixes(repo)
        val c = controller(repo, document = DocumentRef("", "Untitled")).checked(text)
        settle()

        val r = FeedbackRequest.build(c.checkReportTarget()!!, rating = null, comment = "x")
        assertNull(r.documentId)
        assertNull(r.documentTitle)
        val j = json(r)
        assertFalse(j.has("documentId"))
        assertFalse(j.has("documentTitle"))
    }

    @Test
    fun `expected text is left out when blank or unchanged, and trimmed when long`() {
        val target = FeedbackTarget(FeedbackFeature.GRAMMAR, "editor", inputText = text)
        assertNull(FeedbackRequest.build(target, FeedbackRating.DOWN, expectedText = "   ").expectedText)
        assertNull(FeedbackRequest.build(target, rating = null, comment = "c", expectedText = text).expectedText)
        assertEquals("She don't like the cat", FeedbackRequest.build(target, FeedbackRating.DOWN, expectedText = "She don't like the cat").expectedText)
        assertEquals(
            FeedbackRequest.MAX_EXPECTED,
            FeedbackRequest.build(target, FeedbackRating.DOWN, expectedText = "x".repeat(25_000)).expectedText!!.length
        )
        assertFalse(json(FeedbackRequest.build(target, FeedbackRating.DOWN)).has("expectedText"))
        assertFalse(json(FeedbackRequest.build(target, FeedbackRating.DOWN)).has("suggestions"))
    }

    @Test
    fun `the thumbs down sheet of any feature offers what should it be and sends it`() = runTest {
        val translation = FeedbackTarget(
            FeedbackFeature.TRANSLATION,
            "assistant_sheet",
            requestId = "t-1",
            inputText = "Hello",
            outputText = "བཀྲ་ཤིས།",
            sourceLanguage = "en",
            targetLanguage = "bo"
        )
        val f = FeedbackSession(backgroundScope, send = { sent += it; true }, events = sink)
        f.thumbsDown(translation)
        val d = f.draft.value!!
        assertTrue(d.offersExpectedText)
        assertEquals("", d.expectedText)
        f.setExpectedText("བཀྲ་ཤིས་བདེ་ལེགས།")
        f.submit()
        runCurrent()
        assertEquals("བཀྲ་ཤིས་བདེ་ལེགས།", sent.single().expectedText)
        assertEquals("down", sent.single().rating)
    }

    @Test
    fun `report a problem from the account tab has no what should it be box`() = runTest {
        val f = FeedbackSession(backgroundScope, send = { sent += it; true }, events = sink)
        f.reportProblem(FeedbackTarget(FeedbackFeature.GENERAL, "profile"))
        val d = f.draft.value!!
        assertFalse(d.offersExpectedText)
        f.setExpectedText("ignored")
        f.setComment("Crashed")
        f.submit()
        runCurrent()
        assertNull(sent.single().expectedText)
    }

    @Test
    fun `long suggestion lists and titles are trimmed to what the server takes`() {
        val many = List(250) { SuggestionReport("a$it", "b$it", "spelling", SuggestionStatus.PENDING) }
        val target = FeedbackTarget(
            FeedbackFeature.GRAMMAR,
            "editor",
            inputText = text,
            suggestions = many,
            document = DocumentRef("doc-9", "t".repeat(300))
        )
        val r = FeedbackRequest.build(target, rating = null, comment = "c")
        assertEquals(200, r.suggestions!!.size)
        assertEquals(200, r.documentTitle!!.length)
    }
}
