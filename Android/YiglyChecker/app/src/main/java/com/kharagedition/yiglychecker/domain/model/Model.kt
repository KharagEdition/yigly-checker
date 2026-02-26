package com.kharagedition.yiglychecker.domain.model

import android.content.Context

data class Document(
    val id: String = "",
    val title: String = "",
    val content: String = "",
    val preview: String = "",
    val lastEdited: Long = System.currentTimeMillis(),
    val corrections: Int = 0
) {
    fun getFormattedLastEdited(context: Context): String {
        val now = System.currentTimeMillis()
        // Clamp to 0 in case server clock is slightly ahead of device clock
        val diff = maxOf(0L, now - lastEdited)

        return when {
            diff < 60_000L         -> context.getString(com.kharagedition.yiglychecker.R.string.time_just_now)
            diff < 3_600_000L      -> context.getString(
                com.kharagedition.yiglychecker.R.string.time_minutes_ago, diff / 60_000L
            )
            diff < 86_400_000L     -> context.getString(
                com.kharagedition.yiglychecker.R.string.time_hours_ago, diff / 3_600_000L
            )
            diff < 604_800_000L    -> context.getString(
                com.kharagedition.yiglychecker.R.string.time_days_ago, diff / 86_400_000L
            )
            diff < 2_592_000_000L  -> context.getString(
                com.kharagedition.yiglychecker.R.string.time_weeks_ago, diff / 604_800_000L
            )
            else                   -> context.getString(
                com.kharagedition.yiglychecker.R.string.time_months_ago, diff / 2_592_000_000L
            )
        }
    }
}

data class Suggestion(
    val id: String,
    val type: String, // "error", "warning", "suggestion"
    val category: String, // "Grammar", "Spelling", "Style", etc.
    val message: String,
    val original: String,
    val replacement: String,
    val position: Int,
    val length: Int
)

data class User(
    val id: String,
    val name: String,
    val email: String,
    val documentCount: Int,
    val wordsChecked: String,
    val accuracy: String,
    val photoUrl: String? = null
)

data class UserStats(
    val documentCount: Int = 0,
    val totalWords: Int = 0,
    val totalCorrections: Int = 0
) {
    val formattedWords: String
        get() = when {
            totalWords >= 1_000_000 -> "${totalWords / 1_000_000}M"
            totalWords >= 1_000     -> "${totalWords / 1_000}K"
            else                    -> totalWords.toString()
        }
}

data class GrammarCheckRequest(
    val text: String,
    val language: String = "en-US"
)

data class GrammarCheckResponse(
    val suggestions: List<Suggestion>,
    val score: Int,
    val wordCount: Int
)

data class ToneOption(
    val id: String,
    val titleRes: Int,
    val descriptionRes: Int,
    val icon: String // Can be used for icon identification
)

sealed class ApiResult<out T> {
    data class Success<T>(val data: T) : ApiResult<T>()
    data class Error(val message: String, val code: Int? = null) : ApiResult<Nothing>()
    data object Loading : ApiResult<Nothing>()
}


data class GrammarIssue(
    val startIndex: Int = 0,
    val endIndex: Int = 0,
    val incorrectWord: String = "",
    val suggestions: List<String> = emptyList(),
    val reason: String = "",
    val issueType: IssueType = IssueType.GRAMMAR,
    val confidence: Double = 0.8,  // 0-1 confidence score
    val groupId: String? = null   // For grouping identical errors
)

enum class IssueType {
    SPELLING,
    GRAMMAR,
    CAPITALIZATION,
    PUNCTUATION,
    WORD_CHOICE,
    HONORIFIC;

    companion object {
        fun fromErrorType(errorType: String): IssueType {
            return when (errorType.lowercase()) {
                "spelling" -> SPELLING
                "grammar" -> GRAMMAR
                "punctuation" -> PUNCTUATION
                "honorific" -> HONORIFIC
                "word_choice" -> WORD_CHOICE
                else -> GRAMMAR
            }
        }

        fun fromReason(reason: String): IssueType {
            return when {
                reason.contains("uppercase", ignoreCase = true) ||
                        reason.contains("capitalize", ignoreCase = true) -> CAPITALIZATION

                reason.contains("spelling", ignoreCase = true) -> SPELLING
                reason.contains("punctuation", ignoreCase = true) -> PUNCTUATION
                reason.contains("grammar", ignoreCase = true) -> GRAMMAR
                reason.contains("word choice", ignoreCase = true) -> WORD_CHOICE
                reason.contains("honorific", ignoreCase = true) -> HONORIFIC
                else -> GRAMMAR
            }
        }
    }
}

/**
 * User quota information for API usage tracking.
 */
data class UserQuota(
    val used: Int = 0,
    val limit: Int = 0,
    val remaining: Int = 0,
    val resetAt: String = "",
    val isExceeded: Boolean = false,
    val period: String = "daily"
) {
    /**
     * Returns the usage percentage (0-100).
     */
    fun getUsagePercentage(): Int {
        return if (limit > 0) {
            ((used.toFloat() / limit.toFloat()) * 100).toInt()
        } else 0
    }

    /**
     * Returns the remaining percentage (0-100).
     */
    fun getRemainingPercentage(): Int {
        return if (limit > 0) {
            ((remaining.toFloat() / limit.toFloat()) * 100).toInt()
        } else 0
    }

    /**
     * Returns true if quota is low (less than 20% remaining).
     */
    fun isLow(): Boolean {
        return getRemainingPercentage() < 20
    }

    /**
     * Returns true if quota is critical (less than 10% remaining).
     */
    fun isCritical(): Boolean {
        return getRemainingPercentage() < 10
    }
}