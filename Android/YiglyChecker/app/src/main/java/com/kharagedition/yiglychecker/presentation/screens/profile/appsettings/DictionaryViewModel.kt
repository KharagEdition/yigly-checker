package com.kharagedition.yiglychecker.presentation.screens.profile.appsettings

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.dictionary.AddResult
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.data.local.TokenManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * A line under the "Add a word" box: what happened to the last word typed there. [limit]: the
 * account's limit, for the "full" message (its format argument).
 */
data class DictionaryNote(@StringRes val text: Int, val word: String? = null, val isError: Boolean = false, val limit: Int? = null)

data class DictionaryUiState(
    val query: String = "",
    val input: String = "",
    val note: DictionaryNote? = null,
    val signedIn: Boolean = true
)

/** "Your dictionary" in App settings: search, add by typing, remove, `n / limit` (the account's plan's). */
@HiltViewModel
class DictionaryViewModel @Inject constructor(
    private val dictionary: PersonalDictionary,
    private val tokenManager: TokenManager
) : ViewModel() {

    /** Every word, in the order added. */
    val words: StateFlow<List<String>> = dictionary.list

    /** The account's limit as the server last said (Free's before that, and signed out). */
    val limit: StateFlow<Int> = dictionary.limit

    private val _state = MutableStateFlow(DictionaryUiState(signedIn = tokenManager.hasValidToken()))
    val state: StateFlow<DictionaryUiState> = _state.asStateFlow()

    init {
        // Opening the list reads the account's latest copy (another app may have changed it).
        dictionary.syncInBackground()
    }

    fun onQuery(query: String) = _state.update { it.copy(query = query) }

    fun onInput(input: String) = _state.update { it.copy(input = input, note = null) }

    fun add() {
        val raw = _state.value.input
        viewModelScope.launch {
            val note = when (val result = dictionary.addWord(raw)) {
                is AddResult.Added -> DictionaryNote(R.string.dict_added_settings, result.word)
                is AddResult.AlreadyThere -> DictionaryNote(R.string.dict_already, result.word)
                is AddResult.Rejected -> DictionaryNote(
                    problemText(result.problem),
                    isError = true,
                    limit = if (result.problem == "list_full") dictionary.limit.value else null
                )
                AddResult.Unavailable -> DictionaryNote(R.string.dict_problem_unavailable, isError = true)
            }
            _state.update { it.copy(input = if (note.isError) it.input else "", note = note, signedIn = tokenManager.hasValidToken()) }
        }
    }

    fun remove(word: String) {
        viewModelScope.launch { dictionary.remove(word) }
    }

    companion object {
        /** The words matching [query] (any case), in list order. */
        fun filtered(words: List<String>, query: String): List<String> {
            val q = query.trim()
            return if (q.isEmpty()) words else words.filter { it.contains(q, ignoreCase = true) }
        }

        /** The text for a core-module `WordProblem` or `list_full`. */
        @StringRes
        fun problemText(problem: String): Int = when (problem) {
            "empty" -> R.string.dict_problem_empty
            "too_long" -> R.string.dict_problem_too_long
            "has_space" -> R.string.dict_problem_has_space
            "mixed_script" -> R.string.dict_problem_mixed_script
            "no_letter" -> R.string.dict_problem_no_letter
            "too_many_syllables" -> R.string.dict_problem_too_many_syllables
            "list_full" -> R.string.dict_problem_list_full
            else -> R.string.dict_problem_unsupported_character
        }
    }
}
