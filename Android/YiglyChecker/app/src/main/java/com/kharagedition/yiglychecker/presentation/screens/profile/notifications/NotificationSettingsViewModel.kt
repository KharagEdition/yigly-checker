package com.kharagedition.yiglychecker.presentation.screens.profile.notifications

import androidx.lifecycle.ViewModel
import com.google.firebase.messaging.FirebaseMessaging
import com.kharagedition.yiglychecker.data.local.AppPreferences
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import javax.inject.Inject

data class NotificationSettingsState(
    val notificationsEnabled: Boolean = true,
    val promotionalEnabled: Boolean = false,
    val announcementsEnabled: Boolean = true
)

@HiltViewModel
class NotificationSettingsViewModel @Inject constructor(
    private val appPreferences: AppPreferences
) : ViewModel() {

    companion object {
        private const val TOPIC_PROMOTIONS = "promotions"
        private const val TOPIC_ANNOUNCEMENTS = "announcements"
    }

    private val _state = MutableStateFlow(
        NotificationSettingsState(
            notificationsEnabled = appPreferences.notificationsEnabled,
            promotionalEnabled = appPreferences.promotionalNotificationsEnabled,
            announcementsEnabled = appPreferences.announcementNotificationsEnabled
        )
    )
    val state: StateFlow<NotificationSettingsState> = _state.asStateFlow()

    /**
     * Master toggle: subscribes/unsubscribes from all currently-enabled topics.
     * Sub-topic toggles still respect their individual enabled state.
     */
    fun setNotificationsEnabled(enabled: Boolean) {
        appPreferences.notificationsEnabled = enabled
        _state.update { it.copy(notificationsEnabled = enabled) }

        // When master toggle changes, apply to each sub-topic that is individually enabled
        if (_state.value.promotionalEnabled) updateTopicSubscription(TOPIC_PROMOTIONS, enabled)
        if (_state.value.announcementsEnabled) updateTopicSubscription(TOPIC_ANNOUNCEMENTS, enabled)
    }

    fun setPromotionalEnabled(enabled: Boolean) {
        appPreferences.promotionalNotificationsEnabled = enabled
        _state.update { it.copy(promotionalEnabled = enabled) }
        // Only subscribe if the master toggle is also on
        if (_state.value.notificationsEnabled) updateTopicSubscription(TOPIC_PROMOTIONS, enabled)
    }

    fun setAnnouncementsEnabled(enabled: Boolean) {
        appPreferences.announcementNotificationsEnabled = enabled
        _state.update { it.copy(announcementsEnabled = enabled) }
        // Only subscribe if the master toggle is also on
        if (_state.value.notificationsEnabled) updateTopicSubscription(TOPIC_ANNOUNCEMENTS, enabled)
    }

    private fun updateTopicSubscription(topic: String, subscribe: Boolean) {
        val messaging = FirebaseMessaging.getInstance()
        if (subscribe) messaging.subscribeToTopic(topic)
        else messaging.unsubscribeFromTopic(topic)
    }
}
