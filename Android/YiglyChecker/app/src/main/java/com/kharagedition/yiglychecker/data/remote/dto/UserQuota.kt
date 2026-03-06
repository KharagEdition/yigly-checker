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
 * Token usage information.
 */
data class TokenUsage(
    @SerializedName("inputTokens")
    val inputTokens: Int = 0,

    @SerializedName("outputTokens")
    val outputTokens: Int = 0,

    @SerializedName("totalTokens")
    val totalTokens: Int = 0
)

/**
 * Token limits information.
 */
data class TokenLimits(
    @SerializedName("dailyTokens")
    val dailyTokens: Int = 0,

    @SerializedName("maxRequestTokens")
    val maxRequestTokens: Int = 0
)

/**
 * Remaining tokens information.
 */
data class RemainingTokens(
    @SerializedName("dailyTokens")
    val dailyTokens: Int = 0
)

/**
 * User quota information with token-based tracking.
 */
data class Quota(
    @SerializedName("tier")
    val tier: String = "free",

    @SerializedName("used")
    val used: TokenUsage? = null,

    @SerializedName("limits")
    val limits: TokenLimits? = null,

    @SerializedName("remaining")
    val remaining: RemainingTokens? = null,

    @SerializedName("resetAt")
    val resetAt: String = "",

    @SerializedName("isExceeded")
    val isExceeded: Boolean = false
)

/**
 * Legacy quota fields for backward compatibility during migration.
 * These are kept in case the API still returns old format.
 */
data class LegacyQuota(
    @SerializedName("used")
    val used: Int = 0,

    @SerializedName("limit")
    val limit: Int = 0,

    @SerializedName("remaining")
    val remaining: Int = 0,

    @SerializedName("resetAt")
    val resetAt: String = "",

    @SerializedName("isExceeded")
    val isExceeded: Boolean = false,

    @SerializedName("period")
    val period: String = "daily"
)
