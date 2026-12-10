package com.kharagedition.yiglychecker.domain.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Locale

/** The plan cards built from Google Play's offers: no price in our code, real savings only, intro offers only when Play returns them. */
class PlanOffersTest {

    private fun phase(price: String, micros: Long, period: String, cycles: Int = 0, infinite: Boolean = true, currency: String = "INR") =
        PricePhase(price, micros, currency, period, cycles, infinite)

    private val monthlyBase = PlayOffer("monthly", null, "tok-monthly", listOf(phase("₹199.00", 199_000_000, "P1M")))
    private val yearlyBase = PlayOffer("yearly", null, "tok-yearly", listOf(phase("₹1,999.00", 1_999_000_000, "P1Y")))

    @Test
    fun `yearly first with its per-month price and real saving, then monthly`() {
        val choices = buildPlanChoices(listOf(monthlyBase, yearlyBase), Locale.US)
        assertEquals(listOf(BillingCycle.YEARLY, BillingCycle.MONTHLY), choices.map { it.cycle })
        val yearly = choices[0]
        assertEquals("₹1,999.00", yearly.fullPrice.formattedPrice)
        assertEquals("tok-yearly", yearly.offerToken)
        // 1999 / 12 = 166.583… rounded up, never down.
        assertEquals("₹166.59", yearly.perMonth)
        // 12 × 199 = 2388; (2388 - 1999) / 2388 = 16.3 % → 16.
        assertEquals(16, yearly.savingPercent)
        assertNull(choices[1].perMonth)
        assertNull(choices[1].savingPercent)
    }

    @Test
    fun `no saving is claimed when yearly is not cheaper, or currencies differ`() {
        val dear = PlayOffer("yearly", null, "t", listOf(phase("₹2,400.00", 2_400_000_000, "P1Y")))
        assertNull(buildPlanChoices(listOf(monthlyBase, dear), Locale.US).first().savingPercent)
        assertNull(savingPercent(phase("$20", 20_000_000, "P1Y", currency = "USD"), monthlyBase.phases[0]))
        // Under 1 % is not a saving worth saying.
        assertNull(savingPercent(phase("₹2,387", 2_387_000_000, "P1Y"), monthlyBase.phases[0]))
    }

    @Test
    fun `an eligible intro offer is picked, with the full price kept`() {
        val intro = PlayOffer(
            "monthly", "intro-3m", "tok-intro",
            listOf(phase("₹49.00", 49_000_000, "P1M", cycles = 3, infinite = false), phase("₹199.00", 199_000_000, "P1M"))
        )
        val monthly = buildPlanChoices(listOf(monthlyBase, intro, yearlyBase), Locale.US).first { it.cycle == BillingCycle.MONTHLY }
        assertEquals("tok-intro", monthly.offerToken)
        assertEquals("₹49.00", monthly.intro?.formattedPrice)
        assertEquals(3, monthly.intro?.cycles)
        assertEquals("₹199.00", monthly.fullPrice.formattedPrice)
    }

    @Test
    fun `offers that are not a cheaper fixed first phase are not intro offers`() {
        val notCheaper = PlayOffer("monthly", "promo", "tok-x", listOf(phase("₹299", 299_000_000, "P1M", 2, false), phase("₹199.00", 199_000_000, "P1M")))
        val noOfferId = PlayOffer("monthly", null, "tok-y", listOf(phase("₹49", 49_000_000, "P1M", 2, false), phase("₹199.00", 199_000_000, "P1M")))
        val monthly = buildPlanChoices(listOf(monthlyBase, notCheaper, noOfferId)).first()
        assertNull(monthly.intro)
    }

    @Test
    fun `nothing usable from Play gives no cards`() {
        assertEquals(emptyList<PlanChoice>(), buildPlanChoices(emptyList()))
        val odd = PlayOffer("weekly", null, "t", listOf(phase("₹10", 10_000_000, "P1W")))
        val free = PlayOffer("monthly", null, "t", listOf(phase("Free", 0, "P1M")))
        assertEquals(emptyList<PlanChoice>(), buildPlanChoices(listOf(odd, free)))
    }

    @Test
    fun `ISO periods`() {
        assertEquals(IsoPeriod(1, PeriodUnit.MONTH), IsoPeriod.parse("P1M"))
        assertEquals(IsoPeriod(1, PeriodUnit.YEAR), IsoPeriod.parse("P12M"))
        assertEquals(IsoPeriod(7, PeriodUnit.DAY), IsoPeriod.parse("p7d"))
        assertEquals(IsoPeriod(6, PeriodUnit.MONTH), IsoPeriod.parse("P1M")!!.times(6))
        assertNull(IsoPeriod.parse("P0M"))
        assertNull(IsoPeriod.parse("1M"))
    }
}
