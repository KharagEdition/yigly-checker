package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

data class ToneAdjustmentResponse(
    @SerializedName("detected_language")
    val detectedLanguage: String,
    @SerializedName("original_text")
    val originalText: String,
    @SerializedName("adjusted_text")
    val adjustedText: List<String>,
    @SerializedName("tone_applied")
    val toneApplied: String,
    @SerializedName("chunks_count")
    val chunksCount: Int,
    @SerializedName("model_used")
    val modelUsed: String,
    @SerializedName("model_version")
    val modelVersion: String,
    @SerializedName("processing_time_ms")
    val processingTimeMs: Double,
    @SerializedName("metadata")
    val metadata: ToneMetadata
)