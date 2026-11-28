package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/** `POST /v1/user/dictionary`: set operations, at most 100 of each per call. */
data class DictionaryUpdateRequest(
    @SerializedName("add")
    val add: List<String>? = null,

    @SerializedName("remove")
    val remove: List<String>? = null
)

/** `GET` / `POST /v1/user/dictionary` data: the account's whole list and its version. */
data class DictionaryResponse(
    @SerializedName("words")
    val words: List<String>? = null,

    @SerializedName("version")
    val version: Long = 0,

    /** POST only: words the server refused (`list_full`, or a `WordProblem`). */
    @SerializedName("rejected")
    val rejected: List<DictionaryRejection>? = null
)

data class DictionaryRejection(
    @SerializedName("word")
    val word: String? = null,

    @SerializedName("problem")
    val problem: String? = null
)
