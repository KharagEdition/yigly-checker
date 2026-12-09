package com.kharagedition.yiglychecker.domain.model

import android.content.Context
import java.time.Instant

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
    /** [requestId]: the `X-Request-ID` of the call, for feedback on this result. */
    data class Success<T>(val data: T, val requestId: String? = null) : ApiResult<T>()
    /**
     * @param code HTTP status code, when there was a response.
     * @param errorCode The API's own error code (for example `PREMIUM_REQUIRED`), when it sent one.
     * @param details The API's `error.details` (for example `maxChars` for `TEXT_TOO_LONG_FOR_PLAN`).
     */
    data class Error(
        val message: String,
        val code: Int? = null,
        val errorCode: String? = null,
        val details: Map<String, Any?> = emptyMap()
    ) : ApiResult<Nothing>()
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
 * Words for Rewrite/Tone, Translate and Write inside the period's words (`quota.words.extras`).
 * Only plans that have such an allowance (Free) send it.
 */
data class WordExtras(
    val used: Int = 0,
    val limit: Int = 0,
    val remaining: Int = 0,
    val isExceeded: Boolean = false,
    /** ISO time the allowance comes back; null = the quota's resetAt. */
    val resetAt: String? = null
)

/**
 * The new plans' meter (`quota.allowance`): what is left in English words and Tibetan syllables, and how
 * full the fullest counter is. [shared] = one allowance for both languages ("or"), else "and".
 */
data class WordAllowance(
    val shared: Boolean = false,
    /** The fullest counter, 0-100. */
    val usedPercent: Double = 0.0,
    val englishWordsLeft: Int = 0,
    val tibetanSyllablesLeft: Int = 0
) {
    /** 0-1 share used, for the one bar. */
    val usedFraction: Float get() = (usedPercent / 100).coerceIn(0.0, 1.0).toFloat()
}

/**
 * The user's plan and word usage for the current period (GET /v1/user/quota).
 * Cached as JSON in AppPreferences, so every field has a default.
 */
data class UserQuota(
    val plan: Plan = Plan.FREE,
    /** No word limit (Premium, or an account the server marks unlimited). */
    val unlimited: Boolean = false,
    val period: UsagePeriod = UsagePeriod.DAY,
    val usedWords: Int = 0,
    /** Words per period; null = no limit. */
    val limitWords: Int? = null,
    /** Words left this period; null = no limit. */
    val remainingWords: Int? = null,
    /** Characters one request may send; null = no plan cap. */
    val maxChars: Int? = null,
    /** ISO time the period ends. */
    val resetAt: String = "",
    val isExceeded: Boolean = false,
    /** Words for Rewrite/Tone, Translate and Write; null = no separate allowance. */
    val extras: WordExtras? = null,
    /** The new plans' meter; null = the server did not send one, so the words display stays as before. */
    val allowance: WordAllowance? = null
) {
    /**
     * True when the words for Rewrite/Tone, Translate and Write are used up and have not come back
     * yet. Grammar checks are not affected.
     */
    fun extrasUsedUp(now: Instant = Instant.now()): Boolean {
        val e = extras ?: return false
        if (e.limit <= 0 || !(e.isExceeded || e.remaining <= 0)) return false
        val reset = (e.resetAt ?: resetAt).let { runCatching { Instant.parse(it) }.getOrNull() } ?: return true
        return now.isBefore(reset)
    }

    /** Why Rewrite/Tone, Translate and Write are locked (see [extrasUsedUp]), or null when they are not. */
    fun extrasLimit(now: Instant = Instant.now()): PlanLimitError.ExtrasLimitReached? {
        if (!extrasUsedUp(now)) return null
        val e = extras ?: return null
        return PlanLimitError.ExtrasLimitReached(limit = e.limit, used = e.used, resetAt = e.resetAt ?: resetAt.ifBlank { null }, plan = plan)
    }

    /** This quota after the server refused Rewrite/Tone, Translate or Write with [error]. */
    fun withExtrasUsedUp(error: PlanLimitError.ExtrasLimitReached): UserQuota {
        val limit = error.limit ?: extras?.limit?.takeIf { it > 0 } ?: FREE_EXTRAS_WORDS
        return copy(
            extras = WordExtras(
                used = error.used ?: limit,
                limit = limit,
                remaining = 0,
                isExceeded = true,
                resetAt = error.resetAt ?: extras?.resetAt
            )
        )
    }

    /** True when there is a word limit to show. */
    fun hasWordLimit(): Boolean = !isUnlimited() && (limitWords ?: 0) > 0

    /** Returns the share of the period's words used (0-100). */
    fun getUsagePercentage(): Int {
        val limit = limitWords ?: 0
        return if (limit > 0) (usedWords.toLong() * 100 / limit).toInt() else 0
    }

    /** Returns the share of the period's words left (0-100). */
    fun getRemainingPercentage(): Int {
        val limit = limitWords ?: 0
        return if (limit > 0) ((remainingWords ?: 0).toLong() * 100 / limit).toInt() else 0
    }

    /** Returns true if words are low (less than 20% left). */
    fun isLow(): Boolean = hasWordLimit() && getRemainingPercentage() < 20

    /** Returns true if words are critical (less than 10% left). */
    fun isCritical(): Boolean = hasWordLimit() && getRemainingPercentage() < 10

    /** Returns true when there is no word limit. */
    fun isUnlimited(): Boolean = unlimited || plan == Plan.PREMIUM

    /** The Humanizer and other Premium features. */
    fun isPremium(): Boolean = plan == Plan.PREMIUM
}
