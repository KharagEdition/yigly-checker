package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Response from translation endpoint.
 */
data class TranslateResponse(
    @SerializedName("original")
    val original: String = "",

    @SerializedName("translated")
    val translated: String = "",

    @SerializedName("sourceLang")
    val sourceLang: String = "",

    @SerializedName("targetLang")
    val targetLang: String = "",

    @SerializedName("notes")
    val notes: String? = null,

    @SerializedName("meta")
    val meta: AiMeta? = null
)
