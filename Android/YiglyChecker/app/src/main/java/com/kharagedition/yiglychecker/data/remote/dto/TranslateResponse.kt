package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

data class TranslateResponse(
    @SerializedName("source_language")
    val sourceLanguage: String,
    @SerializedName("target_language")
    val targetLanguage: String,
    @SerializedName("original_text")
    val originalText: String,
    @SerializedName("translated_text")
    val translatedText: String,
    @SerializedName("chunks_count")
    val chunksCount: Int,
    @SerializedName("model_used")
    val modelUsed: String,
    @SerializedName("model_version")
    val modelVersion: String,
    @SerializedName("processing_time_ms")
    val processingTimeMs: Double,
    @SerializedName("metadata")
    val metadata: TranslationMetadata
)

data class TranslationMetadata(
    @SerializedName("original_length")
    val originalLength: Int,
    @SerializedName("translated_length")
    val translatedLength: Int,
    @SerializedName("chunks_processed")
    val chunksProcessed: Int,
    @SerializedName("source_language")
    val sourceLanguage: String,
    @SerializedName("target_language")
    val targetLanguage: String,
    @SerializedName("model_identifier")
    val modelIdentifier: String,
    @SerializedName("input_tokens")
    val inputTokens: Int,
    @SerializedName("output_tokens")
    val outputTokens: Int,
    @SerializedName("total_tokens")
    val totalTokens: Int
)