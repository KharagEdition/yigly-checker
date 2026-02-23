package com.kharagedition.yiglychecker.domain.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UserQuotaTest {

    @Test
    fun `getUsagePercentage returns correct percentage`() {
        val quota = UserQuota(used = 75, limit = 100)
        assertEquals(75, quota.getUsagePercentage())
    }

    @Test
    fun `getUsagePercentage returns 0 when limit is 0`() {
        val quota = UserQuota(used = 10, limit = 0)
        assertEquals(0, quota.getUsagePercentage())
    }

    @Test
    fun `getRemainingPercentage returns correct percentage`() {
        val quota = UserQuota(remaining = 25, limit = 100)
        assertEquals(25, quota.getRemainingPercentage())
    }

    @Test
    fun `getRemainingPercentage returns 0 when limit is 0`() {
        val quota = UserQuota(remaining = 10, limit = 0)
        assertEquals(0, quota.getRemainingPercentage())
    }

    @Test
    fun `isLow returns true when remaining is less than 20 percent`() {
        val quota = UserQuota(remaining = 15, limit = 100)
        assertTrue(quota.isLow())
    }

    @Test
    fun `isLow returns false when remaining is 20 percent or more`() {
        val quota = UserQuota(remaining = 20, limit = 100)
        assertFalse(quota.isLow())
    }

    @Test
    fun `isCritical returns true when remaining is less than 10 percent`() {
        val quota = UserQuota(remaining = 9, limit = 100)
        assertTrue(quota.isCritical())
    }

    @Test
    fun `isCritical returns false when remaining is 10 percent or more`() {
        val quota = UserQuota(remaining = 10, limit = 100)
        assertFalse(quota.isCritical())
    }

    @Test
    fun `isLow is true when quota is exceeded`() {
        val quota = UserQuota(used = 110, remaining = 0, limit = 100, isExceeded = true)
        assertTrue(quota.isLow())
        assertTrue(quota.isCritical())
    }

    @Test
    fun `default quota is not low or critical`() {
        val quota = UserQuota(used = 0, remaining = 100, limit = 100)
        assertFalse(quota.isLow())
        assertFalse(quota.isCritical())
    }

    @Test
    fun `getUsagePercentage is accurate for partial usage`() {
        val quota = UserQuota(used = 1, limit = 3)
        assertEquals(33, quota.getUsagePercentage())
    }

    @Test
    fun `getRemainingPercentage is accurate for partial remaining`() {
        val quota = UserQuota(remaining = 2, limit = 3)
        assertEquals(66, quota.getRemainingPercentage())
    }
}
