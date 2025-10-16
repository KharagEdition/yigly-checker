package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateRequest
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.utils.AppConstant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton


@Singleton
class AssistantRepositoryImpl @Inject constructor(
    private val api: YiglyCheckerApi
) : AssistantRepository {

    override suspend fun adjustTone(
        text: String, tone: String
    ): ApiResult<ToneAdjustmentResponse> = withContext(Dispatchers.IO) {
        try {
            /*       val jsonString = """
           {
             "detected_language": "en",
             "original_text": "hello, how are you doing these day?",
             "samples": [
               "Greetings. I trust this message finds you in good health and spirits. How are you presently?",
               "Greetings. I trust this message finds you in good health and spirits. How are you presently?"
             ],
             "tone_applied": "formal",
             "chunks_count": 1,
             "model_used": "gemini",
             "model_version": "gemini-2.5-flash-lite",
             "processing_time_ms": 891.473665018566,
             "metadata": {
               "original_length": 35,
               "adjusted_length": 92,
               "chunks_processed": 1,
               "language_detected": "en",
               "model_identifier": "gemini-2.5-flash-lite",
               "input_tokens": 89,
               "output_tokens": 35,
               "total_tokens": 124,
               "tone_type": "formal"
             }
           }
           """.trimIndent()

                   val gson = Gson()
                   val response = gson.fromJson(jsonString, ToneAdjustmentResponse::class.java)
                   ApiResult.Success(response)*/
            val request = ToneAdjustmentRequest(
                text = text,
                tone = tone,
                model = AppConstant.defaultModel,
                modelVersion = AppConstant.defaultModelVersion,
                language = "auto",
                maxChunkSize = 1000
            )

            val response = api.adjustTone(request)

            if (response.isSuccessful && response.body() != null) {
                ApiResult.Success(response.body()!!)
            } else {
                val errorMsg = response.errorBody()?.string()
                    ?: "Unknown error occurred"
                ApiResult.Error(
                    message = errorMsg,
                    code = response.code()
                )
            }
        } catch (e: Exception) {
            ApiResult.Error(
                message = e.localizedMessage ?: "Network error occurred"
            )
        }
    }

    override suspend fun checkGrammar(
        text: String
    ): ApiResult<GrammarCheckResponse> = withContext(Dispatchers.IO) {
        try {
            val request = GrammarCheckRequest(
                text = text
            )

            val response = api.checkGrammar(request)

            if (response.isSuccessful && response.body() != null) {
                ApiResult.Success(response.body()!!)
            } else {
                val errorMsg = response.errorBody()?.string()
                    ?: "Unknown error occurred"
                ApiResult.Error(
                    message = errorMsg,
                    code = response.code()
                )
            }
        } catch (e: Exception) {
            ApiResult.Error(
                message = e.localizedMessage ?: "Network error occurred"
            )
        }
    }

    override suspend fun translate(
        text: String,
        targetLanguage: String,
        sourceLanguage: String
    ): ApiResult<TranslateResponse> = withContext(Dispatchers.IO) {
        try {
            val request = TranslateRequest(
                text = text,
                targetLanguage = targetLanguage,
                sourceLanguage = sourceLanguage,
                model = AppConstant.defaultModel,
                modelVersion = AppConstant.defaultModelVersion,
                language = "auto",
                maxChunkSize = 1000
            )

            val response = api.translate(request)

            if (response.isSuccessful && response.body() != null) {
                ApiResult.Success(response.body()!!)
            } else {
                val errorMsg = response.errorBody()?.string()
                    ?: "Unknown error occurred"
                ApiResult.Error(
                    message = errorMsg,
                    code = response.code()
                )
            }
        } catch (e: Exception) {
            ApiResult.Error(
                message = e.localizedMessage ?: "Network error occurred"
            )
        }
    }
}