package com.kharagedition.yiglychecker.presentation.screens.login

import androidx.annotation.StringRes
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
import com.google.firebase.auth.FirebaseAuthException
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.repository.BackendAuthException
import java.io.IOException

/**
 * What went wrong while signing in, mapped from Firebase error codes to the messages in
 * docs/design/SIGN_IN.md ("Error messages"). The screen shows [messageRes] in one notice line.
 */
enum class AuthError(@StringRes val messageRes: Int) {
    WRONG_CREDENTIALS(R.string.s_err_wrong_credentials),
    EMAIL_IN_USE(R.string.s_err_email_in_use),
    WEAK_PASSWORD(R.string.s_err_weak_password),
    INVALID_EMAIL(R.string.s_err_invalid_email),
    TOO_MANY_REQUESTS(R.string.s_err_too_many_requests),
    NETWORK(R.string.s_err_network),
    USER_DISABLED(R.string.s_err_user_disabled),
    NAME_REQUIRED(R.string.s_err_name_required),
    PASSWORD_REQUIRED(R.string.s_err_password_required),
    GOOGLE_NO_ACCOUNT(R.string.s_err_google_no_account),
    SESSION_EXPIRED(R.string.s_err_session_expired),
    UNKNOWN(R.string.s_err_unknown);

    companion object {
        /**
         * Android Firebase codes (`FirebaseAuthException.errorCode`). The web names
         * (`auth/invalid-credential`, …) are accepted too so one table serves every platform.
         */
        fun fromCode(code: String?): AuthError {
            val c = code?.trim()?.uppercase()?.removePrefix("AUTH/")?.removePrefix("ERROR_")?.replace('-', '_')
            return when (c) {
                "INVALID_CREDENTIAL", "WRONG_PASSWORD", "USER_NOT_FOUND", "INVALID_LOGIN_CREDENTIALS" -> WRONG_CREDENTIALS
                "EMAIL_ALREADY_IN_USE", "CREDENTIAL_ALREADY_IN_USE" -> EMAIL_IN_USE
                "WEAK_PASSWORD" -> WEAK_PASSWORD
                "INVALID_EMAIL", "MISSING_EMAIL" -> INVALID_EMAIL
                "TOO_MANY_REQUESTS" -> TOO_MANY_REQUESTS
                "NETWORK_REQUEST_FAILED" -> NETWORK
                "USER_DISABLED" -> USER_DISABLED
                else -> UNKNOWN
            }
        }

        fun from(t: Throwable): AuthError = when (t) {
            is FirebaseNetworkException, is IOException -> NETWORK
            is FirebaseTooManyRequestsException -> TOO_MANY_REQUESTS
            is FirebaseAuthException -> fromCode(t.errorCode)
            is BackendAuthException -> if (t.code == "ACCOUNT_SUSPENDED") USER_DISABLED else UNKNOWN
            else -> UNKNOWN
        }
    }
}

/** Form checks done before calling Firebase. Each returns the first problem, or null. */
object SignInValidation {
    const val MIN_PASSWORD = 8
    private val EMAIL = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$")

    fun isValidEmail(email: String): Boolean = EMAIL.matches(email.trim())

    fun signIn(email: String, password: String): AuthError? = when {
        !isValidEmail(email) -> AuthError.INVALID_EMAIL
        password.isEmpty() -> AuthError.PASSWORD_REQUIRED
        else -> null
    }

    fun createAccount(name: String, email: String, password: String): AuthError? = when {
        name.isBlank() -> AuthError.NAME_REQUIRED
        !isValidEmail(email) -> AuthError.INVALID_EMAIL
        password.length < MIN_PASSWORD -> AuthError.WEAK_PASSWORD
        else -> null
    }

    fun resetPassword(email: String): AuthError? = if (isValidEmail(email)) null else AuthError.INVALID_EMAIL
}

/** "Resend email" is disabled for [seconds] after each send. */
class ResendCooldown(
    private val seconds: Int = 60,
    private val now: () -> Long = System::currentTimeMillis
) {
    private var sentAt: Long? = null

    fun markSent() {
        sentAt = now()
    }

    /** Whole seconds until Resend is allowed again; 0 when it is. */
    fun remainingSeconds(): Int {
        val at = sentAt ?: return 0
        val leftMs = seconds * 1000L - (now() - at)
        return if (leftMs <= 0) 0 else ((leftMs + 999) / 1000).toInt()
    }

    fun canResend(): Boolean = remainingSeconds() == 0
}
