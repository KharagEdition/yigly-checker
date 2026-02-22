package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Shared metadata class for all AI responses.
 */
data class AiMeta(
    @SerializedName("model")
    val model: String = "",

    @SerializedName("provider")
    val provider: String = "",

    @SerializedName("processingTimeMs")
    val processingTimeMs: Long = 0
)
