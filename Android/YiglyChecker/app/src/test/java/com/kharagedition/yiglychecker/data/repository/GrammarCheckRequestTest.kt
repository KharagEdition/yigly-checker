package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.remote.NetworkStatus
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import io.mockk.coEvery
import io.mockk.mockk
import io.mockk.slot
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.Response

/**
 * The app's grammar check opts in to the server's rules answer when the AI is down (#271:
 * `allowRulesFallback: true`). Without it the server returns the AI error and CheckSession's
 * `aiUnavailable` state (from `fallback: "rules"`) can never be reached.
 */
class GrammarCheckRequestTest {

    private val api: YiglyCheckerApi = mockk()
    private val repo = AssistantRepositoryImpl(api, Gson(), NetworkStatus { true })

    @Test
    fun `the grammar check sends allowRulesFallback true with the whole text and no selection`() = runTest {
        val sent = slot<GrammarCheckRequest>()
        coEvery { api.checkGrammar(capture(sent), any()) } returns
            Response.success(ApiResponse(success = true, data = GrammarCheckResponse(original = "ཀ་ཁ")))

        assertTrue(repo.checkGrammar("ཀ་ཁ") is ApiResult.Success)

        // What Retrofit's GsonConverterFactory writes (it uses a plain Gson too).
        val body = JsonParser.parseString(Gson().toJson(sent.captured)).asJsonObject
        assertEquals("ཀ་ཁ", body["text"].asString)
        assertEquals("auto", body["language"].asString)
        assertEquals(true, body["allowRulesFallback"].asBoolean)
        assertEquals(setOf("text", "language", "allowRulesFallback"), body.keySet())
    }

    @Test
    fun `a rules answer from the server is read as the AI being unavailable`() = runTest {
        coEvery { api.checkGrammar(any(), any()) } returns Response.success(
            ApiResponse(success = true, data = GrammarCheckResponse(original = "ཀ་ཁ", fallback = "rules"))
        )

        val result = repo.checkGrammar("ཀ་ཁ") as ApiResult.Success
        assertTrue(result.data.isRulesFallback)
    }
}
