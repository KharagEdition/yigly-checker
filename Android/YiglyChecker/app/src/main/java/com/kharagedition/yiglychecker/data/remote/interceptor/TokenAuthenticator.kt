package com.kharagedition.yiglychecker.data.remote.interceptor

import com.kharagedition.yiglychecker.data.local.AuthTokenStore
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.yiglyDefaults
import com.kharagedition.yiglychecker.utils.AppConstant
import com.google.gson.Gson
import okhttp3.Authenticator
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Authenticator that handles 401 responses by refreshing the access token once and retrying.
 *
 * - One refresh at a time for the whole process (the app, the accessibility service, the keyboard
 *   and analytics each build their own client): a request that waited while another one refreshed
 *   retries with the new token instead of refreshing again.
 * - A refresh token in the response (rotation) replaces the stored one.
 * - The session is cleared only when the server rejects the refresh token (401 or 403). A timeout,
 *   no network or a 5xx keeps the tokens, so a flaky connection does not sign the user out.
 * - A request is retried at most once; a second 401 is returned to the caller.
 */
@Singleton
class TokenAuthenticator internal constructor(
    private val tokens: AuthTokenStore,
    private val gson: Gson,
    private val refreshUrl: () -> String,
    private val refreshClient: OkHttpClient
) : Authenticator {

    @Inject
    constructor(tokenManager: TokenManager, gson: Gson) :
        this(tokenManager, gson, { "${AppConstant.BASE_URL}auth/refresh" }, defaultRefreshClient)

    override fun authenticate(route: Route?, response: Response): Request? {
        if (response.code != 401) return null
        // This response already answers a retry with a refreshed token: give up.
        if (response.priorResponse != null) return null

        val attemptsSeen = attempts
        synchronized(LOCK) {
            val sent = response.request.header("Authorization")?.removePrefix("Bearer ")
            val current = tokens.getAccessToken()
            // Another request refreshed while this one waited.
            if (current != null && current != sent) return withToken(response, current)
            // A refresh this request waited for just failed (no network): don't queue another one.
            if (attempts != attemptsSeen && lastAttemptFailed) return null

            val refreshToken = tokens.getRefreshToken()
            if (refreshToken == null) {
                tokens.clearTokens()
                return null
            }

            val result = refresh(refreshToken)
            lastAttemptFailed = result == RefreshResult.Failed
            attempts++
            return when (result) {
                is RefreshResult.Refreshed -> {
                    tokens.saveTokens(result.accessToken, result.refreshToken ?: refreshToken)
                    withToken(response, result.accessToken)
                }
                RefreshResult.Rejected -> {
                    // Only if nothing signed in again meanwhile.
                    if (tokens.getRefreshToken() == refreshToken) tokens.clearTokens()
                    null
                }
                RefreshResult.Failed -> null
            }
        }
    }

    private fun refresh(refreshToken: String): RefreshResult {
        val body = gson.toJson(mapOf("refreshToken" to refreshToken))
            .toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(refreshUrl()).post(body).build()
        return try {
            refreshClient.newCall(request).execute().use { r ->
                when {
                    r.code == 401 || r.code == 403 -> RefreshResult.Rejected
                    !r.isSuccessful -> RefreshResult.Failed
                    else -> parse(r.body?.string())
                }
            }
        } catch (e: Exception) {
            // Network error: keep the session, the next request tries again.
            RefreshResult.Failed
        }
    }

    private fun parse(body: String?): RefreshResult {
        val data = try {
            (gson.fromJson(body ?: return RefreshResult.Failed, Map::class.java)?.get("data") as? Map<*, *>)
        } catch (e: Exception) {
            null
        } ?: return RefreshResult.Failed
        val access = (data["accessToken"] as? String)?.takeIf { it.isNotBlank() } ?: return RefreshResult.Failed
        val rotated = (data["refreshToken"] as? String)?.takeIf { it.isNotBlank() }
        return RefreshResult.Refreshed(access, rotated)
    }

    private fun withToken(response: Response, token: String): Request =
        response.request.newBuilder().header("Authorization", "Bearer $token").build()

    private sealed interface RefreshResult {
        data class Refreshed(val accessToken: String, val refreshToken: String?) : RefreshResult
        /** The server refused the refresh token: the session is over. */
        data object Rejected : RefreshResult
        /** No answer, or an answer that says nothing about the token: try again later. */
        data object Failed : RefreshResult
    }

    private companion object {
        /** Shared by every instance: the Hilt client and the ones the services build. */
        val LOCK = Any()

        /** Refreshes tried so far, and whether the last one got no usable answer (guarded by [LOCK]). */
        @Volatile var attempts = 0
        @Volatile var lastAttemptFailed = false

        /**
         * No interceptors and no authenticator, so a refresh can never trigger another refresh. A
         * whole-call timeout bounds how long the lock (and every request waiting on it) is held.
         */
        val defaultRefreshClient: OkHttpClient by lazy {
            OkHttpClient.Builder()
                .yiglyDefaults(timeoutSeconds = null)
                .callTimeout(20, TimeUnit.SECONDS)
                .build()
        }
    }
}
