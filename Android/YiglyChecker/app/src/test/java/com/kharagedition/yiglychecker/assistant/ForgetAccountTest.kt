package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.repository.PlanLimitedAssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * AND-IOS-7: after sign-out the keyboard's ✨ panel and the floating assistant must not keep the
 * last account's text, fixes, results, plan refusal or an open feedback sheet.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ForgetAccountTest {

    private val english = "She dont like teh cat"

    @Test
    fun `forgetAccount drops the text, fixes, results and open feedback without sending`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(4, "dont", "don't")) }
        val sent = mutableListOf<FeedbackRequest>()
        val feedback = FeedbackSession(backgroundScope, send = { sent += it; true })
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        val c = AssistantController(repo, session, backgroundScope, feedback = feedback)
        session.setText(english)
        c.onSheetOpened(AssistantTab.REVIEW)
        settle()
        c.openTab(AssistantTab.TRANSLATE)
        settle()
        c.grammarTarget()?.let(feedback::thumbsDown)
        assertNotNull(c.translate.value.result)
        assertNotNull(feedback.draft.value)

        c.forgetAccount()
        settle()

        assertEquals("", c.session.state.value.text)
        assertTrue(c.session.state.value.issues.isEmpty())
        assertNull(c.translate.value.result)
        assertNull(c.rewrite.value.current)
        assertEquals(AssistantTab.REVIEW, c.tab.value)
        assertNull(feedback.draft.value)
        assertTrue(feedback.ratings.value.isEmpty())
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `the plan repository forgets the last account's extras refusal`() = runTest {
        val repo = FakeAssistantRepository()
        repo.tone = { _, _ ->
            ApiResult.Error(
                message = "Daily words used up",
                code = 429,
                errorCode = "WORD_LIMIT_REACHED",
                details = mapOf("scope" to "extras", "resetAt" to "2999-01-01T00:00:00Z")
            )
        }
        val limited = PlanLimitedAssistantRepository(repo) { null }
        limited.adjustTone("text", "formal", false)
        assertNotNull(limited.extrasLocked())

        limited.forgetAccount()

        assertNull(limited.extrasLocked())
    }
}
