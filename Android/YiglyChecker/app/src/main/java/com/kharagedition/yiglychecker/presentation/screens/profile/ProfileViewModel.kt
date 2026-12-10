package com.kharagedition.yiglychecker.presentation.screens.profile

import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import com.kharagedition.yiglychecker.data.feedback.WorkingText
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.local.AccountData
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.google.firebase.auth.AuthCredential
import com.kharagedition.yiglychecker.data.repository.AccountDeletionException
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.data.repository.SignInProvider
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.data.repository.ProfileRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.UserRepository
import com.kharagedition.yiglychecker.domain.model.ProfileChange
import com.kharagedition.yiglychecker.domain.model.ProfileOptions
import com.kharagedition.yiglychecker.domain.model.ProfileSection
import com.kharagedition.yiglychecker.domain.model.UserProfile
import com.kharagedition.yiglychecker.domain.model.UserQuota
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Why deleting the account failed, as the dialog says it. */
enum class DeleteError {
    /** The re-sign-in was too old or for another account (401 REAUTH_REQUIRED): confirm again. */
    REAUTH,
    /** The password was wrong. */
    WRONG_PASSWORD,
    NETWORK,
    OTHER;

    companion object {
        fun from(e: Throwable): DeleteError = when (e) {
            is AccountDeletionException -> if (e.code == "REAUTH_REQUIRED" || e.status == 401) REAUTH else OTHER
            is java.io.IOException, is com.google.firebase.FirebaseNetworkException -> NETWORK
            is com.google.firebase.auth.FirebaseAuthInvalidCredentialsException -> WRONG_PASSWORD
            is com.google.firebase.auth.FirebaseAuthException ->
                if (e.errorCode in setOf("ERROR_WRONG_PASSWORD", "ERROR_INVALID_CREDENTIAL", "ERROR_INVALID_LOGIN_CREDENTIALS")) WRONG_PASSWORD else REAUTH
            else -> OTHER
        }
    }
}

/** What a section header says about its last changes. */
enum class SaveStatus { IDLE, SAVING, SAVED, FAILED }

data class ProfileState(
    val userName: String = "",
    val userEmail: String = "",
    val userPhotoUrl: String? = null,
    /** "Signed in with Google" / "Signed in with email", from Firebase; null when unknown. */
    @androidx.annotation.StringRes val signInLabel: Int? = null,
    /** ISO time from `/v1/user/me`; null until known. */
    val memberSince: String? = null,
    val quota: UserQuota? = null,
    val isLoadingQuota: Boolean = false,
    /** The profile as the user sees it: server values plus their changes (kept even if a save fails). */
    val profile: UserProfile = UserProfile(),
    /** "en" or "bo" on this device, used when the account has no interface language yet. */
    val deviceLanguage: String = "en",
    /** This device's "Check while I type", used when the account has no value yet. */
    val deviceAutoCheck: Boolean = false,
    val saveStatus: Map<ProfileSection, SaveStatus> = emptyMap(),
    /** The interface language changed: the screen restarts the activity once. */
    val restartForLanguage: Boolean = false,
    val isLoggingOut: Boolean = false,
    /** Deleting the account (re-authenticating, then `DELETE /v1/user`). */
    val isDeleting: Boolean = false,
    /** Why the last deletion failed; null when it did not. */
    val deleteError: DeleteError? = null,
    val logoutSuccess: Boolean = false,
    val error: String? = null
) {
    fun status(section: ProfileSection): SaveStatus = saveStatus[section] ?: SaveStatus.IDLE

    val interfaceLanguage: String get() = profile.preferences.interfaceLanguage ?: deviceLanguage
    val rewriteStyle: String get() = profile.preferences.rewriteStyle ?: ProfileOptions.DEFAULT_REWRITE_STYLE
    val translateTo: String get() = profile.preferences.translateTo ?: ProfileOptions.DEFAULT_TRANSLATE_TO
    val autoCheck: Boolean get() = profile.preferences.autoCheck ?: deviceAutoCheck
    val voiceSample: String get() = profile.preferences.voiceSample.orEmpty()
}

/**
 * "Profile & plan" (docs/design/PROFILE.md). Every change is saved on its own straight away
 * (`PUT /v1/user/profile` with just that field); typed text is saved after a short pause.
 */
@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository,
    private val documentRepository: DocumentRepository,
    private val profileRepository: ProfileRepository,
    private val appPreferences: AppPreferences,
    private val overlayPreferences: OverlayPreferences
) : ViewModel() {

    private val _state = MutableStateFlow(
        ProfileState(
            quota = appPreferences.cachedQuota,
            profile = profileRepository.cachedProfile() ?: UserProfile(),
            deviceLanguage = ProfileRepositoryImpl.interfaceLanguageFor(appPreferences.appLanguage) ?: "en",
            deviceAutoCheck = overlayPreferences.read().editorCheckWhileTyping
        )
    )
    val state: StateFlow<ProfileState> = _state.asStateFlow()

    /** Saves in flight per section, and whether one of them failed. */
    private val pending = mutableMapOf<ProfileSection, Int>()
    private val failed = mutableSetOf<ProfileSection>()

    /** Waiting saves for typed text, by field. */
    private val textJobs = mutableMapOf<Class<out ProfileChange>, Job>()
    private val pendingText = mutableMapOf<Class<out ProfileChange>, ProfileChange>()

    init {
        loadAccount()
        loadUserQuota()
        loadProfile()
    }

    private fun loadAccount() {
        authRepository.getCurrentUser()?.let { user ->
            _state.update {
                it.copy(
                    userName = user.displayName ?: "",
                    userEmail = user.email ?: "",
                    userPhotoUrl = user.photoUrl?.toString(),
                    signInLabel = signInLabelFor(user.providerData.map { p -> p.providerId })
                )
            }
        }
        viewModelScope.launch {
            val account = profileRepository.getAccount() ?: return@launch
            _state.update {
                it.copy(
                    userName = it.userName.ifBlank { account.name.orEmpty() },
                    userEmail = it.userEmail.ifBlank { account.email.orEmpty() },
                    userPhotoUrl = it.userPhotoUrl ?: account.picture?.takeIf { p -> p.isNotBlank() },
                    memberSince = account.memberSince
                )
            }
        }
    }

    fun loadUserQuota() {
        viewModelScope.launch {
            if (_state.value.quota == null) _state.update { it.copy(isLoadingQuota = true) }
            try {
                val quota = userRepository.getUserQuota()
                appPreferences.cachedQuota = quota
                _state.update { it.copy(quota = quota, isLoadingQuota = false) }
            } catch (e: Exception) {
                _state.update { it.copy(isLoadingQuota = false) }
            }
        }
    }

    private fun loadProfile() {
        viewModelScope.launch {
            profileRepository.refreshProfile().onSuccess { profile ->
                // Don't overwrite a change the user made while this was loading.
                if (pending.values.all { it == 0 } && textJobs.values.none { it.isActive }) {
                    _state.update {
                        it.copy(profile = profile, deviceAutoCheck = overlayPreferences.read().editorCheckWhileTyping)
                    }
                }
            }
        }
    }

    /** A choice, chip or switch changed: show it and save it now. */
    fun onChange(change: ProfileChange) {
        if (change is ProfileChange.InterfaceLanguage) {
            ProfileRepositoryImpl.appLanguageFor(change.value)?.let { lang ->
                if (appPreferences.appLanguage != lang) {
                    Analytics.track("ui_language_changed", mapOf("from" to appPreferences.appLanguage.code, "to" to lang.code))
                    appPreferences.appLanguage = lang
                    _state.update { it.copy(restartForLanguage = true) }
                }
            }
        }
        _state.update { it.copy(profile = change.applyTo(it.profile)) }
        save(change)
    }

    /** Typed text changed (city, My voice): show it now, save after a short pause. */
    fun onTextChange(change: ProfileChange) {
        _state.update { it.copy(profile = change.applyTo(it.profile)) }
        textJobs[change.javaClass]?.cancel()
        pendingText[change.javaClass] = change
        textJobs[change.javaClass] = viewModelScope.launch {
            delay(TEXT_SAVE_DELAY_MS)
            pendingText.remove(change.javaClass)
            save(change)
        }
    }

    fun toggleWritesFor(value: String) {
        val current = _state.value.profile.writesFor
        val next = if (value in current) current - value else current + value
        // Keep the API's order so the request is stable.
        onChange(ProfileChange.WritesFor(ProfileOptions.WRITES_FOR.filter { it in next }))
    }

    private fun save(change: ProfileChange) {
        val section = change.section
        pending[section] = (pending[section] ?: 0) + 1
        setStatus(section, SaveStatus.SAVING)
        viewModelScope.launch {
            val ok = profileRepository.save(change).isSuccess
            if (ok) Analytics.track("profile_updated", mapOf("fields" to change.fieldName))
            if (!ok) failed += section
            val left = (pending[section] ?: 1) - 1
            pending[section] = left
            if (left == 0) {
                setStatus(section, if (section in failed) SaveStatus.FAILED else SaveStatus.SAVED)
                failed -= section
            }
        }
    }

    private fun setStatus(section: ProfileSection, status: SaveStatus) {
        _state.update { it.copy(saveStatus = it.saveStatus + (section to status)) }
    }

    /** "Report a problem" (docs/design/FEEDBACK-AND-TRACKING.md, 1.4). */
    val feedback = Analytics.feedbackSession(viewModelScope)

    fun reportProblem() {
        feedback.reportProblem(
            FeedbackTarget(feature = FeedbackFeature.GENERAL, screen = "profile", inputText = WorkingText.current?.takeIf { it.isNotBlank() })
        )
    }

    fun onRestartHandled() {
        _state.update { it.copy(restartForLanguage = false) }
    }

    /** How this account signs in, so the delete dialog asks for the right confirmation. */
    fun signInProvider(): SignInProvider = authRepository.signInProvider()

    /**
     * Deletes the account after the user confirmed it's them ([reauth] from a sign-in just now).
     * On success the device is signed out and every local cache is cleared, as on sign-out.
     */
    fun deleteAccount(reauth: AuthCredential) {
        if (_state.value.isDeleting) return
        viewModelScope.launch {
            _state.update { it.copy(isDeleting = true, deleteError = null) }
            authRepository.deleteAccount(reauth).fold(
                onSuccess = {
                    Analytics.track("account_deleted", screen = "profile")
                    documentRepository.clearListeners()
                    clearAccountCaches()
                    _state.update { it.copy(isDeleting = false, logoutSuccess = true) }
                },
                onFailure = { e -> _state.update { it.copy(isDeleting = false, deleteError = DeleteError.from(e)) } }
            )
        }
    }

    /** The re-sign-in itself failed or was cancelled before anything was sent. */
    fun onReauthFailed(error: DeleteError?) {
        _state.update { it.copy(isDeleting = false, deleteError = error) }
    }

    fun clearDeleteError() = _state.update { it.copy(deleteError = null) }

    /**
     * As on sign-out ([AccountData.clear]): the caches, and the keyboard, floating assistant and
     * personal dictionary forget the deleted account too (they watch [AccountData.signOuts]).
     */
    private fun clearAccountCaches() {
        AccountData.clear(appPreferences)
    }

    fun logout() {
        viewModelScope.launch {
            _state.update { it.copy(isLoggingOut = true) }
            try {
                documentRepository.clearListeners()
                authRepository.signOut()
            } catch (_: Exception) {
                // Signed out locally either way.
            }
            // Documents, stats, plan, profile, the editor's text and the keyboard/assistant sessions.
            AccountData.clear(appPreferences)
            _state.update { it.copy(isLoggingOut = false, logoutSuccess = true) }
        }
    }

    /** Leaving the screen before the pause ends still saves what was typed. */
    override fun onCleared() {
        pendingText.values.forEach(profileRepository::saveInBackground)
        pendingText.clear()
        super.onCleared()
    }

    fun clearError() {
        _state.update { it.copy(error = null) }
    }

    companion object {
        private const val TEXT_SAVE_DELAY_MS = 800L

        /** Firebase provider ids (`google.com`, `password`) to the line under the email. */
        fun signInLabelFor(providerIds: List<String>): Int? = when {
            "google.com" in providerIds -> com.kharagedition.yiglychecker.R.string.p_signed_in_google
            "password" in providerIds -> com.kharagedition.yiglychecker.R.string.p_signed_in_email
            else -> null
        }
    }
}
