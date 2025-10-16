package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName


data class ToneMetadata(
    @SerializedName("original_length")
    val originalLength: Int,
    @SerializedName("adjusted_length")
    val adjustedLength: Int,
    @SerializedName("chunks_processed")
    val chunksProcessed: Int,
    @SerializedName("language_detected")
    val languageDetected: String,
    @SerializedName("model_identifier")
    val modelIdentifier: String,
    @SerializedName("input_tokens")
    val inputTokens: Int,
    @SerializedName("output_tokens")
    val outputTokens: Int,
    @SerializedName("total_tokens")
    val totalTokens: Int,
    @SerializedName("tone_type")
    val toneType: String
)