package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Request for AI content generation endpoint.
 * Allows generating content from scratch or using existing text as context.
 */
data class ContentGenerateRequest(
    @SerializedName("prompt")
    val prompt: String,

    @SerializedName("language")
    val language: String = "auto",

    @SerializedName("style")
    val style: String = "standard",

    @SerializedName("maxLength")
    val maxLength: Int = 800
)

/**
 * Metadata about the content generation process.
 */
data class ContentMeta(
    @SerializedName("model")
    val model: String?,

    @SerializedName("provider")
    val provider: String?,

    @SerializedName("processingTimeMs")
    val processingTimeMs: Long?,

    @SerializedName("characterCount")
    val characterCount: Int?
)
