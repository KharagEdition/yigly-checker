package com.kharagedition.yiglychecker.presentation.screens.profile.notifications

import androidx.lifecycle.ViewModel
import com.kharagedition.yiglychecker.data.local.AppPreferences
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import javax.inject.Inject

data class NotificationSettingsState(
    val notificationsEnabled: Boolean = true,
    val promotionalEnabled: Boolean = true,
    val announcementsEnabled: Boolean = true
)

@HiltViewModel
class NotificationSettingsViewModel @Inject constructor(
    private val appPreferences: AppPreferences
) : ViewModel() {

    private val _state = MutableStateFlow(
        NotificationSettingsState(
            notificationsEnabled = appPreferences.notificationsEnabled,
            promotionalEnabled = appPreferences.promotionalNotificationsEnabled,
            announcementsEnabled = appPreferences.announcementNotificationsEnabled
        )
    )
    val state: StateFlow<NotificationSettingsState> = _state.asStateFlow()

    fun setNotificationsEnabled(enabled: Boolean) {
        appPreferences.notificationsEnabled = enabled
        _state.update { it.copy(notificationsEnabled = enabled) }
    }

    fun setPromotionalEnabled(enabled: Boolean) {
        appPreferences.promotionalNotificationsEnabled = enabled
        _state.update { it.copy(promotionalEnabled = enabled) }
    }

    fun setAnnouncementsEnabled(enabled: Boolean) {
        appPreferences.announcementNotificationsEnabled = enabled
        _state.update { it.copy(announcementsEnabled = enabled) }
    }
}
