package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.AssistCapabilities
import com.kharagedition.yiglychecker.data.remote.dto.AssistResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
import com.kharagedition.yiglychecker.data.remote.dto.ReplyResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

/** Hand-rolled fake: set the lambdas a test cares about, and count the calls. */
class FakeAssistantRepository : AssistantRepository {
    var grammar: (String) -> ApiResult<GrammarCheckResponse> = { text ->
        ApiResult.Success(GrammarCheckResponse(original = text, corrected = text))
    }
    var tone: (String, String) -> ApiResult<ToneAdjustmentResponse> = { text, t ->
        ApiResult.Success(ToneAdjustmentResponse(original = text, tone = t, variations = listOf("$t-1", "$t-2", "$t-3")))
    }
    var humanizeResult: (String, String) -> ApiResult<HumanizeResponse> = { text, v ->
        ApiResult.Success(HumanizeResponse(original = text, humanized = "human($v):$text", voice = v))
    }
    var translation: (String, String, String) -> ApiResult<TranslateResponse> = { text, target, source ->
        ApiResult.Success(TranslateResponse(original = text, translated = "$source>$target:$text"))
    }

    /** Simulated network time, so tests can type again while a check is in flight. */
    var latency = 0L

    var grammarCalls = 0

    /** Grammar checks that got their answer (a request the client cancels never does; the server charges it anyway). */
    var grammarFinished = 0
    var toneCalls = 0
    var humanizeCalls = 0
    var translateCalls = 0

    /** `dictionary` of each grammar check that sent one, in order. */
    val dictionarySent = mutableListOf<List<String>>()

    override suspend fun checkGrammar(text: String, dictionary: List<String>): ApiResult<GrammarCheckResponse> {
        dictionarySent += dictionary
        return checkGrammar(text)
    }

    override suspend fun checkGrammar(text: String): ApiResult<GrammarCheckResponse> {
        grammarCalls++
        if (latency > 0) delay(latency)
        grammarFinished++
        return grammar(text)
    }

    /** `fresh` of each tone request, in order. */
    val toneFresh = mutableListOf<Boolean>()

    override suspend fun adjustTone(text: String, tone: String, fresh: Boolean): ApiResult<ToneAdjustmentResponse> {
        toneCalls++
        toneFresh += fresh
        toneNames += tone
        if (latency > 0) delay(latency)
        return this.tone(text, tone)
    }

    /** `voiceSample` of each humanize request, in order. */
    val humanizeSamples = mutableListOf<String?>()

    /** `tone` of each tone request, in order. */
    val toneNames = mutableListOf<String>()

    override suspend fun humanize(text: String, voice: String, voiceSample: String?): ApiResult<HumanizeResponse> {
        humanizeCalls++
        humanizeSamples += voiceSample
        if (latency > 0) delay(latency)
        return humanizeResult(text, voice)
    }

    override suspend fun translate(
        text: String,
        targetLanguage: String,
        sourceLanguage: String
    ): ApiResult<TranslateResponse> {
        translateCalls++
        if (latency > 0) delay(latency)
        return translation(text, targetLanguage, sourceLanguage)
    }

    override suspend fun generateContent(prompt: String, context: String?, maxLength: Int): Flow<SseEvent> = emptyFlow()

    /** One `POST /v1/reply` as sent. */
    data class ReplyCall(val text: String, val mood: String, val intent: String?, val fresh: Boolean)

    var replyResult: (ReplyCall) -> ApiResult<ReplyResponse> = { call ->
        ApiResult.Success(ReplyResponse(mood = call.mood, replies = listOf("${call.mood}-1", "${call.mood}-2", "${call.mood}-3")), "req-reply")
    }
    val replyCalls = mutableListOf<ReplyCall>()

    /** One `POST /v1/assist/{action}` as sent. */
    data class AssistCall(val action: String, val text: String, val fresh: Boolean, val direction: String?, val explainIn: String?)

    var assistResult: (AssistCall) -> ApiResult<AssistResponse> = { call ->
        val n = if (call.action == "continue") 3 else 1
        ApiResult.Success(AssistResponse(action = call.action, results = (1..n).map { "${call.action}-$it" }), "req-assist")
    }
    val assistCalls = mutableListOf<AssistCall>()

    override suspend fun assist(action: String, text: String, fresh: Boolean, direction: String?, explainIn: String?): ApiResult<AssistResponse> {
        val call = AssistCall(action, text, fresh, direction, explainIn)
        assistCalls += call
        if (latency > 0) delay(latency)
        return assistResult(call)
    }

    /** Capabilities: an error (no Honorific) unless a test sets them. */
    var capabilityResult: () -> ApiResult<AssistCapabilities> = { ApiResult.Error("not set") }
    var capabilityCalls = 0

    override suspend fun capabilities(): ApiResult<AssistCapabilities> {
        capabilityCalls++
        return capabilityResult()
    }

    override suspend fun reply(text: String, mood: String, intent: String?, fresh: Boolean): ApiResult<ReplyResponse> {
        val call = ReplyCall(text, mood, intent, fresh)
        replyCalls += call
        if (latency > 0) delay(latency)
        return replyResult(call)
    }

    companion object {
        /** A correction replacing [original] at [start] with [replacement]. */
        fun fix(start: Int, original: String, replacement: String, type: String = "spelling") =
            GrammarCorrection(
                errorType = type,
                original = original,
                replacement = replacement,
                startIndex = start,
                endIndex = start + original.length,
                explanation = "why $original",
                confidence = 0.9
            )

        fun response(text: String, vararg fixes: GrammarCorrection) =
            ApiResult.Success(GrammarCheckResponse(original = text, corrected = text, corrections = fixes.toList()))
    }
}
