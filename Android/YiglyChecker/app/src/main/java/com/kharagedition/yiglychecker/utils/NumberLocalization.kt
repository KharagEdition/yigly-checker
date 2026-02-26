package com.kharagedition.yiglychecker.utils

import android.content.Context
import android.os.LocaleList
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import java.util.Locale

/**
 * Utility class for localizing numbers to native scripts (e.g., Tibetan numerals)
 */
object NumberLocalization {

    /**
     * Tibetan numeral characters mapping
     */
    private val TIBETAN_NUMERALS = mapOf(
        '0' to '༠',
        '1' to '༡',
        '2' to '༢',
        '3' to '༣',
        '4' to '༤',
        '5' to '༥',
        '6' to '༦',
        '7' to '༧',
        '8' to '༨',
        '9' to '༩'
    )

    /**
     * Hindi/Devanagari numeral characters mapping
     */
    private val HINDI_NUMERALS = mapOf(
        '0' to '०',
        '1' to '१',
        '2' to '२',
        '3' to '३',
        '4' to '४',
        '5' to '५',
        '6' to '६',
        '7' to '७',
        '8' to '८',
        '9' to '९'
    )

    /**
     * Get the current app locale (not system locale)
     */
    fun getAppLocale(context: Context): Locale {
        val config = context.resources.configuration
        return if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
            config.locales.get(0) ?: Locale.getDefault()
        } else {
            @Suppress("DEPRECATION")
            config.locale
        }
    }

    /**
     * Convert a number to localized string based on the given locale
     */
    fun localizeNumber(number: Int, locale: Locale): String {
        return localizeNumber(number.toLong(), locale)
    }

    /**
     * Convert a number to localized string based on the given locale
     */
    fun localizeNumber(number: Long, locale: String): String {
        return localizeNumber(number, Locale(locale))
    }

    /**
     * Convert a number to localized string based on the given locale
     */
    fun localizeNumber(number: Long, locale: Locale): String {
        val numberString = number.toString()
        val language = locale.language

        return when (language) {
            "bo" -> convertToTibetan(numberString)
            "hi" -> convertToHindi(numberString)
            else -> numberString // Use default Arabic numerals for other languages
        }
    }

    /**
     * Convert Arabic numerals to Tibetan numerals
     */
    private fun convertToTibetan(numberString: String): String {
        return numberString.map { TIBETAN_NUMERALS[it] ?: it }.joinToString("")
    }

    /**
     * Convert Arabic numerals to Hindi/Devanagari numerals
     */
    private fun convertToHindi(numberString: String): String {
        return numberString.map { HINDI_NUMERALS[it] ?: it }.joinToString("")
    }
}

/**
 * Composable extension to get localized number string
 */
@Composable
fun localizedNumber(number: Int): String {
    val context = LocalContext.current
    val locale = remember { NumberLocalization.getAppLocale(context) }
    return NumberLocalization.localizeNumber(number, locale)
}

/**
 * Composable extension to get localized number string
 */
@Composable
fun localizedNumber(number: Long): String {
    val context = LocalContext.current
    val locale = remember { NumberLocalization.getAppLocale(context) }
    return NumberLocalization.localizeNumber(number, locale)
}

/**
 * Extension function on Int to get localized string with context
 */
fun Int.localized(context: Context): String {
    return NumberLocalization.localizeNumber(this, NumberLocalization.getAppLocale(context))
}

/**
 * Extension function on Long to get localized string with context
 */
fun Long.localized(context: Context): String {
    return NumberLocalization.localizeNumber(this, NumberLocalization.getAppLocale(context))
}
