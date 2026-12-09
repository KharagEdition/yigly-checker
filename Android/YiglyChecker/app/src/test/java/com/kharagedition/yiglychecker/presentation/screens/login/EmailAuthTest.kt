package com.kharagedition.yiglychecker.presentation.screens.login

import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
import com.kharagedition.yiglychecker.R
import io.mockk.mockk
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

class AuthErrorMappingTest {

    @Test
    fun `wrong credential codes never say which part was wrong`() {
        listOf("ERROR_INVALID_CREDENTIAL", "ERROR_WRONG_PASSWORD", "ERROR_USER_NOT_FOUND", "ERROR_INVALID_LOGIN_CREDENTIALS")
            .forEach { assertEquals(it, AuthError.WRONG_CREDENTIALS, AuthError.fromCode(it)) }
    }

    @Test
    fun `android codes map to the spec errors`() {
        assertEquals(AuthError.EMAIL_IN_USE, AuthError.fromCode("ERROR_EMAIL_ALREADY_IN_USE"))
        assertEquals(AuthError.WEAK_PASSWORD, AuthError.fromCode("ERROR_WEAK_PASSWORD"))
        assertEquals(AuthError.INVALID_EMAIL, AuthError.fromCode("ERROR_INVALID_EMAIL"))
        assertEquals(AuthError.TOO_MANY_REQUESTS, AuthError.fromCode("ERROR_TOO_MANY_REQUESTS"))
        assertEquals(AuthError.NETWORK, AuthError.fromCode("ERROR_NETWORK_REQUEST_FAILED"))
        assertEquals(AuthError.USER_DISABLED, AuthError.fromCode("ERROR_USER_DISABLED"))
        assertEquals(AuthError.UNKNOWN, AuthError.fromCode("ERROR_SOMETHING_NEW"))
        assertEquals(AuthError.UNKNOWN, AuthError.fromCode(null))
    }

    @Test
    fun `web codes map the same way`() {
        assertEquals(AuthError.WRONG_CREDENTIALS, AuthError.fromCode("auth/invalid-credential"))
        assertEquals(AuthError.EMAIL_IN_USE, AuthError.fromCode("auth/email-already-in-use"))
        assertEquals(AuthError.NETWORK, AuthError.fromCode("auth/network-request-failed"))
    }

    @Test
    fun `exceptions map by type and code`() {
        assertEquals(AuthError.NETWORK, AuthError.from(mockk<FirebaseNetworkException>()))
        assertEquals(AuthError.NETWORK, AuthError.from(IOException("timeout")))
        assertEquals(AuthError.TOO_MANY_REQUESTS, AuthError.from(mockk<FirebaseTooManyRequestsException>()))
        assertEquals(AuthError.EMAIL_IN_USE, AuthError.from(authException("ERROR_EMAIL_ALREADY_IN_USE")))
        assertEquals(AuthError.USER_DISABLED, AuthError.from(authException("ERROR_USER_DISABLED")))
        assertEquals(AuthError.UNKNOWN, AuthError.from(IllegalStateException("backend")))
    }

    @Test
    fun `each error shows its spec message`() {
        assertEquals(R.string.s_err_wrong_credentials, AuthError.WRONG_CREDENTIALS.messageRes)
        assertEquals(R.string.s_err_email_in_use, AuthError.EMAIL_IN_USE.messageRes)
        assertEquals(R.string.s_err_weak_password, AuthError.WEAK_PASSWORD.messageRes)
        assertEquals(R.string.s_err_invalid_email, AuthError.INVALID_EMAIL.messageRes)
        assertEquals(R.string.s_err_too_many_requests, AuthError.TOO_MANY_REQUESTS.messageRes)
        assertEquals(R.string.s_err_network, AuthError.NETWORK.messageRes)
        assertEquals(R.string.s_err_user_disabled, AuthError.USER_DISABLED.messageRes)
        assertEquals(R.string.s_err_google_no_account, AuthError.GOOGLE_NO_ACCOUNT.messageRes)
    }
}

class SignInValidationTest {

    @Test
    fun `email format`() {
        assertTrue(SignInValidation.isValidEmail("pema@example.com"))
        assertTrue(SignInValidation.isValidEmail("  pema.d+tag@mail.example.org "))
        assertFalse(SignInValidation.isValidEmail(""))
        assertFalse(SignInValidation.isValidEmail("pema"))
        assertFalse(SignInValidation.isValidEmail("pema@example"))
        assertFalse(SignInValidation.isValidEmail("pe ma@example.com"))
        assertFalse(SignInValidation.isValidEmail("@example.com"))
    }

    @Test
    fun `sign in needs a valid email and a password`() {
        assertEquals(AuthError.INVALID_EMAIL, SignInValidation.signIn("nope", "secret"))
        assertEquals(AuthError.PASSWORD_REQUIRED, SignInValidation.signIn("a@b.co", ""))
        assertNull(SignInValidation.signIn("a@b.co", "x"))
    }

    @Test
    fun `create account needs a name, a valid email and 8 characters`() {
        assertEquals(AuthError.NAME_REQUIRED, SignInValidation.createAccount("  ", "a@b.co", "12345678"))
        assertEquals(AuthError.INVALID_EMAIL, SignInValidation.createAccount("Pema", "a@b", "12345678"))
        assertEquals(AuthError.WEAK_PASSWORD, SignInValidation.createAccount("Pema", "a@b.co", "1234567"))
        assertNull(SignInValidation.createAccount("Pema", "a@b.co", "12345678"))
    }

    @Test
    fun `reset needs a valid email`() {
        assertEquals(AuthError.INVALID_EMAIL, SignInValidation.resetPassword("x"))
        assertNull(SignInValidation.resetPassword("a@b.co"))
    }
}

class ResendCooldownTest {

    private var now = 1_000_000L
    private val cooldown = ResendCooldown(seconds = 60, now = { now })

    @Test
    fun `allowed before anything was sent`() {
        assertTrue(cooldown.canResend())
        assertEquals(0, cooldown.remainingSeconds())
    }

    @Test
    fun `blocked for 60 seconds after a send`() {
        cooldown.markSent()
        assertFalse(cooldown.canResend())
        assertEquals(60, cooldown.remainingSeconds())

        now += 1
        assertEquals(60, cooldown.remainingSeconds()) // rounds up
        now += 29_999
        assertEquals(30, cooldown.remainingSeconds())
        now += 29_999
        assertEquals(1, cooldown.remainingSeconds())
        assertFalse(cooldown.canResend())
        now += 1
        assertEquals(0, cooldown.remainingSeconds())
        assertTrue(cooldown.canResend())
    }

    @Test
    fun `each send restarts the wait`() {
        cooldown.markSent()
        now += 60_000
        assertTrue(cooldown.canResend())
        cooldown.markSent()
        assertEquals(60, cooldown.remainingSeconds())
    }
}
