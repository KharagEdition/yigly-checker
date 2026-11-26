package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Request for grammar check endpoint.
 * Simplified to only include text and language as required by the actual API.
 */
data class GrammarCheckRequest(
    @SerializedName("text")
    val text: String,

    @SerializedName("language")
    val language: String = "auto",

    /**
     * The user's personal dictionary words that occur in [text] (at most 200), kept as written by the
     * server. Null (left out of the JSON) when there are none.
     */
    @SerializedName("dictionary")
    val dictionary: List<String>? = null
)
