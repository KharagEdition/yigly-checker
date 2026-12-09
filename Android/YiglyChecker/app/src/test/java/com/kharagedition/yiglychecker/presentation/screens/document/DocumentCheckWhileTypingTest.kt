package com.kharagedition.yiglychecker.presentation.screens.document

import androidx.lifecycle.SavedStateHandle
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository
import com.kharagedition.yiglychecker.assistant.FakeDictionary
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Root cause of "Android does not check while I type" (2026-12-09): the document editor took the floating
 * assistant's "Check while I type", off by default, and read it once when the screen opened. Now: on unless
 * the user chose off, read on every edit; rules a moment after each change, the AI check after 5 s.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class DocumentCheckWhileTypingTest {

    private val scheduler = TestCoroutineScheduler()
    private val docs: DocumentRepository = mockk(relaxed = true)
    private val prefs: AppPreferences = mockk(relaxed = true)
    private val overlay: OverlayPreferences = mockk(relaxed = true)
    private val repo = FakeAssistantRepository()
    private var rulesRuns = 0
    private var editorOn = true

    @Before
    fun setUp() {
        Dispatchers.setMain(StandardTestDispatcher(scheduler))
        every { overlay.read() } returns OverlaySettings()
        every { overlay.editorChecksWhileTyping() } answers { editorOn }
        every { prefs.cachedQuota } returns null
    }

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun vm() = DocumentViewModel(
        docs, repo, prefs, overlay, SavedStateHandle(),
        instantCheck = InstantCheck { rulesRuns++; null },
        dictionary = FakeDictionary()
    )

    @Test
    fun `with no choice made, the editor runs the rules while typing and the AI check after a 5 s pause`() {
        val vm = vm()
        vm.updateContent("She go to school every day")
        scheduler.advanceTimeBy(1_000)
        scheduler.runCurrent()
        assertEquals("rules run soon after typing", 1, rulesRuns)
        assertEquals("no AI check before the pause", 0, repo.grammarCalls)

        scheduler.advanceTimeBy(DocumentViewModel.EDITOR_PAUSE_MILLIS)
        scheduler.runCurrent()
        assertEquals(1, repo.grammarCalls)
        assertTrue(vm.session.autoCheck)
    }

    @Test
    fun `typing again restarts the pause, and the same text is not sent twice`() {
        val vm = vm()
        vm.updateContent("She go to school")
        scheduler.advanceTimeBy(3_000)
        vm.updateContent("She go to school every day")
        scheduler.advanceTimeBy(3_000)
        scheduler.runCurrent()
        assertEquals(0, repo.grammarCalls)
        scheduler.advanceTimeBy(DocumentViewModel.EDITOR_PAUSE_MILLIS)
        scheduler.runCurrent()
        assertEquals(1, repo.grammarCalls)
        vm.updateContent("She go to school every day")
        scheduler.advanceTimeBy(DocumentViewModel.EDITOR_PAUSE_MILLIS * 2)
        scheduler.runCurrent()
        assertEquals(1, repo.grammarCalls)
    }

    @Test
    fun `the user turned it off - no rules and no AI check until asked`() {
        editorOn = false
        val vm = vm()
        vm.updateContent("She go to school every day")
        scheduler.advanceTimeBy(DocumentViewModel.EDITOR_PAUSE_MILLIS * 2)
        scheduler.runCurrent()
        assertEquals(0, rulesRuns)
        assertEquals(0, repo.grammarCalls)
    }

    @Test
    fun `a change of the setting applies on the next edit, without reopening the document`() {
        editorOn = false
        val vm = vm()
        vm.updateContent("She go to school")
        scheduler.advanceTimeBy(DocumentViewModel.EDITOR_PAUSE_MILLIS * 2)
        scheduler.runCurrent()
        assertEquals(0, repo.grammarCalls)

        editorOn = true
        vm.updateContent("She go to school every day")
        scheduler.advanceTimeBy(DocumentViewModel.EDITOR_PAUSE_MILLIS + 100)
        scheduler.runCurrent()
        assertEquals(1, repo.grammarCalls)
    }
}
