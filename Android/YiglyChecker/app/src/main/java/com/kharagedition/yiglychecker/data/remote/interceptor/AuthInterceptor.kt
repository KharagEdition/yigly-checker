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
        val token = tokenManager.getAccessToken()

        val request = chain.request().newBuilder()
            // Skip ngrok's browser-warning interstitial for non-browser HTTP clients.
            // Ignored by production servers — safe to leave in permanently.
            .header("ngrok-skip-browser-warning", "true")
            .apply { if (token != null) header("Authorization", "Bearer $token") }
            .build()

        return chain.proceed(request)
    }
}
