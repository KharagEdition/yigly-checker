package com.kharagedition.yiglychecker.data.remote

import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateRequest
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
    ): Response<ToneAdjustmentResponse> // Adjust response type when you have grammar endpoint

    @POST("translate")
    suspend fun translate(
        @Body request: TranslateRequest
    ): Response<ToneAdjustmentResponse> // Adjust response type when you have translate endpoint

    companion object {
        const val BASE_URL = "https://api.yiglychecker.kharagedition.com/"
    }
}