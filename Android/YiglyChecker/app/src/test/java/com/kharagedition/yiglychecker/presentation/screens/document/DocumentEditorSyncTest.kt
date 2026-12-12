package com.kharagedition.yiglychecker.presentation.screens.document

import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.lifecycle.SavedStateHandle
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository
import com.kharagedition.yiglychecker.assistant.FakeDictionary
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.domain.model.Document
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Before
import org.junit.Test

/**
 * "This" typed quickly into a new draft became "TThis". The editor reset its own TextFieldValue
 * whenever its text differed from the view model's, and the view model's state reaches the screen
 * a frame late, so the reset fired mid-typing and dropped the keyboard's composing text. The editor
 * now takes text from the view model only when DocumentState.contentVersion changes.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class DocumentEditorSyncTest {

    private val docs: DocumentRepository = mockk(relaxed = true)
    private val prefs: AppPreferences = mockk(relaxed = true)
    private val overlay: OverlayPreferences = mockk(relaxed = true)

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        every { overlay.read() } returns OverlaySettings()
        every { prefs.cachedQuota } returns null
    }

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun vm(handle: SavedStateHandle = SavedStateHandle()) =
        DocumentViewModel(docs, FakeAssistantRepository(), prefs, overlay, handle, instantCheck = { null }, dictionary = FakeDictionary())

    /** "T" is being composed by the keyboard: the composition region must survive. */
    private val composingT = TextFieldValue("T", TextRange(1), composition = TextRange(0, 1))

    @Test
    fun `a state one frame behind the field does not reset what is being typed`() {
        // The recomposition after the first key: the field has "T", the collected state still has "".
        assertNull(editorFieldAfter(composingT, seenVersion = 0, content = "", version = 0))
        // The state catches up: still nothing to do, and the composing region is kept.
        assertNull(editorFieldAfter(composingT, seenVersion = 0, content = "T", version = 0))
    }

    @Test
    fun `text set from outside the editor replaces the field, cursor at the end`() {
        val typed = TextFieldValue("She go", TextRange(2))
        val next = editorFieldAfter(typed, seenVersion = 1, content = "She goes", version = 2)!!
        assertEquals("She goes", next.text)
        assertEquals(TextRange(8), next.selection)
        assertNull(next.composition)
    }

    @Test
    fun `a new version with the same text keeps the field as it is`() {
        assertSame(composingT, editorFieldAfter(composingT, seenVersion = 0, content = "T", version = 1))
    }

    @Test
    fun `typing never bumps the content version`() {
        val vm = vm()
        val before = vm.state.value.contentVersion
        "This".forEachIndexed { i, _ -> vm.updateContent("This".substring(0, i + 1)) }
        assertEquals("This", vm.state.value.document.content)
        assertEquals(before, vm.state.value.contentVersion)
    }

    @Test
    fun `a fix from the sheet, a loaded document and a restored draft bump it`() {
        val vm = vm()
        val v0 = vm.state.value.contentVersion
        vm.replaceContent("She goes to school.")
        assertEquals("She goes to school.", vm.state.value.document.content)
        assertEquals(v0 + 1, vm.state.value.contentVersion)

        coEvery { docs.getDocument("doc-1") } returns Document(id = "doc-1", title = "T", content = "saved")
        val loaded = vm(SavedStateHandle(mapOf("documentId" to "doc-1")))
        assertEquals("saved", loaded.state.value.document.content)
        assertEquals(1, loaded.state.value.contentVersion)

        val handle = SavedStateHandle()
        vm(handle).updateContent("Dear Pema")
        val restored = vm(handle)
        assertEquals("Dear Pema", restored.state.value.document.content)
        assertEquals(1, restored.state.value.contentVersion)
    }
}
