package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.firestore.FirebaseFirestore
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.LoginRequest
import kotlinx.coroutines.tasks.await
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AuthRepositoryImpl @Inject constructor(
    private val firebaseAuth: FirebaseAuth,
    private val firestore: FirebaseFirestore,
    private val api: YiglyCheckerApi,
    private val tokenManager: TokenManager
) : AuthRepository {

    override suspend fun signInWithGoogle(credential: AuthCredential): Result<FirebaseUser> {
        return try {
            val authResult = firebaseAuth.signInWithCredential(credential).await()
            val user = authResult.user
            if (user != null) {
                // Authenticate with backend after Firebase success
                authenticateWithBackend()
                Result.success(user)
            } else {
                Result.failure(Exception("Authentication failed: User is null"))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override suspend fun signOut(): Result<Unit> {
        return try {
            signOutFromBackend()
            firestore.clearPersistence().await()
            firestore.terminate().await()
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

    override suspend fun authenticateWithBackend(): Result<Unit> {
        return try {
            val currentUser = firebaseAuth.currentUser
                ?: return Result.failure(Exception("No Firebase user"))

            val idToken = currentUser.getIdToken(true).await()?.token
                ?: return Result.failure(Exception("Failed to get Firebase ID token"))

            val response = api.login(LoginRequest(firebaseToken = idToken))

            if (response.isSuccessful && response.body()?.success == true) {
                val data = response.body()?.data
                if (data != null) {
                    tokenManager.saveTokens(data.accessToken, data.refreshToken)
                    Result.success(Unit)
                } else {
                    Result.failure(Exception("Backend returned empty data"))
                }
            } else {
                val errorBody = response.errorBody()?.string()
                Result.failure(Exception("Backend login failed: $errorBody"))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override fun hasValidBackendToken(): Boolean = tokenManager.getAccessToken() != null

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
