package com.kharagedition.yiglychecker.data.remote

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import retrofit2.Response
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * Timeout plan step 1: users saw "Yigly took too long to answer" when a request got no answer (dead
 * connection, sleeping server). Every AI action now repeats once, silently, with the same
 * Idempotency-Key, and only for failures a repeat can fix. Virtual time: no network, no waiting.
 */
class AiCallRetryTest {

    private var keys = 0
    private val retry = AiCallRetry(newKey = { "key-${++keys}" })

    private fun ok(): Response<String> = Response.success("done")

    private fun error(status: Int, body: String = "{}"): Response<String> =
        Response.error(status, body.toResponseBody("application/json".toMediaType()))

    private fun aiError(status: Int, code: String) =
        error(status, """{"success":false,"error":{"code":"$code","message":"m","statusCode":$status}}""")

    /** Runs [send] with each answer in turn and returns the keys the attempts were sent with. */
    private suspend fun sendWith(vararg answers: () -> Response<String>, textLength: Int = 10): Pair<Result<Response<String>>, List<String>> {
        val sent = mutableListOf<String>()
        val result = runCatching {
            retry.send(textLength) { key ->
                sent += key
                answers[sent.size - 1]()
            }
        }
        return result to sent
    }

    // ── What repeats ─────────────────────────────────────────────────────────────

    @Test
    fun `no connection, a dropped connection and a time limit repeat once with the same key`() = runTest {
        for (e in listOf(ConnectException("refused"), UnknownHostException("dns"), SocketTimeoutException("read"), IOException("stream reset"))) {
            val (result, sent) = sendWith({ throw e }, { ok() })
            assertEquals("done", result.getOrThrow().body())
            assertEquals(2, sent.size)
            assertEquals(sent[0], sent[1])
        }
    }

    @Test
    fun `gateway errors 502 503 504 repeat once`() = runTest {
        for (status in listOf(502, 503, 504)) {
            val (result, sent) = sendWith({ error(status, "<html>Application error</html>") }, { ok() })
            assertTrue(result.getOrThrow().isSuccessful)
            assertEquals("status $status", 2, sent.size)
        }
    }

    @Test
    fun `a 5xx with an AI code repeats, a 5xx without one does not`() = runTest {
        for (code in AiCallRetry.AI_SLOW_CODES) {
            val (_, sent) = sendWith({ aiError(500, code) }, { ok() })
            assertEquals(code, 2, sent.size)
        }
        val (result, sent) = sendWith({ aiError(500, "INTERNAL_ERROR") }, { ok() })
        assertEquals(1, sent.size)
        assertEquals(500, result.getOrThrow().code())
    }

    @Test
    fun `4xx answers never repeat - sign-in, quota, validation, too long`() = runTest {
        val answers = listOf(
            error(400), error(401), error(403), error(413), error(422),
            aiError(429, "WORD_LIMIT_REACHED"),
            aiError(429, "AI_TIMEOUT"), // an AI code on a 4xx still does not repeat
        )
        for (answer in answers) {
            val (result, sent) = sendWith({ answer }, { fail("repeated ${answer.code()}"); ok() })
            assertEquals(1, sent.size)
            assertSame(answer, result.getOrThrow())
        }
    }

    @Test
    fun `other exceptions do not repeat`() = runTest {
        val (result, sent) = sendWith({ throw IllegalStateException("bad json") }, { ok() })
        assertEquals(1, sent.size)
        assertTrue(result.exceptionOrNull() is IllegalStateException)
    }

    @Test
    fun `a cancelled call is not repeated and the cancel goes through`() = runTest {
        val sent = mutableListOf<String>()
        try {
            retry.send<String>(10) { key -> sent += key; throw CancellationException("user closed the panel") }
            fail("expected the cancel to go through")
        } catch (_: CancellationException) {
        }
        assertEquals(1, sent.size)
    }

    // ── Only once, after about a second ─────────────────────────────────────────

    @Test
    fun `never more than one repeat - the second failure is returned`() = runTest {
        val (result, sent) = sendWith({ error(503) }, { error(504) }, { fail("third attempt"); ok() })
        assertEquals(2, sent.size)
        assertEquals(504, result.getOrThrow().code())

        val (thrown, sent2) = sendWith({ throw ConnectException("a") }, { throw SocketTimeoutException("b") })
        assertEquals(2, sent2.size)
        assertTrue(thrown.exceptionOrNull() is SocketTimeoutException)
    }

    @Test
    fun `the repeat waits about a second`() = runTest {
        val real = AiCallRetry()
        var tries = 0
        real.send(10) { if (++tries == 1) throw ConnectException("x") else ok() }
        assertEquals(AiCallRetry.RETRY_DELAY_MILLIS, currentTime)
        assertEquals(1_000L, AiCallRetry.RETRY_DELAY_MILLIS)
    }

    @Test
    fun `a success is returned at once without a repeat`() = runTest {
        val (result, sent) = sendWith({ ok() }, { fail("repeated a success"); ok() })
        assertEquals(1, sent.size)
        assertEquals("done", result.getOrThrow().body())
        assertEquals(0L, currentTime)
    }

    // ── Keys ──────────────────────────────────────────────────────────────────

    @Test
    fun `each user action gets a new key, the repeat keeps it`() = runTest {
        val (_, first) = sendWith({ error(503) }, { ok() })
        val (_, second) = sendWith({ ok() }) // the user taps Try again: a new action
        assertEquals(first[0], first[1])
        assertNotEquals(first[0], second[0])
    }

    @Test
    fun `the default key is a random UUID v4, never derived from the text`() = runTest {
        val sent = mutableListOf<String>()
        val real = AiCallRetry(retryDelayMillis = 0)
        real.send(10) { key -> sent += key; ok() }
        real.send(10) { key -> sent += key; ok() }
        val uuidV4 = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
        assertTrue(sent[0], uuidV4.matches(sent[0]))
        assertNotEquals(sent[0], sent[1])
    }

    // ── Time limit ────────────────────────────────────────────────────────────

    @Test
    fun `short text has a 20 s limit, longer text keeps the client's own limits`() {
        assertEquals(20_000L, AiCallRetry.attemptLimitMillis(0))
        assertEquals(20_000L, AiCallRetry.attemptLimitMillis(500))
        assertNull(AiCallRetry.attemptLimitMillis(501))
        assertNull(AiCallRetry.attemptLimitMillis(10_000))
    }

    @Test
    fun `a short request with no answer for 20 s is repeated once, then fails as a network failure`() = runTest {
        val sent = mutableListOf<String>()
        try {
            retry.send(500) { key -> sent += key; delay(60_000); ok() }
            fail("expected the time limit")
        } catch (e: AiCallRetry.AttemptTimedOut) {
            assertTrue(AiCallRetry.isNetworkFailure(e))
        }
        assertEquals(2, sent.size)
        assertEquals(sent[0], sent[1])
        assertEquals(20_000L + AiCallRetry.RETRY_DELAY_MILLIS + 20_000L, currentTime)
    }

    @Test
    fun `a long request is not cut at 20 s`() = runTest {
        val sent = mutableListOf<String>()
        val response = retry.send(501) { key -> sent += key; delay(25_000); ok() }
        assertEquals("done", response.body())
        assertEquals(1, sent.size)
        assertEquals(25_000L, currentTime)
    }

    @Test
    fun `a short request answered on the second try after a time limit succeeds`() = runTest {
        var tries = 0
        val response = retry.send(20) { if (++tries == 1) { delay(30_000); ok() } else ok() }
        assertEquals("done", response.body())
        assertEquals(2, tries)
    }

    // ── Reading the error without using it up ─────────────────────────────────

    @Test
    fun `isAiSlow leaves the error body for the caller to read`() {
        val response = aiError(500, "AI_PROVIDER_ERROR")
        assertTrue(AiCallRetry.isAiSlow(response))
        assertTrue(response.errorBody()!!.string().contains("AI_PROVIDER_ERROR"))
        assertFalse(AiCallRetry.isAiSlow(ok()))
    }
}
