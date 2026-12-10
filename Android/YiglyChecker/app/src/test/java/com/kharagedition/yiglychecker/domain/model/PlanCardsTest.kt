package com.kharagedition.yiglychecker.domain.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which stat cards and buttons "Plan & usage" shows for each plan (PROFILE.md). */
class PlanCardsTest {

    private val free = UserQuota(
        plan = Plan.FREE,
        period = UsagePeriod.DAY,
        usedWords = 1_000,
        limitWords = 5_000,
        remainingWords = 4_000,
        maxChars = 500,
        resetAt = "2099-01-01T00:00:00Z",
        extras = WordExtras(used = 40, limit = 200, remaining = 160)
    )

    @Test
    fun `free shows words left today, extras left and 500 characters`() {
        val u = planUsage(free)
        assertEquals(
            listOf(
                PlanCard.WordsLeft(4_000, 5_000, UsagePeriod.DAY, "2099-01-01T00:00:00Z"),
                PlanCard.ExtrasLeft(160, 200),
                PlanCard.CharsPerCheck(500, nextPlan = Plan.STARTER, nextPlanChars = 2_000)
            ),
            u.cards
        )
        assertTrue(u.showUpgrade)
        assertTrue(u.showCompare)
        // Bars show what is left.
        assertEquals(0.8f, (u.cards[0] as PlanCard.WordsLeft).fractionLeft, 0.001f)
        assertEquals(0.8f, (u.cards[1] as PlanCard.ExtrasLeft).fractionLeft, 0.001f)
    }

    @Test
    fun `free without extras from the server leaves that card out`() {
        val u = planUsage(free.copy(extras = null))
        assertEquals(2, u.cards.size)
        assertTrue(u.cards.none { it is PlanCard.ExtrasLeft })
    }

    @Test
    fun `used-up extras show zero left`() {
        val u = planUsage(free.copy(extras = WordExtras(used = 200, limit = 200, remaining = 0, isExceeded = true)))
        assertEquals(PlanCard.ExtrasLeft(0, 200), u.cards[1])
        assertEquals(0f, (u.cards[1] as PlanCard.ExtrasLeft).fractionLeft, 0f)
    }

    @Test
    fun `starter shows words left this month and 2,000 characters`() {
        val q = UserQuota(
            plan = Plan.STARTER,
            period = UsagePeriod.MONTH,
            usedWords = 48_200,
            limitWords = 200_000,
            remainingWords = 151_800,
            maxChars = 2_000,
            resetAt = "2026-12-01T00:00:00Z"
        )
        val u = planUsage(q)
        assertEquals(
            listOf(
                PlanCard.WordsLeft(151_800, 200_000, UsagePeriod.MONTH, "2026-12-01T00:00:00Z"),
                PlanCard.CharsPerCheck(2_000, nextPlan = Plan.PREMIUM, nextPlanChars = 5_000)
            ),
            u.cards
        )
        assertTrue(u.showUpgrade)
        assertFalse(u.showCompare)
    }

    @Test
    fun `premium shows unlimited words and 5,000 characters, no buttons`() {
        val q = UserQuota(plan = Plan.PREMIUM, unlimited = true, period = UsagePeriod.MONTH, usedWords = 12_480, maxChars = 5_000)
        val u = planUsage(q)
        assertEquals(
            listOf(
                PlanCard.Unlimited(12_480),
                PlanCard.CharsPerCheck(5_000, humanizeChars = 3_000)
            ),
            u.cards
        )
        assertFalse(u.showUpgrade)
        assertFalse(u.showCompare)
    }

    @Test
    fun `missing numbers fall back to the plan's defaults`() {
        val freeNoChars = planUsage(free.copy(maxChars = null, remainingWords = null))
        assertEquals(PlanCard.WordsLeft(4_000, 5_000, UsagePeriod.DAY, "2099-01-01T00:00:00Z"), freeNoChars.cards[0])
        assertEquals(500, (freeNoChars.cards.last() as PlanCard.CharsPerCheck).chars)

        val premium = planUsage(UserQuota(plan = Plan.PREMIUM, unlimited = true))
        assertEquals(5_000, (premium.cards.last() as PlanCard.CharsPerCheck).chars)
    }

    @Test
    fun `an unlimited account on another plan gets the unlimited cards`() {
        val u = planUsage(UserQuota(plan = Plan.FREE, unlimited = true, usedWords = 5))
        assertEquals(PlanCard.Unlimited(5), u.cards[0])
        assertFalse(u.showUpgrade)
    }

    @Test
    fun `words left never go below zero or above the limit`() {
        val over = planUsage(free.copy(usedWords = 6_000, remainingWords = -1_000))
        assertEquals(0, (over.cards[0] as PlanCard.WordsLeft).left)
    }

    @Test
    fun `the new plans meter replaces the word cards and keeps the rest`() {
        val a = WordAllowance(shared = false, usedPercent = 25.0, englishWordsLeft = 3_800, tibetanSyllablesLeft = 600)
        val u = planUsage(free.copy(allowance = a))
        assertEquals(
            listOf(
                PlanCard.Allowance(a),
                PlanCard.CharsPerCheck(500, nextPlan = Plan.STARTER, nextPlanChars = 2_000)
            ),
            u.cards
        )
        // Buttons are what they were without the meter.
        assertEquals(planUsage(free).showUpgrade, u.showUpgrade)
        assertEquals(planUsage(free).showCompare, u.showCompare)

        val premium = planUsage(UserQuota(plan = Plan.PREMIUM, unlimited = true, allowance = a))
        assertEquals(PlanCard.Allowance(a), premium.cards.first())
        assertFalse(premium.cards.any { it is PlanCard.Unlimited })
    }

    @Test
    fun `no meter card when the server sends no allowance`() {
        assertFalse(planUsage(free).cards.any { it is PlanCard.Allowance })
    }
}
