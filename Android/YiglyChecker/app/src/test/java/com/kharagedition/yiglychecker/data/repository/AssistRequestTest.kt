package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.remote.NetworkStatus
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.AssistCapabilities
import com.kharagedition.yiglychecker.data.remote.dto.AssistRequest
import com.kharagedition.yiglychecker.data.remote.dto.AssistResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import io.mockk.coEvery
import io.mockk.mockk
import io.mockk.slot
import kotlinx.coroutines.test.runTest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.Response

/** `POST /v1/assist/{action}` and `GET /v1/assist/capabilities` (A2). */
class AssistRequestTest {

    private val api: YiglyCheckerApi = mockk()
    private val repo = AssistantRepositoryImpl(api, Gson(), NetworkStatus { true })

    private fun json(request: AssistRequest) = JsonParser.parseString(Gson().toJson(request)).asJsonObject

    @Test
    fun `each action sends only the fields it takes`() {
        assertEquals(setOf("text", "language"), json(AssistRequest.of("summary", "t", direction = "to_plain", explainIn = "bo")).keySet())

        val cont = json(AssistRequest.of("continue", "t", fresh = true))
        assertEquals(setOf("text", "language", "variations", "fresh"), cont.keySet())
        assertEquals(3, cont["variations"].asInt)

        val explain = json(AssistRequest.of("explain", "t", explainIn = "bo"))
        assertEquals("bo", explain["explainIn"].asString)
        assertEquals(setOf("text", "language", "explainIn"), explain.keySet())

        val honorific = json(AssistRequest.of("honorific", "t"))
        assertEquals("to_honorific", honorific["direction"].asString)
    }

    @Test
    fun `the action goes in the path`() = runTest {
        val action = slot<String>()
        val body = slot<AssistRequest>()
        coEvery { api.assist(capture(action), capture(body), any()) } returns
            Response.success(ApiResponse(success = true, data = AssistResponse(action = "summary", results = listOf("Short."))))

        val result = repo.assist("summary", "Long text") as ApiResult.Success
        assertEquals("summary", action.captured)
        assertEquals("Long text", body.captured.text)
        assertEquals(listOf("Short."), result.data.results)
    }

    @Test
    fun `capabilities and FEATURE_NOT_AVAILABLE are read`() = runTest {
        coEvery { api.assistCapabilities() } returns
            Response.success(ApiResponse(success = true, data = Gson().fromJson("""{"tibetan":true,"honorific":false,"customTones":true,"assistants":true}""", AssistCapabilities::class.java)))
        val caps = (repo.capabilities() as ApiResult.Success).data
        assertTrue(caps.tibetan && caps.customTones && caps.assistants)
        assertEquals(false, caps.honorific)

        val error = """{"success":false,"error":{"code":"FEATURE_NOT_AVAILABLE","message":"Not yet."}}"""
        coEvery { api.assist(any(), any(), any()) } returns Response.error(403, error.toResponseBody("application/json".toMediaType()))
        val refused = repo.assist("honorific", "ཀ") as ApiResult.Error
        assertEquals(403, refused.code)
        assertEquals("FEATURE_NOT_AVAILABLE", refused.errorCode)
    }
}
