package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

data class GrammarCheckResponse(
    @SerializedName("detected_language")
    val detectedLanguage: String,
    @SerializedName("original_text")
    val originalText: String,
    @SerializedName("corrected_text")
    val correctedText: CorrectedText,
    @SerializedName("chunks_count")
    val chunksCount: Int,
    @SerializedName("model_used")
    val modelUsed: String,
    @SerializedName("model_version")
    val modelVersion: String,
    @SerializedName("processing_time_ms")
    val processingTimeMs: Double,
    @SerializedName("metadata")
    val metadata: GrammarMetadata
)


data class CorrectedText(
    @SerializedName("word_counting")
    val wordCounting: List<String>,
    @SerializedName("corrections")
    val corrections: List<Correction>,
    @SerializedName("corrected_statement")
    val correctedStatement: String
)

data class Correction(
    @SerializedName("word_index")
    val wordIndex: Int,
    @SerializedName("incorrect_word")
    val incorrectWord: String,
    @SerializedName("suggestion")
    val suggestion: List<String>,
    @SerializedName("reason")
    val reason: String
)

data class GrammarMetadata(
    @SerializedName("prompt_length")
    val promptLength: Int,
    @SerializedName("corrected_length")
    val correctedLength: Int,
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
    @SerializedName("avg_tokens_per_chunk")
    val avgTokensPerChunk: Int
)