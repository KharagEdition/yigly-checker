package com.kharagedition.yiglychecker.presentation.assistant

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.data.repository.Language
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.GrammarIssue
import com.kharagedition.yiglychecker.domain.model.IssueType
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
    val showToneOptions: Boolean = false,
    // Grammar specific
    val grammarResponse: GrammarCheckResponse? = null,
    val grammarIssues: List<GrammarIssue> = emptyList(),
    val correctedText: String? = null,
    val selectedIssueIndex: Int? = null,
    // Translation specific
    val translateResponse: TranslateResponse? = null,
    val translatedText: String? = null,
    val sourceLanguage: Language? = null,
    val targetLanguage: Language? = null,
    val showLanguageSelector: Boolean = false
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
            titleRes = R.string.tone_formal,
            descriptionRes = R.string.tone_formal_desc,
            icon = "business"
        ),
        ToneOption(
            id = "simple",
            titleRes = R.string.tone_simple,
            descriptionRes = R.string.tone_simple_desc,
            icon = "lightbulb"
        ),
        ToneOption(
            id = "standard",
            titleRes = R.string.tone_standard,
            descriptionRes = R.string.tone_standard_desc,
            icon = "check_circle"
        ),
        ToneOption(
            id = "longer",
            titleRes = R.string.tone_longer,
            descriptionRes = R.string.tone_longer_desc,
            icon = "add"
        ),
        ToneOption(
            id = "shorter",
            titleRes = R.string.tone_shorter,
            descriptionRes = R.string.tone_shorter_desc,
            icon = "remove"
        ),
        ToneOption(
            id = "academic",
            titleRes = R.string.tone_academic,
            descriptionRes = R.string.tone_academic_desc,
            icon = "school"
        ),
        ToneOption(
            id = "funny",
            titleRes = R.string.tone_funny,
            descriptionRes = R.string.tone_funny_desc,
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
                showLanguageSelector = option == AssistantOption.TRANSLATE,
                suggestions = emptyList(),
                grammarIssues = emptyList(),
                grammarResponse = null,
                correctedText = null,
                translatedText = null,
                translateResponse = null,
                error = null
            )
        }

        // Automatically start grammar check when option is selected
        if (option == AssistantOption.GRAMMAR) {
            checkGrammar()
        }
    }

    fun selectLanguages(source: Language, target: Language) {
        _uiState.update {
            it.copy(
                sourceLanguage = source,
                targetLanguage = target
            )
        }
        translateText(source.code, target.code)
    }

    fun swapLanguages() {
        val currentState = _uiState.value
        val source = currentState.sourceLanguage
        val target = currentState.targetLanguage

        if (source != null && target != null) {
            _uiState.update {
                it.copy(
                    sourceLanguage = target,
                    targetLanguage = source,
                    inputText = currentState.translatedText ?: currentState.inputText,
                    translatedText = null
                )
            }
            translateText(target.code, source.code)
        }
    }

    fun selectToneOption(tone: ToneOption) {
        _uiState.update { it.copy(selectedTone = tone) }
        applyTone(tone.id)
    }

    fun selectIssue(index: Int) {
        _uiState.update { it.copy(selectedIssueIndex = index) }
    }

    fun applyCorrection(issueIndex: Int, suggestionIndex: Int) {
        val state = _uiState.value
        val issue = state.grammarIssues.getOrNull(issueIndex) ?: return
        val suggestion = issue.suggestions.getOrNull(suggestionIndex) ?: return

        // Apply the correction to the corrected text
        val words = state.correctedText?.split(" ")?.toMutableList()
            ?: state.inputText.split(" ").toMutableList()

        if (issue.position in words.indices) {
            words[issue.position] = suggestion
            val newCorrectedText = words.joinToString(" ")
            _uiState.update { it.copy(correctedText = newCorrectedText) }
        }
    }

    private fun checkGrammar() {
        val text = _uiState.value.inputText
        if (text.isBlank()) {
            _uiState.update { it.copy(error = "Please enter some text") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            when (val result = repository.checkGrammar(text)) {
                is ApiResult.Success -> {
                    val response = result.data
                    val issues = response.correctedText.corrections.map { correction ->
                        GrammarIssue(
                            position = correction.wordIndex - 1, // Convert to 0-based index
                            incorrectWord = correction.incorrectWord,
                            suggestions = correction.suggestion,
                            reason = correction.reason,
                            issueType = IssueType.fromReason(correction.reason)
                        )
                    }

                    _uiState.update {
                        it.copy(
                            grammarResponse = response,
                            grammarIssues = issues,
                            correctedText = response.correctedText.correctedStatement,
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
                            grammarIssues = emptyList()
                        )
                    }
                }

                is ApiResult.Loading -> {
                    _uiState.update { it.copy(isLoading = true) }
                }
            }
        }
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
                            suggestions = result.data.samples,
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

    private fun translateText(sourceLanguage: String, targetLanguage: String) {
        val text = _uiState.value.inputText
        if (text.isBlank()) {
            _uiState.update { it.copy(error = "Please enter some text") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            when (val result = repository.translate(text, targetLanguage, sourceLanguage)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            translateResponse = result.data,
                            translatedText = result.data.translatedText,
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
                            translatedText = null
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
                grammarIssues = emptyList(),
                grammarResponse = null,
                correctedText = null,
                translatedText = null,
                translateResponse = null,
                sourceLanguage = null,
                targetLanguage = null,
                showLanguageSelector = false,
                error = null,
                selectedIssueIndex = null
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(error = null) }
    }

    fun retryGrammarCheck() {
        if (_uiState.value.selectedOption == AssistantOption.GRAMMAR) {
            checkGrammar()
        }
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