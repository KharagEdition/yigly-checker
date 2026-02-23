package com.kharagedition.yiglychecker.presentation.screens.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.data.repository.UserRepository
import com.kharagedition.yiglychecker.domain.model.UserQuota
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ProfileState(
    val userName: String = "",
    val userEmail: String = "",
    val userPhotoUrl: String? = null,
    val documentCount: Int = 0,
    val wordsChecked: String = "0",
    val accuracy: String = "0%",
    val quota: UserQuota? = null,
    val isLoadingQuota: Boolean = false,
    val isLoading: Boolean = false,
    val isLoggingOut: Boolean = false,
    val logoutSuccess: Boolean = false,
    val error: String? = null
)

@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository,
    private val documentRepository: DocumentRepository,
    private val appPreferences: AppPreferences
) : ViewModel() {

    private val _state = MutableStateFlow(ProfileState())
    val state: StateFlow<ProfileState> = _state.asStateFlow()

    init {
        // Show cached quota immediately for instant UX
        appPreferences.cachedQuota?.let { cached ->
            _state.update { it.copy(quota = cached) }
        }
        loadUserProfile()
        loadUserQuota()
    }

    private fun loadUserProfile() {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true) }
            try {
                val firebaseUser = authRepository.getCurrentUser()
                if (firebaseUser != null) {
                    val userStats = userRepository.getUserProfile()
                    _state.update {
                        it.copy(
                            userName = firebaseUser.displayName ?: "User",
                            userEmail = firebaseUser.email ?: "",
                            userPhotoUrl = firebaseUser.photoUrl?.toString(),
                            documentCount = userStats.documentCount,
                            wordsChecked = userStats.wordsChecked,
                            accuracy = userStats.accuracy,
                            isLoading = false
                        )
                    }
                } else {
                    _state.update { it.copy(isLoading = false, error = "User not found") }
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        isLoading = false,
                        error = e.message ?: "Failed to load profile"
                    )
                }
            }
        }
    }

    fun loadUserQuota() {
        viewModelScope.launch {
            // Only show spinner when there's no cached data
            val hasCache = _state.value.quota != null
            if (!hasCache) _state.update { it.copy(isLoadingQuota = true) }
            try {
                val quota = userRepository.getUserQuota()
                appPreferences.cachedQuota = quota
                _state.update { it.copy(quota = quota, isLoadingQuota = false) }
            } catch (e: Exception) {
                _state.update { it.copy(isLoadingQuota = false) }
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            _state.update { it.copy(isLoggingOut = true) }
            try {
                documentRepository.clearListeners()
                authRepository.signOut()
                _state.update { it.copy(isLoggingOut = false, logoutSuccess = true) }
            } catch (e: Exception) {
                _state.update { it.copy(isLoggingOut = false, logoutSuccess = true) }
            }
        }
    }

    fun clearError() {
        _state.update { it.copy(error = null) }
    }
}
