package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Response from grammar check endpoint.
 * Matches the actual backend API response structure.
 */
data class GrammarCheckResponse(
    @SerializedName("original")
    val original: String = "",

    @SerializedName("corrected")
    val corrected: String = "",

    @SerializedName("isCorrect")
    val isCorrect: Boolean = false,

    @SerializedName("language")
    val language: String = "",

    @SerializedName("honorificRegister")
    val honorificRegister: String? = null,

    @SerializedName("corrections")
    val corrections: List<GrammarCorrection> = emptyList(),

    @SerializedName("correctionGroups")
    val correctionGroups: List<CorrectionGroup>? = null,

    @SerializedName("suggestions")
    val suggestions: List<String> = emptyList(),

    @SerializedName("meta")
    val meta: AiMeta? = null
)

/**
 * Individual grammar correction with new confidence and group_id fields.
 */
data class GrammarCorrection(
    @SerializedName("error_type")
    val errorType: String = "",

    val original: String = "",

    val replacement: String = "",

    @SerializedName("start_index")
    val startIndex: Int = 0,

    @SerializedName("end_index")
    val endIndex: Int = 0,

    val explanation: String = "",

    val confidence: Double = 0.0,

    @SerializedName("group_id")
    val groupId: String? = null
)

/**
 * Group of identical corrections for "Replace All Same" feature.
 */
data class CorrectionGroup(
    @SerializedName("group_id")
    val groupId: String = "",

    val pattern: String = "",

    @SerializedName("instance_count")
    val instanceCount: Int = 0,

    @SerializedName("avg_confidence")
    val avgConfidence: Double = 0.0,

    @SerializedName("correction_ids")
    val correctionIds: List<String> = emptyList()
)
