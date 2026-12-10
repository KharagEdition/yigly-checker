package com.kharagedition.yiglychecker.domain.model

/** Characters per check for each plan, and the Humanizer's cap (Premium). */
const val FREE_MAX_CHARS = 500
const val STARTER_MAX_CHARS = 2_000
const val PREMIUM_MAX_CHARS = 5_000
const val HUMANIZE_MAX_CHARS = 3_000

/** One stat card under "Plan & usage". Bars show what is left: full = nothing used. */
sealed class PlanCard {
    /** "4,820 words left today / of 5,000 a day" or "151,800 words left this month / of 200,000 · resets …". */
    data class WordsLeft(val left: Int, val limit: Int, val period: UsagePeriod, val resetAt: String?) : PlanCard() {
        val fractionLeft: Float get() = fraction(left, limit)
    }

    /** "160 left for Rewrite, Translate, Write / of 200 a day". */
    data class ExtrasLeft(val left: Int, val limit: Int) : PlanCard() {
        val fractionLeft: Float get() = fraction(left, limit)
    }

    /**
     * The new plans' meter, instead of the word cards: "≈ 3,800 English words and 600 Tibetan syllables
     * left" and one bar filled to [WordAllowance.usedPercent].
     */
    data class Allowance(val allowance: WordAllowance) : PlanCard()

    /** "Unlimited words / 12,480 used this month". */
    data class Unlimited(val used: Int) : PlanCard()

    /** "500 characters per check / Starter: 2,000", or Premium's "5,000 … / Humanize: 3,000". */
    data class CharsPerCheck(
        val chars: Int,
        val nextPlan: Plan? = null,
        val nextPlanChars: Int? = null,
        val humanizeChars: Int? = null
    ) : PlanCard()
}

/** What "Plan & usage" shows for a quota: the cards and which buttons. */
data class PlanUsage(
    val plan: Plan,
    val cards: List<PlanCard>,
    val showUpgrade: Boolean,
    val showCompare: Boolean
)

/**
 * The plain "Go to our website to upgrade to Premium." line (docs/billing/PAYMENTS-PLAN.md §2): only for
 * accounts that can upgrade, and only while Play billing is off. Google Play allows it for an app that sells
 * nothing in-app, as text without a link; with billing on the app sells in-app and the line must not show.
 */
fun PlanUsage.showsWebsiteUpgradeNote(billingEnabled: Boolean): Boolean = !billingEnabled && showUpgrade

private fun fraction(left: Int, limit: Int): Float =
    if (limit <= 0) 0f else (left.toFloat() / limit).coerceIn(0f, 1f)

/**
 * The stat cards for [quota] (PROFILE.md, "Plan & usage"):
 * - Free: words left today, Rewrite/Translate/Write words left (when the server sends them), 500 characters.
 * - Starter: words left this month, 2,000 characters.
 * - Premium (or any unlimited account): unlimited words, 5,000 characters and the Humanizer's 3,000.
 * Price and renewal cards stay hidden until payments exist.
 * When the server sends the new plans' meter ([UserQuota.allowance]), it replaces the word cards.
 */
fun planUsage(quota: UserQuota): PlanUsage {
    val usage = wordPlanUsage(quota)
    val allowance = quota.allowance ?: return usage
    val otherCards = usage.cards.filterNot { it is PlanCard.WordsLeft || it is PlanCard.ExtrasLeft || it is PlanCard.Unlimited }
    return usage.copy(cards = listOf(PlanCard.Allowance(allowance)) + otherCards)
}

private fun wordPlanUsage(quota: UserQuota): PlanUsage {
    val plan = quota.plan
    val limit = quota.limitWords
    if (quota.isUnlimited() || limit == null || limit <= 0) {
        return PlanUsage(
            plan = plan,
            cards = listOf(
                PlanCard.Unlimited(used = quota.usedWords),
                PlanCard.CharsPerCheck(chars = quota.maxChars ?: PREMIUM_MAX_CHARS, humanizeChars = HUMANIZE_MAX_CHARS)
            ),
            showUpgrade = false,
            showCompare = false
        )
    }

    val left = (quota.remainingWords ?: (limit - quota.usedWords)).coerceIn(0, limit)
    val reset = quota.resetAt.ifBlank { null }
    return when (plan) {
        Plan.STARTER -> PlanUsage(
            plan = plan,
            cards = listOf(
                PlanCard.WordsLeft(left, limit, quota.period, reset),
                PlanCard.CharsPerCheck(
                    chars = quota.maxChars ?: STARTER_MAX_CHARS,
                    nextPlan = Plan.PREMIUM,
                    nextPlanChars = PREMIUM_MAX_CHARS
                )
            ),
            showUpgrade = true,
            showCompare = false
        )

        else -> {
            val extras = quota.extras?.takeIf { it.limit > 0 }?.let { e ->
                val extrasLeft = if (quota.extrasUsedUp()) 0 else e.remaining.coerceIn(0, e.limit)
                PlanCard.ExtrasLeft(extrasLeft, e.limit)
            }
            PlanUsage(
                plan = plan,
                cards = listOfNotNull(
                    PlanCard.WordsLeft(left, limit, quota.period, reset),
                    extras,
                    PlanCard.CharsPerCheck(
                        chars = quota.maxChars ?: FREE_MAX_CHARS,
                        nextPlan = Plan.STARTER,
                        nextPlanChars = STARTER_MAX_CHARS
                    )
                ),
                showUpgrade = true,
                showCompare = true
            )
        }
    }
}
