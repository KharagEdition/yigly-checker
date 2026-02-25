package com.kharagedition.yiglychecker.utils

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/**
 * Utility for getting a context with the app's selected locale.
 * This is needed for overlays (like AccessibilityService) that need to
 * display content in the user's selected language regardless of system locale.
 *
 * This uses the same preferences as LocaleHelper for consistency.
 */
object LocaleContextWrapper {

    private const val PREFS_NAME = "app_prefs"
    private const val KEY_LANGUAGE = "language"
    private const val DEFAULT_LANGUAGE = "en"

    /**
     * Get the saved language code from SharedPreferences
     * Uses the same preferences as LocaleHelper
     */
    fun getSavedLanguage(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_LANGUAGE, DEFAULT_LANGUAGE) ?: DEFAULT_LANGUAGE
    }

    /**
     * Create a new context with the saved locale applied
     */
    fun wrapContextWithLocale(context: Context): Context {
        val savedLanguage = getSavedLanguage(context)
        return updateLocale(context, savedLanguage)
    }

    /**
     * Update the locale of a context
     */
    private fun updateLocale(context: Context, language: String): Context {
        val locale = when (language) {
            "bo" -> Locale("bo")
            "hi" -> Locale("hi")
            else -> Locale.ENGLISH
        }

        val config = Configuration(context.resources.configuration)
        config.setLocale(locale)

        return context.createConfigurationContext(config)
    }
}

/**
 * Extension function to get a context with the app's selected locale
 */
fun Context.withAppLocale(): Context {
    return LocaleContextWrapper.wrapContextWithLocale(this)
}
