package com.kharagedition.yiglychecker.domain.model

import java.math.BigDecimal
import java.math.RoundingMode
import java.text.NumberFormat
import java.util.Currency
import java.util.Locale

/**
 * The plans the price page shows, built from what Google Play returns (docs/billing/PLAY-BILLING-POLICY.md).
 * No price is ever written in our code: every number comes from Play's product details. Pure Kotlin, so the
 * rules are unit-tested without Play.
 */

/** Play's subscription product for Premium (Play Console → Subscriptions). Its base plans are [MONTHLY_BASE_PLAN] and [YEARLY_BASE_PLAN]. */
const val PREMIUM_PRODUCT_ID = "yigly_premium"
const val MONTHLY_BASE_PLAN = "monthly"
const val YEARLY_BASE_PLAN = "yearly"

/** One pricing phase of an offer, as Play reports it. */
data class PricePhase(
    /** Play's own text, e.g. "₹199.00"; shown as is. */
    val formattedPrice: String,
    val priceMicros: Long,
    val currencyCode: String,
    /** ISO 8601 period of one billing cycle, e.g. "P1M", "P1Y", "P1W". */
    val billingPeriod: String,
    /** Cycles of this phase; 0 when it repeats until cancelled. */
    val cycles: Int,
    /** True for the phase that renews until the user cancels (the full price). */
    val infinite: Boolean
)

/** One offer of the Premium product: a base plan (offerId null) or an offer on it (e.g. an introductory price). */
data class PlayOffer(
    val basePlanId: String,
    val offerId: String?,
    val offerToken: String,
    val phases: List<PricePhase>
)

enum class BillingCycle { MONTHLY, YEARLY }

/** A plan card. [intro] is set only when Play returned an introductory offer this user may take. */
data class PlanChoice(
    val cycle: BillingCycle,
    val basePlanId: String,
    /** Token of the offer to buy: the intro offer when there is one, else the base plan. */
    val offerToken: String,
    val fullPrice: PricePhase,
    val intro: PricePhase?,
    /** Yearly only: the full yearly price divided by 12, rounded up, in the same currency. */
    val perMonth: String?,
    /** Yearly only: whole per cent saved against 12 months of Monthly; null when there is no real saving. */
    val savingPercent: Int?
)

/** A period like "P1M" as an amount and a unit. */
enum class PeriodUnit { DAY, WEEK, MONTH, YEAR }

/** A period like "P1M" as an amount and a unit. */
data class IsoPeriod(val amount: Int, val unit: PeriodUnit) {

    /** This period repeated [times] times, e.g. P1M × 3 = 3 months. */
    fun times(times: Int): IsoPeriod = copy(amount = amount * times.coerceAtLeast(1))

    companion object {
        private val PATTERN = Regex("""^P(\d+)([DWMY])$""")

        fun parse(text: String): IsoPeriod? {
            val m = PATTERN.matchEntire(text.trim().uppercase(Locale.ROOT)) ?: return null
            val amount = m.groupValues[1].toIntOrNull()?.takeIf { it > 0 } ?: return null
            val unit = when (m.groupValues[2]) {
                "D" -> PeriodUnit.DAY
                "W" -> PeriodUnit.WEEK
                "M" -> PeriodUnit.MONTH
                else -> PeriodUnit.YEAR
            }
            // Play writes a year as P1Y, but P12M means the same.
            return if (unit == PeriodUnit.MONTH && amount % 12 == 0) IsoPeriod(amount / 12, PeriodUnit.YEAR) else IsoPeriod(amount, unit)
        }
    }
}

private fun cycleOf(phase: PricePhase): BillingCycle? = when (IsoPeriod.parse(phase.billingPeriod)) {
    IsoPeriod(1, PeriodUnit.MONTH) -> BillingCycle.MONTHLY
    IsoPeriod(1, PeriodUnit.YEAR) -> BillingCycle.YEARLY
    else -> null
}

/** The full (renewing) price of an offer: its last phase, which repeats until cancelled. */
private fun fullPhase(offer: PlayOffer): PricePhase? = offer.phases.lastOrNull()?.takeIf { it.infinite && it.priceMicros > 0 }

/**
 * An introductory phase: a first phase that lasts a fixed number of cycles and costs less than the
 * full price (0 = a free trial). Play only returns offers the user is eligible for, so finding one
 * means this user may take it.
 */
private fun introPhase(offer: PlayOffer, full: PricePhase): PricePhase? {
    if (offer.offerId == null || offer.phases.size < 2) return null
    val first = offer.phases.first()
    return first.takeIf { !it.infinite && it.cycles > 0 && it.priceMicros < full.priceMicros && it.currencyCode == full.currencyCode }
}

/**
 * Builds the Yearly and Monthly cards from Play's offers. A plan with no usable base plan is left out;
 * the list is empty when Play returned nothing usable. Yearly comes first.
 */
fun buildPlanChoices(offers: List<PlayOffer>, locale: Locale = Locale.getDefault()): List<PlanChoice> {
    val byPlan = offers.groupBy { it.basePlanId }
    val choices = mutableListOf<PlanChoice>()
    for ((basePlanId, planOffers) in byPlan) {
        val base = planOffers.firstOrNull { it.offerId == null } ?: continue
        val full = fullPhase(base) ?: continue
        val cycle = cycleOf(full) ?: continue
        // The cheapest introductory offer on this plan, if Play returned one.
        val intro = planOffers
            .mapNotNull { o -> introPhase(o, full)?.let { o to it } }
            .minByOrNull { (_, phase) -> phase.priceMicros }
        choices += PlanChoice(
            cycle = cycle,
            basePlanId = basePlanId,
            offerToken = intro?.first?.offerToken ?: base.offerToken,
            fullPrice = full,
            intro = intro?.second,
            perMonth = null,
            savingPercent = null
        )
    }
    val monthly = choices.firstOrNull { it.cycle == BillingCycle.MONTHLY }
    return choices
        .distinctBy { it.cycle }
        .map { c ->
            if (c.cycle != BillingCycle.YEARLY) c
            else c.copy(
                perMonth = perMonthOf(c.fullPrice, locale),
                savingPercent = monthly?.let { savingPercent(c.fullPrice, it.fullPrice) }
            )
        }
        .sortedBy { if (it.cycle == BillingCycle.YEARLY) 0 else 1 }
}

/** The yearly price / 12, rounded up so the page never shows less than the user pays. */
fun perMonthOf(yearly: PricePhase, locale: Locale): String? {
    val currency = runCatching { Currency.getInstance(yearly.currencyCode) }.getOrNull() ?: return null
    val digits = currency.defaultFractionDigits.coerceAtLeast(0)
    val amount = BigDecimal.valueOf(yearly.priceMicros)
        .divide(BigDecimal.valueOf(12_000_000L), digits, RoundingMode.CEILING)
    return NumberFormat.getCurrencyInstance(locale).apply {
        this.currency = currency
        minimumFractionDigits = digits
        maximumFractionDigits = digits
    }.format(amount)
}

/**
 * Whole per cent the yearly price saves against 12 monthly payments, rounded down; null when the
 * currencies differ or the saving is under 1 % (never claim a saving that is not there).
 */
fun savingPercent(yearly: PricePhase, monthly: PricePhase): Int? {
    if (yearly.currencyCode != monthly.currencyCode || monthly.priceMicros <= 0) return null
    val twelve = monthly.priceMicros * 12
    if (yearly.priceMicros >= twelve) return null
    val percent = ((twelve - yearly.priceMicros) * 100 / twelve).toInt()
    return percent.takeIf { it >= 1 }
}
