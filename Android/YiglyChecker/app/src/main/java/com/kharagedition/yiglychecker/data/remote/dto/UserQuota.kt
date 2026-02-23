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
 * User quota information.
 */
data class Quota(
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
