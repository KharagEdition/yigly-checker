package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AssistantControllerTest {

    private val english = "She dont like teh cat"
    private val tibetan = "ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ།"

    private fun TestScope.controller(repo: FakeAssistantRepository, paid: Boolean = true): AssistantController {
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        return AssistantController(repo, session, backgroundScope, isPaid = { paid })
    }

    private fun AssistantController.open(text: String, tab: AssistantTab = AssistantTab.REVIEW) {
        session.setText(text)
        onSheetOpened(tab)
    }

    @Test
    fun `opening the sheet runs a grammar check`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(4, "dont", "don't")) }
        val c = controller(repo)
        c.open(english)
        settle()
        assertEquals(1, c.session.state.value.issues.size)
    }

    @Test
    fun `improve shows the text with every fix applied`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(4, "dont", "don't"), fix(14, "teh", "the")) }
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        settle()

        assertEquals(RewriteMode.IMPROVE, c.rewrite.value.mode)
        assertEquals("She don't like the cat", c.rewrite.value.current)
        assertEquals(1, repo.grammarCalls) // shared with the Review tab, not checked twice
    }

    @Test
    fun `a tone gives versions that can be cycled`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        settle()

        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        assertEquals("formal-1", c.rewrite.value.current)
        c.nextVersion()
        assertEquals("formal-2", c.rewrite.value.current)
        c.nextVersion()
        c.nextVersion()
        assertEquals("formal-1", c.rewrite.value.current)
    }

    @Test
    fun `using a rewrite replaces the text and can be undone`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.SHORTER)
        settle()

        assertEquals("shorter-1", c.useRewrite())
        assertEquals("shorter-1", c.session.state.value.text)
        assertEquals(english, c.session.undo())
    }

    @Test
    fun `humanize on a free plan asks to upgrade and makes no request`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, paid = false)
        c.open(english, AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.HUMANIZE)
        settle()

        assertTrue(c.rewrite.value.premiumRequired)
        assertEquals(0, repo.humanizeCalls)
    }

    @Test
    fun `humanize on a paid plan returns the text in the chosen voice`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, paid = true)
        c.open(english, AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.HUMANIZE)
        settle()
        assertEquals("human(natural):$english", c.rewrite.value.current)

        c.selectVoice(HumanizeVoice.SCHOLAR)
        settle()
        assertEquals("human(scholar):$english", c.rewrite.value.current)
        assertEquals(RewriteMode.HUMANIZE, c.rewrite.value.mode)
    }

    @Test
    fun `humanize refused by the server shows the upgrade message`() = runTest {
        val repo = FakeAssistantRepository()
        repo.humanizeResult = { _, _ -> ApiResult.Error("Premium plan only", 403, "PREMIUM_REQUIRED") }
        val c = controller(repo, paid = true) // the app thought the account was paid
        c.open(english, AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.HUMANIZE)
        settle()

        assertTrue(c.rewrite.value.premiumRequired)
        assertNull(c.rewrite.value.error)
    }

    @Test
    fun `a failed rewrite shows the error and can be retried`() = runTest {
        val repo = FakeAssistantRepository()
        var fail = true
        repo.tone = { _, t ->
            if (fail) ApiResult.Error("Network error")
            else ApiResult.Success(ToneAdjustmentResponse(variations = listOf("ok-$t")))
        }
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.SIMPLE)
        settle()
        assertEquals("Network error", c.rewrite.value.error)

        fail = false
        c.retryRewrite()
        settle()
        assertEquals("ok-simple", c.rewrite.value.current)
        assertNull(c.rewrite.value.error)
    }

    @Test
    fun `tibetan text translates to english by default, anything else to tibetan`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(tibetan, AssistantTab.TRANSLATE)
        settle()
        assertEquals("tibetan", c.translate.value.source?.code)
        assertEquals("english", c.translate.value.target?.code)

        val c2 = controller(repo)
        c2.open(english, AssistantTab.TRANSLATE)
        settle()
        assertEquals("english", c2.translate.value.source?.code)
        assertEquals("tibetan", c2.translate.value.target?.code)
    }

    @Test
    fun `swap translates the result back the other way`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(tibetan, AssistantTab.TRANSLATE)
        settle()
        val firstResult = c.translate.value.result!!

        c.swapLanguages()
        settle()
        assertEquals("english", c.translate.value.source?.code)
        assertEquals("tibetan", c.translate.value.target?.code)
        assertEquals(firstResult, c.session.state.value.text)
        assertEquals(2, repo.translateCalls)
    }

    @Test
    fun `choosing another target language translates again`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.TRANSLATE)
        settle()

        c.selectTarget(c.languages.first { it.code == "hindi" })
        settle()
        assertEquals("hindi", c.translate.value.target?.code)
        assertTrue(c.translate.value.result!!.contains("english>hindi"))
    }

    @Test
    fun `picking the other side's language swaps the pair`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.TRANSLATE)
        settle()
        // english > tibetan by default; choosing English as the target swaps to tibetan > english
        c.selectTarget(c.languages.first { it.code == "english" })
        settle()
        assertEquals("tibetan", c.translate.value.source?.code)
        assertEquals("english", c.translate.value.target?.code)
    }

    @Test
    fun `any language such as nepali can be the source or target`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.TRANSLATE)
        settle()
        c.selectTarget(c.languages.first { it.code == "nepali" })
        settle()
        assertEquals("nepali", c.translate.value.target?.code)
        c.selectSource(c.languages.first { it.code == "japanese" })
        settle()
        assertEquals("japanese", c.translate.value.source?.code)
        assertEquals("nepali", c.translate.value.target?.code)
    }

    @Test
    fun `reopening the translate tab does not translate twice`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.TRANSLATE)
        settle()
        c.openTab(AssistantTab.REVIEW)
        c.openTab(AssistantTab.TRANSLATE)
        settle()
        assertEquals(1, repo.translateCalls)
    }

    @Test
    fun `using a translation replaces the text`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.TRANSLATE)
        settle()
        val translated = c.translate.value.result!!

        assertEquals(translated, c.useTranslation())
        assertEquals(translated, c.session.state.value.text)
        assertFalse(c.translate.value.result == translated) // cleared for the new text
    }
}
