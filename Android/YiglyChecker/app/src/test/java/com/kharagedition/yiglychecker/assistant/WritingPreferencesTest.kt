package com.kharagedition.yiglychecker.assistant

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

/** The account's writing preferences as the assistant applies them: Rewrite style and Translate target. */
@OptIn(ExperimentalCoroutinesApi::class)
class WritingPreferencesTest {

    private val english = "She dont like teh cat"
    private val tibetan = "ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ།"

    private fun TestScope.controller(
        repo: FakeAssistantRepository,
        style: String? = null,
        translateTo: String? = null
    ): AssistantController {
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        return AssistantController(
            repo, session, backgroundScope,
            isPaid = { true },
            startMode = { RewriteMode.fromStyle(style) },
            translateTo = { translateTo }
        )
    }

    @Test
    fun `rewrite style maps to the mode Rewrite opens on`() {
        assertEquals(RewriteMode.SIMPLE, RewriteMode.fromStyle(null))
        assertEquals(RewriteMode.SIMPLE, RewriteMode.fromStyle("simple"))
        assertEquals(RewriteMode.SIMPLE, RewriteMode.fromStyle("something-new"))
        assertEquals(RewriteMode.FORMAL, RewriteMode.fromStyle("formal"))
        assertEquals(RewriteMode.ACADEMIC, RewriteMode.fromStyle("Academic"))
        assertEquals(RewriteMode.FUNNY, RewriteMode.fromStyle("funny"))
        assertEquals(RewriteMode.FRIENDLY, RewriteMode.fromStyle("friendly"))
        assertEquals("friendly", RewriteMode.FRIENDLY.apiTone)
        assertEquals(RewriteMode.STANDARD, RewriteMode.fromStyle("standard"))
    }

    @Test
    fun `standard is pre-selected without running it`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, style = "standard")
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        settle()
        assertEquals(RewriteMode.STANDARD, c.rewrite.value.mode)
        assertNull(c.rewrite.value.current)
        assertEquals(0, repo.toneCalls)
    }

    @Test
    fun `rewrite pre-selects the account's style without running it`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, style = "formal")
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        settle()
        assertEquals(RewriteMode.FORMAL, c.rewrite.value.mode)
        assertNull(c.rewrite.value.current)
        assertFalse(c.rewrite.value.loading)
        assertEquals(0, repo.toneCalls)
    }

    @Test
    fun `rewrite pre-selects simple when no style is saved, and tapping it runs it`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        settle()
        assertEquals(RewriteMode.SIMPLE, c.rewrite.value.mode)
        assertEquals(0, repo.toneCalls)

        c.selectRewriteMode(RewriteMode.SIMPLE)
        settle()
        assertEquals(1, repo.toneCalls)
        assertEquals("simple-1", c.rewrite.value.current)
    }

    @Test
    fun `reopening the rewrite tab keeps the result and runs nothing`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.SHORTER)
        settle()
        c.openTab(AssistantTab.REVIEW)
        c.openTab(AssistantTab.REWRITE)
        settle()
        assertEquals(1, repo.toneCalls)
        assertEquals("shorter-1", c.rewrite.value.current)
    }

    @Test
    fun `3 more asks again for the same style`() = runTest {
        val repo = FakeAssistantRepository()
        var round = 0
        repo.tone = { _, t -> round++; ApiResult.Success(ToneAdjustmentResponse(variations = listOf("$t-r$round-a", "$t-r$round-b", "$t-r$round-c"))) }
        val c = controller(repo)
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        c.selectVersion(1)
        c.moreVersions()
        settle()
        assertEquals(2, repo.toneCalls)
        // The tap asks normally; "3 more" asks the server to skip its cache.
        assertEquals(listOf(false, true), repo.toneFresh)
        assertEquals(RewriteMode.FORMAL, c.rewrite.value.mode)
        assertEquals("formal-r2-a", c.rewrite.value.current)
        assertEquals(3, c.rewrite.value.results.size)
    }

    @Test
    fun `3 more does nothing for improve`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo)
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.IMPROVE)
        settle()
        c.moreVersions()
        settle()
        assertEquals(0, repo.toneCalls)
    }

    @Test
    fun `translate defaults to the account's language`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, translateTo = "nepali")
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.TRANSLATE)
        settle()
        assertEquals("english", c.translate.value.source?.code)
        assertEquals("nepali", c.translate.value.target?.code)
    }

    @Test
    fun `tibetan text with tibetan as the target goes to english`() = runTest {
        val c = controller(FakeAssistantRepository(), translateTo = "tibetan")
        c.session.setText(tibetan)
        c.onSheetOpened(AssistantTab.TRANSLATE)
        settle()
        assertEquals("tibetan", c.translate.value.source?.code)
        assertEquals("english", c.translate.value.target?.code)
    }

    @Test
    fun `english as the target for english text goes to tibetan`() = runTest {
        val c = controller(FakeAssistantRepository(), translateTo = "english")
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.TRANSLATE)
        settle()
        assertEquals("tibetan", c.translate.value.target?.code)
    }

    @Test
    fun `an unknown translate target falls back to tibetan`() = runTest {
        val c = controller(FakeAssistantRepository(), translateTo = "klingon")
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.TRANSLATE)
        settle()
        assertEquals("tibetan", c.translate.value.target?.code)
    }

    @Test
    fun `tone request body has fresh only for 3 more`() {
        val gson = com.google.gson.Gson()
        val normal = gson.toJson(com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest.of("hi", "simple"))
        val more = gson.toJson(com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest.of("hi", "simple", fresh = true))
        assertEquals("""{"text":"hi","tone":"simple","language":"auto","variations":3}""", normal)
        assertEquals("""{"text":"hi","tone":"simple","language":"auto","variations":3,"fresh":true}""", more)
    }
}
