package com.kharagedition.yiglychecker.presentation.screens.document

import androidx.annotation.StringRes
import androidx.lifecycle.SavedStateHandle
import com.kharagedition.yiglychecker.R
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.RewriteMode
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.assistant.CheckSession
import com.kharagedition.yiglychecker.assistant.dictionary.SessionDictionary
import com.kharagedition.yiglychecker.assistant.RulesUploadSink
import com.kharagedition.yiglychecker.assistant.UploadTrigger
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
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
    /** What went wrong, as a string resource (shown in a dialog). */
    @StringRes val error: Int? = null,
    val saveSuccess: Boolean = false,
    val hasUnsavedChanges: Boolean = false,
    /** The assistant sheet is open on this tab; null when closed. */
    val sheetTab: AssistantTab? = null,
    /**
     * Goes up each time the text is set from outside the editor (document loaded, draft restored,
     * a fix or rewrite written from the sheet), never for typing. The editor copies
     * [Document.content] into its own field only when this changes ([editorFieldAfter]).
     */
    val contentVersion: Int = 0
)

@HiltViewModel
class DocumentViewModel @Inject constructor(
    private val documentRepository: DocumentRepository,
    assistantRepository: AssistantRepository,
    private val appPreferences: AppPreferences,
    private val overlayPreferences: OverlayPreferences,
    private val savedStateHandle: SavedStateHandle,
    instantCheck: InstantCheck,
    dictionary: SessionDictionary,
    rulesUpload: RulesUploadSink = RulesUploadSink.None
) : ViewModel() {

    /** The document's id: from navigation, or the id a new draft got on its first save. */
    private val documentId: String? = savedStateHandle[KEY_SAVED_ID] ?: savedStateHandle["documentId"]

    /** Tool picked on Home ("check", "tone", "translate", "humanize"): opens the sheet once the text is loaded. */
    private val initialTool: String? = savedStateHandle["tool"]

    private val _state = MutableStateFlow(DocumentState())
    val state: StateFlow<DocumentState> = _state.asStateFlow()

    /**
     * The same checker the floating assistant uses, running on this document. While typing (on unless the
     * user turned "Check while I type" off, [OverlayPreferences.editorChecksWhileTyping]): the rules on
     * this device a moment after each change, the AI check after [EDITOR_PAUSE_MILLIS] without typing, as
     * the desktop app and the website do.
     */
    val session = CheckSession(
        assistantRepository, viewModelScope, debounceMillis = EDITOR_PAUSE_MILLIS, events = Analytics, instant = instantCheck,
        dictionary = dictionary,
        // The on-device rules' final reading of the document is uploaded when signed in and online.
        rulesUpload = rulesUpload
    ).also { applyCheckWhileTyping(it) }

    /**
     * Root cause of "Android does not check while I type" (2026-12-09): the editor read the floating
     * assistant's setting, off by default, once when the screen opened. Now it is on unless the user chose
     * off, and read again on every edit, so a change in Settings or from the account applies at once.
     */
    private fun applyCheckWhileTyping(s: CheckSession) {
        val on = overlayPreferences.editorChecksWhileTyping()
        s.autoCheck = on
        // English and Tibetan rules on this device show fixes until the AI check answers.
        s.instantRules = on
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
            // A new draft the system closed the app on comes back as it was.
            restoreDraft(Document())?.let { draft ->
                _state.value = _state.value.copy(
                    document = draft,
                    hasUnsavedChanges = true,
                    contentVersion = _state.value.contentVersion + 1
                )
                WorkingText.current = draft.content
                session.setText(draft.content)
            }
            openInitialTool()
        } else {
            loadDocument(documentId)
        }
    }

    /** [base] with the unsaved title and text kept in the saved state, or null when there are none. */
    private fun restoreDraft(base: Document): Document? {
        val title: String? = savedStateHandle[KEY_DRAFT_TITLE]
        val content: String? = savedStateHandle[KEY_DRAFT_CONTENT]
        if (title == null && content == null) return null
        return base.copy(title = title ?: base.title, content = content ?: base.content)
    }

    /** Unsaved edits survive the app being closed by the system (SavedStateHandle, this device only). */
    private fun keepDraft(document: Document) {
        savedStateHandle[KEY_DRAFT_TITLE] = document.title
        savedStateHandle[KEY_DRAFT_CONTENT] = document.content
    }

    private fun forgetDraft() {
        savedStateHandle.remove<String>(KEY_DRAFT_TITLE)
        savedStateHandle.remove<String>(KEY_DRAFT_CONTENT)
    }

    private fun loadDocument(id: String) {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)
            try {
                val document = documentRepository.getDocument(id)
                if (document != null) {
                    Analytics.track("document_opened")
                    val draft = restoreDraft(document)
                    val shown = draft ?: document
                    WorkingText.current = shown.content
                    _state.value = _state.value.copy(
                        document = shown,
                        isLoading = false,
                        hasUnsavedChanges = draft != null,
                        contentVersion = _state.value.contentVersion + 1
                    )
                    session.setText(shown.content)
                    openInitialTool()
                } else {
                    _state.value = _state.value.copy(isLoading = false, error = R.string.d_err_not_found)
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.value = _state.value.copy(isLoading = false, error = R.string.d_err_load)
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
        keepDraft(_state.value.document)
    }

    /**
     * The text changed in the editor (typing, the keyboard, paste). The editor already shows it, so
     * [DocumentState.contentVersion] stays: bumping it would make the editor reset its own field and
     * drop the keyboard's composing text.
     *
     * The editor calls this for every TextFieldValue change, and a tap, a selection or the
     * keyboard's composing region changes only the cursor: the same text again is not an edit, so
     * it must not mark the document unsaved or keep a draft.
     */
    fun updateContent(content: String) {
        if (content == _state.value.document.content) return
        controller.onTextChanged()
        applyCheckWhileTyping(session)
        session.setText(content)
        WorkingText.current = content
        _state.value = _state.value.copy(
            document = _state.value.document.copy(content = content),
            hasUnsavedChanges = true,
            saveSuccess = false
        )
        keepDraft(_state.value.document)
    }

    /** The text was replaced from outside the editor (a fix, rewrite or translation from the sheet). */
    fun replaceContent(content: String) {
        updateContent(content)
        _state.value = _state.value.copy(contentVersion = _state.value.contentVersion + 1)
    }

    /**
     * Saves the document as it is now. Edits typed while the save is on its way are not part of it:
     * they stay marked unsaved (and kept as a draft) instead of being reported as saved.
     */
    fun saveDocument(onSaved: () -> Unit = {}) {
        if (_state.value.isSaving) return
        val sent = _state.value.document
        viewModelScope.launch {
            _state.value = _state.value.copy(isSaving = true, error = null)
            val result = try {
                documentRepository.saveDocument(sent)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                Result.failure(e)
            }
            result.fold(
                onSuccess = { id ->
                    val newId = if (sent.id.isEmpty() && id.isNotEmpty()) id else null
                    if (newId != null) {
                        Analytics.track("document_created")
                        // Recreated after process death: open this document, not a second new draft.
                        savedStateHandle[KEY_SAVED_ID] = newId
                    }
                    val now = _state.value.document.let { d -> if (newId != null) d.copy(id = newId) else d }
                    val unchanged = now.title == sent.title && now.content == sent.content
                    if (unchanged) forgetDraft()
                    _state.value = _state.value.copy(
                        document = now,
                        isSaving = false,
                        saveSuccess = unchanged,
                        hasUnsavedChanges = !unchanged
                    )
                    onSaved()
                },
                onFailure = {
                    _state.value = _state.value.copy(isSaving = false, error = R.string.d_err_save)
                }
            )
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }

    fun clearSaveSuccess() {
        _state.value = _state.value.copy(saveSuccess = false)
    }

    /** The editor closed: the rules' last reading of the document is final (uploaded if signed in and online). */
    override fun onCleared() {
        session.settleRulesUpload(UploadTrigger.CLOSE)
        super.onCleared()
    }

    companion object {
        /** The AI check waits this long after typing stops (desktop session.rs DEBOUNCE, web PAUSE_MS). */
        const val EDITOR_PAUSE_MILLIS = 5_000L
        private const val KEY_DRAFT_TITLE = "draftTitle"
        private const val KEY_DRAFT_CONTENT = "draftContent"
        private const val KEY_SAVED_ID = "savedDocumentId"
    }
}
