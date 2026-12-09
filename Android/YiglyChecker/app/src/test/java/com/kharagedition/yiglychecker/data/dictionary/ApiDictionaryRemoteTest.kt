package com.kharagedition.yiglychecker.data.dictionary

import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryResponse
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryUpdateRequest
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import io.mockk.slot
import kotlinx.coroutines.test.runTest
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Test
import retrofit2.Response

/**
 * Which failures drop a queued batch: only a request the server refuses as such (400, 422). A server
 * without the dictionary yet (404), a rate limit or a server error keeps the words queued, so they
 * still reach the account later. And `since` reaches the server on both calls.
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
            assertEquals("HTTP $code", RemoteResult.Failed(retry = false), remoteAnswering(code).update(listOf("Samye"), emptyList(), null))
        }
    }

    @Test
    fun `any other failure keeps the batch for later`() = runTest {
        for (code in listOf(401, 404, 429, 500, 503)) {
            assertEquals("HTTP $code", RemoteResult.Failed(retry = true), remoteAnswering(code).update(listOf("Samye"), emptyList(), null))
        }
    }

    @Test
    fun `since is sent with the GET and the POST`() = runTest {
        val api = mockk<YiglyCheckerApi>()
        val ok = Response.success(ApiResponse(success = true, data = DictionaryResponse(full = false, version = 8, limit = 100)))
        val body = slot<DictionaryUpdateRequest>()
        coEvery { api.getDictionary(any()) } returns ok
        coEvery { api.updateDictionary(capture(body)) } returns ok
        val remote = ApiDictionaryRemote { api }

        assertEquals(RemoteResult.Ok(ok.body()!!.data!!), remote.get(7))
        coVerify { api.getDictionary(7) }
        remote.get(null)
        coVerify { api.getDictionary(null) }

        remote.update(listOf("Samye"), emptyList(), 7)
        assertEquals(DictionaryUpdateRequest(add = listOf("Samye"), remove = null, since = 7), body.captured)
    }
}
