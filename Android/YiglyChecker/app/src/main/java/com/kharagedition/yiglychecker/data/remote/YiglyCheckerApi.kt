package com.kharagedition.yiglychecker.data.remote

import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateRequest
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.POST

interface YiglyCheckerApi {

    @POST("grammar/tone")
    suspend fun adjustTone(
        @Body request: ToneAdjustmentRequest
    ): Response<ToneAdjustmentResponse>

    @POST("grammar/check-short")
    suspend fun checkGrammar(
        @Body request: GrammarCheckRequest
    ): Response<GrammarCheckResponse>

    @POST("translation/translate")
    suspend fun translate(
        @Body request: TranslateRequest
    ): Response<TranslateResponse>

    companion object {
        const val BASE_URL = "https://api.yiglychecker.kharagedition.com/"
    }
}