package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * What the on-device rules bundle answers (`YiglyRules.tibetanQuickCheck`, shared/basic-check/quick.ts):
 * the shape of a `grammar/check-v2` answer, offsets in UTF-16 units of [original]. Never sent anywhere;
 * it lives in this package so the release build keeps its field names for Gson.
 */
data class QuickCheckAnswer(
    val original: String = "",
    val corrections: List<GrammarCorrection> = emptyList(),
    val possibleIssues: List<QuickPossibleIssue> = emptyList()
)

/** A place a Tibetan rule is unsure about: nothing changed; [options] are replacements, best first. */
data class QuickPossibleIssue(
    @SerializedName("rule_id")
    val ruleId: String = "",
    @SerializedName("error_type")
    val errorType: String = "",
    val original: String = "",
    val options: List<String> = emptyList(),
    @SerializedName("start_index")
    val startIndex: Int = 0,
    @SerializedName("end_index")
    val endIndex: Int = 0,
    val explanation: String = ""
)
