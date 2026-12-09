package com.kharagedition.yiglychecker.utils

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.net.URI

/** Where the app's links go (audit docs/engineering/i18n-audit-2026-11-30-mobile.md). */
class AppLinksTest {

    private val yiglySite = "yiglychecker.kharagedition.com"

    @Test
    fun visitWebsiteOpensTheYiglySiteNotTheCompanySite() {
        // Was https://kharagedition.com (Kharag Edition's apps page) until 2026-11-30.
        val uri = URI(AppConstant.YiglyWebsite)
        assertEquals("https", uri.scheme)
        assertEquals(yiglySite, uri.host)
    }

    /**
     * Google Play's payments policy forbids sending people from the app to a page where they can pay
     * (docs/billing/PLAY-BILLING-POLICY.md). Upgrade opens the in-app price page; no code may link to the
     * website's pricing.
     */
    @Test
    fun nothingInTheAppLinksToTheWebsitePricing() {
        val src = listOf(File("src/main/java"), File("app/src/main/java")).first { it.isDirectory }
        val offenders = src.walkTopDown()
            .filter { it.isFile && it.extension == "kt" }
            .filter { f -> f.readText().let { "#pricing" in it || "/pricing" in it || "/plans\"" in it } }
            .map { it.name }
            .toList()
        assertEquals(emptyList<String>(), offenders)
    }

    @Test
    fun legalLinksAreTheOnesTheWebsiteUses() {
        // Same as Web/landing/src/lib/site.ts PRIVACY_URL / TERMS_URL.
        assertEquals("https://kharagedition.github.io/privacy-policy/yigly-checker.html", AppConstant.YiglyPrivacyPolicy)
        assertEquals("https://kharagedition.github.io/term-and-condition/yigly-checker.html", AppConstant.YiglyTOSURL)
    }
}
