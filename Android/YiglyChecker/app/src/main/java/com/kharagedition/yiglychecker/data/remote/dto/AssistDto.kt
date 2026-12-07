package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * `POST /v1/assist/{action}` (AI actions contract, A2): `action` = summary | continue | explain |
 * honorific. [variations] only for continue, [direction] only for honorific, [explainIn] only for
 * explain. Nulls are left out of the body.
 */
data class AssistRequest(
    @SerializedName("text") val text: String,
    @SerializedName("language") val language: String = "auto",
    @SerializedName("variations") val variations: Int? = null,
    /** True only for "↻ 3 more": the server skips its cache. */
    @SerializedName("fresh") val fresh: Boolean? = null,
    /** Honorific only: `to_honorific` or `to_plain`. */
    @SerializedName("direction") val direction: String? = null,
    /** Explain only: the language of the explanation (the app's UI language). */
    @SerializedName("explainIn") val explainIn: String? = null
) {
    companion object {
        const val SUMMARY = "summary"
        const val CONTINUE = "continue"
        const val EXPLAIN = "explain"
        const val HONORIFIC = "honorific"

        /** The body the app sends for [action]; fields another action does not take are left out. */
        fun of(action: String, text: String, fresh: Boolean = false, direction: String? = null, explainIn: String? = null) = AssistRequest(
            text = text,
            variations = if (action == CONTINUE) 3 else null,
            fresh = if (fresh) true else null,
            direction = if (action == HONORIFIC) direction ?: "to_honorific" else null,
            explainIn = if (action == EXPLAIN) explainIn ?: "auto" else null
        )
    }
}

/** `data` of `POST /v1/assist/{action}`: one result, or up to three for continue (the next sentences only). */
data class AssistResponse(
    @SerializedName("action") val action: String = "",
    @SerializedName("language") val language: String = "",
    @SerializedName("results") val results: List<String> = emptyList(),
    @SerializedName("meta") val meta: AiMeta? = null
)

/**
 * `GET /v1/assist/capabilities`: what this account and server offer. Apps show the Honorific tile
 * only when [honorific] is true. [customTones] / [assistants]: the account is Premium.
 */
data class AssistCapabilities(
    @SerializedName("tibetan") val tibetan: Boolean = false,
    @SerializedName("honorific") val honorific: Boolean = false,
    @SerializedName("customTones") val customTones: Boolean = false,
    @SerializedName("assistants") val assistants: Boolean = false
)
