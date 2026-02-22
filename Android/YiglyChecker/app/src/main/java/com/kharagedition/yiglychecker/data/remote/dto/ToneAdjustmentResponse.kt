package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Response from tone adjustment endpoint.
 * Uses "variations" field instead of "samples".
 */
data class ToneAdjustmentResponse(
    @SerializedName("original")
    val original: String = "",

    @SerializedName("tone")
    val tone: String = "",

    @SerializedName("language")
    val language: String = "",

    @SerializedName("variations")
    val variations: List<String> = emptyList(),

    @SerializedName("meta")
    val meta: AiMeta? = null
)
