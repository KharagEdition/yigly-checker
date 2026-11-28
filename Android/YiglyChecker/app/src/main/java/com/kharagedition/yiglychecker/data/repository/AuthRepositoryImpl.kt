package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.UserProfileChangeRequest
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.local.AccountData
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.DeleteAccountRequest
import com.kharagedition.yiglychecker.data.remote.dto.LoginRequest
import kotlinx.coroutines.tasks.await
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AuthRepositoryImpl @Inject constructor(
    private val firebaseAuth: FirebaseAuth,
    private val api: YiglyCheckerApi,
    private val tokenManager: TokenManager
) : AuthRepository {

    override suspend fun signInWithGoogle(credential: AuthCredential): Result<FirebaseUser> = runCatchingSuspend {
        val user = firebaseAuth.signInWithCredential(credential).await().user
            ?: throw IllegalStateException("Authentication failed: User is null")
        backendOrSignOut()
        user
    }

    override suspend fun signInWithEmail(email: String, password: String): Result<FirebaseUser> = runCatchingSuspend {
        val user = firebaseAuth.signInWithEmailAndPassword(email.trim(), password).await().user
            ?: throw IllegalStateException("Authentication failed: User is null")
        backendOrSignOut()
        user
    }

    /**
     * The server decides who may use the app (it refuses suspended accounts with 403
     * ACCOUNT_SUSPENDED). If it refuses, or cannot be reached, sign-in fails and Firebase is
     * signed out again so no half-signed-in user is left behind.
     */
    private suspend fun backendOrSignOut() {
        authenticateWithBackend().onFailure { e ->
            firebaseAuth.signOut()
            tokenManager.clearTokens()
            throw e
        }
    }

    override suspend fun createAccount(name: String, email: String, password: String): Result<FirebaseUser> = runCatchingSuspend {
        val cleanName = name.trim()
        val user = firebaseAuth.createUserWithEmailAndPassword(email.trim(), password).await().user
            ?: throw IllegalStateException("Account creation failed: User is null")
        // The name and the verification email are best effort: the account exists either way.
        runCatching { user.updateProfile(displayNameChange(cleanName)).await() }
        runCatching { user.sendEmailVerification().await() }
        authenticateWithBackend(name = cleanName).getOrThrow()
        user
    }

    override suspend fun sendPasswordReset(email: String): Result<Unit> = runCatchingSuspend {
        firebaseAuth.sendPasswordResetEmail(email.trim()).await()
        Unit
    }

    override suspend fun sendEmailVerification(): Result<Unit> = runCatchingSuspend {
        val user = firebaseAuth.currentUser ?: throw IllegalStateException("No Firebase user")
        user.sendEmailVerification().await()
        Unit
    }

    override suspend fun reloadEmailVerified(): Result<Boolean> = runCatchingSuspend {
        val user = firebaseAuth.currentUser ?: throw IllegalStateException("No Firebase user")
        user.reload().await()
        (firebaseAuth.currentUser ?: user).isEmailVerified
    }

    /** Separate so tests can avoid building the Parcelable request. */
    internal var displayNameChange: (String) -> UserProfileChangeRequest = { name ->
        UserProfileChangeRequest.Builder().setDisplayName(name).build()
    }

    private inline fun <T> runCatchingSuspend(block: () -> T): Result<T> =
        try {
            Result.success(block())
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }

    override suspend fun signOut(): Result<Unit> {
        Analytics.setUser(null)
        return try {
            signOutFromBackend()
            firebaseAuth.signOut()
            Result.success(Unit)
        } catch (e: Exception) {
            firebaseAuth.signOut()
            tokenManager.clearTokens()
            Result.failure(e)
        }
    }

    override fun getCurrentUser(): FirebaseUser? = firebaseAuth.currentUser

    override fun isUserLoggedIn(): Boolean =
        firebaseAuth.currentUser != null && tokenManager.getAccessToken() != null

    override suspend fun authenticateWithBackend(name: String?): Result<Unit> {
        return try {
            val currentUser = firebaseAuth.currentUser
                ?: return Result.failure(Exception("No Firebase user"))

            val idToken = currentUser.getIdToken(true).await()?.token
                ?: return Result.failure(Exception("Failed to get Firebase ID token"))

            val response = api.login(LoginRequest(firebaseToken = idToken, name = name?.trim()?.takeIf { it.isNotEmpty() }))

            if (response.isSuccessful && response.body()?.success == true) {
                val data = response.body()?.data
                if (data != null) {
                    tokenManager.saveTokens(data.accessToken, data.refreshToken)
                    data.user?.uid?.takeIf { it.isNotEmpty() }?.let(Analytics::setUser)
                    // The personal dictionary sends the words added while signed out, then reads the account's list.
                    AccountData.signedIn(data.user?.uid?.takeIf { it.isNotEmpty() })
                    Result.success(Unit)
                } else {
                    Result.failure(Exception("Backend returned empty data"))
                }
            } else {
                val code = BackendAuthException.codeFrom(response.errorBody()?.string())
                Result.failure(BackendAuthException(response.code(), code))
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override fun hasValidBackendToken(): Boolean = tokenManager.getAccessToken() != null

    override fun signInProvider(): SignInProvider =
        SignInProvider.of(firebaseAuth.currentUser?.providerData?.map { it.providerId }.orEmpty())

    override suspend fun deleteAccount(reauth: AuthCredential): Result<Unit> = runCatchingSuspend {
        val user = firebaseAuth.currentUser ?: throw IllegalStateException("No Firebase user")
        user.reauthenticate(reauth).await()
        val token = user.getIdToken(true).await()?.token ?: throw IllegalStateException("No Firebase token")
        val response = api.deleteAccount(DeleteAccountRequest(token))
        if (!response.isSuccessful || response.body()?.success != true) {
            val code = try {
                com.google.gson.Gson().fromJson(response.errorBody()?.string() ?: "", com.kharagedition.yiglychecker.data.remote.dto.ApiErrorBody::class.java)
                    ?.error?.code?.takeIf { it.isNotBlank() }
            } catch (_: com.google.gson.JsonParseException) {
                null
            }
            throw AccountDeletionException(response.code(), code)
        }
        // The account is gone: forget it on this device too (no logout call, the server has no session left).
        Analytics.setUser(null)
        tokenManager.clearTokens()
        firebaseAuth.signOut()
    }

    override suspend fun signOutFromBackend(): Result<Unit> {
        return try {
            if (hasValidBackendToken()) {
                api.logout()
            }
            tokenManager.clearTokens()
            Result.success(Unit)
        } catch (e: Exception) {
            tokenManager.clearTokens()
            Result.failure(e)
        }
    }
}

/**
 * The backend refused `POST /v1/auth/login`. [status] is the HTTP status and [code] the
 * server's error code (for example `ACCOUNT_SUSPENDED`), or null when the body had none.
 * The message carries no response body, so nothing the server sent ends up in logs.
 */
class BackendAuthException(val status: Int, val code: String?) :
    Exception("Backend login failed: HTTP $status${code?.let { " $it" } ?: ""}") {

    companion object {
        private val gson = com.google.gson.Gson()

        fun codeFrom(body: String?): String? = try {
            gson.fromJson(body ?: return null, com.kharagedition.yiglychecker.data.remote.dto.ApiErrorBody::class.java)
                ?.error?.code?.takeIf { it.isNotBlank() }
        } catch (_: com.google.gson.JsonParseException) {
            null
        }
    }
}
