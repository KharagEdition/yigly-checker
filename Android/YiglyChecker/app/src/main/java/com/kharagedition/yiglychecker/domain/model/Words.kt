package com.kharagedition.yiglychecker.domain.model

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/**
 * Plans, word counting and plan-limit errors. Users see and pay in words, never AI tokens.
 *
 *   Free     5,000 words a day,     500 characters per request; at most [FREE_EXTRAS_WORDS] of them
 *            for Rewrite/Tone, Translate and Write (the "extras"). Grammar checks are not part of it.
 *   Starter  200,000 words a month, 2,000 characters per request
 *   Premium  unlimited words,       no character cap
 *
 * The server is the source of truth (GET /v1/user/quota); these numbers are only defaults.
 */
enum class Plan {
    FREE,
    STARTER,
    PREMIUM;

    companion object {
        /** Reads the API's `plan` (or the old `tier`). "paid" is the old name for Premium. */
        fun fromString(value: String?): Plan = when (value?.lowercase()) {
            "premium", "paid" -> PREMIUM
            "starter" -> STARTER
            else -> FREE
        }
    }
}

/** How often a plan's words come back. */
enum class UsagePeriod {
    DAY,
    MONTH;

    companion object {
        fun fromString(value: String?): UsagePeriod = if (value?.lowercase() == "month") MONTH else DAY
    }
}

/**
 * Counts words the way the server charges them:
 *   - non-Tibetan text: one word per whitespace-separated run that has a letter or digit;
 *   - Tibetan text: one per syllable (split on tsheg ་, shad ། and spaces), counted [TIBETAN_WORD_WEIGHT] times.
 */
object WordCount {

    /** How many words one Tibetan syllable counts as. */
    const val TIBETAN_WORD_WEIGHT = 3

    private val TIBETAN_RUN = Regex("[ༀ-࿿]+")
    /** Tibetan punctuation and separators that end a syllable (tsheg, shad, double shad, ...). */
    private val TIBETAN_BREAK = Regex("(?U)[་-༔༴༺-༽\\s]+")
    /** A Tibetan letter, vowel sign or digit: a syllable must contain one. */
    private val TIBETAN_LETTER = Regex("[༠-༳ཀ-ྼ]")
    private val WHITESPACE = Regex("(?U)\\s+")
    private val OTHER_WORD = Regex("[\\p{L}\\p{N}]")

    data class Result(
        /** Words charged: other words + Tibetan syllables x weight. */
        val billable: Int,
        /** Non-Tibetan words. */
        val words: Int,
        /** Tibetan syllables, before weighting. */
        val tibetanSyllables: Int
    )

    fun count(text: String): Result {
        if (text.isEmpty()) return Result(0, 0, 0)

        var syllables = 0
        TIBETAN_RUN.findAll(text).forEach { run ->
            syllables += run.value.split(TIBETAN_BREAK).count { TIBETAN_LETTER.containsMatchIn(it) }
        }
        val words = text.replace(TIBETAN_RUN, " ")
            .split(WHITESPACE)
            .count { OTHER_WORD.containsMatchIn(it) }

        return Result(billable = words + syllables * TIBETAN_WORD_WEIGHT, words = words, tibetanSyllables = syllables)
    }

    fun billable(text: String): Int = count(text).billable
}

/** Free's daily words for Rewrite/Tone, Translate and Write, when the server does not say. */
const val FREE_EXTRAS_WORDS = 200

/** Error codes the API uses for plan limits. */
object PlanErrorCodes {
    const val TEXT_TOO_LONG = "TEXT_TOO_LONG_FOR_PLAN"
    const val WORD_LIMIT = "WORD_LIMIT_REACHED"

    /** `error.details.scope` of a [WORD_LIMIT] refusal that only covers Rewrite, Translate and Write. */
    const val SCOPE_EXTRAS = "extras"

    /** `error.details.scope` of Premium's fair-use pause: AI is back at `details.resetAt`. */
    const val SCOPE_FAIR_USE = "fair-use"

    /** Codes older servers send for the same thing as [WORD_LIMIT]. */
    private val OLD_WORD_LIMIT = setOf("TOKEN_QUOTA_EXCEEDED", "QUOTA_EXCEEDED")

    fun isWordLimit(code: String?): Boolean = code == WORD_LIMIT || code in OLD_WORD_LIMIT
}

/** A request refused because of the plan: too long to send at once, or out of words. */
sealed class PlanLimitError {

    /** The text is longer than the plan checks at once (413 `TEXT_TOO_LONG_FOR_PLAN`). */
    data class TextTooLong(val maxChars: Int, val length: Int, val plan: Plan) : PlanLimitError()

    /**
     * The plan's words are used up (429 `WORD_LIMIT_REACHED`). [limit] is null for the hidden daily
     * fair-use cap of unlimited plans, and every field is null when an old server sent no details.
     */
    data class WordLimitReached(
        val limit: Int? = null,
        val used: Int? = null,
        val resetAt: String? = null,
        val plan: Plan? = null
    ) : PlanLimitError() {
        /** Free words come back daily, Starter monthly; null when unknown. */
        val period: UsagePeriod?
            get() = when (plan) {
                Plan.FREE -> UsagePeriod.DAY
                Plan.STARTER -> UsagePeriod.MONTH
                else -> null
            }
    }

    /**
     * The plan's daily words for Rewrite/Tone, Translate and Write are used up (429 `WORD_LIMIT_REACHED`
     * with `details.scope = "extras"`). Grammar checks still work.
     */
    data class ExtrasLimitReached(
        val limit: Int? = null,
        val used: Int? = null,
        val resetAt: String? = null,
        val plan: Plan? = null
    ) : PlanLimitError()

    /**
     * Premium's fair-use pause (429 `WORD_LIMIT_REACHED` with `details.scope = "fair-use"`): too many
     * AI words in the last [windowHours] hours, so AI tools pause until [resetAt] (ISO instant, may be
     * missing). Rule-based grammar fixes still work. No word counts, no upgrade: Premium is the top plan.
     * [message] is the server's English text ("AI is back in about 2 h 10 min ...").
     */
    data class FairUsePaused(
        val resetAt: String? = null,
        val windowHours: Int? = null,
        val plan: Plan? = Plan.PREMIUM,
        val message: String? = null
    ) : PlanLimitError()

    /** The same refusal as an [ApiResult.Error], so callers handle local and server refusals alike. */
    fun toApiError(): ApiResult.Error = when (this) {
        is TextTooLong -> ApiResult.Error(
            message = "${plan.displayName()} plan checks up to ${formatCount(maxChars)} characters at a time. " +
                "Select a shorter part or upgrade.",
            code = 413,
            errorCode = PlanErrorCodes.TEXT_TOO_LONG,
            details = mapOf("maxChars" to maxChars, "length" to length, "plan" to plan.name.lowercase())
        )
        is WordLimitReached -> ApiResult.Error(
            message = "You have used all your words for now. Upgrade your plan or try again when it resets.",
            code = 429,
            errorCode = PlanErrorCodes.WORD_LIMIT,
            details = mapOf("limit" to limit, "used" to used, "resetAt" to resetAt, "plan" to plan?.name?.lowercase())
        )
        is FairUsePaused -> ApiResult.Error(
            message = message ?: "You have reached the fair-use limit for AI. Grammar checks still work with rule-based fixes.",
            code = 429,
            errorCode = PlanErrorCodes.WORD_LIMIT,
            details = mapOf(
                "scope" to PlanErrorCodes.SCOPE_FAIR_USE,
                "resetAt" to resetAt,
                "windowHours" to windowHours,
                "plan" to plan?.name?.lowercase()
            )
        )
        is ExtrasLimitReached -> ApiResult.Error(
            message = "${(plan ?: Plan.FREE).displayName()} includes ${formatCount(limit ?: FREE_EXTRAS_WORDS)} words a day " +
                "for Rewrite, Translate and Write. Upgrade to keep using them — grammar checks still work.",
            code = 429,
            errorCode = PlanErrorCodes.WORD_LIMIT,
            details = mapOf(
                "scope" to PlanErrorCodes.SCOPE_EXTRAS,
                "limit" to limit,
                "used" to used,
                "resetAt" to resetAt,
                "plan" to plan?.name?.lowercase()
            )
        )
    }

    companion object {
        /** The plan limit behind [error], or null if it is some other failure. */
        fun from(error: ApiResult.Error): PlanLimitError? {
            val d = error.details
            return when {
                error.errorCode == PlanErrorCodes.TEXT_TOO_LONG -> {
                    val maxChars = d.int("maxChars") ?: return null
                    TextTooLong(maxChars = maxChars, length = d.int("length") ?: 0, plan = Plan.fromString(d["plan"] as? String))
                }
                PlanErrorCodes.isWordLimit(error.errorCode) && d["scope"] == PlanErrorCodes.SCOPE_EXTRAS -> ExtrasLimitReached(
                    limit = d.int("limit"),
                    used = d.int("used"),
                    resetAt = d["resetAt"] as? String,
                    plan = (d["plan"] as? String)?.let(Plan::fromString)
                )
                PlanErrorCodes.isWordLimit(error.errorCode) && d["scope"] == PlanErrorCodes.SCOPE_FAIR_USE -> FairUsePaused(
                    resetAt = d["resetAt"] as? String,
                    windowHours = d.int("windowHours"),
                    plan = (d["plan"] as? String)?.let(Plan::fromString) ?: Plan.PREMIUM,
                    message = error.message.ifBlank { null }
                )
                PlanErrorCodes.isWordLimit(error.errorCode) -> WordLimitReached(
                    limit = d.int("limit"),
                    used = d.int("used"),
                    resetAt = d["resetAt"] as? String,
                    plan = (d["plan"] as? String)?.let(Plan::fromString)
                )
                else -> null
            }
        }

        /** Checked before sending: null when [text] fits in [maxChars] (or the plan has no cap). */
        fun checkLength(text: String, maxChars: Int?, plan: Plan): TextTooLong? =
            if (maxChars != null && maxChars > 0 && text.length > maxChars) TextTooLong(maxChars, text.length, plan) else null

        /** Gson reads JSON numbers as Double. */
        private fun Map<String, Any?>.int(key: String): Int? = (this[key] as? Number)?.toInt()
    }
}

/** English plan name, for messages built outside the UI. Screens use string resources. */
fun Plan.displayName(): String = when (this) {
    Plan.FREE -> "Free"
    Plan.STARTER -> "Starter"
    Plan.PREMIUM -> "Premium"
}

/**
 * A number in the new plans' meter: Tibetan digits without grouping in Tibetan ("3800" -> "༣༨༠༠"),
 * grouped Western digits otherwise ("3,800").
 */
fun allowanceCount(n: Int, locale: Locale): String =
    if (locale.language == "bo") n.toString().map { if (it in '0'..'9') '༠' + (it - '0') else it }.joinToString("")
    else formatCount(n)

/** "2000" -> "2,000". */
fun formatCount(n: Int, locale: Locale = Locale.US): String = String.format(locale, "%,d", n)

/**
 * When the words come back, in the device's time zone: a time for daily plans ("12:00 AM"), a date
 * for monthly ones ("Dec 1, 2026"). Null when [resetAt] is missing or not an ISO instant.
 */
fun formatResetAt(
    resetAt: String?,
    period: UsagePeriod,
    locale: Locale = Locale.getDefault(),
    zone: ZoneId = ZoneId.systemDefault()
): String? {
    if (resetAt.isNullOrBlank()) return null
    val instant = try { Instant.parse(resetAt) } catch (e: Exception) { return null }
    val formatter = when (period) {
        UsagePeriod.DAY -> DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)
        UsagePeriod.MONTH -> DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
    }
    return formatter.withLocale(locale).format(instant.atZone(zone))
}

/**
 * When AI is back after a fair-use pause, in the device's clock: a time ("6:40 PM") when it is later
 * today, a date and time ("Nov 28, 2026, 6:40 PM") when the 24-hour cap puts it on another day. Null when
 * [resetAt] is missing, not an ISO instant, or already past, so the caller shows the no-time text.
 */
fun formatFairUseResetAt(
    resetAt: String?,
    locale: Locale = Locale.getDefault(),
    zone: ZoneId = ZoneId.systemDefault(),
    now: Instant = Instant.now()
): String? {
    if (resetAt.isNullOrBlank()) return null
    val instant = try { Instant.parse(resetAt) } catch (e: Exception) { return null }
    if (!instant.isAfter(now)) return null
    val at = instant.atZone(zone)
    val sameDay = at.toLocalDate() == now.atZone(zone).toLocalDate()
    val formatter = if (sameDay) DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)
    else DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
    return formatter.withLocale(locale).format(at)
}
