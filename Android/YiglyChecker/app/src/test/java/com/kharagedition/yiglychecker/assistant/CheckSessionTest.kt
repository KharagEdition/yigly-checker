package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CheckSessionTest {

    private val text = "She dont like teh cat"

    private fun TestScope.newSession(repo: FakeAssistantRepository, auto: Boolean = false) =
        CheckSession(repo, backgroundScope, debounceMillis = 1_000, minChars = 4).also { it.autoCheck = auto }

    private fun twoFixes(repo: FakeAssistantRepository) {
        repo.grammar = { response(it, fix(4, "dont", "don't", "punctuation"), fix(14, "teh", "the")) }
    }

    @Test
    fun `check finds fixes and ignores no-op corrections`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(4, "dont", "don't"), fix(0, "She", "She")) }
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()

        val s = session.state.value
        assertEquals(CheckStatus.READY, s.status)
        assertEquals(1, s.issues.size)
        assertEquals("don't", s.issues[0].replacement)
    }

    @Test
    fun `no fixes means all good`() = runTest {
        val repo = FakeAssistantRepository()
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()
        assertTrue(session.state.value.isAllGood)
    }

    @Test
    fun `accept applies one fix, shifts the others and offers undo`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()

        val newText = session.accept(session.state.value.issues[0].id)

        assertEquals("She don't like teh cat", newText)
        val s = session.state.value
        assertEquals(newText, s.text)
        assertEquals(text, s.undoText)
        assertEquals(1, s.issues.size)
        // "teh" moved one character right.
        assertEquals(15, s.issues[0].start)
        // And the shifted fix still lands on the right word.
        assertEquals("She don't like the cat", session.accept(s.issues[0].id))
        assertTrue(session.state.value.isAllGood)
    }

    @Test
    fun `accept all applies every fix at once`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()

        assertEquals("She don't like the cat", session.previewAllApplied())
        assertEquals(text, session.state.value.text) // preview changes nothing

        assertEquals("She don't like the cat", session.acceptAll())
        assertTrue(session.state.value.isAllGood)
        assertEquals(text, session.state.value.undoText)
    }

    @Test
    fun `a fix whose offsets are slightly off is found nearby`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(2, "dont", "don't")) } // real position is 4
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()
        assertEquals("She don't like teh cat", session.accept(0))
    }

    @Test
    fun `a stale fix is dropped instead of corrupting the text`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(4, "zzzz", "yyyy")) }
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()

        assertNull(session.accept(0))
        assertEquals(text, session.state.value.text)
        assertTrue(session.state.value.issues.isEmpty())
    }

    @Test
    fun `dismissed fixes stay dismissed after a re-check`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()
        session.dismiss(session.state.value.issues[0].id)
        assertEquals(1, session.state.value.issues.size)

        session.setText("$text!")
        session.check()
        settle()
        assertEquals(listOf("the"), session.state.value.issues.map { it.replacement })
    }

    @Test
    fun `undo puts the old text back`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()
        session.acceptAll()

        assertEquals(text, session.undo())
        assertEquals(text, session.state.value.text)
        assertNull(session.state.value.undoText)
        assertNull(session.undo())
    }

    // AND-6: a rewrite empties field A, the user taps empty field B, then Undo. setText("") alone is
    // a no-op (same text), so A's history used to survive and Undo wrote A's text into B.
    @Test
    fun `undo is forgotten when focus moves to another field with the same text`() = runTest {
        val session = newSession(FakeAssistantRepository())
        session.setText("private note")
        session.replaceWholeText("")

        session.fieldChanged("")

        assertNull(session.undo())
        assertNull(session.redo())
        assertNull(session.state.value.undoText)
        assertEquals("", session.state.value.text)
    }

    @Test
    fun `field change drops the old field's fixes and loads the new text`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()

        session.fieldChanged(text)

        assertEquals(text, session.state.value.text)
        assertTrue(session.state.value.issues.isEmpty())
        assertEquals(CheckStatus.IDLE, session.state.value.status)
    }

    @Test
    fun `undo and redo step through each fix`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()
        val first = session.accept(0)!!   // dont -> don't
        val second = session.accept(1)!!  // teh -> the
        assertEquals("She don't like the cat", second)

        assertEquals(first, session.undo())
        assertEquals(text, session.undo())
        assertNull(session.undo())
        assertEquals(first, session.state.value.redoText)

        assertEquals(first, session.redo())
        assertEquals(second, session.redo())
        assertNull(session.redo())
        assertEquals(first, session.state.value.undoText)
        assertNull(session.state.value.redoText)
    }

    @Test
    fun `a new change after undo drops what could be redone`() = runTest {
        val session = newSession(FakeAssistantRepository())
        session.setText(text)
        session.replaceWholeText("one")
        session.replaceWholeText("two")
        assertEquals("one", session.undo())
        assertEquals("two", session.state.value.redoText)
        session.replaceWholeText("three")
        assertNull(session.state.value.redoText)
        assertNull(session.redo())
        assertEquals("one", session.undo())
        assertEquals(text, session.undo())
    }

    @Test
    fun `typing forgets the undo history`() = runTest {
        val session = newSession(FakeAssistantRepository())
        session.setText(text)
        session.replaceWholeText("rewritten")
        session.setText("rewritten, then typed")
        assertNull(session.state.value.undoText)
        assertNull(session.undo())
    }

    @Test
    fun `replaceWholeText records undo`() = runTest {
        val session = newSession(FakeAssistantRepository())
        session.setText(text)
        assertEquals("rewritten", session.replaceWholeText("rewritten"))
        assertEquals(text, session.state.value.undoText)
        assertEquals(text, session.undo())
    }

    @Test
    fun `auto check waits for typing to stop and checks once`() = runTest {
        val repo = FakeAssistantRepository()
        val session = newSession(repo, auto = true)

        session.setText("She dont")
        advanceTimeBy(600)
        session.setText("She dont like")
        advanceTimeBy(600) // 1.2s since the first edit, 0.6s since the last
        assertEquals(0, repo.grammarCalls)

        advanceTimeBy(500)
        settle()
        assertEquals(1, repo.grammarCalls)
    }

    @Test
    fun `auto check is off by default and for very short text`() = runTest {
        val repo = FakeAssistantRepository()
        val manual = newSession(repo, auto = false)
        manual.setText(text)
        settle()
        assertEquals(0, repo.grammarCalls)

        val auto = newSession(repo, auto = true)
        auto.setText("hi")
        settle()
        assertEquals(0, repo.grammarCalls)
    }

    @Test
    fun `a result for text that changed meanwhile is discarded`() = runTest {
        val repo = FakeAssistantRepository().also { it.latency = 500 }
        repo.grammar = { response(it, fix(4, "dont", "don't")) }
        val session = newSession(repo)
        session.setText(text)
        session.check()
        advanceTimeBy(100)
        session.setText("something else entirely")
        settle()

        assertEquals("something else entirely", session.state.value.text)
        assertTrue(session.state.value.issues.isEmpty())
        assertFalse(session.state.value.status == CheckStatus.READY)
    }

    @Test
    fun `setting the same text again does nothing`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()
        session.setText(text) // the echo after we wrote text into the field
        assertEquals(2, session.state.value.issues.size)
    }

    @Test
    fun `an error is kept with its api code`() = runTest {
        val repo = FakeAssistantRepository()
        repo.grammar = { ApiResult.Error("Daily limit reached", 429, "TOKEN_QUOTA_EXCEEDED") }
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()

        val s = session.state.value
        assertEquals(CheckStatus.ERROR, s.status)
        assertEquals("TOKEN_QUOTA_EXCEEDED", s.errorCode)
        assertEquals("Daily limit reached", s.error)
    }

    @Test
    fun `check does not call the api twice for the same text`() = runTest {
        val repo = FakeAssistantRepository().also(::twoFixes)
        val session = newSession(repo)
        session.setText(text)
        session.check()
        settle()
        session.check()
        settle()
        assertEquals(1, repo.grammarCalls)
    }
}

/**
 * Lets everything scheduled run, including work in `backgroundScope`. (`advanceUntilIdle` skips
 * background work, which is where the session and controller launch their jobs.)
 */
@OptIn(ExperimentalCoroutinesApi::class)
fun TestScope.settle() {
    advanceTimeBy(5_000)
    runCurrent()
}
