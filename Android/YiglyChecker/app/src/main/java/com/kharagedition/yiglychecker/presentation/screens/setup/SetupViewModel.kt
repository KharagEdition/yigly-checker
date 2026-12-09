package com.kharagedition.yiglychecker.presentation.screens.setup

import android.content.Context
import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.domain.model.ProfileChange
import com.kharagedition.yiglychecker.domain.model.ProfileOptions
import com.kharagedition.yiglychecker.keyboard.core.HelpFocus
import com.kharagedition.yiglychecker.keyboard.core.KeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardEngines
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The settings setup changes, as they are saved now: what the ready card lists. */
data class SetupSettings(
    val script: TypingEngine.Script,
    val wylie: Boolean,
    val help: HelpFocus?,
    val rewriteStyle: String,
)

data class SetupUiState(
    val flow: SetupFlowState = SetupFlowState(),
    val settings: SetupSettings,
    /** The Rewrite style could not be saved to the account (it still holds on this phone). */
    val styleSaveFailed: Boolean = false,
)

/**
 * First-run setup questions (docs/design/KEYBOARD-FEATURE-PLAN.md, H1). Each answer changes a real
 * setting at once:
 * - what you write → the script the keyboard opens in (`script`); English only skips the layout question
 * - Tibetan layout → `wylie`
 * - what help matters most → [HelpFocus.KEY] (`aiHelpFocus`), read by the keyboard's AI buttons
 * - Rewrite style → the account's `preferences.rewriteStyle`, the same setting as Settings › Writing
 *   preferences (already saved to the account there; nothing new leaves the phone)
 * The first three live in the keyboard's settings on this phone only.
 */
@HiltViewModel
class SetupViewModel internal constructor(
    private val store: KeyValueStore,
    private val profileRepository: ProfileRepository,
) : ViewModel() {

    @Inject constructor(
        @ApplicationContext context: Context,
        profileRepository: ProfileRepository,
    ) : this(KeyboardEngines.store(context), profileRepository)

    private val keyboard = KeyboardSettings(store)

    private val _state = MutableStateFlow(SetupUiState(settings = readSettings()))
    val state: StateFlow<SetupUiState> = _state.asStateFlow()

    private fun readSettings() = SetupSettings(
        script = keyboard.script,
        wylie = keyboard.wylie,
        help = HelpFocus.read(store),
        rewriteStyle = profileRepository.cachedProfile()?.preferences?.rewriteStyle ?: ProfileOptions.DEFAULT_REWRITE_STYLE,
    )

    fun chooseLanguages(value: WritingLanguages) {
        // Both: the keyboard opens in Tibetan; the language key switches, and it remembers the last one.
        keyboard.script = if (value == WritingLanguages.ENGLISH) TypingEngine.Script.ENGLISH else TypingEngine.Script.TIBETAN
        _state.update { it.copy(flow = it.flow.copy(languages = value), settings = readSettings()) }
    }

    fun chooseWylie(value: Boolean) {
        keyboard.wylie = value
        _state.update { it.copy(flow = it.flow.copy(wylie = value), settings = readSettings()) }
    }

    fun chooseHelp(value: HelpFocus) {
        HelpFocus.write(store, value)
        _state.update { it.copy(flow = it.flow.copy(help = value), settings = readSettings()) }
    }

    fun chooseRewriteStyle(value: String) {
        if (value !in ProfileOptions.REWRITE_STYLES) return
        _state.update {
            it.copy(
                flow = it.flow.copy(rewriteStyle = value),
                settings = it.settings.copy(rewriteStyle = value),
                styleSaveFailed = false,
            )
        }
        viewModelScope.launch {
            val ok = profileRepository.save(ProfileChange.RewriteStyle(value)).isSuccess
            if (!ok) _state.update { s -> if (s.settings.rewriteStyle == value) s.copy(styleSaveFailed = true) else s }
        }
    }

    /** Next and Skip both move on; Skip just leaves the setting as it is. */
    fun next() = _state.update { it.copy(flow = SetupFlow.next(it.flow)) }

    /** False on the first step: the screen leaves setup. */
    fun back(): Boolean {
        val prev = SetupFlow.back(_state.value.flow) ?: return false
        _state.update { it.copy(flow = prev) }
        return true
    }

    fun change(step: SetupStep) = _state.update { it.copy(flow = SetupFlow.change(it.flow, step)) }

    companion object {
        /** The label of a Rewrite style, as in Settings › Writing preferences. */
        @StringRes
        fun rewriteStyleLabel(style: String): Int = when (style) {
            "formal" -> R.string.a_mode_formal
            "friendly" -> R.string.a_mode_friendly
            "standard" -> R.string.p_style_standard
            "shorter" -> R.string.a_mode_shorter
            "longer" -> R.string.a_mode_longer
            "academic" -> R.string.a_mode_academic
            "funny" -> R.string.a_mode_funny
            else -> R.string.a_mode_simple
        }
    }
}
