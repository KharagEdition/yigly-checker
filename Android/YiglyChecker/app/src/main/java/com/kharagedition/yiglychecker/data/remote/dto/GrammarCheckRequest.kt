package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Request for `POST grammar/check-v2`: the whole text the user is writing (the app never sends a
 * `selection` range).
 *
 * [allowRulesFallback]: when the AI call fails, the server may answer with its grammar rules
 * instead, marked `fallback: "rules"` ([GrammarCheckResponse.isRulesFallback]), and refund the
 * words. The server does this only on opt-in, because a client that does not read `fallback` would
 * take an empty rules answer for "all good". `CheckSession` reads it (the `aiUnavailable` state), so
 * the app opts in. Older servers ignore the field (their schema drops unknown keys).
 */
data class GrammarCheckRequest(
    @SerializedName("text")
    val text: String,

    @SerializedName("language")
    val language: String = "auto",

    @SerializedName("allowRulesFallback")
    val allowRulesFallback: Boolean = true,

    /**
     * The user's personal dictionary words that occur in [text] (at most 200), kept as written by the
     * server. Null (left out of the JSON) when there are none.
     */
    @SerializedName("dictionary")
    val dictionary: List<String>? = null
)

/**
 * Request for `POST grammar/quick`: the grammar rules only (no AI, no words charged). Sent only for the
 * English of a text while the rules cannot run on this phone (assistant/rules/WithServerEnglish).
 */
data class QuickCheckRequest(
    @SerializedName("text")
    val text: String,

    /** The personal dictionary words that occur in [text]; null (left out) when there are none. */
    @SerializedName("dictionary")
    val dictionary: List<String>? = null
)
