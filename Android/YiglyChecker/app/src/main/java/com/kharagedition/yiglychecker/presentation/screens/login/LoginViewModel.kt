package com.kharagedition.yiglychecker.presentation.screens.login

import com.kharagedition.yiglychecker.data.analytics.Analytics
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.AuthCredential
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Which part of the sign-in screen is showing (docs/design/SIGN_IN.md). */
enum class AuthMode { SIGN_IN, CREATE_ACCOUNT, FORGOT_PASSWORD, RESET_SENT, CHECK_INBOX }

/** A one-line note under the form or on "Check your inbox" that isn't an error. */
enum class AuthInfo { VERIFICATION_RESENT, NOT_VERIFIED_YET }

data class LoginState(
    val isLoading: Boolean = false,
    val isLoggedIn: Boolean = false,
    val error: AuthError? = null,
    val info: AuthInfo? = null,
    val mode: AuthMode = AuthMode.SIGN_IN,
    val name: String = "",
    val email: String = "",
    val password: String = "",
    val passwordVisible: Boolean = false,
    /** The address the reset link or verification email went to. */
    val sentTo: String = "",
    /** Seconds until "Resend email" works again; 0 when it does. */
    val resendSecondsLeft: Int = 0,
    val userDisplayName: String? = null,
    val userEmail: String? = null
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    val authRepository: AuthRepository
) : ViewModel() {

    private val _state = MutableStateFlow(LoginState())
    val state: StateFlow<LoginState> = _state.asStateFlow()

    /** Replaced in tests. */
    internal var cooldown = ResendCooldown(RESEND_SECONDS)
    private var tickJob: Job? = null

    init {
        viewModelScope.launch { checkUserLoggedIn() }
    }

    private suspend fun checkUserLoggedIn() {
        val currentUser = authRepository.getCurrentUser() ?: return
        if (!authRepository.hasValidBackendToken()) {
            authRepository.authenticateWithBackend().fold(
                onSuccess = {
                    _state.update { it.copy(isLoggedIn = true, userDisplayName = currentUser.displayName, userEmail = currentUser.email) }
                },
                onFailure = { _state.update { it.copy(error = AuthError.SESSION_EXPIRED) } }
            )
        } else {
            _state.update { it.copy(isLoggedIn = true, userDisplayName = currentUser.displayName, userEmail = currentUser.email) }
        }
    }

    // ─── Form ──────────────────────────────────────────────────────────────

    fun setMode(mode: AuthMode) {
        if (mode == AuthMode.CREATE_ACCOUNT && _state.value.mode != mode) Analytics.track("signup_started", screen = "sign_in")
        _state.update { it.copy(mode = mode, error = null, info = null, password = "", passwordVisible = false) }
    }
    fun onNameChange(value: String) = _state.update { it.copy(name = value, error = null) }
    fun onEmailChange(value: String) = _state.update { it.copy(email = value, error = null) }
    fun onPasswordChange(value: String) = _state.update { it.copy(password = value, error = null) }
    fun togglePasswordVisible() = _state.update { it.copy(passwordVisible = !it.passwordVisible) }

    // ─── Google ────────────────────────────────────────────────────────────

    fun signInWithGoogle(credential: AuthCredential) {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null) }
            authRepository.signInWithGoogle(credential).fold(
                onSuccess = { user ->
                    _state.update { it.copy(isLoading = false, isLoggedIn = true, userDisplayName = user.displayName, userEmail = user.email) }
                },
                onFailure = { e -> fail(e) }
            )
        }
    }

    // ─── Email ─────────────────────────────────────────────────────────────

    fun signInWithEmail() {
        Analytics.track("sign_in_method_selected", mapOf("method" to "email"), "sign_in")
        val s = _state.value
        SignInValidation.signIn(s.email, s.password)?.let { return showError(it) }
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null, info = null) }
            authRepository.signInWithEmail(s.email.trim(), s.password).fold(
                onSuccess = { user ->
                    _state.update { it.copy(isLoading = false, isLoggedIn = true, password = "", userDisplayName = user.displayName, userEmail = user.email) }
                },
                onFailure = { e -> fail(e) }
            )
        }
    }

    fun createAccount() {
        val s = _state.value
        SignInValidation.createAccount(s.name, s.email, s.password)?.let { return showError(it) }
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null, info = null) }
            authRepository.createAccount(s.name.trim(), s.email.trim(), s.password).fold(
                onSuccess = { user ->
                    cooldown.markSent()
                    _state.update {
                        it.copy(
                            isLoading = false,
                            mode = AuthMode.CHECK_INBOX,
                            password = "",
                            sentTo = user.email ?: s.email.trim(),
                            userDisplayName = s.name.trim(),
                            userEmail = user.email ?: s.email.trim()
                        )
                    }
                    startCooldownTicker()
                },
                onFailure = { e -> fail(e) }
            )
        }
    }

    fun sendPasswordReset() {
        val s = _state.value
        SignInValidation.resetPassword(s.email)?.let { return showError(it) }
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null) }
            val result = authRepository.sendPasswordReset(s.email.trim())
            val error = result.exceptionOrNull()?.let { AuthError.from(it) }
            // Same confirmation whether or not the account exists; only real failures show.
            if (error == null || error == AuthError.WRONG_CREDENTIALS) {
                _state.update { it.copy(isLoading = false, mode = AuthMode.RESET_SENT, sentTo = s.email.trim()) }
            } else {
                showError(error)
            }
        }
    }

    // ─── Check your inbox ──────────────────────────────────────────────────

    fun checkVerified() {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null, info = null) }
            authRepository.reloadEmailVerified().fold(
                onSuccess = { verified ->
                    _state.update {
                        if (verified) it.copy(isLoading = false, isLoggedIn = true)
                        else it.copy(isLoading = false, info = AuthInfo.NOT_VERIFIED_YET)
                    }
                },
                onFailure = { e -> fail(e) }
            )
        }
    }

    fun resendVerification() {
        if (!cooldown.canResend()) return
        viewModelScope.launch {
            _state.update { it.copy(error = null, info = null) }
            authRepository.sendEmailVerification().fold(
                onSuccess = {
                    cooldown.markSent()
                    _state.update { it.copy(info = AuthInfo.VERIFICATION_RESENT) }
                    startCooldownTicker()
                },
                onFailure = { e -> fail(e) }
            )
        }
    }

    fun continueWithoutVerifying() = _state.update { it.copy(isLoggedIn = true) }

    /** "Use a different email": signs out and goes back to Create account. */
    fun useDifferentEmail() {
        viewModelScope.launch {
            authRepository.signOut()
            tickJob?.cancel()
            _state.update { LoginState(mode = AuthMode.CREATE_ACCOUNT, name = it.name) }
        }
    }

    private fun startCooldownTicker() {
        tickJob?.cancel()
        tickJob = viewModelScope.launch {
            while (true) {
                val left = cooldown.remainingSeconds()
                _state.update { it.copy(resendSecondsLeft = left) }
                if (left == 0) break
                delay(1_000)
            }
        }
    }

    // ─── Errors ────────────────────────────────────────────────────────────

    private fun fail(e: Throwable) = showError(AuthError.from(e))

    fun showError(error: AuthError) {
        Analytics.error(error.name.lowercase(), "sign_in")
        _state.update { it.copy(isLoading = false, error = error, info = null) }
    }

    fun clearError() = _state.update { it.copy(error = null) }

    /** Stops the spinner without a message (e.g. the user closed the Google sheet). */
    fun cancelLoading() = _state.update { it.copy(isLoading = false) }

    fun startLoading() = _state.update { it.copy(isLoading = true, error = null) }

    companion object {
        const val RESEND_SECONDS = 60
    }
}
