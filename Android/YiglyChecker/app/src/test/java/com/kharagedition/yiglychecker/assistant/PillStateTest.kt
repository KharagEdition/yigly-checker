package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.response
import com.kharagedition.yiglychecker.domain.model.IssueType
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PillStateTest {

    private val text = "She dont like teh cat"

    private class Rig(val repo: FakeAssistantRepository, val session: CheckSession, val pill: PillState)

    private fun TestScope.rig(undoEnabled: Boolean = true): Rig {
        val repo = FakeAssistantRepository()
        repo.grammar = { response(it, fix(4, "dont", "don't", "punctuation"), fix(14, "teh", "the")) }
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000)
        val pill = PillState(session, backgroundScope, undoEnabled = { undoEnabled })
        return Rig(repo, session, pill)
    }

    private fun TestScope.step(ms: Long = 0) {
        advanceTimeBy(ms)
        runCurrent()
    }

    @Test
    fun `starts idle`() = runTest {
        val r = rig()
        step()
        assertEquals(PillContent.Idle, r.pill.content.value)
    }

    @Test
    fun `shows checking, then the count and the first fix`() = runTest {
        val r = rig()
        r.repo.latency = 400
        r.session.setText(text)
        r.session.check()
        step(100)
        assertEquals(PillContent.Checking, r.pill.content.value)

        step(500)
        assertEquals(PillContent.Found(2, IssueType.PUNCTUATION, "don't"), r.pill.content.value)
    }

    @Test
    fun `the count drops as fixes are accepted`() = runTest {
        val r = rig(undoEnabled = false)
        r.session.setText(text)
        r.session.check()
        step(100)
        r.session.accept(r.session.state.value.issues[0].id)
        step()
        assertEquals(PillContent.Found(1, IssueType.SPELLING, "the"), r.pill.content.value)
    }

    @Test
    fun `a clean check shows the tick for two seconds, then goes idle`() = runTest {
        val r = rig()
        r.repo.grammar = { response(it) }
        r.session.setText(text)
        r.session.check()
        step(100)
        assertEquals(PillContent.AllGood, r.pill.content.value)

        step(1_700) // 1.8s since the tick appeared
        assertEquals(PillContent.AllGood, r.pill.content.value)
        step(400)
        assertEquals(PillContent.Idle, r.pill.content.value)
    }

    @Test
    fun `accepting changes offers undo for five seconds`() = runTest {
        val r = rig()
        r.session.setText(text)
        r.session.check()
        step(100)
        r.session.acceptAll()
        step()
        assertEquals(PillContent.Undo, r.pill.content.value)

        step(4_700)
        assertEquals(PillContent.Undo, r.pill.content.value)
        step(500)
        assertNull(r.session.state.value.undoText)
        assertTrue(r.pill.content.value != PillContent.Undo)
    }

    @Test
    fun `undo is not offered when the setting is off`() = runTest {
        val r = rig(undoEnabled = false)
        r.session.setText(text)
        r.session.check()
        step(100)
        r.session.acceptAll()
        step()
        assertTrue(r.pill.content.value != PillContent.Undo)
    }

    @Test
    fun `typing again resets the pill to idle`() = runTest {
        val r = rig()
        r.session.setText(text)
        r.session.check()
        step(100)
        r.session.setText("$text!")
        step()
        assertEquals(PillContent.Idle, r.pill.content.value)
    }
}
