package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Response from grammar check endpoint.
 * Matches the actual backend API response structure.
 */
data class GrammarCheckResponse(
    @SerializedName("original")
    val original: String = "",

    @SerializedName("corrected")
    val corrected: String = "",

    @SerializedName("isCorrect")
    val isCorrect: Boolean = false,

    @SerializedName("language")
    val language: String = "",

    @SerializedName("honorificRegister")
    val honorificRegister: String? = null,

    @SerializedName("corrections")
    val corrections: List<GrammarCorrection> = emptyList(),

    @SerializedName("correctionGroups")
    val correctionGroups: List<CorrectionGroup>? = null,

    @SerializedName("suggestions")
    val suggestions: List<String> = emptyList(),

    @SerializedName("meta")
    val meta: AiMeta? = null,

    /** Who answered: "rules" when only the grammar rules did (no model). Older servers leave it out. */
    @SerializedName("engine")
    val engine: String? = null,

    /** "rules": the AI was down and the server answered with its grammar rules instead (no words charged). */
    @SerializedName("fallback")
    val fallback: String? = null,

    /**
     * With `fallback: "rules"` when the rules answered because Premium's fair-use limit is reached
     * (not because the AI is down): AI is back at [FairUseInfo.resetAt].
     */
    @SerializedName("fairUse")
    val fairUse: FairUseInfo? = null,

    /**
     * The server's possible issues (the quick check's misspelt English words, rule_id `harper:spelling`).
     * Read only by [com.kharagedition.yiglychecker.assistant.rules.WithServerEnglish], which turns the
     * spelling ones into [spellingIssues].
     */
    @SerializedName("possibleIssues")
    val possibleIssues: List<QuickPossibleIssue>? = null,

    /**
     * Misspelt English words the on-device rules found (assistant/rules/DeviceRules.kt): the user picks
     * one of up to three options, never a one-click fix. Set on the device only, never read from or
     * sent to the server (transient: Gson skips it, so a parsed answer has null).
     */
    @Transient
    val spellingIssues: List<QuickPossibleIssue>? = null
) {
    /** When AI is back (ISO), if this rules answer came because Premium's fair-use limit is reached. */
    val fairUseUntil: String? get() = fairUse?.takeIf { it.limited }?.resetAt?.takeIf { it.isNotBlank() }

    /**
     * The AI did not read this text: the server's rules answered because the AI was down. Shown like
     * the on-device rules' fixes, and the text stays unchecked so the next check asks the AI again.
     */
    val isRulesFallback: Boolean get() = fallback == RULES || engine == RULES

    companion object {
        const val RULES = "rules"
    }
}

/** `data.fairUse` of a rules answer past Premium's fair-use limit (owner's request 2026-11-26). */
data class FairUseInfo(
    @SerializedName("limited")
    val limited: Boolean = false,
    /** When AI is back (ISO 8601, UTC). */
    @SerializedName("resetAt")
    val resetAt: String? = null
)

/**
 * Individual grammar correction with new confidence and group_id fields.
 */
data class GrammarCorrection(
    @SerializedName("error_type")
    val errorType: String = "",

    val original: String = "",

    val replacement: String = "",

    @SerializedName("start_index")
    val startIndex: Int = 0,

    @SerializedName("end_index")
    val endIndex: Int = 0,

    val explanation: String = "",

    val confidence: Double = 0.0,

    @SerializedName("group_id")
    val groupId: String? = null
)

/**
 * Group of identical corrections for "Replace All Same" feature.
 */
data class CorrectionGroup(
    @SerializedName("group_id")
    val groupId: String = "",

    val pattern: String = "",

    @SerializedName("instance_count")
    val instanceCount: Int = 0,

    @SerializedName("avg_confidence")
    val avgConfidence: Double = 0.0,

    @SerializedName("correction_ids")
    val correctionIds: List<String> = emptyList()
)
