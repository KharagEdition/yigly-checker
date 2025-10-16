package com.kharagedition.yiglychecker.presentation.assistant

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.ToneOption
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AssistantUiState(
    val inputText: String = "",
    val selectedOption: AssistantOption? = null,
    val selectedTone: ToneOption? = null,
    val suggestions: List<String> = emptyList(),
    val isLoading: Boolean = false,
    val error: String? = null,
    val showToneOptions: Boolean = false
)

enum class AssistantOption {
    GRAMMAR,
    TONE,
    TRANSLATE
}

class AssistantViewModel(
    private val repository: AssistantRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(AssistantUiState())
    val uiState: StateFlow<AssistantUiState> = _uiState.asStateFlow()

    private val toneOptions = listOf(
        ToneOption(
            id = "formal",
            title = "Formal",
            description = "Professional language, avoid contractions",
            icon = "business"
        ),
        ToneOption(
            id = "simple",
            title = "Simple",
            description = "Grade 6 / Plain English",
            icon = "lightbulb"
        ),
        ToneOption(
            id = "standard",
            title = "Standard",
            description = "Neutral, balanced tone",
            icon = "check_circle"
        ),
        ToneOption(
            id = "longer",
            title = "Expand",
            description = "Add 30% more details",
            icon = "add"
        ),
        ToneOption(
            id = "shorter",
            title = "Condense",
            description = "Make 30% more concise",
            icon = "remove"
        ),
        ToneOption(
            id = "academic",
            title = "Academic",
            description = "Scholarly, precise terminology",
            icon = "school"
        ),
        ToneOption(
            id = "funny",
            title = "Funny",
            description = "Add light humor",
            icon = "sentiment_satisfied"
        )
    )

    fun getToneOptions(): List<ToneOption> = toneOptions

    fun setInputText(text: String) {
        _uiState.update { it.copy(inputText = text) }
    }

    fun selectMainOption(option: AssistantOption) {
        _uiState.update {
            it.copy(
                selectedOption = option,
                showToneOptions = option == AssistantOption.TONE,
                suggestions = emptyList(),
                error = null
            )
        }
    }

    fun selectToneOption(tone: ToneOption) {
        _uiState.update { it.copy(selectedTone = tone) }
        applyTone(tone.id)
    }

    private fun applyTone(toneType: String) {
        val text = _uiState.value.inputText
        if (text.isBlank()) {
            _uiState.update { it.copy(error = "Please enter some text") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            when (val result = repository.adjustTone(text, toneType)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            suggestions = result.data.adjustedText,
                            isLoading = false,
                            error = null
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            error = result.message,
                            suggestions = emptyList()
                        )
                    }
                }
                is ApiResult.Loading -> {
                    _uiState.update { it.copy(isLoading = true) }
                }
            }
        }
    }

    fun clearSuggestions() {
        _uiState.update {
            it.copy(
                suggestions = emptyList(),
                selectedOption = null,
                selectedTone = null,
                showToneOptions = false,
                error = null
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(error = null) }
    }
}

// ViewModel Factory
class AssistantViewModelFactory(
    private val repository: AssistantRepository
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(AssistantViewModel::class.java)) {
            return AssistantViewModel(repository) as T
        }
        throw IllegalArgumentException("Unknown ViewModel class")
    }
}