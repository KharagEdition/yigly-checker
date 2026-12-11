package com.kharagedition.yiglychecker.presentation.screens.document

import androidx.lifecycle.SavedStateHandle
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository
import com.kharagedition.yiglychecker.assistant.FakeDictionary
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.presentation.screens.profile.ProfileViewModel
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** AND-IOS-15 (edits during a save, drafts kept), AND-IOS-22 (errors from resources), AND-IOS-16. */
@OptIn(ExperimentalCoroutinesApi::class)
class DocumentSaveTest {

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

    @Test
    fun `text typed while a save is on its way stays unsaved`() {
        val gate = CompletableDeferred<Result<String>>()
        coEvery { docs.saveDocument(any()) } coAnswers { gate.await() }
        val vm = vm()
        vm.updateContent("first version")
        vm.saveDocument()
        vm.updateContent("first version, and more")
        gate.complete(Result.success("doc-1"))

        val s = vm.state.value
        assertEquals("doc-1", s.document.id)
        assertEquals("first version, and more", s.document.content)
        assertTrue(s.hasUnsavedChanges)
        assertFalse(s.saveSuccess)
    }

    @Test
    fun `a save with no edits meanwhile is saved`() {
        coEvery { docs.saveDocument(any()) } returns Result.success("doc-1")
        val vm = vm()
        vm.updateContent("hello")
        vm.saveDocument()
        assertFalse(vm.state.value.hasUnsavedChanges)
        assertTrue(vm.state.value.saveSuccess)
    }

    @Test
    fun `an unsaved new draft survives the process being recreated`() {
        val handle = SavedStateHandle()
        vm(handle).apply { updateTitle("Letter"); updateContent("Dear Pema") }

        val again = vm(handle)

        assertEquals("Letter", again.state.value.document.title)
        assertEquals("Dear Pema", again.state.value.document.content)
        assertTrue(again.state.value.hasUnsavedChanges)
    }

    @Test
    fun `a new draft saved once is reopened by id, not created again`() {
        coEvery { docs.saveDocument(any()) } returns Result.success("doc-9")
        coEvery { docs.getDocument("doc-9") } returns Document(id = "doc-9", title = "T", content = "saved")
        val handle = SavedStateHandle()
        vm(handle).apply { updateContent("saved"); saveDocument() }

        val again = vm(handle)

        assertEquals("doc-9", again.state.value.document.id)
        assertFalse(again.state.value.hasUnsavedChanges)
    }

    @Test
    fun `moving the cursor in an opened document does not mark it unsaved`() {
        // The editor reports every TextFieldValue change, and a tap or a selection changes only the
        // cursor: the same text arrives again and must not flip the document to "Unsaved".
        coEvery { docs.getDocument("doc-1") } returns Document(id = "doc-1", title = "T", content = "saved text")
        val handle = SavedStateHandle(mapOf("documentId" to "doc-1"))
        val vm = vm(handle)
        assertFalse(vm.state.value.hasUnsavedChanges)

        vm.updateContent("saved text")

        assertFalse(vm.state.value.hasUnsavedChanges)
        // No draft was kept either: recreated, the document is still the saved one.
        assertFalse(vm(handle).state.value.hasUnsavedChanges)
    }

    @Test
    fun `a real edit after the cursor moved still marks the document unsaved`() {
        coEvery { docs.getDocument("doc-1") } returns Document(id = "doc-1", title = "T", content = "saved text")
        val vm = vm(SavedStateHandle(mapOf("documentId" to "doc-1")))
        vm.updateContent("saved text")
        vm.updateContent("saved text!")
        assertTrue(vm.state.value.hasUnsavedChanges)
        assertEquals("saved text!", vm.state.value.document.content)
    }

    @Test
    fun `save failure shows a translated message, not the exception's`() {
        coEvery { docs.saveDocument(any()) } returns Result.failure(java.io.IOException("java.net.UnknownHostException: api"))
        val vm = vm()
        vm.updateContent("x")
        vm.saveDocument()
        assertEquals(R.string.d_err_save, vm.state.value.error)
        assertTrue(vm.state.value.hasUnsavedChanges)
    }

    @Test
    fun `promotion notifications are off until the user turns them on`() {
        val shared: android.content.SharedPreferences = mockk(relaxed = true) {
            every { getBoolean(any(), any()) } answers { secondArg() }
            every { getString(any(), any()) } answers { secondArg() }
        }
        val context: android.content.Context = mockk {
            every { getSharedPreferences(any(), any()) } returns shared
        }
        val real = AppPreferences(context, com.google.gson.Gson())
        assertFalse(real.promotionalNotificationsEnabled)
        assertTrue(real.announcementNotificationsEnabled)
    }

    @Test
    fun `sign-in line names the real method`() {
        assertEquals(R.string.p_signed_in_google, ProfileViewModel.signInLabelFor(listOf("firebase", "google.com")))
        assertEquals(R.string.p_signed_in_email, ProfileViewModel.signInLabelFor(listOf("firebase", "password")))
        assertNull(ProfileViewModel.signInLabelFor(listOf("firebase")))
    }
}
