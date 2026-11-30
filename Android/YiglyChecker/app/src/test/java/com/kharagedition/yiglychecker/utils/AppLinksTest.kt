package com.kharagedition.yiglychecker.utils

import org.junit.Assert.assertEquals
import org.junit.Test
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

    @Test
    fun upgradeOpensTheWebsitePricing() {
        val uri = URI(AppConstant.PricingUrl)
        assertEquals("https", uri.scheme)
        assertEquals(yiglySite, uri.host)
        assertEquals("pricing", uri.fragment)
    }

    @Test
    fun legalLinksAreTheOnesTheWebsiteUses() {
        // Same as Web/landing/src/lib/site.ts PRIVACY_URL / TERMS_URL.
        assertEquals("https://kharagedition.github.io/privacy-policy/yigly-checker.html", AppConstant.YiglyPrivacyPolicy)
        assertEquals("https://kharagedition.github.io/term-and-condition/yigly-checker.html", AppConstant.YiglyTOSURL)
    }
}
