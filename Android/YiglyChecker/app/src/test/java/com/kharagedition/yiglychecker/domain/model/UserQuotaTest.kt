package com.kharagedition.yiglychecker.domain.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UserQuotaTest {

    @Test
    fun `getUsagePercentage returns correct percentage`() {
        val quota = UserQuota(usedWords = 75, limitWords = 100)
        assertEquals(75, quota.getUsagePercentage())
    }

    @Test
    fun `getUsagePercentage returns 0 when there is no limit`() {
        assertEquals(0, UserQuota(usedWords = 10, limitWords = null).getUsagePercentage())
        assertEquals(0, UserQuota(usedWords = 10, limitWords = 0).getUsagePercentage())
    }

    @Test
    fun `getRemainingPercentage returns correct percentage`() {
        val quota = UserQuota(remainingWords = 25, limitWords = 100)
        assertEquals(25, quota.getRemainingPercentage())
    }

    @Test
    fun `getRemainingPercentage returns 0 when there is no limit`() {
        val quota = UserQuota(remainingWords = 10, limitWords = null)
        assertEquals(0, quota.getRemainingPercentage())
    }

    @Test
    fun `isLow returns true when remaining is less than 20 percent`() {
        val quota = UserQuota(remainingWords = 15, limitWords = 100)
        assertTrue(quota.isLow())
    }

    @Test
    fun `isLow returns false when remaining is 20 percent or more`() {
        val quota = UserQuota(remainingWords = 20, limitWords = 100)
        assertFalse(quota.isLow())
    }

    @Test
    fun `isCritical returns true when remaining is less than 10 percent`() {
        val quota = UserQuota(remainingWords = 9, limitWords = 100)
        assertTrue(quota.isCritical())
    }

    @Test
    fun `isCritical returns false when remaining is 10 percent or more`() {
        val quota = UserQuota(remainingWords = 10, limitWords = 100)
        assertFalse(quota.isCritical())
    }

    @Test
    fun `isLow is true when words are used up`() {
        val quota = UserQuota(usedWords = 2_100, remainingWords = 0, limitWords = 2_000, isExceeded = true)
        assertTrue(quota.isLow())
        assertTrue(quota.isCritical())
    }

    @Test
    fun `an unlimited quota is never low`() {
        val quota = UserQuota(plan = Plan.PREMIUM, unlimited = true)
        assertTrue(quota.isUnlimited())
        assertFalse(quota.hasWordLimit())
        assertFalse(quota.isLow())
        assertFalse(quota.isCritical())
    }

    @Test
    fun `premium is unlimited even if the flag is missing`() {
        assertTrue(UserQuota(plan = Plan.PREMIUM).isUnlimited())
        assertTrue(UserQuota(plan = Plan.PREMIUM).isPremium())
    }

    @Test
    fun `an unknown quota is neither unlimited nor limited`() {
        // What getUserQuota returns when nothing is known: show no usage, and no "Unlimited".
        val quota = UserQuota()
        assertFalse(quota.isUnlimited())
        assertFalse(quota.hasWordLimit())
        assertFalse(quota.isPremium())
    }

    @Test
    fun `starter is limited and not premium`() {
        val quota = UserQuota(plan = Plan.STARTER, period = UsagePeriod.MONTH, usedWords = 48_200, limitWords = 200_000, remainingWords = 151_800)
        assertTrue(quota.hasWordLimit())
        assertFalse(quota.isPremium())
        assertEquals(24, quota.getUsagePercentage())
    }

    @Test
    fun `default quota is not low or critical`() {
        val quota = UserQuota(usedWords = 0, remainingWords = 100, limitWords = 100)
        assertFalse(quota.isLow())
        assertFalse(quota.isCritical())
    }

    @Test
    fun `getUsagePercentage is accurate for partial usage`() {
        val quota = UserQuota(usedWords = 1, limitWords = 3)
        assertEquals(33, quota.getUsagePercentage())
    }

    @Test
    fun `getRemainingPercentage is accurate for partial remaining`() {
        val quota = UserQuota(remainingWords = 2, limitWords = 3)
        assertEquals(66, quota.getRemainingPercentage())
    }
}
