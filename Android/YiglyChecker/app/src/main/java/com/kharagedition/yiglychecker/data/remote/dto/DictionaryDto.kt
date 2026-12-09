package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * `POST /v1/user/dictionary`: set operations, at most 100 of each per call. [since]: the version the
 * device has, so the answer carries only what changed since then (left out: the whole list).
 */
data class DictionaryUpdateRequest(
    @SerializedName("add")
    val add: List<String>? = null,

    @SerializedName("remove")
    val remove: List<String>? = null,

    @SerializedName("since")
    val since: Long? = null
)

/**
 * `GET` / `POST /v1/user/dictionary` data: either the whole list (`full: true`, [words]) or, when the
 * device sent `since` and the server's change log covers it, only [changes] since then (`full: false`).
 * Every field has a default, so an older server's `{ words, version }` still parses (no [full]: a
 * [words] list is the whole list; no [limit]: the device keeps the one it has). Gson ignores keys it
 * does not know.
 */
data class DictionaryResponse(
    @SerializedName("full")
    val full: Boolean? = null,

    @SerializedName("words")
    val words: List<String>? = null,

    @SerializedName("changes")
    val changes: DictionaryChanges? = null,

    @SerializedName("version")
    val version: Long = 0,

    /** Words in the account's list (may be over [limit] after the plan went down). */
    @SerializedName("count")
    val count: Int? = null,

    /** The most words this account's plan allows (Free 100, Starter 5,000, Premium 50,000). */
    @SerializedName("limit")
    val limit: Int? = null,

    /** POST only: words the server refused (`list_full`, or a `WordProblem`). */
    @SerializedName("rejected")
    val rejected: List<DictionaryRejection>? = null
)

/** What changed in the account's list since the version the device sent: removes, then adds. */
data class DictionaryChanges(
    @SerializedName("add")
    val add: List<String>? = null,

    @SerializedName("remove")
    val remove: List<String>? = null
)

data class DictionaryRejection(
    @SerializedName("word")
    val word: String? = null,

    @SerializedName("problem")
    val problem: String? = null
)
