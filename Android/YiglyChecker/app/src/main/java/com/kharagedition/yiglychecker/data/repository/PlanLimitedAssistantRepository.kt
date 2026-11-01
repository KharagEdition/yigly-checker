package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import com.kharagedition.yiglychecker.domain.model.UserQuota
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf

/**
 * Checks the plan's characters-per-request before any AI call. Text longer than the plan allows is
 * refused here with the same `TEXT_TOO_LONG_FOR_PLAN` error the server would send, without spending
 * a request. [quota] is the last known plan (null = unknown, so everything is sent).
 */
class PlanLimitedAssistantRepository(
    private val delegate: AssistantRepository,
    private val quota: () -> UserQuota?
) : AssistantRepository {

    /** The refusal for [text], or null when it may be sent. */
    fun tooLong(text: String): ApiResult.Error? {
        val q = quota() ?: return null
        return PlanLimitError.checkLength(text, q.maxChars, q.plan)?.toApiError()
    }

    override suspend fun adjustTone(text: String, tone: String): ApiResult<ToneAdjustmentResponse> =
        tooLong(text) ?: delegate.adjustTone(text, tone)

    override suspend fun checkGrammar(text: String): ApiResult<GrammarCheckResponse> =
        tooLong(text) ?: delegate.checkGrammar(text)

    override suspend fun humanize(text: String, voice: String): ApiResult<HumanizeResponse> =
        tooLong(text) ?: delegate.humanize(text, voice)

    override suspend fun translate(
        text: String,
        targetLanguage: String,
        sourceLanguage: String
    ): ApiResult<TranslateResponse> =
        tooLong(text) ?: delegate.translate(text, targetLanguage, sourceLanguage)

    override suspend fun generateContent(prompt: String, context: String?, maxLength: Int): Flow<SseEvent> {
        // The server checks the prompt it receives, which includes the context.
        val sent = if (!context.isNullOrBlank()) "$context\n\n$prompt" else prompt
        val refused = tooLong(sent) ?: return delegate.generateContent(prompt, context, maxLength)
        return flowOf(SseEvent.Error(refused.message))
    }
}
