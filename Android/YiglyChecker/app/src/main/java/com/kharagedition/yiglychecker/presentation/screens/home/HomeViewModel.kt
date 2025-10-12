package com.kharagedition.yiglychecker.presentation.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.repository.DocumentRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.GrammarRepositoryImpl
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.Suggestion
import com.kharagedition.yiglychecker.domain.repository.DocumentRepository
import com.kharagedition.yiglychecker.domain.repository.GrammarRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject
data class HomeState(
    val documents: List<Document> = emptyList(),
    val suggestions: List<Suggestion> = emptyList(),
    val isLoading: Boolean = false,
    val isAssistiveTouchEnabled: Boolean = false,
    val error: String? = null
)

class HomeViewModel : ViewModel() {
    private val documentRepository = DocumentRepositoryImpl()
    private val grammarRepository = GrammarRepositoryImpl()

    private val _state = MutableStateFlow(HomeState())
    val state: StateFlow<HomeState> = _state

    fun loadDocuments() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)
            try {
                val documents = documentRepository.getDocuments()
                _state.value = _state.value.copy(
                    documents = documents,
                    isLoading = false
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    error = e.message,
                    isLoading = false
                )
            }
        }
    }

    fun checkText(text: String) {
        viewModelScope.launch {
            try {
                val suggestions = grammarRepository.checkGrammar(text)
                _state.value = _state.value.copy(suggestions = suggestions)
            } catch (e: Exception) {
                _state.value = _state.value.copy(error = e.message)
            }
        }
    }

    fun applySuggestion(suggestion: Suggestion) {
        viewModelScope.launch {
            val updatedSuggestions = _state.value.suggestions.filter { it.id != suggestion.id }
            _state.value = _state.value.copy(suggestions = updatedSuggestions)
        }
    }

    fun toggleAssistiveTouch() {
        _state.value = _state.value.copy(
            isAssistiveTouchEnabled = !_state.value.isAssistiveTouchEnabled
        )
    }
}