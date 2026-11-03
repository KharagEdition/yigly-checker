package com.kharagedition.yiglychecker.presentation.screens.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.domain.model.ProfileChange
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import javax.inject.Inject

/**
 * Backs Settings, Appearance and Blocked apps. All three edit the same [OverlaySettings], which the
 * accessibility service reads, so a change shows on the floating button straight away.
 */
@HiltViewModel
class AssistantSettingsViewModel @Inject constructor(
    private val overlayPreferences: OverlayPreferences,
    private val profileRepository: ProfileRepository
) : ViewModel() {

    val settings: StateFlow<OverlaySettings> = overlayPreferences.changes
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), overlayPreferences.read())

    fun setAssistantEnabled(enabled: Boolean) = overlayPreferences.update { it.copy(assistantEnabled = enabled) }

    /** Saved on this device straight away and to the account (`preferences.autoCheck`) in the background. */
    fun setCheckWhileTyping(enabled: Boolean) {
        overlayPreferences.update { it.copy(checkWhileTyping = enabled) }
        profileRepository.saveInBackground(ProfileChange.AutoCheck(enabled))
    }

    fun setSize(level: Int) = overlayPreferences.update { it.copy(pillSize = level) }

    fun setTransparency(level: Int) = overlayPreferences.update { it.copy(pillTransparency = level) }

    fun setCompact(enabled: Boolean) = overlayPreferences.update { it.copy(compactPill = enabled) }

    fun setShowUndo(enabled: Boolean) = overlayPreferences.update { it.copy(showUndo = enabled) }

    fun resetAppearance() = overlayPreferences.resetAppearance()

    fun unblock(packageName: String) = overlayPreferences.unblock(packageName)
}
