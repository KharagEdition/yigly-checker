package com.kharagedition.yiglychecker.data.remote

import com.kharagedition.yiglychecker.data.analytics.EventBatch
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.utils.AppConstant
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
import com.kharagedition.yiglychecker.data.remote.dto.ClaimInviteRequest
import com.kharagedition.yiglychecker.data.remote.dto.ClaimInviteResponse
import com.kharagedition.yiglychecker.data.remote.dto.ReferralResponse
import com.kharagedition.yiglychecker.data.remote.dto.ContentGenerateRequest
import com.kharagedition.yiglychecker.data.remote.dto.CreateDocumentRequest
import com.kharagedition.yiglychecker.data.remote.dto.DeleteAccountData
import com.kharagedition.yiglychecker.data.remote.dto.DeleteAccountRequest
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryResponse
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryUpdateRequest
import com.kharagedition.yiglychecker.data.remote.dto.DocumentListResponse
import com.kharagedition.yiglychecker.data.remote.dto.DocumentResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.QuickCheckRequest
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeRequest
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
import com.kharagedition.yiglychecker.data.remote.dto.IncrementCorrectionsRequest
import com.kharagedition.yiglychecker.data.remote.dto.LoginRequest
import com.kharagedition.yiglychecker.data.remote.dto.LoginResponseData
import com.kharagedition.yiglychecker.data.remote.dto.MeResponse
import com.kharagedition.yiglychecker.data.remote.dto.ProfileResponse
import com.kharagedition.yiglychecker.data.remote.dto.ProfileUpdateRequest
import com.kharagedition.yiglychecker.data.remote.dto.QuotaResponse
import com.kharagedition.yiglychecker.data.remote.dto.RefreshRequest
import com.kharagedition.yiglychecker.data.remote.dto.RefreshResponseData
import com.kharagedition.yiglychecker.data.remote.dto.ReplyRequest
import com.kharagedition.yiglychecker.data.remote.dto.ReplyResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentRequest
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateRequest
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.data.remote.dto.UpdateDocumentRequest
import com.kharagedition.yiglychecker.data.remote.dto.UserStatsResponse
import com.kharagedition.yiglychecker.data.remote.dto.VerifyPurchaseRequest
import com.kharagedition.yiglychecker.data.remote.dto.VerifyPurchaseResponse
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.Header
import retrofit2.http.PATCH
import retrofit2.http.Query
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

interface YiglyCheckerApi {

    // ─── Auth ─────────────────────────────────────────────────────────────────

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

    // ─── Feature — AI ─────────────────────────────────────────────────────────
    // Every AI action carries an Idempotency-Key: one per user action, the same on the automatic
    // repeat (AiCallRetry), so the server charges it once.

    @POST("tone/adjust")
    suspend fun adjustTone(
        @Body request: ToneAdjustmentRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<ToneAdjustmentResponse>>

    @POST("humanize")
    suspend fun humanize(
        @Body request: HumanizeRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<HumanizeResponse>>

    /** Grammar rules only, free (the instant check's English while the phone cannot run the rules). */
    @POST("grammar/quick")
    suspend fun quickCheck(
        @Body request: QuickCheckRequest
    ): Response<ApiResponse<GrammarCheckResponse>>

    @POST("grammar/check-v2")
    suspend fun checkGrammar(
        @Body request: GrammarCheckRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<GrammarCheckResponse>>

    @POST("translation/translate")
    suspend fun translate(
        @Body request: TranslateRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<TranslateResponse>>

    /** Three replies to a message the user received (A1). Counts against `words.extras`. */
    @POST("reply")
    suspend fun reply(
        @Body request: ReplyRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<ReplyResponse>>

    /** Summary, continue, explain or honorific on the text (A2). [action] is one of [AssistRequest]'s names. */
    @POST("assist/{action}")
    suspend fun assist(
        @Path("action") action: String,
        @Body request: AssistRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<AssistResponse>>

    /** What the server and this account offer (Honorific on, Premium extras). No user text. */
    @GET("assist/capabilities")
    suspend fun assistCapabilities(): Response<ApiResponse<AssistCapabilities>>

    /** Our ready-made assistants for My assistants (A5): names, icons, descriptions. No user text. */
    @GET("assist/presets")
    suspend fun assistPresets(): Response<ApiResponse<List<AssistPreset>>>

    /** One of the account's assistants, or a preset, on the text (A5, Premium). */
    @POST("assist/run")
    suspend fun runAssistant(
        @Body request: AssistRunRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<AssistResponse>>

    /** Rewrite in one of the account's own tones (A4, Premium). */
    @POST("tone/custom")
    suspend fun customTone(
        @Body request: CustomToneRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ApiResponse<CustomToneResponse>>

    /** The account's tones, grammar notes and assistants (A4, A5). */
    @GET("user/ai-preferences")
    suspend fun getAiPreferences(): Response<ApiResponse<AiPreferences>>

    /** Replaces each list given (Premium). */
    @PUT("user/ai-preferences")
    suspend fun saveAiPreferences(@Body request: AiPreferencesUpdate): Response<ApiResponse<AiPreferences>>

    /** Deletes every tone, the grammar notes and every assistant (any plan). */
    @DELETE("user/ai-preferences")
    suspend fun deleteAiPreferences(): Response<ApiResponse<AiPreferences>>

    @POST("content/generate")
    suspend fun generateContent(
        @Body request: ContentGenerateRequest,
        @Header(AiCallRetry.HEADER) idempotencyKey: String
    ): Response<ResponseBody>

    // ─── User ─────────────────────────────────────────────────────────────────

    /** Deletes the account and all its data. Needs a fresh Firebase sign-in (401 REAUTH_REQUIRED otherwise). */
    @HTTP(method = "DELETE", path = "user", hasBody = true)
    suspend fun deleteAccount(@Body body: DeleteAccountRequest): Response<ApiResponse<DeleteAccountData>>

    /** Checks a Google Play purchase with Google on the server and turns Premium on (docs/billing/PLAY-BILLING-POLICY.md). */
    @POST("billing/play/verify")
    suspend fun verifyPlayPurchase(@Body body: VerifyPurchaseRequest): Response<ApiResponse<VerifyPurchaseResponse>>

    /** This account's invite code, link and counts (docs/billing/REFERRAL.md). */
    @GET("referral")
    suspend fun getReferral(): Response<ApiResponse<ReferralResponse>>

    /** Uses a friend's invite code; the server checks every rule and gives both the days. */
    @POST("referral/claim")
    suspend fun claimInvite(@Body body: ClaimInviteRequest): Response<ApiResponse<ClaimInviteResponse>>

    @GET("user/quota")
    suspend fun getUserQuota(): Response<ApiResponse<QuotaResponse>>

    @GET("user/stats")
    suspend fun getUserStats(): Response<UserStatsResponse>

    @GET("user/me")
    suspend fun getMe(): Response<ApiResponse<MeResponse>>

    @GET("user/profile")
    suspend fun getProfile(): Response<ApiResponse<ProfileResponse>>

    /** Saves only the fields sent; `preferences` and `consent` merge field by field. */
    @PUT("user/profile")
    suspend fun updateProfile(
        @Body request: ProfileUpdateRequest
    ): Response<ApiResponse<ProfileResponse>>

    /**
     * The personal dictionary: the account's whole list, its version and the plan's limit; with
     * [since] (the version the device has) only what changed since then, when the server still knows.
     */
    @GET("user/dictionary")
    suspend fun getDictionary(
        @Query("since") since: Long? = null
    ): Response<ApiResponse<DictionaryResponse>>

    /** Adds and removes words (set operations, at most 100 of each); answers like [getDictionary]. */
    @POST("user/dictionary")
    suspend fun updateDictionary(
        @Body request: DictionaryUpdateRequest
    ): Response<ApiResponse<DictionaryResponse>>

    // ─── Documents ────────────────────────────────────────────────────────────

    @GET("documents")
    suspend fun getDocuments(): Response<DocumentListResponse>

    @GET("documents/{id}")
    suspend fun getDocument(
        @Path("id") id: String
    ): Response<DocumentResponse>

    @POST("documents")
    suspend fun createDocument(
        @Body request: CreateDocumentRequest
    ): Response<DocumentResponse>

    @PATCH("documents/{id}")
    suspend fun updateDocument(
        @Path("id") id: String,
        @Body request: UpdateDocumentRequest
    ): Response<ApiResponse<Unit>>

    @DELETE("documents/{id}")
    suspend fun deleteDocument(
        @Path("id") id: String
    ): Response<ApiResponse<Unit>>

    @POST("documents/{id}/corrections")
    suspend fun incrementCorrections(
        @Path("id") id: String,
        @Body request: IncrementCorrectionsRequest
    ): Response<ApiResponse<Unit>>

    // ─── Feedback and events (docs/design/FEEDBACK-AND-TRACKING.md) ─────────────

    /** Product events; never user text. Answers 202. Sign-in optional. */
    @POST("events")
    suspend fun sendEvents(
        @Body batch: EventBatch
    ): Response<ResponseBody>

    /**
     * Rules results upload (shared/basic-check/rules-upload.ts): the final text the on-device rules
     * checked, with their results. Signed in only; answers 202. Built by [com.kharagedition.yiglychecker.assistant.RulesUpload.toJson].
     */
    @POST("rules/results")
    suspend fun sendRulesResults(
        @Body body: RequestBody
    ): Response<ResponseBody>

    /** Thumbs, issues and comment on an AI result (or the app). Answers 201. Sign-in optional. */
    @POST("feedback")
    suspend fun sendFeedback(
        @Body request: FeedbackRequest
    ): Response<ResponseBody>

    companion object {
        val BASE_URL: String get() = AppConstant.BASE_URL
        val ENV: String get() = AppConstant.ENV
    }
}
