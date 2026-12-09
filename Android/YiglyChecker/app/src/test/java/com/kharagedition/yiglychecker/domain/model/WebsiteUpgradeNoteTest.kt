package com.kharagedition.yiglychecker.domain.model

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The plain "Go to our website to upgrade to Premium." line on Settings › Plan
 * (docs/billing/PAYMENTS-PLAN.md §2): only with Play billing off, only for accounts that can upgrade,
 * and never a link, URL or price.
 */
class WebsiteUpgradeNoteTest {

    private fun quota(plan: Plan, limit: Int?) = UserQuota(
        plan = plan,
        period = UsagePeriod.DAY,
        usedWords = 0,
        limitWords = limit,
        remainingWords = limit,
        maxChars = 500,
        resetAt = ""
    )

    @Test
    fun `shows for Free and Starter only while Play billing is off`() {
        val free = planUsage(quota(Plan.FREE, 5_000))
        val starter = planUsage(quota(Plan.STARTER, 50_000))
        assertTrue(free.showsWebsiteUpgradeNote(billingEnabled = false))
        assertTrue(starter.showsWebsiteUpgradeNote(billingEnabled = false))
        // Billing on: the app sells in-app, so it is no longer consumption-only and the line must go.
        assertFalse(free.showsWebsiteUpgradeNote(billingEnabled = true))
        assertFalse(starter.showsWebsiteUpgradeNote(billingEnabled = true))
    }

    @Test
    fun `Premium never sees it`() {
        val premium = planUsage(quota(Plan.PREMIUM, null))
        assertFalse(premium.showsWebsiteUpgradeNote(billingEnabled = false))
        assertFalse(premium.showsWebsiteUpgradeNote(billingEnabled = true))
    }

    @Test
    fun `the line is plain text with no URL, domain or price, in every language`() {
        val res = listOf(File("src/main/res"), File("app/src/main/res")).first { it.isDirectory }
        val pattern = Regex("""<string name="p_upgrade_on_website">(.*?)</string>""")
        val values = listOf("values", "values-bo").map { dir ->
            val xml = File(res, "$dir/strings_profile.xml").readText()
            pattern.find(xml)?.groupValues?.get(1) ?: error("p_upgrade_on_website missing in $dir")
        }
        assertEquals("Go to our website to upgrade to Premium.", values[0])
        val forbidden = Regex("""https?:|www\.|\.com|\.org|kharagedition|yiglychecker|<a\b|[₹$€£]|\d|cheap""", RegexOption.IGNORE_CASE)
        values.forEach { text ->
            assertFalse("Must stay plain text without a link or price: $text", forbidden.containsMatchIn(text))
        }
    }
}
