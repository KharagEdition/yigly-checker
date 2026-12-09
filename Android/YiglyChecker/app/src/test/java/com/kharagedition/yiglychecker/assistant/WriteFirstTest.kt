package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * KBD-1 / KBD-7: the keyboard and the floating assistant mark a fix done only after the field took
 * it, and they write only the changed span. KBD-3: model output is cleaned before it is shown.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class WriteFirstTest {

    private val english = "She dont like teh cat"

    private fun TestScope.checked(vararg fixes: com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection): CheckSession {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, *fixes) }
        val session = CheckSession(repo, backgroundScope)
        session.setText(english)
        session.check()
        settle()
        return session
    }

    @Test
    fun `a fix the field refused stays on offer and is not counted as accepted`() = runTest {
        val s = checked(fix(4, "dont", "don't"), fix(14, "teh", "the"))

        assertNull(s.accept(0) { false })

        val state = s.state.value
        assertEquals(english, state.text)
        assertEquals(2, state.issues.size)
        assertTrue(state.writeFailed)
        assertNull(state.undoText)
        assertTrue(s.suggestionReport().all { it.status == "pending" })
    }

    @Test
    fun `accept writes only the fix's span, then marks it done`() = runTest {
        val s = checked(fix(4, "dont", "don't"), fix(14, "teh", "the"))
        val written = mutableListOf<TextEdit>()

        val result = s.accept(1) { written += it; true }

        assertEquals("She dont like the cat", result)
        assertEquals(TextEdit(english, 14, 17, "the"), written.single())
        assertEquals(1, s.state.value.issues.size)
        assertFalse(s.state.value.writeFailed)
    }

    @Test
    fun `accept all writes one span from the first change to the last`() = runTest {
        val s = checked(fix(4, "dont", "don't"), fix(14, "teh", "the"))
        val written = mutableListOf<TextEdit>()

        assertEquals("She don't like the cat", s.acceptAll { written += it; true })

        val edit = written.single()
        assertEquals(7, edit.start) // "She don" is unchanged
        assertEquals(english.length - " cat".length, edit.end)
        assertEquals("She don't like the cat", edit.after)
    }

    @Test
    fun `accept all refused changes nothing`() = runTest {
        val s = checked(fix(4, "dont", "don't"), fix(14, "teh", "the"))
        assertNull(s.acceptAll { false })
        assertEquals(english, s.state.value.text)
        assertEquals(2, s.state.value.issues.size)
        assertTrue(s.state.value.writeFailed)
    }

    @Test
    fun `use rewrite refused keeps the old text and the result`() = runTest {
        val repo = FakeAssistantRepository()
        val session = CheckSession(repo, backgroundScope)
        val c = AssistantController(repo, session, backgroundScope)
        session.setText(english)
        c.onSheetOpened(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()

        assertNull(c.useRewrite { false })
        assertEquals(english, session.state.value.text)
        assertEquals("formal-1", c.rewrite.value.current)
        assertTrue(session.state.value.writeFailed)
    }

    @Test
    fun `fix explanations from the model are cleaned`() = runTest {
        val s = checked(fix(14, "teh", "the").copy(explanation = "Spelling​."))
        val issue = s.state.value.issues.single()
        assertEquals("the", issue.replacement)
        assertEquals("Spelling.", issue.explanation)
    }

    @Test
    fun `a fix with a hidden direction mark is dropped, not cleaned (shared review fixtures)`() = runTest {
        val s = checked(fix(14, "teh", "the‮gnp.exe"))
        assertTrue(s.state.value.issues.isEmpty())
    }

    @Test
    fun `a fix that is only hidden characters is dropped`() = runTest {
        val s = checked(fix(14, "teh", "teh​"))
        assertTrue(s.state.value.issues.isEmpty())
    }

    @Test
    fun `rewrite versions are cleaned`() = runTest {
        val repo = FakeAssistantRepository()
        repo.tone = { text, t -> ApiResult.Success(ToneAdjustmentResponse(original = text, tone = t, variations = listOf("Hi\nthere‮", "  "))) }
        val session = CheckSession(repo, backgroundScope)
        val c = AssistantController(repo, session, backgroundScope)
        session.setText("hello")
        c.onSheetOpened(AssistantTab.REWRITE)
        c.selectRewriteMode(RewriteMode.FORMAL)
        settle()
        assertEquals(listOf("Hi there"), c.rewrite.value.results)
    }

    @Test
    fun `text edit between finds the smallest span and keeps surrogate pairs whole`() {
        assertEquals(TextEdit("abcdef", 2, 4, "XY"), TextEdit.between("abcdef", "abXYef"))
        assertEquals(TextEdit("abc", 3, 3, "d"), TextEdit.between("abc", "abcd"))
        val smile = "😀"
        val wink = "😉"
        val edit = TextEdit.between("a${smile}b", "a${wink}b")
        assertEquals(1, edit.start)
        assertEquals(3, edit.end)
        assertEquals(wink, edit.replacement)
    }
}
