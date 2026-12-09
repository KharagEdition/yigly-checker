package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * `POST /v1/reply` (AI actions contract, A1): replies to a message the user received.
 * [text] is the message (1..3000), [intent] what the reply should say (≤300). Nulls are left out.
 */
data class ReplyRequest(
    @SerializedName("text") val text: String,
    @SerializedName("mood") val mood: String,
    @SerializedName("intent") val intent: String? = null,
    @SerializedName("language") val language: String = "auto",
    @SerializedName("variations") val variations: Int = 3,
    /** True only for "↻ 3 more": the server skips its cache. */
    @SerializedName("fresh") val fresh: Boolean? = null
) {
    companion object {
        /** The body the app sends: three replies in the message's language; blank intent left out. */
        fun of(text: String, mood: String, intent: String?, fresh: Boolean = false) = ReplyRequest(
            text = text,
            mood = mood,
            intent = intent?.trim()?.takeIf { it.isNotEmpty() },
            fresh = if (fresh) true else null
        )
    }
}

/** `data` of `POST /v1/reply`. */
data class ReplyResponse(
    @SerializedName("mood") val mood: String = "",
    @SerializedName("language") val language: String = "",
    @SerializedName("replies") val replies: List<String> = emptyList(),
    @SerializedName("meta") val meta: AiMeta? = null
)
