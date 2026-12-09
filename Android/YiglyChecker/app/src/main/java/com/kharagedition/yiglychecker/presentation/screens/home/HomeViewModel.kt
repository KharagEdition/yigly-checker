package com.kharagedition.yiglychecker.presentation.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.data.repository.UserRepository
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.UserQuota
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeState(
    val documents: List<Document> = emptyList(),
    val isLoading: Boolean = false,
    /** What went wrong, as a string resource; the screen shows it once. */
    @androidx.annotation.StringRes val error: Int? = null,
    val deleteSuccess: Boolean = false,
    /** First name for the greeting; null until known. */
    val firstName: String? = null,
    val photoUrl: String? = null,
    val quota: UserQuota? = null,
    /** Email + password account whose address isn't verified yet: shows the slim banner. */
    val emailUnverified: Boolean = false,
    /** The banner's Resend was tapped and the email went out. */
    val verificationSent: Boolean = false
)

@HiltViewModel
class HomeViewModel @Inject constructor(
    private val documentRepository: DocumentRepository,
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository,
    private val appPreferences: AppPreferences,
    private val overlayPreferences: OverlayPreferences,
    private val profileRepository: ProfileRepository
) : ViewModel() {

    private val _state = MutableStateFlow(HomeState(quota = appPreferences.cachedQuota))
    val state: StateFlow<HomeState> = _state.asStateFlow()

    /** The floating assistant's settings; the switch on Home changes the same value as Settings. */
    val overlaySettings: StateFlow<OverlaySettings> = overlayPreferences.changes
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), overlayPreferences.read())

    init {
        loadUser()
        observeDocuments()
        loadQuota()
        // The account's writing preferences (Rewrite style, Translate target, check while typing).
        viewModelScope.launch { profileRepository.refreshProfile() }
    }

    /** Reloads the Firebase user so the banner disappears once the link in the email was opened. */
    fun refreshEmailVerified() {
        val user = authRepository.getCurrentUser() ?: return
        _state.value = _state.value.copy(emailUnverified = !user.isEmailVerified)
        if (user.isEmailVerified) return
        viewModelScope.launch {
            authRepository.reloadEmailVerified().onSuccess { verified ->
                _state.value = _state.value.copy(emailUnverified = !verified)
            }
        }
    }

    fun resendVerification() {
        if (_state.value.verificationSent) return
        viewModelScope.launch {
            authRepository.sendEmailVerification().onSuccess {
                _state.value = _state.value.copy(verificationSent = true)
            }
        }
    }

    private fun loadUser() {
        authRepository.getCurrentUser()?.let { user ->
            val first = user.displayName?.trim()?.substringBefore(' ')?.takeIf { it.isNotBlank() }
            _state.value = _state.value.copy(firstName = first, photoUrl = user.photoUrl?.toString())
        }
    }

    private fun observeDocuments() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)
            documentRepository.getDocumentsFlow().collect { documents ->
                _state.value = _state.value.copy(
                    documents = documents.sortedByDescending { it.lastEdited },
                    isLoading = false
                )
            }
        }
    }

    fun loadQuota() {
        viewModelScope.launch {
            try {
                val quota = userRepository.getUserQuota()
                appPreferences.cachedQuota = quota
                _state.value = _state.value.copy(quota = quota)
            } catch (_: Exception) {
                // Keep showing the cached quota.
            }
        }
    }

    /**
     * Reloads the drafts from the server. Called whenever Home comes back into view, so a document
     * saved or edited in the editor shows its new title, preview and "Edited just now" at once (the
     * save already cleared the cached list). The current list stays on screen until the fresh one
     * arrives; a failed reload keeps it and says nothing.
     */
    fun loadDocuments() {
        viewModelScope.launch {
            try {
                val documents = documentRepository.getDocuments()
                _state.value = _state.value.copy(documents = documents.sortedByDescending { it.lastEdited }, isLoading = false)
            } catch (_: Exception) {
                _state.value = _state.value.copy(isLoading = false)
            }
        }
    }

    fun setAssistantEnabled(enabled: Boolean) {
        overlayPreferences.update { it.copy(assistantEnabled = enabled) }
    }

    fun deleteDocument(documentId: String) {
        viewModelScope.launch {
            try {
                documentRepository.deleteDocument(documentId).fold(
                    onSuccess = {
                        _state.value = _state.value.copy(
                            deleteSuccess = true,
                            documents = _state.value.documents.filter { it.id != documentId }
                        )
                    },
                    onFailure = { _state.value = _state.value.copy(error = com.kharagedition.yiglychecker.R.string.h_err_delete) }
                )
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.value = _state.value.copy(error = com.kharagedition.yiglychecker.R.string.h_err_delete)
            }
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }

    fun clearDeleteSuccess() {
        _state.value = _state.value.copy(deleteSuccess = false)
    }
}
