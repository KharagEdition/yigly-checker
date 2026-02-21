package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Response from grammar check endpoint.
 * Matches the actual backend API response structure.
 */
data class GrammarCheckResponse(
    @SerializedName("original")
    val original: String,

    @SerializedName("corrected")
    val corrected: String,

    @SerializedName("isCorrect")
    val isCorrect: Boolean,

    @SerializedName("language")
    val language: String,

    @SerializedName("honorificRegister")
    val honorificRegister: String?,

    @SerializedName("corrections")
    val corrections: List<GrammarCorrection>,

    @SerializedName("correctionGroups")
    val correctionGroups: List<CorrectionGroup>?,

    @SerializedName("suggestions")
    val suggestions: List<String>,

    @SerializedName("meta")
    val meta: AiMeta
)

/**
 * Individual grammar correction with new confidence and group_id fields.
 */
data class GrammarCorrection(
    @SerializedName("error_type")
    val errorType: String,

    val original: String,

    val replacement: String,

    @SerializedName("start_index")
    val startIndex: Int,

    @SerializedName("end_index")
    val endIndex: Int,

    val explanation: String,

    val confidence: Double,

    @SerializedName("group_id")
    val groupId: String?
)

/**
 * Group of identical corrections for "Replace All Same" feature.
 */
data class CorrectionGroup(
    @SerializedName("group_id")
    val groupId: String,

    val pattern: String,

    @SerializedName("instance_count")
    val instanceCount: Int,

    @SerializedName("avg_confidence")
    val avgConfidence: Double,

    @SerializedName("correction_ids")
    val correctionIds: List<String>
)
