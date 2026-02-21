package com.kharagedition.yiglychecker.presentation.screens.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.AuthCredential
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class LoginState(
    val isLoading: Boolean = false,
    val isLoggedIn: Boolean = false,
    val error: String? = null,
    val userDisplayName: String? = null,
    val userEmail: String? = null
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    val authRepository: AuthRepository
) : ViewModel() {

    private val _state = MutableStateFlow(LoginState())
    val state: StateFlow<LoginState> = _state.asStateFlow()

    init {
        viewModelScope.launch { checkUserLoggedIn() }
    }

    private suspend fun checkUserLoggedIn() {
        val currentUser = authRepository.getCurrentUser()
        if (currentUser != null) {
            if (!authRepository.hasValidBackendToken()) {
                val result = authRepository.authenticateWithBackend()
                result.fold(
                    onSuccess = {
                        _state.value = LoginState(
                            isLoggedIn = true,
                            userDisplayName = currentUser.displayName,
                            userEmail = currentUser.email
                        )
                    },
                    onFailure = {
                        _state.value = LoginState(error = "Session expired. Please sign in again.")
                    }
                )
            } else {
                _state.value = LoginState(
                    isLoggedIn = true,
                    userDisplayName = currentUser.displayName,
                    userEmail = currentUser.email
                )
            }
        }
    }

    fun signInWithGoogle(credential: AuthCredential) {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true, error = null)

            val result = authRepository.signInWithGoogle(credential)

            result.fold(
                onSuccess = { user ->
                    _state.value = LoginState(
                        isLoading = false,
                        isLoggedIn = true,
                        userDisplayName = user.displayName,
                        userEmail = user.email
                    )
                },
                onFailure = { exception ->
                    _state.value = _state.value.copy(
                        isLoading = false,
                        error = exception.message ?: "Google Sign-In failed"
                    )
                }
            )
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }

    fun handleError(message: String) {
        _state.value = _state.value.copy(isLoading = false, error = message)
    }
}
