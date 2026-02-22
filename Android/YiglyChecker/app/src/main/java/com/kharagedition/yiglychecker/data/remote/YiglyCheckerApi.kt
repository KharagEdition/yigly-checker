package com.kharagedition.yiglychecker.data.remote

import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.LoginRequest
import com.kharagedition.yiglychecker.data.remote.dto.LoginResponseData
import com.kharagedition.yiglychecker.data.remote.dto.QuotaResponse
import com.kharagedition.yiglychecker.data.remote.dto.RefreshRequest
import com.kharagedition.yiglychecker.data.remote.dto.RefreshResponseData
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateRequest
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST

interface YiglyCheckerApi {

    // Auth endpoints
    @POST("auth/login")
    suspend fun login(
        @Body request: LoginRequest
    ): Response<ApiResponse<LoginResponseData>>

    @POST("auth/refresh")
    suspend fun refresh(
        @Body request: RefreshRequest
    ): Response<ApiResponse<RefreshResponseData>>

    @POST("auth/logout")
    suspend fun logout(): Response<ApiResponse<Unit>>

    // Feature endpoints
    @POST("tone/adjust")
    suspend fun adjustTone(
        @Body request: ToneAdjustmentRequest
    ): Response<ApiResponse<ToneAdjustmentResponse>>

    @POST("grammar/check")
    suspend fun checkGrammar(
        @Body request: GrammarCheckRequest
    ): Response<ApiResponse<GrammarCheckResponse>>

    @POST("translation/translate")
    suspend fun translate(
        @Body request: TranslateRequest
    ): Response<ApiResponse<TranslateResponse>>

    @GET("user/quota")
    suspend fun getUserQuota(): Response<ApiResponse<QuotaResponse>>

    companion object {
        const val BASE_URL = "https://yiglychecker-api-730775765637.asia-south1.run.app/v1/"
        //const val DEV_BASE_URL = "https://jacques-nondeviating-overlavishly.ngrok-free.dev/v1/"
    }
}
