package com.kharagedition.yiglychecker.assistant

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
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
        assertEquals(RewriteMode.IMPROVE, RewriteMode.fromStyle("standard"))
    }

    @Test
    fun `rewrite opens on the account's style`() = runTest {
        val repo = FakeAssistantRepository()
        val c = controller(repo, style = "formal")
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        settle()
        assertEquals(RewriteMode.FORMAL, c.rewrite.value.mode)
        assertEquals("formal-1", c.rewrite.value.current)
    }

    @Test
    fun `rewrite opens on simple when no style is saved`() = runTest {
        val c = controller(FakeAssistantRepository())
        c.session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        settle()
        assertEquals(RewriteMode.SIMPLE, c.rewrite.value.mode)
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
}
