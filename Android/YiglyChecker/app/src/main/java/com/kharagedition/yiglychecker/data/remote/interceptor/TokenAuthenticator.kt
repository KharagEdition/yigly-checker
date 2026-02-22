package com.kharagedition.yiglychecker.data.remote.interceptor

import com.kharagedition.yiglychecker.data.local.TokenManager
import com.google.gson.Gson
import okhttp3.Authenticator
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Authenticator that handles 401 responses by attempting to refresh the access token.
 * If refresh fails, tokens are cleared and the original 401 is propagated.
 */
@Singleton
class TokenAuthenticator @Inject constructor(
    private val tokenManager: TokenManager,
    private val gson: Gson
) : Authenticator {

    override fun authenticate(route: Route?, response: Response): Request? {
        // Only handle 401 responses
        if (response.code != 401) {
            return null
        }

        // Get the refresh token
        val refreshToken = tokenManager.getRefreshToken()
        if (refreshToken == null) {
            // No refresh token available, clear everything
            tokenManager.clearTokens()
            return null
        }

        // Make a direct OkHttp call to refresh endpoint to avoid circular dependency with Retrofit
        // Use a separate OkHttpClient without interceptors to avoid infinite loops
        val refreshClient = OkHttpClient.Builder()
            .build()

        val jsonBody = gson.toJson(mapOf("refreshToken" to refreshToken))
        val mediaType = "application/json".toMediaType()
        val requestBody = jsonBody.toRequestBody(mediaType)

        val refreshRequest = Request.Builder()
            .url("${BASE_URL}auth/refresh")
            .post(requestBody)
            .build()

        try {
            val refreshResponse = refreshClient.newCall(refreshRequest).execute()

            if (refreshResponse.isSuccessful) {
                val responseBody = refreshResponse.body?.string()
                if (responseBody != null) {
                    val parsed = gson.fromJson(responseBody, Map::class.java)

                    @Suppress("UNCHECKED_CAST")
                    val data = parsed["data"] as? Map<String, String>

                    val newAccessToken = data?.get("accessToken")

                    if (newAccessToken != null) {
                        // Save the new access token
                        tokenManager.saveTokens(newAccessToken, refreshToken)

                        // Retry the original request with the new token
                        return response.request.newBuilder()
                            .header("Authorization", "Bearer $newAccessToken")
                            .build()
                    }
                }
            }

            // Refresh failed - clear tokens
            tokenManager.clearTokens()
            return null
        } catch (e: Exception) {
            // Network error during refresh - clear tokens
            tokenManager.clearTokens()
            return null
        }
    }

    companion object {
        // Must match YiglyCheckerApi.BASE_URL
        private const val BASE_URL = "https://yiglychecker-api-730775765637.asia-south1.run.app/v1/"
    }
}
