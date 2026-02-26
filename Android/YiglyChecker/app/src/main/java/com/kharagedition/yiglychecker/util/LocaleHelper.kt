package com.kharagedition.yiglychecker.util

import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.util.Log
import java.util.Locale

/**
 * Helper utility for managing app locale/language settings.
 *
 * This class handles:
 * - Persisting and retrieving user's language preference
 * - Applying locale changes at runtime
 * - Creating localized contexts for Application and Activity components
 *
 * Usage:
 * ```
 * // In Application.attachBaseContext()
 * override fun attachBaseContext(base: Context) {
 *     super.attachBaseContext(LocaleHelper.applyLocaleContext(base))
 * }
 *
 * // In Activity.attachBaseContext() (optional, for additional safety)
 * override fun attachBaseContext(newBase: Context) {
 *     super.attachBaseContext(LocaleHelper.applyLocaleContext(newBase))
 * }
 * ```
 */
object LocaleHelper {

    private const val PREFS_NAME = "app_prefs"
    private const val KEY_LANGUAGE = "language"
    private const val DEFAULT_LANGUAGE = "en"
    private const val TAG = "YiglyLocale"

    /**
     * Supported language codes in the app.
     */
    enum class SupportedLanguage(val code: String, val displayName: String) {
        ENGLISH("en", "English"),
        TIBETAN("bo", "བོད་སྐད།"),
        HINDI("hi", "हिन्दी");

        companion object {
            fun fromCode(code: String): SupportedLanguage {
                return values().firstOrNull { it.code == code } ?: ENGLISH
            }
        }
    }

    /**
     * Gets the currently selected language code from preferences.
     *
     * @param context Application context
     * @return Language code (e.g., "en", "bo", "hi")
     */
    fun getSelectedLanguage(context: Context): String {
        return try {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.getString(KEY_LANGUAGE, DEFAULT_LANGUAGE) ?: DEFAULT_LANGUAGE
        } catch (e: Exception) {
            Log.e(TAG, "Error reading language preference", e)
            DEFAULT_LANGUAGE
        }
    }

    /**
     * Saves the selected language code to preferences.
     *
     * @param context Application or Activity context
     * @param languageCode Language code to save (e.g., "en", "bo", "hi")
     */
    fun setLanguage(context: Context, languageCode: String) {
        try {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_LANGUAGE, languageCode)
                .apply()
            Log.d(TAG, "Language saved: $languageCode")
        } catch (e: Exception) {
            Log.e(TAG, "Error saving language preference", e)
        }
    }

    /**
     * Creates a locale from the given language code.
     * Handles special cases for Tibetan and Hindi.
     *
     * @param languageCode ISO 639-1 language code
     * @return Locale object for the given language
     */
    private fun createLocale(languageCode: String): Locale {
        return try {
            when (languageCode) {
                SupportedLanguage.TIBETAN.code -> Locale("bo")
                SupportedLanguage.HINDI.code -> Locale("hi")
                SupportedLanguage.ENGLISH.code -> Locale.ENGLISH
                else -> Locale(languageCode)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error creating locale for: $languageCode", e)
            Locale.ENGLISH
        }
    }

    /**
     * Creates a context with the selected locale applied.
     *
     * Call this in both Application.attachBaseContext() and Activity.attachBaseContext()
     * to ensure locale is applied consistently throughout the app.
     *
     * @param base The base context to wrap
     * @return Context with the selected locale applied
     */
    fun applyLocaleContext(base: Context): Context {
        val languageCode = getSelectedLanguage(base)
        val locale = createLocale(languageCode)

        // Set the default locale for this JVM process
        Locale.setDefault(locale)

        // Apply locale to configuration
        val config = Configuration(base.resources.configuration)
        config.setLocale(locale)

        // For Android 7.0+ (API 24+), set locales list for better compatibility
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            config.setLocales(android.os.LocaleList(locale))
        }

        // Return a new context with the updated configuration
        return base.createConfigurationContext(config)
    }

    /**
     * Gets the current locale being used by the context.
     *
     * @param context Context to check
     * @return Current locale
     */
    fun getCurrentLocale(context: Context): Locale {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            context.resources.configuration.locales[0]
        } else {
            @Suppress("DEPRECATION")
            context.resources.configuration.locale
        }
    }
}
