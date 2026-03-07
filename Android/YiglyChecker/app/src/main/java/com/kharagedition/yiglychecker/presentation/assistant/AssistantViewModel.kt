package com.kharagedition.yiglychecker.presentation.assistant

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.data.repository.Language
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.ContentGenerationState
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
    val grammarResponse: GrammarCheckResponse? = null,
    val grammarIssues: List<GrammarIssue> = emptyList(),
    val correctedText: String? = null,
    val selectedIssueIndex: Int? = null,
    val groupedCorrections: Map<String, List<GrammarIssue>> = emptyMap(),
    val selectedGroupId: String? = null,
    val showReplaceAllOption: Boolean = false,
    val translateResponse: TranslateResponse? = null,
    val translatedText: String? = null,
    val sourceLanguage: Language? = null,
    val targetLanguage: Language? = null,
    val showLanguageSelector: Boolean = false,
    val hasGrammarError: Boolean = false,
    val contentGenerationState: ContentGenerationState = ContentGenerationState()
)

enum class AssistantOption { GRAMMAR, TONE, TRANSLATE, GENERATE }

class AssistantViewModel(
    private val repository: AssistantRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(AssistantUiState())
    val uiState: StateFlow<AssistantUiState> = _uiState.asStateFlow()

    // Track the last text we ran grammar check on
    private var lastCheckedText: String? = null

    private val toneOptions = listOf(
        ToneOption("formal", R.string.tone_formal, R.string.tone_formal_desc, "business"),
        ToneOption("simple", R.string.tone_simple, R.string.tone_simple_desc, "lightbulb"),
        ToneOption("standard", R.string.tone_standard, R.string.tone_standard_desc, "check_circle"),
        ToneOption("longer", R.string.tone_longer, R.string.tone_longer_desc, "add"),
        ToneOption("shorter", R.string.tone_shorter, R.string.tone_shorter_desc, "remove"),
        ToneOption("academic", R.string.tone_academic, R.string.tone_academic_desc, "school"),
        ToneOption("funny", R.string.tone_funny, R.string.tone_funny_desc, "sentiment_satisfied")
    )

    fun getToneOptions(): List<ToneOption> = toneOptions

    fun setInputText(text: String) {
        val currentState = _uiState.value

        // Only clear state if text has actually changed
        // This preserves grammar state when bottom sheet closes and reopens with same text
        if (text != currentState.inputText) {
            lastCheckedText = null  // Clear the cache when text changes
            _uiState.update {
                it.copy(
                    inputText = text,
                    selectedOption = null,
                    selectedTone = null,
                    suggestions = emptyList(),
                    grammarIssues = emptyList(),
                    groupedCorrections = emptyMap(),
                    grammarResponse = null,
                    correctedText = null,
                    translatedText = null,
                    translateResponse = null,
                    error = null,
                    selectedGroupId = null,
                    showReplaceAllOption = false,
                    contentGenerationState = com.kharagedition.yiglychecker.domain.model.ContentGenerationState()
                )
            }
        }
        // If text hasn't changed, preserve all state (for sheet reopen)
    }

    fun selectMainOption(option: AssistantOption) {
        _uiState.update {
            it.copy(
                selectedOption = option,
                showToneOptions = option == AssistantOption.TONE,
                showLanguageSelector = option == AssistantOption.TRANSLATE,
                suggestions = emptyList(),
                translatedText = null,
                translateResponse = null,
                error = null,
                selectedGroupId = null,
                showReplaceAllOption = false,
                hasGrammarError = false
            )
        }

        if (option == AssistantOption.GENERATE) {
            // Pre-fill context only if there's actual meaningful input text
            // Check for non-empty, non-whitespace text (NodeTextHandler already filters placeholders)
            val inputText = _uiState.value.inputText
            if (inputText.isNotEmpty() && inputText.isNotBlank()) {
                _uiState.update {
                    it.copy(contentGenerationState = it.contentGenerationState.copy(
                        contextText = inputText
                    ))
                }
            } else {
                // Clear any previous context if no input exists
                _uiState.update {
                    it.copy(contentGenerationState = it.contentGenerationState.copy(
                        contextText = ""
                    ))
                }
            }
        }

        if (option == AssistantOption.GRAMMAR) {
            val text = _uiState.value.inputText
            // Only call API if we haven't checked this text yet
            if (text != lastCheckedText || _uiState.value.grammarIssues.isEmpty()) {
                checkGrammar()
            }
            // else: reuse existing grammar state
        }
    }

    fun selectLanguages(source: Language, target: Language) {
        _uiState.update {
            it.copy(sourceLanguage = source, targetLanguage = target)
        }
        translateText(source.code, target.code)
    }

    fun swapLanguages() {
        val state = _uiState.value
        val source = state.sourceLanguage
        val target = state.targetLanguage

        if (source != null && target != null) {
            _uiState.update {
                it.copy(
                    sourceLanguage = target,
                    targetLanguage = source,
                    inputText = state.translatedText ?: state.inputText,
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
        _uiState.update {
            val issue = it.grammarIssues.getOrNull(index)
            it.copy(
                selectedIssueIndex = index,
                selectedGroupId = issue?.groupId,
                showReplaceAllOption = issue?.groupId != null &&
                    ((it.groupedCorrections[issue.groupId]?.size ?: 0) > 1)
            )
        }
    }

    fun dismissIssueCard() {
        _uiState.update {
            it.copy(
                selectedIssueIndex = null,
                selectedGroupId = null,
                showReplaceAllOption = false
            )
        }
    }

    fun expandGroup(groupId: String) {
        _uiState.update {
            it.copy(
                selectedGroupId = groupId,
                showReplaceAllOption = (it.groupedCorrections[groupId]?.size ?: 0) > 1
            )
        }
    }

    fun applyCorrection(issueIndex: Int, suggestion: String) {
        val state = _uiState.value
        val issue = state.grammarIssues.getOrNull(issueIndex) ?: return

        val baseText = state.correctedText ?: state.inputText
        val newText = if (issue.startIndex >= 0 && issue.endIndex <= baseText.length) {
            baseText.substring(0, issue.startIndex) + suggestion + baseText.substring(issue.endIndex)
        } else {
            baseText
        }

        _uiState.update { it.copy(correctedText = newText) }
    }

    fun replaceAllInGroup(groupId: String, suggestion: String) {
        val state = _uiState.value
        val issuesInGroup = state.groupedCorrections[groupId] ?: return

        val sortedIssues = issuesInGroup.sortedByDescending { it.startIndex }
        var baseText = state.correctedText ?: state.inputText

        for (issue in sortedIssues) {
            if (issue.startIndex >= 0 && issue.endIndex <= baseText.length) {
                baseText = baseText.substring(0, issue.startIndex) + suggestion + baseText.substring(issue.endIndex)
            }
        }

        val remainingIssues = state.grammarIssues.filterNot { it.groupId == groupId }
        val remainingGroups = state.groupedCorrections - groupId

        _uiState.update {
            it.copy(
                correctedText = baseText,
                grammarIssues = remainingIssues,
                groupedCorrections = remainingGroups,
                selectedGroupId = null,
                showReplaceAllOption = false,
                selectedIssueIndex = null
            )
        }
    }

    fun acceptAllCorrections() {
        val state = _uiState.value
        _uiState.update {
            it.copy(
                correctedText = state.grammarResponse?.corrected ?: state.inputText,
                grammarIssues = emptyList(),
                groupedCorrections = emptyMap(),
                selectedGroupId = null,
                showReplaceAllOption = false,
                selectedIssueIndex = null
            )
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
                    val issues = response.corrections.mapIndexed { _, correction ->
                        GrammarIssue(
                            startIndex = correction.startIndex,
                            endIndex = correction.endIndex,
                            incorrectWord = correction.original,
                            suggestions = listOf(correction.replacement),
                            reason = correction.explanation,
                            issueType = IssueType.fromErrorType(correction.errorType),
                            confidence = correction.confidence,
                            groupId = correction.groupId
                        )
                    }

                    val groupedCorrections = issues
                        .filter { it.groupId != null }
                        .groupBy { it.groupId!! }

                    _uiState.update {
                        it.copy(
                            grammarResponse = response,
                            grammarIssues = issues,
                            groupedCorrections = groupedCorrections,
                            correctedText = response.corrected,
                            isLoading = false
                        )
                    }

                    // Mark this text as checked
                    lastCheckedText = text
                }

                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            error = result.message,
                            grammarIssues = emptyList(),
                            groupedCorrections = emptyMap(),
                            hasGrammarError = true
                        )
                    }
                    // Don't mark as checked on error - allow retry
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
                            suggestions = result.data.variations,
                            isLoading = false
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
                            translatedText = result.data.translated,
                            isLoading = false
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
                groupedCorrections = emptyMap(),
                grammarResponse = null,
                correctedText = null,
                translatedText = null,
                translateResponse = null,
                sourceLanguage = null,
                targetLanguage = null,
                showLanguageSelector = false,
                error = null,
                selectedIssueIndex = null,
                selectedGroupId = null,
                showReplaceAllOption = false,
                hasGrammarError = false,
                contentGenerationState = ContentGenerationState()
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(error = null) }
    }

    fun retryGrammarCheck() {
        // Clear cache and error state, then re-check
        lastCheckedText = null
        _uiState.update { it.copy(hasGrammarError = false) }
        if (_uiState.value.selectedOption == AssistantOption.GRAMMAR) {
            checkGrammar()
        }
    }

    // Content Generation Methods

    fun selectContentGeneration() {
        _uiState.update {
            it.copy(selectedOption = AssistantOption.GENERATE)
        }
        // Pre-fill context if input exists
        if (_uiState.value.inputText.isNotBlank()) {
            _uiState.update {
                it.copy(contentGenerationState = it.contentGenerationState.copy(
                    contextText = it.inputText
                ))
            }
        }
    }

    fun updateContextText(text: String) {
        _uiState.update {
            it.copy(contentGenerationState = it.contentGenerationState.copy(contextText = text))
        }
    }

    fun updateInstruction(text: String) {
        _uiState.update {
            it.copy(contentGenerationState = it.contentGenerationState.copy(instruction = text))
        }
    }

    fun startGeneration() {
        val state = _uiState.value.contentGenerationState
        if (state.instruction.isBlank()) {
            _uiState.update {
                it.copy(contentGenerationState = state.copy(error = "Please describe what you want to create"))
            }
            return
        }

        viewModelScope.launch {
            try {
                _uiState.update {
                    it.copy(contentGenerationState = state.copy(
                        isGenerating = true,
                        generatedText = "",
                        error = null
                    ))
                }

                repository.generateContent(
                    prompt = state.instruction,
                    context = state.contextText.takeIf { it.isNotBlank() },
                    maxLength = 800
                ).collect { event ->
                    when (event) {
                        is SseEvent.Chunk -> {
                            _uiState.update {
                                it.copy(contentGenerationState = it.contentGenerationState.copy(
                                    generatedText = it.contentGenerationState.generatedText + event.text
                                ))
                            }
                        }
                        is SseEvent.Done -> {
                            _uiState.update {
                                it.copy(contentGenerationState = it.contentGenerationState.copy(
                                    isGenerating = false
                                ))
                            }
                        }
                        is SseEvent.Error -> {
                            _uiState.update {
                                it.copy(contentGenerationState = it.contentGenerationState.copy(
                                    isGenerating = false,
                                    error = event.message
                                ))
                            }
                        }
                        else -> {}
                    }
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(contentGenerationState = it.contentGenerationState.copy(
                        isGenerating = false,
                        error = e.localizedMessage ?: "An error occurred"
                    ))
                }
            }
        }
    }

    fun regenerateContent() {
        startGeneration()
    }

    fun getGeneratedText(): String? {
        return _uiState.value.contentGenerationState.generatedText.takeIf { it.isNotBlank() }
    }

    fun resetContentGeneration() {
        _uiState.update {
            it.copy(
                selectedOption = null,
                contentGenerationState = ContentGenerationState()
            )
        }
    }

    fun clearContentGenerationError() {
        _uiState.update {
            it.copy(contentGenerationState = it.contentGenerationState.copy(error = null))
        }
    }
}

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
