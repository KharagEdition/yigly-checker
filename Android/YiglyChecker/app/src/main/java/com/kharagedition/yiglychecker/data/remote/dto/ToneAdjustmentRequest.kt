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
    val variations: Int = 3,

    /** True only for "3 more versions": the server skips its cache. Null is left out of the body. */
    @SerializedName("fresh")
    val fresh: Boolean? = null
) {
    companion object {
        /** The body the app sends: three versions; `fresh` only when new versions are asked for. */
        fun of(text: String, tone: String, fresh: Boolean = false) =
            ToneAdjustmentRequest(text, tone, "auto", 3, fresh = if (fresh) true else null)
    }
}
