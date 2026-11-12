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

        val original = chain.request()
        val request = original.newBuilder()
            // Skip ngrok's browser-warning interstitial, only when a debug build talks to an ngrok tunnel.
            .apply { if (isNgrokHost(original.url.host)) header(NGROK_HEADER, "true") }
            .apply { if (token != null) header("Authorization", "Bearer $token") }
            .build()

        return chain.proceed(request)
    }

    companion object {
        const val NGROK_HEADER = "ngrok-skip-browser-warning"

        private val NGROK_DOMAINS = listOf("ngrok.io", "ngrok.app", "ngrok-free.app", "ngrok.dev", "ngrok-free.dev")

        fun isNgrokHost(host: String): Boolean =
            NGROK_DOMAINS.any { host == it || host.endsWith(".$it") }
    }
}
