package com.kharagedition.yiglychecker.presentation.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.UserStats
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeState(
    val documents: List<Document> = emptyList(),
    val isLoading: Boolean = false,
    val error: String? = null,
    val deleteSuccess: Boolean = false,
    val userStats: UserStats? = null,
    val isLoadingStats: Boolean = false
)

@HiltViewModel
class HomeViewModel @Inject constructor(
    private val documentRepository: DocumentRepository
) : ViewModel() {

    private val _state = MutableStateFlow(HomeState())
    val state: StateFlow<HomeState> = _state.asStateFlow()

    init {
        observeDocuments()
    }

    /**
     * Computes stats from the local document list using the same logic as the backend
     * /user/stats endpoint — always in sync, no extra API call needed.
     */
    private fun computeStats(documents: List<Document>): UserStats {
        return UserStats(
            documentCount = documents.size,
            totalWords = documents.sumOf { doc ->
                if (doc.content.trim().isEmpty()) 0
                else doc.content.trim().split("\\s+".toRegex()).size
            },
            totalCorrections = documents.sumOf { it.corrections }
        )
    }

    private fun observeDocuments() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoadingStats = true)
            documentRepository.getDocumentsFlow().collect { documents ->
                _state.value = _state.value.copy(
                    documents = documents,
                    isLoading = false,
                    userStats = computeStats(documents),
                    isLoadingStats = false
                )
            }
        }
    }

    fun loadDocuments() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)
            try {
                val documents = documentRepository.getDocuments()
                _state.value = _state.value.copy(
                    documents = documents,
                    isLoading = false,
                    userStats = computeStats(documents)
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    isLoading = false,
                    error = e.message ?: "Failed to load documents"
                )
            }
        }
    }

    fun deleteDocument(documentId: String) {
        viewModelScope.launch {
            try {
                val result = documentRepository.deleteDocument(documentId)
                result.fold(
                    onSuccess = {
                        val updatedDocs = _state.value.documents.filter { it.id != documentId }
                        _state.value = _state.value.copy(
                            deleteSuccess = true,
                            documents = updatedDocs,
                            userStats = computeStats(updatedDocs)
                        )
                    },
                    onFailure = { exception ->
                        _state.value = _state.value.copy(
                            error = exception.message ?: "Failed to delete document"
                        )
                    }
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    error = e.message ?: "An error occurred"
                )
            }
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }

    fun clearDeleteSuccess() {
        _state.value = _state.value.copy(deleteSuccess = false)
    }
}