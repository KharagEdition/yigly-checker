package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferences
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferencesUpdate
import com.kharagedition.yiglychecker.data.remote.dto.AssistCapabilities
import com.kharagedition.yiglychecker.data.remote.dto.AssistPreset
import com.kharagedition.yiglychecker.data.remote.dto.CustomToneResponse
import com.kharagedition.yiglychecker.data.remote.dto.AssistResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
import com.kharagedition.yiglychecker.data.remote.dto.ReplyResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import com.kharagedition.yiglychecker.domain.model.UserQuota
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import java.time.Instant

/**
 * Checks the plan before any AI call:
 *  - text longer than the plan's characters-per-request is refused with the same
 *    `TEXT_TOO_LONG_FOR_PLAN` error the server would send, without spending a request;
 *  - once the words for Rewrite/Tone, Translate and Write are used up (from [quota], or after the
 *    server refused one with scope "extras"), those are refused here too. Grammar is never locked.
 *
 * [quota] is the last known plan (null = unknown, so everything is sent). [onExtrasUsedUp] is told
 * when the server says the extras are used up, so the caller can remember it in the cached quota.
 */
class PlanLimitedAssistantRepository(
    private val delegate: AssistantRepository,
    private val onExtrasUsedUp: (PlanLimitError.ExtrasLimitReached) -> Unit = {},
    private val quota: () -> UserQuota?
) : AssistantRepository {

    /** The server's last "extras used up" refusal, until it resets. */
    @Volatile
    private var extrasRefusal: PlanLimitError.ExtrasLimitReached? = null

    /** Signed out: the last account's refusal does not apply to the next one. */
    fun forgetAccount() {
        extrasRefusal = null
    }

    /** The refusal for [text], or null when it may be sent. */
    fun tooLong(text: String): ApiResult.Error? {
        val q = quota() ?: return null
        return PlanLimitError.checkLength(text, q.maxChars, q.plan)?.toApiError()
    }

    /** The refusal for Rewrite/Tone, Translate and Write while their words are used up, else null. */
    fun extrasLocked(now: Instant = Instant.now()): ApiResult.Error? {
        quota()?.extrasLimit(now)?.let { return it.toApiError() }
        val refusal = extrasRefusal ?: return null
        val reset = refusal.resetAt?.let { runCatching { Instant.parse(it) }.getOrNull() }
        if (reset != null && !now.isBefore(reset)) {
            extrasRefusal = null
            return null
        }
        return refusal.toApiError()
    }

    /** Remembers a server refusal with scope "extras". */
    private fun <T> ApiResult<T>.watchExtras(): ApiResult<T> {
        if (this is ApiResult.Error) {
            (PlanLimitError.from(this) as? PlanLimitError.ExtrasLimitReached)?.let {
                extrasRefusal = it
                onExtrasUsedUp(it)
            }
        }
        return this
    }

    override suspend fun adjustTone(text: String, tone: String, fresh: Boolean): ApiResult<ToneAdjustmentResponse> =
        tooLong(text) ?: extrasLocked() ?: delegate.adjustTone(text, tone, fresh).watchExtras()

    override suspend fun checkGrammar(text: String): ApiResult<GrammarCheckResponse> =
        tooLong(text) ?: delegate.checkGrammar(text)

    override suspend fun checkGrammar(text: String, dictionary: List<String>): ApiResult<GrammarCheckResponse> =
        tooLong(text) ?: delegate.checkGrammar(text, dictionary)

    override suspend fun quickCheck(text: String, dictionary: List<String>): ApiResult<GrammarCheckResponse> =
        tooLong(text) ?: delegate.quickCheck(text, dictionary)

    override suspend fun humanize(text: String, voice: String, voiceSample: String?): ApiResult<HumanizeResponse> =
        tooLong(text) ?: delegate.humanize(text, voice, voiceSample)

    override suspend fun translate(
        text: String,
        targetLanguage: String,
        sourceLanguage: String
    ): ApiResult<TranslateResponse> =
        tooLong(text) ?: extrasLocked() ?: delegate.translate(text, targetLanguage, sourceLanguage).watchExtras()

    /** Reply counts against the extras like Rewrite (text and intent words). */
    override suspend fun reply(text: String, mood: String, intent: String?, fresh: Boolean): ApiResult<ReplyResponse> =
        tooLong(text) ?: extrasLocked() ?: delegate.reply(text, mood, intent, fresh).watchExtras()

    /** Summary, continue, explain and honorific count against the extras like Rewrite. */
    override suspend fun assist(
        action: String,
        text: String,
        fresh: Boolean,
        direction: String?,
        explainIn: String?
    ): ApiResult<AssistResponse> =
        tooLong(text) ?: extrasLocked() ?: delegate.assist(action, text, fresh, direction, explainIn).watchExtras()

    /** No text and no words: never locked. */
    override suspend fun capabilities(): ApiResult<AssistCapabilities> = delegate.capabilities()

    /** Saved settings: no text checked and no words used, so never locked here (the server checks Premium). */
    override suspend fun aiPreferences(): ApiResult<AiPreferences> = delegate.aiPreferences()
    override suspend fun saveAiPreferences(update: AiPreferencesUpdate): ApiResult<AiPreferences> = delegate.saveAiPreferences(update)
    override suspend fun deleteAiPreferences(): ApiResult<AiPreferences> = delegate.deleteAiPreferences()
    override suspend fun assistPresets(): ApiResult<List<AssistPreset>> = delegate.assistPresets()

    /** My tones and My assistants: the same too-long and used-up checks as Rewrite. */
    override suspend fun customTone(text: String, toneId: String, fresh: Boolean): ApiResult<CustomToneResponse> =
        tooLong(text) ?: extrasLocked() ?: delegate.customTone(text, toneId, fresh).watchExtras()

    override suspend fun runAssistant(text: String, assistantId: String?, presetId: String?): ApiResult<AssistResponse> =
        tooLong(text) ?: extrasLocked() ?: delegate.runAssistant(text, assistantId, presetId).watchExtras()

    override suspend fun generateContent(prompt: String, context: String?, maxLength: Int): Flow<SseEvent> {
        // The server checks the prompt it receives, which includes the context.
        val sent = if (!context.isNullOrBlank()) "$context\n\n$prompt" else prompt
        val refused = tooLong(sent) ?: extrasLocked() ?: return delegate.generateContent(prompt, context, maxLength)
        return flowOf(SseEvent.Error(refused.message))
    }
}
