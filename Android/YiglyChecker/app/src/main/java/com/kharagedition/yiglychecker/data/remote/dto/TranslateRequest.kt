package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Request for translation endpoint.
 */
data class TranslateRequest(
    @SerializedName("text")
    val text: String,

    @SerializedName("targetLang")
    val targetLang: String,

    @SerializedName("sourceLang")
    val sourceLang: String = "auto"
)
