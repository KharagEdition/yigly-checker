package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

/**
 * Canned results that need no account and no network. Used by the "Try it here" tutorial, and by
 * debug builds to exercise the floating assistant without signing in.
 *
 * It recognises a few known mistakes (a Tibetan sample and an English one) and leaves other text alone.
 */
class DemoAssistantRepository(
    private val latencyMillis: Long = 600,
    /** Explanations in the app's language, by the mistake's text (the tutorial passes them). */
    private val explanations: Map<String, String> = emptyMap(),
) : AssistantRepository {

    private data class Rule(
        val find: String,
        val replacement: String,
        val errorType: String,
        val explanation: String,
        /** Only match when followed by this text (for context), or empty. */
        val before: String = "",
        val after: String = ""
    )

    private val rules = listOf(
        Rule("རངསྐུ", "རང་སྐུ", "punctuation", "Add a tsheg (་) after the syllable རང.", after = "་"),
        Rule("གཟགས", "གཟུགས", "spelling", "Needs the zhabkyu vowel (ུ)."),
        Rule("ང་ཡིག་ཆ", "ངས་ཡིག་ཆ", "grammar", "Use ངས་ when ང is the one doing the action (བྲིས་)."),
        Rule("teh", "the", "spelling", "Misspelled word."),
        Rule("dont", "don't", "punctuation", "Add an apostrophe."),
        Rule("She go ", "She goes ", "grammar", "Use goes with she.")
    )

    override suspend fun checkGrammar(text: String): ApiResult<GrammarCheckResponse> {
        delay(latencyMillis)
        val corrections = ArrayList<GrammarCorrection>()
        for (rule in rules) {
            var from = 0
            while (true) {
                val at = text.indexOf(rule.find, from)
                if (at < 0) break
                // Report only the part that changes, so offsets stay tight.
                val prefix = commonPrefix(rule.find, rule.replacement)
                val suffix = commonSuffix(rule.find.drop(prefix), rule.replacement.drop(prefix))
                val oldPart = rule.find.substring(prefix, rule.find.length - suffix)
                val newPart = rule.replacement.substring(prefix, rule.replacement.length - suffix)
                val start = at + prefix
                corrections.add(
                    GrammarCorrection(
                        errorType = rule.errorType,
                        original = oldPart,
                        replacement = newPart,
                        startIndex = start,
                        endIndex = start + oldPart.length,
                        explanation = explanations[rule.find] ?: rule.explanation,
                        confidence = 0.95
                    )
                )
                from = at + rule.find.length
            }
        }
        corrections.sortBy { it.startIndex }
        var corrected = text
        for (c in corrections.sortedByDescending { it.startIndex }) {
            corrected = corrected.replaceRange(c.startIndex, c.endIndex, c.replacement)
        }
        return ApiResult.Success(
            GrammarCheckResponse(
                original = text,
                corrected = corrected,
                isCorrect = corrections.isEmpty(),
                language = if (text.any { it.code in 0x0F00..0x0FFF }) "bo" else "en",
                honorificRegister = "unknown",
                corrections = corrections
            )
        )
    }

    override suspend fun adjustTone(text: String, tone: String, fresh: Boolean): ApiResult<ToneAdjustmentResponse> {
        delay(latencyMillis)
        return ApiResult.Success(
            ToneAdjustmentResponse(
                original = text,
                tone = tone,
                variations = listOf(1, 2, 3).map { "[$tone $it] $text" }
            )
        )
    }

    override suspend fun humanize(text: String, voice: String, voiceSample: String?): ApiResult<HumanizeResponse> {
        delay(latencyMillis)
        return ApiResult.Success(HumanizeResponse(original = text, humanized = "[$voice] $text", voice = voice))
    }

    override suspend fun translate(
        text: String,
        targetLanguage: String,
        sourceLanguage: String
    ): ApiResult<TranslateResponse> {
        delay(latencyMillis)
        return ApiResult.Success(
            TranslateResponse(
                original = text,
                translated = "[$sourceLanguage → $targetLanguage] $text",
                sourceLang = sourceLanguage,
                targetLang = targetLanguage
            )
        )
    }

    override suspend fun generateContent(prompt: String, context: String?, maxLength: Int): Flow<SseEvent> =
        emptyFlow()

    private fun commonPrefix(a: String, b: String): Int {
        var i = 0
        while (i < a.length && i < b.length && a[i] == b[i]) i++
        return i
    }

    private fun commonSuffix(a: String, b: String): Int {
        var i = 0
        while (i < a.length && i < b.length && a[a.length - 1 - i] == b[b.length - 1 - i]) i++
        return i
    }
}
