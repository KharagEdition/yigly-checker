package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Response from user quota endpoint.
 */
data class QuotaResponse(
    @SerializedName("quota")
    val quota: Quota? = null
)

/**
 * Word usage for the current period (`quota.words`, the current shape).
 * A null limit, remaining or maxChars means "no limit".
 */
data class WordUsage(
    @SerializedName("unit")
    val unit: String? = null,

    /** "day" or "month". */
    @SerializedName("period")
    val period: String? = null,

    @SerializedName("used")
    val used: Int = 0,

    @SerializedName("limit")
    val limit: Int? = null,

    @SerializedName("remaining")
    val remaining: Int? = null,

    /** Characters per request; null = no plan cap. */
    @SerializedName("maxChars")
    val maxChars: Int? = null,

    @SerializedName("resetAt")
    val resetAt: String? = null,

    @SerializedName("isExceeded")
    val isExceeded: Boolean = false,

    @SerializedName("usedToday")
    val usedToday: Int? = null,

    /** How many words one Tibetan syllable counts as. */
    @SerializedName("tibetanSyllableWeight")
    val tibetanSyllableWeight: Int? = null,

    /** Words for Rewrite/Tone, Translate and Write; only on plans that have such an allowance (Free). */
    @SerializedName("extras")
    val extras: ExtrasUsage? = null
)

/** `quota.words.extras`: the share of the period's words that Rewrite/Tone, Translate and Write may use. */
data class ExtrasUsage(
    @SerializedName("used")
    val used: Int = 0,

    @SerializedName("limit")
    val limit: Int? = null,

    @SerializedName("remaining")
    val remaining: Int? = null,

    @SerializedName("isExceeded")
    val isExceeded: Boolean = false
)

/** Old (pre-words) usage numbers; servers now put word counts in them. */
data class LegacyUsage(
    @SerializedName("totalTokens")
    val totalTokens: Int = 0
)

/** Old (pre-words) limits. */
data class LegacyLimits(
    @SerializedName("dailyTokens")
    val dailyTokens: Int = 0
)

/** Old (pre-words) remaining amount. */
data class LegacyRemaining(
    @SerializedName("dailyTokens")
    val dailyTokens: Int = 0
)

/**
 * The user's plan and usage. New servers send [plan], [unlimited] and [words]; the old
 * token-named fields are read only when [words] is missing.
 */
data class Quota(
    @SerializedName("plan")
    val plan: String? = null,

    @SerializedName("unlimited")
    val unlimited: Boolean? = null,

    @SerializedName("words")
    val words: WordUsage? = null,

    // Legacy fields
    @SerializedName("tier")
    val tier: String? = null,

    @SerializedName("used")
    val used: LegacyUsage? = null,

    @SerializedName("limits")
    val limits: LegacyLimits? = null,

    @SerializedName("remaining")
    val remaining: LegacyRemaining? = null,

    @SerializedName("resetAt")
    val resetAt: String? = null,

    @SerializedName("isExceeded")
    val isExceeded: Boolean = false
)
