package com.kharagedition.yiglychecker.data.remote.interceptor

import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.local.AuthTokenStore
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * AND-5: the refresh runs once for parallel 401s, keeps a rotated refresh token, and signs the user
 * out only when the server rejects the refresh token. No network: the refresh client answers from
 * an interceptor.
 */
class TokenAuthenticatorTest {

    private class FakeStore(var access: String? = "old-access", var refresh: String? = "old-refresh") : AuthTokenStore {
        override fun saveTokens(accessToken: String, refreshToken: String) { access = accessToken; refresh = refreshToken }
        override fun getAccessToken() = access
        override fun getRefreshToken() = refresh
        override fun clearTokens() { access = null; refresh = null }
    }

    private val refreshCalls = AtomicInteger()

    /** A refresh endpoint that answers [code] with [body], or throws when [fail] is set. */
    private fun authenticator(
        store: AuthTokenStore,
        code: Int = 200,
        body: String = """{"success":true,"data":{"accessToken":"new-access"}}""",
        fail: Boolean = false,
        delayMillis: Long = 0
    ): TokenAuthenticator {
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            refreshCalls.incrementAndGet()
            if (delayMillis > 0) Thread.sleep(delayMillis)
            if (fail) throw IOException("timeout")
            Response.Builder()
                .request(chain.request())
                .protocol(Protocol.HTTP_1_1)
                .code(code)
                .message("x")
                .body(body.toResponseBody("application/json".toMediaType()))
                .build()
        }.build()
        return TokenAuthenticator(store, Gson(), { "http://localhost.test/v1/auth/refresh" }, client)
    }

    private fun unauthorized(token: String? = "old-access"): Response {
        val request = Request.Builder().url("http://localhost.test/v1/check")
            .apply { if (token != null) header("Authorization", "Bearer $token") }
            .build()
        return Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(401).message("Unauthorized").build()
    }

    @Test
    fun refreshesAndRetriesWithTheNewToken() {
        val store = FakeStore()
        val retry = authenticator(store).authenticate(null, unauthorized())

        assertEquals("Bearer new-access", retry?.header("Authorization"))
        assertEquals("new-access", store.access)
        assertEquals("old-refresh", store.refresh)
    }

    @Test
    fun savesRotatedRefreshToken() {
        val store = FakeStore()
        authenticator(store, body = """{"data":{"accessToken":"new-access","refreshToken":"new-refresh"}}""")
            .authenticate(null, unauthorized())

        assertEquals("new-refresh", store.refresh)
    }

    @Test
    fun concurrent401sRefreshOnce() {
        val store = FakeStore()
        val auth = authenticator(store, delayMillis = 200)
        val pool = Executors.newFixedThreadPool(4)
        val start = CountDownLatch(1)
        val results = (1..4).map {
            pool.submit<Request?> { start.await(); auth.authenticate(null, unauthorized()) }
        }
        start.countDown()
        val retries = results.map { it.get(5, TimeUnit.SECONDS) }
        pool.shutdown()

        assertEquals(1, refreshCalls.get())
        retries.forEach { assertEquals("Bearer new-access", it?.header("Authorization")) }
    }

    @Test
    fun requestsQueuedBehindAFailedRefreshDoNotEachRetryIt() {
        val store = FakeStore()
        val auth = authenticator(store, fail = true, delayMillis = 200)
        val pool = Executors.newFixedThreadPool(4)
        val start = CountDownLatch(1)
        val results = (1..4).map {
            pool.submit<Request?> { start.await(); auth.authenticate(null, unauthorized()) }
        }
        start.countDown()
        results.forEach { assertNull(it.get(5, TimeUnit.SECONDS)) }
        pool.shutdown()

        assertEquals(1, refreshCalls.get())
        assertEquals("old-refresh", store.refresh)
    }

    @Test
    fun networkErrorDuringRefreshKeepsTokens() {
        val store = FakeStore()
        assertNull(authenticator(store, fail = true).authenticate(null, unauthorized()))
        assertEquals("old-access", store.access)
        assertEquals("old-refresh", store.refresh)
    }

    @Test
    fun serverErrorDuringRefreshKeepsTokens() {
        val store = FakeStore()
        assertNull(authenticator(store, code = 503, body = "{}").authenticate(null, unauthorized()))
        assertEquals("old-refresh", store.refresh)
    }

    @Test
    fun unreadableRefreshAnswerKeepsTokens() {
        val store = FakeStore()
        assertNull(authenticator(store, body = "<html>proxy</html>").authenticate(null, unauthorized()))
        assertEquals("old-refresh", store.refresh)
    }

    @Test
    fun rejectedRefreshTokenSignsOut() {
        for (code in listOf(401, 403)) {
            val store = FakeStore()
            assertNull(authenticator(store, code = code, body = "{}").authenticate(null, unauthorized()))
            assertNull("$code", store.access)
            assertNull("$code", store.refresh)
        }
    }

    @Test
    fun secondUnauthorizedAfterRetryGivesUp() {
        val store = FakeStore(access = "new-access")
        val first = unauthorized("old-access")
        val second = unauthorized("new-access").newBuilder().priorResponse(first).build()

        assertNull(authenticator(store).authenticate(null, second))
        assertEquals(0, refreshCalls.get())
    }

    @Test
    fun requestThatWaitedUsesTheTokenAnotherRequestRefreshed() {
        val store = FakeStore(access = "fresh-from-other-request")
        val retry = authenticator(store).authenticate(null, unauthorized("old-access"))

        assertNotNull(retry)
        assertEquals("Bearer fresh-from-other-request", retry?.header("Authorization"))
        assertEquals(0, refreshCalls.get())
    }

    @Test
    fun noRefreshTokenSignsOut() {
        val store = FakeStore(refresh = null)
        assertNull(authenticator(store).authenticate(null, unauthorized()))
        assertNull(store.access)
        assertEquals(0, refreshCalls.get())
    }
}
