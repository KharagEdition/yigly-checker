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
    fun `improve shows 'AI check unavailable' when only the server's rules answered, and retries on request`() = runTest {
        // Root cause: Improve mapped every state that was not READY or ERROR to loading, and the
        // rules answer rests in IDLE, so it showed skeleton cards for ever.
        var aiDown = true
        val repo = FakeAssistantRepository()
        repo.grammar = {
            if (aiDown) {
                ApiResult.Success(
                    com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse(original = it, engine = "rules", fallback = "rules"),
                    "req-fallback"
                )
            } else {
                response(it, fix(4, "dont", "don't"))
            }
        }
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        settle()
        val r = c.rewrite.value
        assertTrue(r.aiUnavailable)
        assertFalse("finished, not loading", r.loading)
        assertNull(r.error)
        assertEquals("no automatic retry", 1, repo.grammarCalls)

        aiDown = false
        c.retryRewrite()
        settle()
        assertFalse(c.rewrite.value.aiUnavailable)
        assertEquals("She don't like teh cat", c.rewrite.value.current)
        assertEquals(2, repo.grammarCalls)
    }

    @Test
    fun `tabs are review, rewrite, reply, humanize, translate, more in that order`() {
        assertEquals(
            listOf(AssistantTab.REVIEW, AssistantTab.REWRITE, AssistantTab.REPLY, AssistantTab.HUMANIZE, AssistantTab.TRANSLATE, AssistantTab.MORE),
            AssistantTab.entries
        )
    }

    @Test
    fun `the rewrite grid is the nine styles in order, without humanize`() {
        assertEquals(
            listOf("IMPROVE", "FORMAL", "SIMPLE", "FRIENDLY", "SHORTER", "LONGER", "ACADEMIC", "FUNNY", "STANDARD"),
            RewriteMode.entries.map { it.name }
        )
        assertFalse(RewriteMode.entries.any { it.name.contains("HUMANIZE") || it.apiTone == "humanize" })
    }

    @Test
    fun `the standard tile asks for the standard tone`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.STANDARD)
        settle()
        assertEquals(listOf("standard"), repo.toneNames)
        assertEquals("standard-1", c.rewrite.value.current)
    }

    @Test
    fun `opening rewrite or humanize, or picking a voice, sends no request`() = runTest {
        val repo = FakeAssistantRepository()
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        val c = AssistantController(repo, session, backgroundScope, isPaid = { true }, startMode = { RewriteMode.SIMPLE })
        session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        c.openTab(AssistantTab.HUMANIZE)
        c.selectVoice(HumanizeVoice.SCHOLAR)
        settle()
        assertEquals(0, repo.toneCalls)
        assertEquals(0, repo.humanizeCalls)
        assertEquals(RewriteMode.SIMPLE, c.rewrite.value.mode)
        assertNull(c.rewrite.value.current)
        assertNull(c.humanize.value.result)
    }

    @Test
    fun `the first card is chosen by default and use applies the chosen card`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        settle()

        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        assertEquals(0, c.rewrite.value.index)
        assertEquals("formal-1", c.rewrite.value.current)
        c.selectVersion(2)
        assertEquals("formal-3", c.rewrite.value.current)
        c.selectVersion(7) // out of range: ignored
        assertEquals(2, c.rewrite.value.index)

        assertEquals("formal-3", c.useRewrite())
        assertEquals("formal-3", c.session.state.value.text)
    }

    @Test
    fun `results are kept per style for the same text`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.open(english, AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        c.selectRewriteMode(RewriteMode.FUNNY)
        settle()
        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        assertEquals(2, repo.toneCalls)
        assertEquals(listOf("formal-1", "formal-2", "formal-3"), c.rewrite.value.results)

        // New text: the kept results no longer apply.
        c.session.setText("Another text entirely")
        c.onTextChanged()
        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        assertEquals(3, repo.toneCalls)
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
    fun `humanize on a free plan shows the premium notice and makes no request`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, paid = false)
        c.open(english, AssistantTab.HUMANIZE)
        settle()
        assertTrue(c.humanize.value.premiumRequired)

        c.runHumanize()
        settle()
        assertTrue(c.humanize.value.premiumRequired)
        assertEquals(0, repo.humanizeCalls)
    }

    @Test
    fun `humanize on a paid plan returns the text in the chosen voice`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, paid = true)
        c.open(english, AssistantTab.HUMANIZE)
        settle()
        assertEquals(0, repo.humanizeCalls)

        c.runHumanize()
        settle()
        assertEquals("human(natural):$english", c.humanize.value.result)

        c.selectVoice(HumanizeVoice.SCHOLAR)
        assertNull(c.humanize.value.result)
        c.runHumanize()
        settle()
        assertEquals("human(scholar):$english", c.humanize.value.result)

        assertEquals("human(scholar):$english", c.useHumanized())
        assertEquals("human(scholar):$english", c.session.state.value.text)
    }

    @Test
    fun `my voice needs a sample of 50 characters and sends it`() = runTest {
        val repo = FakeAssistantRepository()
        var sample: String? = "too short"
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        val c = AssistantController(repo, session, backgroundScope, isPaid = { true }, voiceSample = { sample })
        session.setText(english)
        c.onSheetOpened(AssistantTab.HUMANIZE)
        c.selectVoice(HumanizeVoice.MY_VOICE)
        assertFalse(c.canUseVoice(HumanizeVoice.MY_VOICE))
        c.runHumanize()
        settle()
        assertEquals(0, repo.humanizeCalls)

        sample = "I write short, warm sentences and I like to end with a question?"
        assertTrue(c.canUseVoice(HumanizeVoice.MY_VOICE))
        c.runHumanize()
        settle()
        assertEquals(listOf<String?>(sample), repo.humanizeSamples)
        assertEquals("human(custom):$english", c.humanize.value.result)
    }

    @Test
    fun `humanize refused by the server shows the upgrade message`() = runTest {
        val repo = FakeAssistantRepository()
        repo.humanizeResult = { _, _ -> ApiResult.Error("Premium plan only", 403, "PREMIUM_REQUIRED") }
        val c = controller(repo, paid = true) // the app thought the account was paid
        c.open(english, AssistantTab.HUMANIZE)
        c.runHumanize()
        settle()

        assertTrue(c.humanize.value.premiumRequired)
        assertNull(c.humanize.value.error)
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
