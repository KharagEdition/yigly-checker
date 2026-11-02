package com.kharagedition.yiglychecker.data.repository

import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.AuthResult
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GetTokenResult
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.firestore.FirebaseFirestore
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.LoginRequest
import com.kharagedition.yiglychecker.data.remote.dto.LoginResponseData
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Response

class AuthRepositoryImplTest {

    private val auth: FirebaseAuth = mockk(relaxed = true)
    private val api: YiglyCheckerApi = mockk()
    private val tokens: TokenManager = mockk(relaxed = true)
    private val user: FirebaseUser = mockk(relaxed = true)
    private val request = slot<LoginRequest>()
    private lateinit var repo: AuthRepositoryImpl

    @Before
    fun setUp() {
        val authResult: AuthResult = mockk { every { user } returns this@AuthRepositoryImplTest.user }
        val token: GetTokenResult = mockk { every { token } returns "firebase-id-token" }
        every { auth.currentUser } returns user
        every { auth.createUserWithEmailAndPassword(any(), any()) } returns Tasks.forResult(authResult)
        every { auth.signInWithEmailAndPassword(any(), any()) } returns Tasks.forResult(authResult)
        every { user.getIdToken(true) } returns Tasks.forResult(token)
        every { user.updateProfile(any()) } returns Tasks.forResult(null)
        every { user.sendEmailVerification() } returns Tasks.forResult(null)
        coEvery { api.login(capture(request)) } returns
            Response.success(ApiResponse(success = true, data = LoginResponseData("access", "refresh")))

        repo = AuthRepositoryImpl(auth, mockk<FirebaseFirestore>(relaxed = true), api, tokens)
        repo.displayNameChange = { mockk<UserProfileChangeRequest>() }
    }

    @Test
    fun `sign up sets the name, sends verification and gives the backend the name`() = runTest {
        var nameSet: String? = null
        repo.displayNameChange = { nameSet = it; mockk() }

        val result = repo.createAccount("  Pema Dolma ", " pema@example.com ", "longenough")

        assertTrue(result.isSuccess)
        verify { auth.createUserWithEmailAndPassword("pema@example.com", "longenough") }
        assertEquals("Pema Dolma", nameSet)
        verify { user.sendEmailVerification() }
        coVerify { api.login(any()) }
        assertEquals("firebase-id-token", request.captured.firebaseToken)
        assertEquals("Pema Dolma", request.captured.name)
        verify { tokens.saveTokens("access", "refresh") }
    }

    @Test
    fun `email sign in sends no name`() = runTest {
        val result = repo.signInWithEmail("pema@example.com", "secret")
        assertTrue(result.isSuccess)
        assertNull(request.captured.name)
    }

    @Test
    fun `backend failure fails the sign up`() = runTest {
        coEvery { api.login(any()) } throws java.io.IOException("offline")
        val result = repo.createAccount("Pema", "pema@example.com", "longenough")
        assertTrue(result.isFailure)
    }
}
