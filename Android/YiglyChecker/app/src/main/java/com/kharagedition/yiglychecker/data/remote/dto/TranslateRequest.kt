package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName


data class TranslateRequest(
    @SerializedName("text")
    val text: String,
    @SerializedName("target_language")
    val targetLanguage: String,
    @SerializedName("source_language")
    val sourceLanguage: String = "english",
    @SerializedName("model")
    val model: String = "gemini",
    @SerializedName("model_version")
    val modelVersion: String = "gemini-2.5-flash-lite",
    @SerializedName("language")
    val language: String = "auto",
    @SerializedName("max_chunk_size")
    val maxChunkSize: Int = 1000
)