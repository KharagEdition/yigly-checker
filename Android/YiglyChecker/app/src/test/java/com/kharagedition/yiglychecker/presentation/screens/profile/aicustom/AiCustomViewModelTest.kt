package com.kharagedition.yiglychecker.presentation.screens.profile.aicustom

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferences
import com.kharagedition.yiglychecker.data.remote.dto.AssistPreset
import com.kharagedition.yiglychecker.data.remote.dto.CustomTone
import com.kharagedition.yiglychecker.data.remote.dto.MyAssistant
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Profile › My tones & assistants (A4, A5): Premium edits, anyone deletes all, checks before sending. */
@OptIn(ExperimentalCoroutinesApi::class)
class AiCustomViewModelTest {

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun TestScope.vm(repo: FakeAssistantRepository): AiCustomViewModel {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        return AiCustomViewModel(repo).also { advanceUntilIdle() }
    }

    private val premium = AiPreferences(
        tones = listOf(CustomTone("t1", "Customers", "polite, short")),
        grammarNotes = "British spelling",
        assistants = listOf(MyAssistant("a1", "Captions", "caption", "", presetId = "caption")),
        premium = true
    )

    @Test
    fun `loads the account's tones, notes, assistants and the presets`() = runTest {
        val repo = FakeAssistantRepository().apply {
            prefs = premium
            presets = listOf(AssistPreset("caption", "Caption", "caption", "A short caption", listOf("en")))
        }
        val vm = vm(repo)
        val s = vm.state.value
        assertFalse(s.loading)
        assertFalse(s.readOnly)
        assertEquals("Customers", s.prefs.toneList.single().name)
        assertEquals("British spelling", s.prefs.notes)
        assertEquals("caption", s.presets.single().id)
    }

    @Test
    fun `a missing server field reads as empty, not null`() = runTest {
        val repo = FakeAssistantRepository().apply { prefs = AiPreferences(tones = null, grammarNotes = null, assistants = null, limits = null, premium = true) }
        val s = vm(repo).state.value
        assertTrue(s.prefs.toneList.isEmpty())
        assertEquals(10, s.prefs.limitsOrDefault.tones)
    }

    @Test
    fun `adding and editing a tone sends the whole list, trimmed`() = runTest {
        val repo = FakeAssistantRepository().apply { prefs = premium }
        val vm = vm(repo)
        vm.saveTone(null, "  Teachers ", " warm and clear ")
        advanceUntilIdle()
        val sent = repo.prefsSaved.last().tones!!
        assertEquals(listOf("Customers", "Teachers"), sent.map { it.name })
        assertEquals("warm and clear", sent.last().instruction)
        assertNull("a new tone gets its id from the server", sent.last().id)
        assertTrue(vm.state.value.saved)

        vm.saveTone("t1", "Clients", "polite")
        advanceUntilIdle()
        assertEquals("Clients", repo.prefsSaved.last().tones!!.first { it.id == "t1" }.name)
        assertNull("only the tones are replaced", repo.prefsSaved.last().assistants)
    }

    @Test
    fun `too long or empty values are refused before anything is sent`() = runTest {
        val repo = FakeAssistantRepository().apply { prefs = premium }
        val vm = vm(repo)
        vm.saveTone(null, "x".repeat(31), "ok")
        assertEquals(AiCustomProblem.NAME_TOO_LONG, vm.state.value.problem)
        assertEquals(30, vm.state.value.problemLimit)
        vm.saveTone(null, "Fine", "x".repeat(301))
        assertEquals(AiCustomProblem.INSTRUCTION_TOO_LONG, vm.state.value.problem)
        vm.saveTone(null, "Fine", "  ")
        assertEquals(AiCustomProblem.INSTRUCTION_EMPTY, vm.state.value.problem)
        vm.saveGrammarNotes("n".repeat(301))
        assertEquals(AiCustomProblem.NOTES_TOO_LONG, vm.state.value.problem)
        vm.saveAssistant(null, "Mine", "rocket", "do it")
        assertEquals(AiCustomProblem.BAD_ICON, vm.state.value.problem)
        vm.saveAssistant(null, "Mine", "pen", "y".repeat(501))
        assertEquals(500, vm.state.value.problemLimit)
        advanceUntilIdle()
        assertTrue(repo.prefsSaved.isEmpty())
    }

    @Test
    fun `a full list refuses another tone`() = runTest {
        val repo = FakeAssistantRepository().apply {
            prefs = premium.copy(tones = (1..10).map { CustomTone("t$it", "Tone $it", "i") })
        }
        val vm = vm(repo)
        vm.saveTone(null, "Eleventh", "i")
        assertEquals(AiCustomProblem.LIST_FULL, vm.state.value.problem)
        assertTrue(repo.prefsSaved.isEmpty())
    }

    @Test
    fun `assistants are added from a preset or written, and deleted`() = runTest {
        val repo = FakeAssistantRepository().apply { prefs = premium }
        val vm = vm(repo)
        vm.addPreset(AssistPreset("study_notes", "Study notes", "notes", "Notes from a text", listOf("en")))
        advanceUntilIdle()
        val preset = repo.prefsSaved.last().assistants!!.last()
        assertEquals("study_notes", preset.presetId)
        assertEquals("", preset.instruction)

        vm.saveAssistant(null, "Thank-you notes", "mail", "Write a short thank-you note.")
        advanceUntilIdle()
        assertEquals("Write a short thank-you note.", repo.prefsSaved.last().assistants!!.last().instruction)

        vm.deleteAssistant("a1")
        advanceUntilIdle()
        assertFalse(repo.prefsSaved.last().assistants!!.any { it.id == "a1" })
    }

    @Test
    fun `free accounts see their items read-only, cannot change them, but can delete them all`() = runTest {
        val repo = FakeAssistantRepository().apply { prefs = premium.copy(premium = false) }
        val vm = vm(repo)
        assertTrue(vm.state.value.readOnly)
        vm.saveTone(null, "New", "x")
        vm.deleteTone("t1")
        vm.saveGrammarNotes("x")
        vm.saveAssistant(null, "A", "pen", "x")
        advanceUntilIdle()
        assertTrue(repo.prefsSaved.isEmpty())

        vm.deleteAll()
        advanceUntilIdle()
        assertEquals(1, repo.prefsDeleted)
        assertTrue(vm.state.value.prefs.isEmpty)
    }

    @Test
    fun `PREMIUM_REQUIRED on save turns the screen read-only`() = runTest {
        val repo = FakeAssistantRepository().apply {
            prefs = premium
            saveResult = { ApiResult.Error("Premium only", 403, "PREMIUM_REQUIRED") }
        }
        val vm = vm(repo)
        vm.saveGrammarNotes("American spelling")
        advanceUntilIdle()
        assertTrue(vm.state.value.readOnly)
        assertNull(vm.state.value.error)
        assertEquals("British spelling", vm.state.value.prefs.notes)
    }

    @Test
    fun `a failed load shows the error`() = runTest {
        val repo = FakeAssistantRepository().apply { prefsError = ApiResult.Error("Can't reach Yigly.") }
        val vm = vm(repo)
        assertEquals("Can't reach Yigly.", vm.state.value.error)
        assertTrue(vm.state.value.readOnly)
    }
}
