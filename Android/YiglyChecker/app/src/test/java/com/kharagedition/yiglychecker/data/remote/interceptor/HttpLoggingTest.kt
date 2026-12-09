package com.kharagedition.yiglychecker.data.remote.interceptor

import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HttpLoggingTest {

    @Test
    fun releaseBuildsHaveNoLoggingInterceptor() {
        assertNull(HttpLogging.interceptor(isDebug = false))
    }

    @Test
    fun debugBuildsLogBodiesButNeverTheBearerToken() {
        val lines = ArrayList<String>()
        val logging = HttpLogging.interceptor(isDebug = true) { lines.add(it) }!!
        // Answers locally, so nothing leaves the machine.
        val answer = Interceptor { chain ->
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body("{}".toResponseBody("application/json".toMediaType())).build()
        }
        val client = OkHttpClient.Builder().addInterceptor(logging).addInterceptor(answer).build()
        val request = Request.Builder().url("https://example.invalid/v1/grammar/check-v2")
            .header("Authorization", "Bearer test-token-value")
            .post("""{"text":"hello"}""".toRequestBody("application/json".toMediaType()))
            .build()
        client.newCall(request).execute().close()

        val log = lines.joinToString("\n")
        assertTrue(log, log.contains("Authorization: ██"))
        assertFalse(log, log.contains("test-token-value"))
        assertTrue(log, log.contains("\"text\":\"hello\""))
    }
}
