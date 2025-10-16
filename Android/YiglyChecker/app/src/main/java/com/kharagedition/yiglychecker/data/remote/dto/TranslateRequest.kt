package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName


data class TranslateRequest(
    @SerializedName("text")
    val text: String,
    @SerializedName("target_language")
    val targetLanguage: String,
    @SerializedName("source_language")
    val sourceLanguage: String = "auto",
    @SerializedName("model")
    val model: String = "gemini",
    @SerializedName("model_version")
    val modelVersion: String = "gemini-2.5-flash-lite"
)