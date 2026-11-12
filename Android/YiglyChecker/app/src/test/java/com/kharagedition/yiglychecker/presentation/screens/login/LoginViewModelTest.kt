package com.kharagedition.yiglychecker.presentation.screens.login

import com.google.firebase.auth.FirebaseUser
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LoginViewModelTest {

    private val repo: AuthRepository = mockk(relaxed = true)
    private val user: FirebaseUser = mockk(relaxed = true)
    private lateinit var vm: LoginViewModel
    private var now = 0L

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        every { repo.getCurrentUser() } returns null
        every { user.email } returns "pema@example.com"
        vm = LoginViewModel(repo)
        vm.cooldown = ResendCooldown(60) { now }
    }

    @After
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun `invalid form shows the error and calls nothing`() {
        vm.setMode(AuthMode.CREATE_ACCOUNT)
        vm.onNameChange("Pema")
        vm.onEmailChange("pema@example.com")
        vm.onPasswordChange("short")
        vm.createAccount()
        assertEquals(AuthError.WEAK_PASSWORD, vm.state.value.error)
        coVerify(exactly = 0) { repo.createAccount(any(), any(), any()) }
    }

    @Test
    fun `sign up passes the trimmed name and opens Check your inbox`() {
        coEvery { repo.createAccount(any(), any(), any()) } returns Result.success(user)
        vm.setMode(AuthMode.CREATE_ACCOUNT)
        vm.onNameChange("  Pema Dolma ")
        vm.onEmailChange(" pema@example.com")
        vm.onPasswordChange("longenough")
        vm.createAccount()

        coVerify { repo.createAccount("Pema Dolma", "pema@example.com", "longenough") }
        val s = vm.state.value
        assertEquals(AuthMode.CHECK_INBOX, s.mode)
        assertEquals("pema@example.com", s.sentTo)
        assertEquals(60, s.resendSecondsLeft)
        assertFalse(s.isLoggedIn)
    }

    @Test
    fun `resend is ignored during the cooldown and works after`() {
        coEvery { repo.createAccount(any(), any(), any()) } returns Result.success(user)
        coEvery { repo.sendEmailVerification() } returns Result.success(Unit)
        vm.setMode(AuthMode.CREATE_ACCOUNT)
        vm.onNameChange("Pema"); vm.onEmailChange("pema@example.com"); vm.onPasswordChange("longenough")
        vm.createAccount()

        vm.resendVerification()
        coVerify(exactly = 0) { repo.sendEmailVerification() }

        now += 60_000
        vm.resendVerification()
        coVerify(exactly = 1) { repo.sendEmailVerification() }
        assertEquals(AuthInfo.VERIFICATION_RESENT, vm.state.value.info)
    }

    @Test
    fun `firebase error becomes the spec message`() {
        coEvery { repo.signInWithEmail(any(), any()) } returns
            Result.failure(authException("ERROR_INVALID_CREDENTIAL"))
        vm.onEmailChange("pema@example.com")
        vm.onPasswordChange("whatever")
        vm.signInWithEmail()
        assertEquals(AuthError.WRONG_CREDENTIALS, vm.state.value.error)
        assertFalse(vm.state.value.isLoading)
    }

    @Test
    fun `I've verified continues only when verified`() {
        coEvery { repo.reloadEmailVerified() } returns Result.success(false)
        vm.checkVerified()
        assertEquals(AuthInfo.NOT_VERIFIED_YET, vm.state.value.info)
        assertFalse(vm.state.value.isLoggedIn)

        coEvery { repo.reloadEmailVerified() } returns Result.success(true)
        vm.checkVerified()
        assertTrue(vm.state.value.isLoggedIn)
    }

    @Test
    fun `reset shows the same confirmation when no account exists`() {
        coEvery { repo.sendPasswordReset(any()) } returns
            Result.failure(authException("ERROR_USER_NOT_FOUND"))
        vm.setMode(AuthMode.FORGOT_PASSWORD)
        vm.onEmailChange("nobody@example.com")
        vm.sendPasswordReset()
        assertEquals(AuthMode.RESET_SENT, vm.state.value.mode)
        assertEquals("nobody@example.com", vm.state.value.sentTo)
    }
}
