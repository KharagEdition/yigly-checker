package com.kharagedition.yiglychecker.presentation.screens.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.data.repository.UserRepository
import com.kharagedition.yiglychecker.domain.model.UserQuota
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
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
    private val documentRepository: DocumentRepository
) : ViewModel() {

    private val _state = MutableStateFlow(ProfileState())
    val state: StateFlow<ProfileState> = _state.asStateFlow()

    init {
        loadUserProfile()
        loadUserQuota()
    }

    private fun loadUserProfile() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)

            try {
                val firebaseUser = authRepository.getCurrentUser()

                if (firebaseUser != null) {
                    val userStats = userRepository.getUserProfile()

                    _state.value = ProfileState(
                        userName = firebaseUser.displayName ?: "User",
                        userEmail = firebaseUser.email ?: "",
                        userPhotoUrl = firebaseUser.photoUrl?.toString(),
                        documentCount = userStats.documentCount,
                        wordsChecked = userStats.wordsChecked,
                        accuracy = userStats.accuracy,
                        isLoading = false
                    )
                } else {
                    _state.value = _state.value.copy(
                        isLoading = false,
                        error = "User not found"
                    )
                }
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    isLoading = false,
                    error = e.message ?: "Failed to load profile"
                )
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoggingOut = true)

            try {
                // Clear all Firestore listeners before logout
                documentRepository.clearListeners()

                authRepository.signOut()

                _state.value = _state.value.copy(
                    isLoggingOut = false,
                    logoutSuccess = true
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    isLoggingOut = false,
                    logoutSuccess = true // Still logout even on error
                )
            }
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }

    fun loadUserQuota() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoadingQuota = true)

            try {
                val quota = userRepository.getUserQuota()
                _state.value = _state.value.copy(
                    quota = quota,
                    isLoadingQuota = false
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    isLoadingQuota = false,
                    error = e.message ?: "Failed to load quota"
                )
            }
        }
    }
}