package com.kharagedition.yiglychecker.presentation.screens.document

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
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
    val hasUnsavedChanges: Boolean = false
)

@HiltViewModel
class DocumentViewModel @Inject constructor(
    private val documentRepository: DocumentRepository,
    savedStateHandle: SavedStateHandle
) : ViewModel() {

    private val documentId: String? = savedStateHandle["documentId"]

    private val _state = MutableStateFlow(DocumentState())
    val state: StateFlow<DocumentState> = _state.asStateFlow()

    init {
        documentId?.let { loadDocument(it) }
    }

    private fun loadDocument(id: String) {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)

            try {
                val document = documentRepository.getDocument(id)
                if (document != null) {
                    _state.value = _state.value.copy(
                        document = document,
                        isLoading = false
                    )
                } else {
                    _state.value = _state.value.copy(
                        isLoading = false,
                        error = "Document not found"
                    )
                }
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    isLoading = false,
                    error = e.message ?: "Failed to load document"
                )
            }
        }
    }

    fun updateTitle(title: String) {
        _state.value = _state.value.copy(
            document = _state.value.document.copy(title = title),
            hasUnsavedChanges = true,
            saveSuccess = false
        )
    }

    fun updateContent(content: String) {
        _state.value = _state.value.copy(
            document = _state.value.document.copy(content = content),
            hasUnsavedChanges = true,
            saveSuccess = false
        )
    }

    fun saveDocument() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isSaving = true, error = null)

            try {
                val result = documentRepository.saveDocument(_state.value.document)

                result.fold(
                    onSuccess = {
                        _state.value = _state.value.copy(
                            isSaving = false,
                            saveSuccess = true,
                            hasUnsavedChanges = false
                        )
                    },
                    onFailure = { exception ->
                        _state.value = _state.value.copy(
                            isSaving = false,
                            error = exception.message ?: "Failed to save document"
                        )
                    }
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    isSaving = false,
                    error = e.message ?: "An error occurred"
                )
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