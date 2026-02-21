package com.kharagedition.yiglychecker.data.remote.interceptor

import com.kharagedition.yiglychecker.data.local.TokenManager
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Interceptor that adds the Authorization: Bearer <token> header to all requests.
 * If no token is stored, the request proceeds without the header (for login/refresh endpoints).
 */
@Singleton
class AuthInterceptor @Inject constructor(
    private val tokenManager: TokenManager
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val originalRequest = chain.request()

        // Get the current access token
        val token = tokenManager.getAccessToken()

        // If token exists, add Authorization header
        val requestWithAuth = if (token != null) {
            originalRequest.newBuilder()
                .header("Authorization", "Bearer $token")
                .build()
        } else {
            originalRequest
        }

        return chain.proceed(requestWithAuth)
    }
}
