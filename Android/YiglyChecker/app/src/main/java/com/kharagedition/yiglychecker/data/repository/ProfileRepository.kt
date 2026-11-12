package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.domain.model.AccountInfo
import com.kharagedition.yiglychecker.domain.model.ProfileChange
import com.kharagedition.yiglychecker.domain.model.UserProfile
import com.kharagedition.yiglychecker.domain.model.WritingPreferences
import com.kharagedition.yiglychecker.domain.model.toUserProfile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The account profile (`/v1/user/profile`) and the writing preferences in it. Keeps a copy in
 * [AppPreferences] so the assistant (also in the accessibility service) can apply the preferences
 * without a request, and mirrors `autoCheck` and `interfaceLanguage` into the app's own settings.
 */
interface ProfileRepository {
    /** The last known profile, or null before the first load. */
    fun cachedProfile(): UserProfile?

    /** Loads the profile, caches it and applies its preferences on this device. */
    suspend fun refreshProfile(): Result<UserProfile>

    /** `GET /v1/user/me`; null when it could not be loaded. */
    suspend fun getAccount(): AccountInfo?

    /**
     * Saves one change (`PUT /v1/user/profile` with just that field). The change is applied on this
     * device first, so it holds even if the save fails.
     */
    suspend fun save(change: ProfileChange): Result<UserProfile>

    /** [save] without waiting, for settings screens that only need it to reach the account. */
    fun saveInBackground(change: ProfileChange)
}

@Singleton
class ProfileRepositoryImpl @Inject constructor(
    private val api: YiglyCheckerApi,
    private val appPreferences: AppPreferences,
    private val overlayPreferences: OverlayPreferences
) : ProfileRepository {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun cachedProfile(): UserProfile? = appPreferences.cachedProfile

    override suspend fun refreshProfile(): Result<UserProfile> = runCatching {
        val response = api.getProfile()
        val body = response.body()
        if (!response.isSuccessful || body?.success != true) error("HTTP ${response.code()}")
        val profile = body.data?.profile.toUserProfile()
        appPreferences.cachedProfile = profile
        applyOnDevice(profile.preferences)
        profile
    }

    override suspend fun getAccount(): AccountInfo? = runCatching {
        val response = api.getMe()
        val me = response.body()?.data
        if (!response.isSuccessful || me == null) null
        else AccountInfo(name = me.name, email = me.email, picture = me.picture, memberSince = me.memberSince)
    }.getOrNull()

    override suspend fun save(change: ProfileChange): Result<UserProfile> {
        val local = change.applyTo(appPreferences.cachedProfile ?: UserProfile())
        appPreferences.cachedProfile = local
        applyOnDevice(change)
        return runCatching {
            val response = api.updateProfile(change.toRequest())
            val body = response.body()
            if (!response.isSuccessful || body?.success != true) error("HTTP ${response.code()}")
            val saved = body.data?.profile?.let { it.toUserProfile() } ?: local
            appPreferences.cachedProfile = saved
            saved
        }
    }

    override fun saveInBackground(change: ProfileChange) {
        scope.launch { save(change) }
    }

    /** Mirrors the account's preferences into this device's settings (they act as the cache). */
    private fun applyOnDevice(prefs: WritingPreferences) {
        prefs.autoCheck?.let { on ->
            if (overlayPreferences.read().checkWhileTyping != on) overlayPreferences.update { it.copy(checkWhileTyping = on) }
        }
        appLanguageFor(prefs.interfaceLanguage)?.let { lang ->
            // Takes effect the next time the screen is recreated; no restart in the middle of use.
            if (appPreferences.appLanguage != lang) appPreferences.appLanguage = lang
        }
    }

    private fun applyOnDevice(change: ProfileChange) = when (change) {
        is ProfileChange.AutoCheck -> applyOnDevice(WritingPreferences(autoCheck = change.value))
        is ProfileChange.InterfaceLanguage -> applyOnDevice(WritingPreferences(interfaceLanguage = change.value))
        else -> Unit
    }

    companion object {
        /** "en" / "bo" to the app's language setting; null for anything else. */
        fun appLanguageFor(code: String?): AppLanguage? = when (code) {
            "en" -> AppLanguage.ENGLISH
            "bo" -> AppLanguage.TIBETAN
            else -> null
        }

        /** The app's language setting as `interfaceLanguage`; null for languages the account does not store. */
        fun interfaceLanguageFor(language: AppLanguage): String? = when (language) {
            AppLanguage.ENGLISH -> "en"
            AppLanguage.TIBETAN -> "bo"
            else -> null
        }
    }
}
