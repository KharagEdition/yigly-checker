package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.assistant.AssistantErrors
import com.kharagedition.yiglychecker.data.remote.AiCallRetry
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.interceptor.RequestIdInterceptor
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferences
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferencesUpdate
import com.kharagedition.yiglychecker.data.remote.dto.AssistCapabilities
import com.kharagedition.yiglychecker.data.remote.dto.AssistPreset
import com.kharagedition.yiglychecker.data.remote.dto.AssistRunRequest
import com.kharagedition.yiglychecker.data.remote.dto.CustomToneRequest
import com.kharagedition.yiglychecker.data.remote.dto.CustomToneResponse
import com.kharagedition.yiglychecker.data.remote.dto.AssistRequest
import com.kharagedition.yiglychecker.data.remote.dto.AssistResponse
import com.kharagedition.yiglychecker.data.remote.dto.ContentGenerateRequest
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.QuickCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeRequest
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
import com.kharagedition.yiglychecker.data.remote.NetworkStatus
import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.ReplyRequest
import com.kharagedition.yiglychecker.data.remote.dto.ReplyResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateRequest
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.data.remote.toSseFlow
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AssistantRepositoryImpl(
    private val api: YiglyCheckerApi,
    private val gson: Gson,
    private val networkStatus: NetworkStatus,
    private val aiRetry: AiCallRetry
) : AssistantRepository {

    @Inject
    constructor(api: YiglyCheckerApi, gson: Gson, networkStatus: NetworkStatus) :
        this(api, gson, networkStatus, AiCallRetry())

    override suspend fun adjustTone(text: String, tone: String, fresh: Boolean): ApiResult<ToneAdjustmentResponse> =
        withContext(Dispatchers.IO) {
            val request = ToneAdjustmentRequest.of(text, tone, fresh)
            executeAiCall(text) { key -> api.adjustTone(request, key) }
        }

    override suspend fun checkGrammar(text: String): ApiResult<GrammarCheckResponse> = checkGrammar(text, emptyList())

    override suspend fun checkGrammar(text: String, dictionary: List<String>): ApiResult<GrammarCheckResponse> =
        withContext(Dispatchers.IO) {
            val request = GrammarCheckRequest(text, "auto", dictionary = dictionary.takeIf { it.isNotEmpty() })
            executeAiCall(text) { key -> api.checkGrammar(request, key) }
        }

    override suspend fun quickCheck(text: String, dictionary: List<String>): ApiResult<GrammarCheckResponse> =
        withContext(Dispatchers.IO) {
            executeApiCall { api.quickCheck(QuickCheckRequest(text, dictionary.takeIf { it.isNotEmpty() })) }
        }

    override suspend fun humanize(text: String, voice: String, voiceSample: String?): ApiResult<HumanizeResponse> =
        withContext(Dispatchers.IO) {
            val request = HumanizeRequest(text = text, voice = voice, voiceSample = voiceSample)
            executeAiCall(text) { key -> api.humanize(request, key) }
        }

    override suspend fun translate(
        text: String,
        targetLanguage: String,
        sourceLanguage: String
    ): ApiResult<TranslateResponse> = withContext(Dispatchers.IO) {
        val request = TranslateRequest(text, targetLang = targetLanguage, sourceLang = sourceLanguage)
        executeAiCall(text) { key -> api.translate(request, key) }
    }

    override suspend fun reply(text: String, mood: String, intent: String?, fresh: Boolean): ApiResult<ReplyResponse> =
        withContext(Dispatchers.IO) {
            val request = ReplyRequest.of(text, mood, intent, fresh)
            executeAiCall(text) { key -> api.reply(request, key) }
        }

    override suspend fun assist(
        action: String,
        text: String,
        fresh: Boolean,
        direction: String?,
        explainIn: String?
    ): ApiResult<AssistResponse> = withContext(Dispatchers.IO) {
        val request = AssistRequest.of(action, text, fresh, direction, explainIn)
        executeAiCall(text) { key -> api.assist(action, request, key) }
    }

    override suspend fun capabilities(): ApiResult<AssistCapabilities> =
        withContext(Dispatchers.IO) { executeApiCall { api.assistCapabilities() } }

    override suspend fun aiPreferences(): ApiResult<AiPreferences> =
        withContext(Dispatchers.IO) { executeApiCall { api.getAiPreferences() } }

    override suspend fun saveAiPreferences(update: AiPreferencesUpdate): ApiResult<AiPreferences> =
        withContext(Dispatchers.IO) { executeApiCall { api.saveAiPreferences(update) } }

    override suspend fun deleteAiPreferences(): ApiResult<AiPreferences> =
        withContext(Dispatchers.IO) { executeApiCall { api.deleteAiPreferences() } }

    override suspend fun assistPresets(): ApiResult<List<AssistPreset>> =
        withContext(Dispatchers.IO) { executeApiCall { api.assistPresets() } }

    override suspend fun customTone(text: String, toneId: String, fresh: Boolean): ApiResult<CustomToneResponse> =
        withContext(Dispatchers.IO) {
            val request = CustomToneRequest(text, toneId, fresh = fresh.takeIf { it })
            executeAiCall(text) { key -> api.customTone(request, key) }
        }

    override suspend fun runAssistant(text: String, assistantId: String?, presetId: String?): ApiResult<AssistResponse> =
        withContext(Dispatchers.IO) {
            val request = AssistRunRequest(text, assistantId, presetId)
            executeAiCall(text) { key -> api.runAssistant(request, key) }
        }

    override suspend fun generateContent(
        prompt: String,
        context: String?,
        maxLength: Int
    ): Flow<SseEvent> = flow {
        try {
            val combinedPrompt = if (!context.isNullOrBlank()) {
                "$context\n\n$prompt"
            } else {
                prompt
            }
            val request = ContentGenerateRequest(
                prompt = combinedPrompt,
                language = "auto",
                style = "standard",
                maxLength = maxLength
            )
            val response = aiRetry.send(combinedPrompt.length) { key -> api.generateContent(request, key) }
            if (response.isSuccessful) {
                val body = response.body()
                if (body != null) {
                    body.toSseFlow(gson).collect { event ->
                        emit(event)
                    }
                } else {
                    emit(SseEvent.Error("Empty response body"))
                }
            } else if (AiCallRetry.isAiSlow(response)) {
                emit(SseEvent.Error(AssistantErrors.AI_SLOW))
            } else {
                // Try to extract error message from JSON response body
                val errorMsg = try {
                    val errorBody = response.errorBody()?.string()
                    if (!errorBody.isNullOrEmpty()) {
                        val errorJson = gson.fromJson(errorBody, Map::class.java) as? Map<String, *>
                        val errorObj = errorJson?.get("error") as? Map<String, *>
                        errorObj?.get("message") as? String ?: response.message()
                    } else {
                        response.message()
                    }
                } catch (e: Exception) {
                    response.message()
                }
                emit(SseEvent.Error(errorMsg ?: "HTTP ${response.code()}"))
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            emit(SseEvent.Error(friendlyMessage(e)))
        }
    }.flowOn(Dispatchers.IO)

    /**
     * An AI action: sent through [AiCallRetry] (one Idempotency-Key, at most one silent repeat, 20 s
     * per attempt for short [text]). When the repeat fails too, the message names the kind of failure.
     */
    private suspend fun <T> executeAiCall(
        text: String,
        apiCall: suspend (idempotencyKey: String) -> retrofit2.Response<ApiResponse<T>>
    ): ApiResult<T> = try {
        toResult(aiRetry.send(text.length, apiCall), ai = true)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        ApiResult.Error(message = friendlyMessage(e))
    }

    private suspend fun <T> executeApiCall(apiCall: suspend () -> retrofit2.Response<ApiResponse<T>>): ApiResult<T> {
        return try {
            toResult(apiCall(), ai = false)
        } catch (e: Exception) {
            ApiResult.Error(message = friendlyMessage(e))
        }
    }

    /** [ai]: a 502/503/504 or AI_* failure reads "The AI was slow to answer" instead of the server's text. */
    private fun <T> toResult(response: retrofit2.Response<ApiResponse<T>>, ai: Boolean): ApiResult<T> {
        if (response.isSuccessful && response.body()?.success == true) {
            val data = response.body()?.data
            return if (data != null) {
                ApiResult.Success(data, requestIdOf(response))
            } else {
                ApiResult.Error("Empty response data", response.code())
            }
        }
        val aiSlow = ai && AiCallRetry.isAiSlow(response)
        val errorBody = response.errorBody()?.string()
        return ApiResult.Error(
            message = when {
                response.code() == 401 -> AssistantErrors.SIGN_IN
                aiSlow -> AssistantErrors.AI_SLOW
                else -> parseErrorBody(errorBody)
            },
            code = response.code(),
            errorCode = parseErrorCode(errorBody),
            details = parseErrorDetails(errorBody)
        )
    }

    /** The `X-Request-ID` this call was sent with (or the one the server echoed). */
    private fun requestIdOf(response: retrofit2.Response<*>): String? =
        response.raw().request.header(RequestIdInterceptor.HEADER) ?: response.headers()[RequestIdInterceptor.HEADER]

    /** The API's own error code, for example `PREMIUM_REQUIRED`. */
    private fun parseErrorCode(errorBody: String?): String? {
        if (errorBody == null) return null
        return try {
            val errorJson = gson.fromJson(errorBody, Map::class.java)
            @Suppress("UNCHECKED_CAST")
            (errorJson["error"] as? Map<String, Any>)?.get("code") as? String
        } catch (e: Exception) {
            null
        }
    }

    /** The API's `error.details`, for example `maxChars` for `TEXT_TOO_LONG_FOR_PLAN`. Numbers come back as Double. */
    private fun parseErrorDetails(errorBody: String?): Map<String, Any?> {
        if (errorBody == null) return emptyMap()
        return try {
            val errorJson = gson.fromJson(errorBody, Map::class.java)
            @Suppress("UNCHECKED_CAST")
            ((errorJson["error"] as? Map<String, Any?>)?.get("details") as? Map<String, Any?>) ?: emptyMap()
        } catch (e: Exception) {
            emptyMap()
        }
    }

    private fun parseErrorBody(errorBody: String?): String {
        if (errorBody == null) return "Unknown error occurred"

        return try {
            val errorJson = gson.fromJson(errorBody, Map::class.java)
            @Suppress("UNCHECKED_CAST")
            val errorObj = errorJson["error"] as? Map<String, Any>
            val message = errorObj?.get("message") as? String
            message ?: if (errorBody.length > 100) "API error occurred" else errorBody
        } catch (e: Exception) {
            if (errorBody.length > 100) "API error occurred" else errorBody
        }
    }

    /**
     * A person-readable reason for a failed request; the raw exception text names hosts and sockets.
     * A failed connect only blames the user's internet when the phone really is offline: on a phone
     * that is online, the server (or the address the app was built with) is the problem. Every other
     * failure without an HTTP answer (time limit, dropped connection) is the network kind.
     */
    private fun friendlyMessage(e: Exception): String = when (e) {
        is java.net.UnknownHostException, is java.net.ConnectException ->
            if (networkStatus.isOnline()) AssistantErrors.SERVER_UNREACHABLE else AssistantErrors.NETWORK
        is java.io.IOException -> AssistantErrors.NETWORK
        else -> AssistantErrors.GENERIC
    }
}
