package com.kharagedition.yiglychecker.data.local

import android.content.Context
import android.content.SharedPreferences
import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.UserProfile
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.UserStats
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class ThemeMode { SYSTEM, LIGHT, DARK }

enum class AppLanguage(val code: String) {
    ENGLISH("en"),
    TIBETAN("bo"),
    HINDI("hi")
}

class AppPreferences(context: Context, private val gson: Gson) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _themeMode = MutableStateFlow(loadThemeMode())
    val themeModeFlow: StateFlow<ThemeMode> = _themeMode.asStateFlow()

    companion object {
        const val PREFS_NAME = "app_prefs"
        private const val KEY_THEME_MODE = "theme_mode"
        private const val KEY_LANGUAGE = "language"
        private const val KEY_NOTIFICATIONS_ENABLED = "notifications_enabled"
        private const val KEY_PROMOTIONAL_NOTIFICATIONS = "promotional_notifications"
        private const val KEY_ANNOUNCEMENT_NOTIFICATIONS = "announcement_notifications"
        private const val KEY_CACHED_QUOTA = "cached_quota"
        private const val KEY_CACHED_DOCUMENTS = "cached_documents"
        private const val KEY_CACHED_USER_STATS = "cached_user_stats"
        private const val KEY_CACHED_PROFILE = "cached_profile"
        private const val KEY_SETUP_COMPLETED = "setup_completed"
        private const val KEY_TUTORIAL_SEEN = "tutorial_seen"
        private const val KEY_LANGUAGE_UNSYNCED = "language_unsynced"
    }

    private fun loadThemeMode(): ThemeMode =
        ThemeMode.valueOf(
            prefs.getString(KEY_THEME_MODE, ThemeMode.SYSTEM.name) ?: ThemeMode.SYSTEM.name
        )

    var themeMode: ThemeMode
        get() = _themeMode.value
        set(value) {
            prefs.edit().putString(KEY_THEME_MODE, value.name).apply()
            _themeMode.value = value
        }

    var appLanguage: AppLanguage
        get() {
            val code = prefs.getString(KEY_LANGUAGE, AppLanguage.ENGLISH.code)
                ?: AppLanguage.ENGLISH.code
            // Use explicit when instead of values() iteration
            // R8 can inline/remove enum entries in release builds, making values() unreliable
            return when (code) {
                AppLanguage.TIBETAN.code -> AppLanguage.TIBETAN
                AppLanguage.HINDI.code -> AppLanguage.HINDI
                else -> AppLanguage.ENGLISH
            }
        }
        set(value) = prefs.edit().putString(KEY_LANGUAGE, value.code).apply()

    /**
     * The language was picked on this device where it could not reach the account yet (the sign-in
     * screen). The next profile refresh sends it to the account instead of replacing it.
     */
    var languageUnsynced: Boolean
        get() = prefs.getBoolean(KEY_LANGUAGE_UNSYNCED, false)
        set(value) = prefs.edit().putBoolean(KEY_LANGUAGE_UNSYNCED, value).apply()

    /** The user went through (or skipped) the setup checklist. */
    var setupCompleted: Boolean
        get() = prefs.getBoolean(KEY_SETUP_COMPLETED, false)
        set(value) = prefs.edit().putBoolean(KEY_SETUP_COMPLETED, value).apply()

    /** The user finished (or skipped) the "Try it here" tutorial. */
    var tutorialSeen: Boolean
        get() = prefs.getBoolean(KEY_TUTORIAL_SEEN, false)
        set(value) = prefs.edit().putBoolean(KEY_TUTORIAL_SEEN, value).apply()

    var notificationsEnabled: Boolean
        get() = prefs.getBoolean(KEY_NOTIFICATIONS_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIFICATIONS_ENABLED, value).apply()

    var promotionalNotificationsEnabled: Boolean
        // Off until the user turns it on (consent for marketing, AND-IOS-26).
        get() = prefs.getBoolean(KEY_PROMOTIONAL_NOTIFICATIONS, false)
        set(value) = prefs.edit().putBoolean(KEY_PROMOTIONAL_NOTIFICATIONS, value).apply()

    var announcementNotificationsEnabled: Boolean
        get() = prefs.getBoolean(KEY_ANNOUNCEMENT_NOTIFICATIONS, true)
        set(value) = prefs.edit().putBoolean(KEY_ANNOUNCEMENT_NOTIFICATIONS, value).apply()

    var cachedQuota: UserQuota?
        get() {
            val json = prefs.getString(KEY_CACHED_QUOTA, null) ?: return null
            return try { gson.fromJson(json, UserQuota::class.java) } catch (e: Exception) { null }
        }
        set(value) {
            if (value == null) prefs.edit().remove(KEY_CACHED_QUOTA).apply()
            else prefs.edit().putString(KEY_CACHED_QUOTA, gson.toJson(value)).apply()
        }

    var cachedDocuments: List<Document>?
        get() {
            val json = prefs.getString(KEY_CACHED_DOCUMENTS, null) ?: return null
            return try {
                val type = object : com.google.gson.reflect.TypeToken<List<Document>>() {}.type
                gson.fromJson(json, type)
            } catch (e: Exception) { null }
        }
        set(value) {
            if (value == null) prefs.edit().remove(KEY_CACHED_DOCUMENTS).apply()
            else prefs.edit().putString(KEY_CACHED_DOCUMENTS, gson.toJson(value)).apply()
        }

    var cachedUserStats: UserStats?
        get() {
            val json = prefs.getString(KEY_CACHED_USER_STATS, null) ?: return null
            return try { gson.fromJson(json, UserStats::class.java) } catch (e: Exception) { null }
        }
        set(value) {
            if (value == null) prefs.edit().remove(KEY_CACHED_USER_STATS).apply()
            else prefs.edit().putString(KEY_CACHED_USER_STATS, gson.toJson(value)).apply()
        }

    /**
     * The account profile, including the writing preferences the assistant applies (Rewrite style,
     * Translate target). Also read by the accessibility service, which has its own instance.
     */
    var cachedProfile: UserProfile?
        get() {
            val json = prefs.getString(KEY_CACHED_PROFILE, null) ?: return null
            return try { gson.fromJson(json, UserProfile::class.java) } catch (e: Exception) { null }
        }
        set(value) {
            if (value == null) prefs.edit().remove(KEY_CACHED_PROFILE).apply()
            else prefs.edit().putString(KEY_CACHED_PROFILE, gson.toJson(value)).apply()
            // Every profile load, consent switch and sign-out (null) passes here.
            Analytics.setAnalyticsConsent(value?.consent?.analytics == true)
        }
}
