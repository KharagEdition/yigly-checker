package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/** Request for `POST /v1/humanize` (Premium). */
data class HumanizeRequest(
    @SerializedName("text")
    val text: String,

    /** natural | scholar | storyteller | concise | custom */
    @SerializedName("voice")
    val voice: String = "natural",

    /** Only for `custom`: a sample of the writer's own voice (50+ characters). */
    @SerializedName("voiceSample")
    val voiceSample: String? = null,

    @SerializedName("language")
    val language: String = "auto"
)

data class HumanizeResponse(
    @SerializedName("original")
    val original: String = "",

    @SerializedName("humanized")
    val humanized: String = "",

    @SerializedName("voice")
    val voice: String = "",

    @SerializedName("language")
    val language: String = "",

    @SerializedName("meta")
    val meta: AiMeta? = null
)
