package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.domain.model.IssueType

/**
 * One suggested fix in the text being checked.
 *
 * [start] and [end] are character offsets into the text at the moment of the check (end exclusive).
 * They are kept up to date as other fixes are accepted.
 */
data class ReviewIssue(
    val id: Int,
    val type: IssueType,
    val start: Int,
    val end: Int,
    val original: String,
    val replacement: String,
    val explanation: String,
    val confidence: Double = 0.0
) {
    val delta: Int get() = replacement.length - (end - start)
}
