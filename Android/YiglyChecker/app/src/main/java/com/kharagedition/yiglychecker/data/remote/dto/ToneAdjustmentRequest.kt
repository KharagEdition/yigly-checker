package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Request for tone adjustment endpoint.
 */
data class ToneAdjustmentRequest(
    @SerializedName("text")
    val text: String,

    @SerializedName("tone")
    val tone: String,

    @SerializedName("language")
    val language: String = "auto",

    @SerializedName("variations")
    val variations: Int = 3
)
