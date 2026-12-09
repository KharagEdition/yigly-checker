package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.remote.dto.QuotaResponse
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.WordExtras
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import com.kharagedition.yiglychecker.domain.model.WordAllowance
import org.junit.Test
import java.time.Instant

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
        assertNull(q.extras)
        assertFalse(q.extrasUsedUp())
    }

    @Test
    fun `free plan with words extras`() {
        val q = parse(
            """
            {"quota": {
              "plan": "free", "unlimited": false,
              "words": {"unit": "words", "period": "day", "used": 900, "limit": 5000, "remaining": 4100,
                        "maxChars": 500, "resetAt": "2026-11-03T00:00:00.000Z", "isExceeded": false,
                        "extras": {"used": 40, "limit": 200, "remaining": 160, "isExceeded": false}}
            }}
            """
        )
        assertEquals(5000, q.limitWords)
        assertEquals(WordExtras(used = 40, limit = 200, remaining = 160, isExceeded = false), q.extras)
        assertFalse(q.extrasUsedUp(Instant.parse("2026-11-02T12:00:00Z")))
        assertNull(q.extrasLimit(Instant.parse("2026-11-02T12:00:00Z")))
    }

    @Test
    fun `used-up extras lock until the reset`() {
        val q = parse(
            """
            {"quota": {"plan": "free",
              "words": {"period": "day", "used": 1200, "limit": 5000, "remaining": 3800,
                        "resetAt": "2026-11-03T00:00:00.000Z",
                        "extras": {"used": 210, "limit": 200, "remaining": 0, "isExceeded": true}}
            }}
            """
        )
        assertTrue(q.extras!!.isExceeded)
        assertTrue(q.extrasUsedUp(Instant.parse("2026-11-02T23:59:00Z")))
        assertEquals(
            PlanLimitError.ExtrasLimitReached(limit = 200, used = 210, resetAt = "2026-11-03T00:00:00.000Z", plan = Plan.FREE),
            q.extrasLimit(Instant.parse("2026-11-02T23:59:00Z"))
        )
        // A new day: unlocked even before the quota is fetched again.
        assertFalse(q.extrasUsedUp(Instant.parse("2026-11-03T00:00:01Z")))
    }

    @Test
    fun `extras without remaining are computed, and a zero limit is ignored`() {
        val q = parse("""{"quota": {"plan": "free", "words": {"period": "day", "used": 10, "limit": 5000, "extras": {"used": 200, "limit": 200}}}}""")
        assertEquals(0, q.extras!!.remaining)
        assertTrue(q.extras!!.isExceeded)

        val none = parse("""{"quota": {"plan": "free", "words": {"period": "day", "used": 10, "limit": 5000, "extras": {"used": 0, "limit": 0}}}}""")
        assertNull(none.extras)
    }

    @Test
    fun `cached quota without extras still reads`() {
        // Quotas cached by older app versions have no extras field.
        val cached = gson.fromJson("""{"plan": "FREE", "limitWords": 5000, "remainingWords": 5000}""", UserQuota::class.java)
        assertNull(cached.extras)
        assertFalse(cached.extrasUsedUp())
        val withExtras = gson.fromJson(gson.toJson(UserQuota(extras = WordExtras(used = 200, limit = 200))), UserQuota::class.java)
        assertEquals(200, withExtras.extras!!.limit)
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

    // ── New plans' meter (quota.allowance, only while the server flag is on) ──

    private val starterWithAllowance = """
        {"quota": {
          "plan": "starter", "unlimited": false,
          "words": {"unit": "words", "period": "month", "used": 100, "limit": 200000, "remaining": 199900,
                    "maxChars": 2000, "resetAt": "2026-12-31T00:00:00.000Z", "isExceeded": false},
          "allowance": {
            "plan": "starter", "shared": true, "usedPercent": 37.5,
            "left": {"englishWords": 3800, "tibetanSyllables": 600, "a4Pages": {"english": 7, "tibetan": 2}},
            "counters": [{"id": "all-month", "language": "all", "period": "month", "unit": "u",
                          "used": 10, "limit": 20, "left": 10, "resetAt": "2026-12-31T00:00:00.000Z", "approxLeft": 3800}],
            "somethingNew": {"x": 1}
          },
          "resetAt": "2026-12-31T00:00:00.000Z", "isExceeded": false
        }}
    """

    @Test
    fun `allowance is read when the server sends it, unknown fields ignored`() {
        val q = parse(starterWithAllowance)
        assertEquals(WordAllowance(shared = true, usedPercent = 37.5, englishWordsLeft = 3800, tibetanSyllablesLeft = 600), q.allowance)
        // The words fields are still read as before.
        assertEquals(199_900, q.remainingWords)
        assertEquals(UsagePeriod.MONTH, q.period)
    }

    @Test
    fun `allowance not shared reads as and`() {
        val q = parse(starterWithAllowance.replace("\"shared\": true", "\"shared\": false"))
        assertFalse(q.allowance!!.shared)
    }

    @Test
    fun `no allowance when the server does not send one`() {
        val q = parse(
            """
            {"quota": {"plan": "free", "unlimited": false,
              "words": {"period": "day", "used": 300, "limit": 2000, "remaining": 1700},
              "resetAt": "2026-11-03T00:00:00.000Z", "isExceeded": false}}
            """
        )
        assertNull(q.allowance)
        assertEquals(1700, q.remainingWords)
    }

    @Test
    fun `allowance missing a field it needs is dropped, not a parse failure`() {
        val q = parse(starterWithAllowance.replace("\"tibetanSyllables\": 600, ", ""))
        assertNull(q.allowance)
        assertEquals(199_900, q.remainingWords)
        assertNull(parse(starterWithAllowance.replace("\"usedPercent\": 37.5,", "")).allowance)
        assertNull(parse("""{"quota": {"plan": "free", "allowance": {}}}""").allowance)
    }

    @Test
    fun `allowance on an old server shape is read too, and clamped`() {
        val q = parse(
            """
            {"quota": {"tier": "free", "limits": {"dailyTokens": 2000}, "used": {"totalTokens": 10},
              "allowance": {"shared": false, "usedPercent": 140, "left": {"englishWords": -5, "tibetanSyllables": 12}}}}
            """
        )
        assertEquals(WordAllowance(shared = false, usedPercent = 100.0, englishWordsLeft = 0, tibetanSyllablesLeft = 12), q.allowance)
    }
}
