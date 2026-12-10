package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.assistant.AssistantErrors
import com.kharagedition.yiglychecker.data.remote.AiCallRetry
import com.kharagedition.yiglychecker.data.remote.NetworkStatus
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

/**
 * The real Retrofit interface against a local fake server: every AI action sends an
 * Idempotency-Key, the silent repeat sends the same key and body, and the final failure is worded
 * by kind. Local MockWebServer only, never a real Yigly server.
 */
class AiRetryOverHttpTest {

    private lateinit var server: MockWebServer
    private lateinit var repo: AssistantRepositoryImpl

    private val translated =
        """{"success":true,"data":{"original":"hi","translated":"bonjour","sourceLang":"en","targetLang":"fr"}}"""

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val api = Retrofit.Builder()
            .baseUrl(server.url("/v1/"))
            .client(OkHttpClient.Builder().readTimeout(5, TimeUnit.SECONDS).build())
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(YiglyCheckerApi::class.java)
        repo = AssistantRepositoryImpl(api, Gson(), NetworkStatus { true }, AiCallRetry(retryDelayMillis = 0))
    }

    @After
    fun tearDown() {
        server.close()
    }

    private fun answer(status: Int, body: String) =
        server.enqueue(MockResponse.Builder().code(status).body(body).build())

    private fun take(): RecordedRequest = server.takeRequest(5, TimeUnit.SECONDS)!!

    @Test
    fun `a 503 is repeated once with the same key and body, and the second answer is used`() = runTest {
        answer(503, "<html>Application error</html>")
        answer(200, translated)

        val result = repo.translate("hi", "fr", "en")

        assertTrue(result is ApiResult.Success)
        val first = take()
        val second = take()
        val key = first.headers[AiCallRetry.HEADER]
        assertNotNull(key)
        assertEquals(key, second.headers[AiCallRetry.HEADER])
        assertEquals(first.body?.utf8(), second.body?.utf8())
        assertEquals(2, server.requestCount)
    }

    @Test
    fun `a new action (Try again) sends a new key`() = runTest {
        answer(200, translated)
        answer(200, translated)

        repo.translate("hi", "fr", "en")
        repo.translate("hi", "fr", "en")

        assertNotEquals(take().headers[AiCallRetry.HEADER], take().headers[AiCallRetry.HEADER])
    }

    @Test
    fun `two AI-slow answers end in the AI-slow message`() = runTest {
        val aiTimeout = """{"success":false,"error":{"code":"AI_TIMEOUT","message":"That took too long.","statusCode":504}}"""
        answer(504, aiTimeout)
        answer(504, aiTimeout)

        val result = repo.translate("hi", "fr", "en") as ApiResult.Error

        assertEquals(AssistantErrors.AI_SLOW, result.message)
        assertEquals(504, result.code)
        assertEquals("AI_TIMEOUT", result.errorCode)
        assertEquals(2, server.requestCount)
    }

    @Test
    fun `a quota answer is not repeated and keeps the server's message and code`() = runTest {
        answer(429, """{"success":false,"error":{"code":"WORD_LIMIT_REACHED","message":"You used your words.","statusCode":429}}""")

        val result = repo.translate("hi", "fr", "en") as ApiResult.Error

        assertEquals("You used your words.", result.message)
        assertEquals("WORD_LIMIT_REACHED", result.errorCode)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun `every AI action sends a key`() = runTest {
        val actions: List<suspend () -> Unit> = listOf(
            { repo.checkGrammar("hi") },
            { repo.adjustTone("hi", "formal", false) },
            { repo.humanize("hi", "natural", null) },
            { repo.translate("hi", "fr", "en") },
            { repo.reply("hi", "friendly", null, false) },
            { repo.assist("summary", "hi", false, null, null) },
            { repo.customTone("hi", "tone-1", false) },
            { repo.runAssistant("hi", null, "preset-1") },
            { repo.generateContent("write", null, 100).collect {} },
        )
        for ((i, action) in actions.withIndex()) {
            answer(400, """{"success":false,"error":{"code":"VALIDATION_ERROR","message":"no","statusCode":400}}""")
            action()
            val request = take()
            assertNotNull("action $i", request.headers[AiCallRetry.HEADER])
        }
        assertEquals(actions.size, server.requestCount)
    }

    @Test
    fun `non-AI calls send no key`() = runTest {
        answer(200, """{"success":true,"data":{}}""")

        repo.capabilities()

        assertEquals(null, take().headers[AiCallRetry.HEADER])
    }
}
