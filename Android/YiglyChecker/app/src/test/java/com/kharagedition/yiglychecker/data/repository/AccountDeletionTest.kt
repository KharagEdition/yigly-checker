package com.kharagedition.yiglychecker.data.repository

import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GetTokenResult
import com.google.firebase.auth.UserInfo
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.DeleteAccountData
import com.kharagedition.yiglychecker.data.remote.dto.DeleteAccountRequest
import com.kharagedition.yiglychecker.presentation.screens.profile.DeleteError
import com.kharagedition.yiglychecker.utils.AppConstant
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import kotlinx.coroutines.test.runTest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Response

/** AND-IOS-18: in-app account deletion with a fresh sign-in; AND-IOS-13 / AND-IOS-12 links. */
class AccountDeletionTest {

    private val auth: FirebaseAuth = mockk(relaxed = true)
    private val api: YiglyCheckerApi = mockk()
    private val tokens: TokenManager = mockk(relaxed = true)
    private val user: FirebaseUser = mockk(relaxed = true)
    private val credential: AuthCredential = mockk()
    private val body = slot<DeleteAccountRequest>()
    private lateinit var repo: AuthRepositoryImpl

    @Before
    fun setUp() {
        every { auth.currentUser } returns user
        every { user.reauthenticate(credential) } returns Tasks.forResult(null)
        val token: GetTokenResult = mockk { every { token } returns "fresh-id-token" }
        every { user.getIdToken(true) } returns Tasks.forResult(token)
        coEvery { api.deleteAccount(capture(body)) } returns Response.success(ApiResponse(success = true, data = DeleteAccountData(true)))
        repo = AuthRepositoryImpl(auth, api, tokens)
    }

    @Test
    fun `deletes with a fresh token, then signs out on this device`() = runTest {
        val result = repo.deleteAccount(credential)

        assertTrue(result.isSuccess)
        verify { user.reauthenticate(credential) }
        assertEquals("fresh-id-token", body.captured.firebaseToken)
        verify { tokens.clearTokens() }
        verify { auth.signOut() }
    }

    @Test
    fun `reauth required keeps the user signed in and says so`() = runTest {
        coEvery { api.deleteAccount(any()) } returns Response.error(
            401, """{"success":false,"error":{"code":"REAUTH_REQUIRED","message":"Please sign in again"}}""".toResponseBody("application/json".toMediaType())
        )

        val result = repo.deleteAccount(credential)

        val e = result.exceptionOrNull() as AccountDeletionException
        assertEquals(401, e.status)
        assertEquals("REAUTH_REQUIRED", e.code)
        assertEquals(DeleteError.REAUTH, DeleteError.from(e))
        verify(exactly = 0) { auth.signOut() }
        verify(exactly = 0) { tokens.clearTokens() }
    }

    @Test
    fun `a failed re-sign-in sends nothing`() = runTest {
        every { user.reauthenticate(credential) } returns Tasks.forException(java.io.IOException("offline"))

        val result = repo.deleteAccount(credential)

        assertTrue(result.isFailure)
        assertEquals(DeleteError.NETWORK, DeleteError.from(result.exceptionOrNull()!!))
        coVerify(exactly = 0) { api.deleteAccount(any()) }
    }

    @Test
    fun `server error is reported, not taken as deleted`() = runTest {
        coEvery { api.deleteAccount(any()) } returns Response.error(500, "oops".toResponseBody("text/plain".toMediaType()))
        val result = repo.deleteAccount(credential)
        assertEquals(DeleteError.OTHER, DeleteError.from(result.exceptionOrNull()!!))
        verify(exactly = 0) { auth.signOut() }
    }

    @Test
    fun `sign-in provider comes from Firebase provider data`() {
        val google: UserInfo = mockk { every { providerId } returns "google.com" }
        val password: UserInfo = mockk { every { providerId } returns "password" }
        every { user.providerData } returns listOf(password)
        assertEquals(SignInProvider.EMAIL, repo.signInProvider())
        every { user.providerData } returns listOf(password, google)
        assertEquals(SignInProvider.GOOGLE, repo.signInProvider())
        assertEquals(SignInProvider.UNKNOWN, SignInProvider.of(listOf("firebase")))
    }

    @Test
    fun `upgrade goes to the website's pricing and support has one address, as on iOS`() {
        assertEquals("https://yiglychecker.kharagedition.com/#pricing", AppConstant.PricingUrl)
        assertEquals("support@yiglychecker.com", AppConstant.SUPPORT_EMAIL)
    }
}
