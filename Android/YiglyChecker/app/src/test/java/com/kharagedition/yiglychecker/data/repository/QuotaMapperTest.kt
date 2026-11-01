package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.remote.dto.QuotaResponse
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** GET /v1/user/quota `data` parsed with Gson (as Retrofit does), then mapped. */
class QuotaMapperTest {

    private val gson = Gson()

    private fun parse(dataJson: String): UserQuota =
        gson.fromJson(dataJson, QuotaResponse::class.java).quota!!.toUserQuota()

    @Test
    fun `free plan in words`() {
        val q = parse(
            """
            {"quota": {
              "plan": "free", "unlimited": false,
              "words": {"unit": "words", "period": "day", "used": 300, "limit": 2000, "remaining": 1700,
                        "maxChars": 500, "resetAt": "2026-11-03T00:00:00.000Z", "isExceeded": false,
                        "usedToday": 300, "tibetanSyllableWeight": 3},
              "tier": "free", "used": {"inputTokens": 300, "outputTokens": 0, "totalTokens": 300},
              "limits": {"dailyTokens": 2000, "maxRequestTokens": 4000},
              "remaining": {"dailyTokens": 1700}, "resetAt": "2026-11-03T00:00:00.000Z", "isExceeded": false
            }}
            """
        )
        assertEquals(Plan.FREE, q.plan)
        assertFalse(q.isUnlimited())
        assertEquals(UsagePeriod.DAY, q.period)
        assertEquals(300, q.usedWords)
        assertEquals(2000, q.limitWords)
        assertEquals(1700, q.remainingWords)
        assertEquals(500, q.maxChars)
        assertEquals("2026-11-03T00:00:00.000Z", q.resetAt)
        assertFalse(q.isExceeded)
    }

    @Test
    fun `starter plan is monthly with a 2000 character cap`() {
        val q = parse(
            """
            {"quota": {"plan": "starter", "unlimited": false,
              "words": {"unit": "words", "period": "month", "used": 48200, "limit": 200000, "remaining": 151800,
                        "maxChars": 2000, "resetAt": "2026-12-01T00:00:00.000Z", "isExceeded": false, "usedToday": 1200,
                        "tibetanSyllableWeight": 3},
              "tier": "starter"}}
            """
        )
        assertEquals(Plan.STARTER, q.plan)
        assertEquals(UsagePeriod.MONTH, q.period)
        assertEquals(48_200, q.usedWords)
        assertEquals(200_000, q.limitWords)
        assertEquals(151_800, q.remainingWords)
        assertEquals(2000, q.maxChars)
        assertTrue(q.hasWordLimit())
    }

    @Test
    fun `premium has no limit and no character cap`() {
        val q = parse(
            """
            {"quota": {"plan": "premium", "unlimited": true,
              "words": {"unit": "words", "period": "month", "used": 9000, "limit": null, "remaining": null,
                        "maxChars": null, "resetAt": "2026-12-01T00:00:00.000Z", "isExceeded": false},
              "tier": "paid", "limits": {"dailyTokens": 999999999}, "remaining": {"dailyTokens": 999999999}}}
            """
        )
        assertEquals(Plan.PREMIUM, q.plan)
        assertTrue(q.isUnlimited())
        assertTrue(q.isPremium())
        assertNull(q.limitWords)
        assertNull(q.remainingWords)
        assertNull(q.maxChars)
    }

    @Test
    fun `words are used even when the legacy fields disagree`() {
        val q = parse(
            """
            {"quota": {"plan": "free",
              "words": {"period": "day", "used": 10, "limit": 2000, "remaining": 1990, "maxChars": 500},
              "tier": "free", "used": {"totalTokens": 99999}, "limits": {"dailyTokens": 50000}}}
            """
        )
        assertEquals(10, q.usedWords)
        assertEquals(2000, q.limitWords)
    }

    @Test
    fun `a missing remaining is worked out from the limit`() {
        val q = parse("""{"quota": {"plan": "free", "words": {"period": "day", "used": 2300, "limit": 2000}}}""")
        assertEquals(0, q.remainingWords)
    }

    @Test
    fun `old server - token-named fields only`() {
        val q = parse(
            """
            {"quota": {"tier": "free",
              "used": {"inputTokens": 400, "outputTokens": 100, "totalTokens": 500},
              "limits": {"dailyTokens": 2000, "maxRequestTokens": 4000},
              "remaining": {"dailyTokens": 1500},
              "resetAt": "2026-11-03T00:00:00.000Z", "isExceeded": false}}
            """
        )
        assertEquals(Plan.FREE, q.plan)
        assertFalse(q.isUnlimited())
        assertEquals(UsagePeriod.DAY, q.period)
        assertEquals(500, q.usedWords)
        assertEquals(2000, q.limitWords)
        assertEquals(1500, q.remainingWords)
        assertNull(q.maxChars) // old servers have no character cap
        assertEquals("2026-11-03T00:00:00.000Z", q.resetAt)
    }

    @Test
    fun `old server - paid tier is premium and unlimited`() {
        val q = parse(
            """
            {"quota": {"tier": "paid", "used": {"totalTokens": 5}, "limits": {"dailyTokens": 999999999},
              "remaining": {"dailyTokens": 999999994}, "resetAt": "", "isExceeded": false}}
            """
        )
        assertEquals(Plan.PREMIUM, q.plan)
        assertTrue(q.isUnlimited())
        assertNull(q.limitWords)
    }

    @Test
    fun `old server - exceeded`() {
        val q = parse(
            """
            {"quota": {"tier": "free", "used": {"totalTokens": 2100}, "limits": {"dailyTokens": 2000},
              "remaining": {"dailyTokens": 0}, "resetAt": "2026-11-03T00:00:00.000Z", "isExceeded": true}}
            """
        )
        assertTrue(q.isExceeded)
        assertEquals(0, q.remainingWords)
        assertEquals(105, q.getUsagePercentage())
    }

    @Test
    fun `an empty quota object maps to an unknown free quota`() {
        val q = parse("""{"quota": {}}""")
        assertEquals(Plan.FREE, q.plan)
        assertFalse(q.isUnlimited())
        assertFalse(q.hasWordLimit())
    }
}
