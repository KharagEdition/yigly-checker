package com.kharagedition.yiglychecker.utils

import com.kharagedition.yiglychecker.BuildConfig

class AppConstant {
    companion object {
        const val defaultModel: String = "gemini"
        const val defaultModelVersion: String = "gemini-2.5-flash-lite"
        const val YiglyTOSURL =
            "https://kharagedition.github.io/term-and-condition/yigly-checker.html"
        const val YiglyPrivacyPolicy =
            "https://kharagedition.github.io/privacy-policy/yigly-checker.html"

        /**
         * "Visit Website" in Help and support: the Yigly Checker website, not the Kharag Edition
         * company site (kharagedition.com) it used to open. Same as iOS `AppConfig.websiteURL`.
         */
        const val YiglyWebsite =
            "https://yiglychecker.kharagedition.com/"

        /** Where "Upgrade" and "See plans" send people: the website's pricing, as on iOS (`AppConfig.pricingURL`). */
        const val PricingUrl =
            "https://yiglychecker.kharagedition.com/#pricing"

        /**
         * "Get Yigly on your computer" (Copy link, Share): the website's desktop section, which offers
         * the Windows installer (and Mac once that app exists). Not the installer itself, so the link
         * keeps working when a new version is uploaded.
         */
        const val DesktopDownloadUrl =
            "https://yiglychecker.kharagedition.com/#desktop"

        /** The one support address on every client (docs/design, DES-11). */
        const val SUPPORT_EMAIL = "support@yiglychecker.com"

        /**
         * Sign in with Apple comes later (needs the Apple Developer Program). Nothing is shown
         * while this is false (docs/design/SIGN_IN.md).
         */
        const val APPLE_SIGN_IN_ENABLED = false

        // Environment Configuration
        val BASE_URL: String get() = BuildConfig.BASE_URL
        val ENV: String get() = BuildConfig.ENV
        val isDebug: Boolean get() = BuildConfig.DEBUG
        val isDev: Boolean get() = ENV == "dev"
        val isProd: Boolean get() = ENV == "prod"
    }
}