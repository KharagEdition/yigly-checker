package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.remote.NetworkStatus
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.ReplyRequest
import com.kharagedition.yiglychecker.data.remote.dto.ReplyResponse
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

/** `POST /v1/reply` (A1): the body the app sends and how the answer and its errors are read. */
class ReplyRequestTest {

    private val api: YiglyCheckerApi = mockk()
    private val repo = AssistantRepositoryImpl(api, Gson(), NetworkStatus { true })

    @Test
    fun `the body has text, mood, language auto and three variations, and leaves out a blank intent and fresh`() = runTest {
        val sent = slot<ReplyRequest>()
        coEvery { api.reply(capture(sent), any()) } returns
            Response.success(ApiResponse(success = true, data = ReplyResponse(mood = "neutral", replies = listOf("Sure"))))

        assertTrue(repo.reply("Can you come?", "neutral", "  ") is ApiResult.Success)

        val body = JsonParser.parseString(Gson().toJson(sent.captured)).asJsonObject
        assertEquals(setOf("text", "mood", "language", "variations"), body.keySet())
        assertEquals("Can you come?", body["text"].asString)
        assertEquals("neutral", body["mood"].asString)
        assertEquals("auto", body["language"].asString)
        assertEquals(3, body["variations"].asInt)
    }

    @Test
    fun `intent and fresh are sent when given`() = runTest {
        val sent = slot<ReplyRequest>()
        coEvery { api.reply(capture(sent), any()) } returns
            Response.success(ApiResponse(success = true, data = ReplyResponse()))

        repo.reply("Can you come?", "decline", " I am away ", fresh = true)

        val body = JsonParser.parseString(Gson().toJson(sent.captured)).asJsonObject
        assertEquals("I am away", body["intent"].asString)
        assertEquals(true, body["fresh"].asBoolean)
        assertEquals("decline", body["mood"].asString)
    }

    @Test
    fun `the answer's replies and meta are read from the server's JSON`() {
        val json = """{"mood":"positive","language":"en","replies":["Yes!","Sure, see you."],"meta":{"model":"m","provider":"p","processingTimeMs":12}}"""
        val data = Gson().fromJson(json, ReplyResponse::class.java)
        assertEquals(listOf("Yes!", "Sure, see you."), data.replies)
        assertEquals("m", data.meta?.model)
    }

    @Test
    fun `a 422 LANGUAGE_NOT_AVAILABLE keeps its code and details`() = runTest {
        val error = """{"success":false,"error":{"code":"LANGUAGE_NOT_AVAILABLE","message":"Reply in Tibetan is coming soon.","details":{"language":"bo"}}}"""
        coEvery { api.reply(any(), any()) } returns Response.error(422, error.toResponseBody("application/json".toMediaType()))

        val result = repo.reply("ཀ་ཁ", "respectful", null) as ApiResult.Error
        assertEquals(422, result.code)
        assertEquals("LANGUAGE_NOT_AVAILABLE", result.errorCode)
        assertEquals("bo", result.details["language"])
    }
}
