package com.kharagedition.yiglychecker.presentation.screens.document

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.RewriteMode
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.assistant.CheckSession
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.feedback.DocumentRef
import com.kharagedition.yiglychecker.data.feedback.WorkingText
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.domain.model.Document
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class DocumentState(
    val document: Document = Document(),
    val isLoading: Boolean = false,
    val isSaving: Boolean = false,
    val error: String? = null,
    val saveSuccess: Boolean = false,
    val hasUnsavedChanges: Boolean = false,
    /** The assistant sheet is open on this tab; null when closed. */
    val sheetTab: AssistantTab? = null
)

@HiltViewModel
class DocumentViewModel @Inject constructor(
    private val documentRepository: DocumentRepository,
    assistantRepository: AssistantRepository,
    private val appPreferences: AppPreferences,
    overlayPreferences: OverlayPreferences,
    savedStateHandle: SavedStateHandle
) : ViewModel() {

    private val documentId: String? = savedStateHandle["documentId"]

    /** Tool picked on Home ("check", "tone", "translate", "humanize"): opens the sheet once the text is loaded. */
    private val initialTool: String? = savedStateHandle["tool"]

    private val _state = MutableStateFlow(DocumentState())
    val state: StateFlow<DocumentState> = _state.asStateFlow()

    /** The same checker the floating assistant uses, running on this document. */
    val session = CheckSession(assistantRepository, viewModelScope, events = Analytics).also {
        it.autoCheck = overlayPreferences.read().checkWhileTyping
    }
    val controller = AssistantController(
        repository = assistantRepository,
        session = session,
        scope = viewModelScope,
        isPaid = { appPreferences.cachedQuota?.isPremium() == true },
        extrasLocked = { appPreferences.cachedQuota?.extrasLimit() },
        startMode = { RewriteMode.fromStyle(appPreferences.cachedProfile?.preferences?.rewriteStyle) },
        translateTo = { appPreferences.cachedProfile?.preferences?.translateTo },
        voiceSample = { appPreferences.cachedProfile?.preferences?.voiceSample },
        events = Analytics,
        screen = AssistantController.SCREEN_EDITOR,
        feedback = Analytics.feedbackSession(viewModelScope),
        // Feedback on this document names it, so a report can be traced back (a new draft has no id yet).
        document = { _state.value.document.let { d -> DocumentRef(d.id, d.title) } }
    )

    /** Characters the plan sends per request; null = no cap (no counter shown). */
    val maxChars: Int? get() = appPreferences.cachedQuota?.maxChars

    init {
        if (documentId.isNullOrBlank()) {
            openInitialTool()
        } else {
            loadDocument(documentId)
        }
    }

    private fun loadDocument(id: String) {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)
            try {
                val document = documentRepository.getDocument(id)
                if (document != null) {
                    Analytics.track("document_opened")
                    WorkingText.current = document.content
                    _state.value = _state.value.copy(document = document, isLoading = false)
                    session.setText(document.content)
                    openInitialTool()
                } else {
                    _state.value = _state.value.copy(isLoading = false, error = "Document not found")
                }
            } catch (e: Exception) {
                _state.value = _state.value.copy(isLoading = false, error = e.message ?: "Failed to load document")
            }
        }
    }

    private fun openInitialTool() {
        val tab = when (initialTool) {
            "check" -> AssistantTab.REVIEW
            "tone", "rewrite" -> AssistantTab.REWRITE
            "humanize" -> AssistantTab.HUMANIZE
            "translate" -> AssistantTab.TRANSLATE
            else -> return
        }
        // A new draft has no text yet: the sheet would only say "write something first".
        if (_state.value.document.content.isNotBlank()) openSheet(tab)
    }

    fun openSheet(tab: AssistantTab) {
        controller.onSheetOpened(tab)
        if (tab == AssistantTab.REVIEW) session.check()
        _state.value = _state.value.copy(sheetTab = tab)
    }

    fun closeSheet() {
        _state.value = _state.value.copy(sheetTab = null)
    }

    fun updateTitle(title: String) {
        _state.value = _state.value.copy(
            document = _state.value.document.copy(title = title),
            hasUnsavedChanges = true,
            saveSuccess = false
        )
    }

    fun updateContent(content: String) {
        if (content != _state.value.document.content) controller.onTextChanged()
        session.setText(content)
        WorkingText.current = content
        _state.value = _state.value.copy(
            document = _state.value.document.copy(content = content),
            hasUnsavedChanges = true,
            saveSuccess = false
        )
    }

    fun saveDocument(onSaved: () -> Unit = {}) {
        viewModelScope.launch {
            _state.value = _state.value.copy(isSaving = true, error = null)
            try {
                val result = documentRepository.saveDocument(_state.value.document)
                result.fold(
                    onSuccess = { id ->
                        if (_state.value.document.id.isEmpty() && id.isNotEmpty()) Analytics.track("document_created")
                        // A new draft now has an id: the next save updates it instead of creating another.
                        val saved = _state.value.document
                        _state.value = _state.value.copy(
                            document = if (saved.id.isEmpty() && id.isNotEmpty()) saved.copy(id = id) else saved,
                            isSaving = false, saveSuccess = true, hasUnsavedChanges = false
                        )
                        onSaved()
                    },
                    onFailure = { exception ->
                        _state.value = _state.value.copy(isSaving = false, error = exception.message ?: "Failed to save document")
                    }
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(isSaving = false, error = e.message ?: "An error occurred")
            }
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }

    fun clearSaveSuccess() {
        _state.value = _state.value.copy(saveSuccess = false)
    }
}
