package com.kharagedition.yiglychecker.domain.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneOffset
import java.util.Locale

class WordsTest {

    // ── Word counting (same rule as the server's utils/word-count.ts) ─────

    @Test
    fun `english words are counted once each`() {
        assertEquals(5, WordCount.billable("She dont like teh cat"))
    }

    @Test
    fun `punctuation and extra spaces are not words`() {
        assertEquals(2, WordCount.billable("  Hello ,  world !  "))
        assertEquals(0, WordCount.billable(""))
        assertEquals(0, WordCount.billable(" - — . "))
    }

    @Test
    fun `numbers count as words`() {
        assertEquals(3, WordCount.billable("I have 3"))
    }

    @Test
    fun `each tibetan syllable counts as three words`() {
        // བཀྲ་ཤིས་བདེ་ལེགས། = 4 syllables, split on tsheg and shad.
        val c = WordCount.count("བཀྲ་ཤིས་བདེ་ལེགས།")
        assertEquals(4, c.tibetanSyllables)
        assertEquals(0, c.words)
        assertEquals(12, c.billable)
        assertEquals(3, WordCount.TIBETAN_WORD_WEIGHT)
    }

    @Test
    fun `tibetan punctuation alone is not a syllable`() {
        assertEquals(0, WordCount.billable("། ། ་"))
        assertEquals(3, WordCount.billable("ཀ། །"))
    }

    @Test
    fun `mixed text adds other words and weighted syllables`() {
        // "Hello" + "world" = 2 words; ཁྱེད་རང = 2 syllables x 3 = 6.
        val c = WordCount.count("Hello ཁྱེད་རང world")
        assertEquals(2, c.words)
        assertEquals(2, c.tibetanSyllables)
        assertEquals(8, c.billable)
    }

    @Test
    fun `tibetan touching latin splits into both`() {
        val c = WordCount.count("abcཀ་ཁ")
        assertEquals(1, c.words)
        assertEquals(2, c.tibetanSyllables)
    }

    // ── Plans ──────────────────────────────────────────────────────────

    @Test
    fun `plan names from the api`() {
        assertEquals(Plan.FREE, Plan.fromString("free"))
        assertEquals(Plan.STARTER, Plan.fromString("starter"))
        assertEquals(Plan.PREMIUM, Plan.fromString("premium"))
        assertEquals(Plan.PREMIUM, Plan.fromString("paid")) // old name
        assertEquals(Plan.FREE, Plan.fromString(null))
        assertEquals(Plan.FREE, Plan.fromString("something-new"))
    }

    // ── Characters per request ─────────────────────────────────────────

    @Test
    fun `text within maxChars may be sent`() {
        assertNull(PlanLimitError.checkLength("a".repeat(500), 500, Plan.FREE))
    }

    @Test
    fun `text over maxChars is refused`() {
        val e = PlanLimitError.checkLength("a".repeat(501), 500, Plan.FREE)
        assertEquals(PlanLimitError.TextTooLong(maxChars = 500, length = 501, plan = Plan.FREE), e)
    }

    @Test
    fun `no maxChars means no client-side cap`() {
        assertNull(PlanLimitError.checkLength("a".repeat(100_000), null, Plan.PREMIUM))
    }

    @Test
    fun `a local refusal reads like the server's 413`() {
        val error = PlanLimitError.TextTooLong(maxChars = 500, length = 820, plan = Plan.FREE).toApiError()
        assertEquals(413, error.code)
        assertEquals(PlanErrorCodes.TEXT_TOO_LONG, error.errorCode)
        assertEquals("Free plan checks up to 500 characters at a time. Select a shorter part or upgrade.", error.message)
        assertEquals(PlanLimitError.TextTooLong(500, 820, Plan.FREE), PlanLimitError.from(error))
    }

    // ── Errors from the API ────────────────────────────────────────────

    @Test
    fun `413 TEXT_TOO_LONG_FOR_PLAN is read from details`() {
        // Gson reads JSON numbers as Double.
        val error = ApiResult.Error(
            message = "Your plan checks up to 2,000 characters at a time.",
            code = 413,
            errorCode = "TEXT_TOO_LONG_FOR_PLAN",
            details = mapOf("maxChars" to 2000.0, "length" to 2500.0, "plan" to "starter")
        )
        assertEquals(PlanLimitError.TextTooLong(2000, 2500, Plan.STARTER), PlanLimitError.from(error))
    }

    @Test
    fun `429 WORD_LIMIT_REACHED is read from details`() {
        val error = ApiResult.Error(
            message = "You have used all 2,000 words for today.",
            code = 429,
            errorCode = "WORD_LIMIT_REACHED",
            details = mapOf("limit" to 2000.0, "used" to 2010.0, "resetAt" to "2026-11-03T00:00:00.000Z", "plan" to "free")
        )
        val e = PlanLimitError.from(error) as PlanLimitError.WordLimitReached
        assertEquals(2000, e.limit)
        assertEquals(2010, e.used)
        assertEquals("2026-11-03T00:00:00.000Z", e.resetAt)
        assertEquals(Plan.FREE, e.plan)
        assertEquals(UsagePeriod.DAY, e.period)
    }

    @Test
    fun `429 with scope extras is the Rewrite-Translate-Write limit`() {
        val error = ApiResult.Error(
            message = "Your plan includes 200 words a day for Rewrite, Translate and Write.",
            code = 429,
            errorCode = "WORD_LIMIT_REACHED",
            details = mapOf("plan" to "free", "scope" to "extras", "used" to 200.0, "limit" to 200.0, "resetAt" to "2026-11-03T00:00:00.000Z")
        )
        assertEquals(
            PlanLimitError.ExtrasLimitReached(limit = 200, used = 200, resetAt = "2026-11-03T00:00:00.000Z", plan = Plan.FREE),
            PlanLimitError.from(error)
        )
    }

    @Test
    fun `extras limit round-trips through its api error`() {
        val e = PlanLimitError.ExtrasLimitReached(limit = 200, used = 200, resetAt = "2026-11-03T00:00:00.000Z", plan = Plan.FREE)
        val api = e.toApiError()
        assertEquals(429, api.code)
        assertEquals(
            "Free includes 200 words a day for Rewrite, Translate and Write. Upgrade to keep using them — grammar checks still work.",
            api.message
        )
        assertEquals(e, PlanLimitError.from(api))
    }

    @Test
    fun `starter word limit is monthly`() {
        val e = PlanLimitError.WordLimitReached(limit = 200_000, plan = Plan.STARTER)
        assertEquals(UsagePeriod.MONTH, e.period)
    }

    @Test
    fun `old TOKEN_QUOTA_EXCEEDED is treated as a word limit`() {
        val error = ApiResult.Error(message = "Daily quota exceeded", code = 429, errorCode = "TOKEN_QUOTA_EXCEEDED")
        assertEquals(PlanLimitError.WordLimitReached(), PlanLimitError.from(error))
        assertTrue(PlanErrorCodes.isWordLimit("TOKEN_QUOTA_EXCEEDED"))
        assertTrue(PlanErrorCodes.isWordLimit("QUOTA_EXCEEDED"))
        assertTrue(PlanErrorCodes.isWordLimit("WORD_LIMIT_REACHED"))
    }

    @Test
    fun `other errors are not plan limits`() {
        assertNull(PlanLimitError.from(ApiResult.Error("nope", 403, "PREMIUM_REQUIRED")))
        assertNull(PlanLimitError.from(ApiResult.Error("boom", 500)))
        assertFalse(PlanErrorCodes.isWordLimit(null))
        // 413 without details can't say the cap, so it isn't shown as one.
        assertNull(PlanLimitError.from(ApiResult.Error("too long", 413, "TEXT_TOO_LONG_FOR_PLAN")))
    }

    // ── Formatting ─────────────────────────────────────────────────────

    @Test
    fun `counts get thousands separators`() {
        assertEquals("2,000", formatCount(2_000))
        assertEquals("200,000", formatCount(200_000))
        assertEquals("500", formatCount(500))
    }

    @Test
    fun `reset time is a time for daily plans and a date for monthly ones`() {
        val iso = "2026-11-03T00:00:00.000Z"
        assertEquals("12:00 AM", formatResetAt(iso, UsagePeriod.DAY, Locale.US, ZoneOffset.UTC)?.replace(' ', ' '))
        assertEquals("Nov 3, 2026", formatResetAt(iso, UsagePeriod.MONTH, Locale.US, ZoneOffset.UTC))
    }

    @Test
    fun `missing or bad reset times give null`() {
        assertNull(formatResetAt(null, UsagePeriod.DAY))
        assertNull(formatResetAt("", UsagePeriod.DAY))
        assertNull(formatResetAt("tomorrow", UsagePeriod.DAY))
    }
}
