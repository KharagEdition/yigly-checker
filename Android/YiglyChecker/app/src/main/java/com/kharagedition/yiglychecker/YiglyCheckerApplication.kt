package com.kharagedition.yiglychecker

import android.app.Application
import android.content.Context
import com.kharagedition.yiglychecker.util.LocaleHelper
import dagger.hilt.android.HiltAndroidApp

/**
 * Custom Application class that handles app-wide initialization.
 *
 * Applies user's selected locale at application level to ensure
 * language changes work throughout the app, including in release builds.
 */
@HiltAndroidApp
class YiglyCheckerApplication : Application() {

    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(LocaleHelper.applyLocaleContext(base))
    }
}