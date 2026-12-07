package com.kharagedition.yiglychecker.presentation.screens.profile.aicustom

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.remote.dto.ASSISTANT_ICONS
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferences
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferencesUpdate
import com.kharagedition.yiglychecker.data.remote.dto.AssistPreset
import com.kharagedition.yiglychecker.data.remote.dto.CustomTone
import com.kharagedition.yiglychecker.data.remote.dto.MyAssistant
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Why a tone or assistant could not be saved, before anything is sent. */
enum class AiCustomProblem { NAME_EMPTY, NAME_TOO_LONG, INSTRUCTION_EMPTY, INSTRUCTION_TOO_LONG, NOTES_TOO_LONG, LIST_FULL, BAD_ICON }

data class AiCustomState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val prefs: AiPreferences = AiPreferences().normalized(),
    val presets: List<AssistPreset> = emptyList(),
    /** The server's message after a failed load or save; null when fine. */
    val error: String? = null,
    /** The last change was refused before sending. */
    val problem: AiCustomProblem? = null,
    /** The longest allowed, for a "too long" [problem]. */
    val problemLimit: Int = 0,
    /** The last save went through (the screen says "Saved"). */
    val saved: Boolean = false
) {
    /** Not Premium: everything is read-only except Delete all. */
    val readOnly: Boolean get() = !prefs.premium
}

/**
 * Profile › My tones & assistants (A4, A5): the account's own tones, grammar notes and assistants.
 * Premium edits them (`PUT /v1/user/ai-preferences`, each list replaced whole); anyone can delete
 * everything (`DELETE`), so "Delete them here at any time" stays true after Premium ends.
 */
@HiltViewModel
class AiCustomViewModel @Inject constructor(
    private val repository: AssistantRepository
) : ViewModel() {

    private val _state = MutableStateFlow(AiCustomState())
    val state: StateFlow<AiCustomState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            when (val r = repository.aiPreferences()) {
                is ApiResult.Success -> _state.update { it.copy(loading = false, prefs = r.data.normalized()) }
                is ApiResult.Error -> _state.update { it.copy(loading = false, error = r.message) }
                ApiResult.Loading -> Unit
            }
            // The ready-made assistants (any plan); without them only "Write your own" is offered.
            (repository.assistPresets() as? ApiResult.Success)?.let { p -> _state.update { it.copy(presets = p.data) } }
        }
    }

    /** Adds a tone ([id] null) or changes the tone with [id]. */
    fun saveTone(id: String?, name: String, instruction: String) {
        val s = _state.value
        if (s.readOnly) return
        val limits = s.prefs.limitsOrDefault
        val n = name.trim()
        val i = instruction.trim()
        val problem = when {
            n.isEmpty() -> AiCustomProblem.NAME_EMPTY
            n.length > limits.toneName -> return refuse(AiCustomProblem.NAME_TOO_LONG, limits.toneName)
            i.isEmpty() -> AiCustomProblem.INSTRUCTION_EMPTY
            i.length > limits.instruction -> return refuse(AiCustomProblem.INSTRUCTION_TOO_LONG, limits.instruction)
            id == null && s.prefs.toneList.size >= limits.tones -> AiCustomProblem.LIST_FULL
            else -> null
        }
        if (problem != null) return refuse(problem)
        val tones = if (id == null) s.prefs.toneList + CustomTone(name = n, instruction = i)
        else s.prefs.toneList.map { if (it.id == id) it.copy(name = n, instruction = i) else it }
        save(AiPreferencesUpdate(tones = tones))
    }

    fun deleteTone(id: String) {
        val s = _state.value
        if (s.readOnly) return
        save(AiPreferencesUpdate(tones = s.prefs.toneList.filter { it.id != id }))
    }

    fun saveGrammarNotes(notes: String) {
        val s = _state.value
        if (s.readOnly) return
        val n = notes.trim()
        if (n.length > s.prefs.limitsOrDefault.grammarNotes) return refuse(AiCustomProblem.NOTES_TOO_LONG, s.prefs.limitsOrDefault.grammarNotes)
        save(AiPreferencesUpdate(grammarNotes = n))
    }

    /** Adds a ready-made assistant from the server's list. */
    fun addPreset(preset: AssistPreset) {
        val s = _state.value
        if (s.readOnly) return
        if (s.prefs.assistantList.size >= s.prefs.limitsOrDefault.assistants) return refuse(AiCustomProblem.LIST_FULL)
        val icon = preset.icon.takeIf { it in ASSISTANT_ICONS } ?: "sparkle"
        val name = preset.name.trim().take(s.prefs.limitsOrDefault.assistantName)
        save(AiPreferencesUpdate(assistants = s.prefs.assistantList + MyAssistant(name = name, icon = icon, presetId = preset.id)))
    }

    /** Adds an assistant of the user's own ([id] null) or changes the one with [id]. */
    fun saveAssistant(id: String?, name: String, icon: String, instruction: String) {
        val s = _state.value
        if (s.readOnly) return
        val limits = s.prefs.limitsOrDefault
        val n = name.trim()
        val i = instruction.trim()
        val existing = s.prefs.assistantList.firstOrNull { it.id == id && id != null }
        val preset = existing?.presetId != null
        val problem = when {
            n.isEmpty() -> AiCustomProblem.NAME_EMPTY
            n.length > limits.assistantName -> return refuse(AiCustomProblem.NAME_TOO_LONG, limits.assistantName)
            icon !in ASSISTANT_ICONS -> AiCustomProblem.BAD_ICON
            !preset && i.isEmpty() -> AiCustomProblem.INSTRUCTION_EMPTY
            i.length > limits.assistantInstruction -> return refuse(AiCustomProblem.INSTRUCTION_TOO_LONG, limits.assistantInstruction)
            id == null && s.prefs.assistantList.size >= limits.assistants -> AiCustomProblem.LIST_FULL
            else -> null
        }
        if (problem != null) return refuse(problem)
        val assistants = if (existing == null) s.prefs.assistantList + MyAssistant(name = n, icon = icon, instruction = i)
        // A preset keeps its own instruction (empty here); only its name and icon change.
        else s.prefs.assistantList.map { if (it.id == id) it.copy(name = n, icon = icon, instruction = if (preset) "" else i) else it }
        save(AiPreferencesUpdate(assistants = assistants))
    }

    fun deleteAssistant(id: String) {
        val s = _state.value
        if (s.readOnly) return
        save(AiPreferencesUpdate(assistants = s.prefs.assistantList.filter { it.id != id }))
    }

    /** Deletes every tone, the grammar notes and every assistant. Any plan (after a confirm on screen). */
    fun deleteAll() {
        viewModelScope.launch {
            _state.update { it.copy(saving = true, error = null, problem = null, saved = false) }
            when (val r = repository.deleteAiPreferences()) {
                is ApiResult.Success -> _state.update { it.copy(saving = false, prefs = r.data.normalized(), saved = true) }
                is ApiResult.Error -> _state.update { it.copy(saving = false, error = r.message) }
                ApiResult.Loading -> Unit
            }
        }
    }

    fun clearProblem() = _state.update { it.copy(problem = null, error = null) }

    private fun refuse(problem: AiCustomProblem, limit: Int = 0) = _state.update { it.copy(problem = problem, problemLimit = limit, saved = false) }

    private fun save(update: AiPreferencesUpdate) {
        viewModelScope.launch {
            _state.update { it.copy(saving = true, error = null, problem = null, saved = false) }
            when (val r = repository.saveAiPreferences(update)) {
                is ApiResult.Success -> _state.update { it.copy(saving = false, prefs = r.data.normalized(), saved = true) }
                is ApiResult.Error -> _state.update {
                    // Premium ended meanwhile: show the list read-only, with Upgrade.
                    if (r.errorCode == PREMIUM_REQUIRED) it.copy(saving = false, prefs = it.prefs.copy(premium = false))
                    else it.copy(saving = false, error = r.message)
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    companion object {
        const val PREMIUM_REQUIRED = "PREMIUM_REQUIRED"
    }
}
