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
        const val KharagEditionWebsite =
            "https://kharagedition.com"

        /** Where "See plans" sends people. Point this at the pricing section of the Yigly website. */
        const val PricingUrl =
            "https://kharagedition.com"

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