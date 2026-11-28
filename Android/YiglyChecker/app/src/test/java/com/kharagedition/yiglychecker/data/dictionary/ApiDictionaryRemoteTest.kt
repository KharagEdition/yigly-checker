package com.kharagedition.yiglychecker.data.dictionary

import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Test
import retrofit2.Response

/**
 * Which failures drop a queued batch: only a request the server refuses as such (400, 422). A server
 * without the dictionary yet (404), a rate limit or a server error keeps the words queued, so they
 * still reach the account later.
 */
class ApiDictionaryRemoteTest {
    private fun remoteAnswering(code: Int): ApiDictionaryRemote {
        val api = mockk<YiglyCheckerApi>()
        coEvery { api.updateDictionary(any()) } returns Response.error(code, "{}".toResponseBody())
        return ApiDictionaryRemote { api }
    }

    @Test
    fun `a refused request is not sent again`() = runTest {
        for (code in listOf(400, 422)) {
            assertEquals("HTTP $code", RemoteResult.Failed(retry = false), remoteAnswering(code).update(listOf("Samye"), emptyList()))
        }
    }

    @Test
    fun `any other failure keeps the batch for later`() = runTest {
        for (code in listOf(401, 404, 429, 500, 503)) {
            assertEquals("HTTP $code", RemoteResult.Failed(retry = true), remoteAnswering(code).update(listOf("Samye"), emptyList()))
        }
    }
}
