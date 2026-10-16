package com.kharagedition.yiglychecker.utils

import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import java.text.SimpleDateFormat
import java.util.*

/**
 * Extension function to show toast messages easily
 */
fun Context.showToast(message: String, duration: Int = Toast.LENGTH_SHORT) {
    Toast.makeText(this, message, duration).show()
}

/**
 * Format processing time in milliseconds to readable string
 */
fun Double.formatProcessingTime(): String {
    return when {
        this < 1000 -> "${this.toInt()}ms"
        else -> "${(this / 1000).format(2)}s"
    }
}

/**
 * Format double to specific decimal places
 */
fun Double.format(decimals: Int): String {
    return "%.${decimals}f".format(this)
}

/**
 * Extension to make text capitalized
 */
fun String.capitalizeWords(): String {
    return split(" ").joinToString(" ") { word ->
        word.replaceFirstChar {
            if (it.isLowerCase()) it.titlecase(Locale.getDefault()) else it.toString()
        }
    }
}

/**
 * Check if string is valid for processing
 */
fun String.isValidForProcessing(): Boolean {
    return this.trim().length >= 3
}

/**
 * Truncate string to max length with ellipsis
 */
fun String.truncate(maxLength: Int): String {
    return if (this.length <= maxLength) this
    else "${this.take(maxLength)}..."
}

/**
 * Word count for text
 */
fun String.wordCount(): Int {
    return this.trim().split("\\s+".toRegex()).size
}

/**
 * Character count excluding spaces
 */
fun String.charCountWithoutSpaces(): Int {
    return this.replace("\\s".toRegex(), "").length
}

/**
 * Clickable modifier without ripple effect
 */
fun Modifier.clickableWithoutRipple(onClick: () -> Unit): Modifier = composed {
    this.clickable(
        indication = null,
        interactionSource = remember { MutableInteractionSource() },
        onClick = onClick
    )
}

/**
 * Network error message handler
 */
object ErrorHandler {
    fun getErrorMessage(throwable: Throwable): String {
        return when {
            throwable.message?.contains("Unable to resolve host") == true ->
                "No internet connection. Please check your network."
            throwable.message?.contains("timeout") == true ->
                "Request timed out. Please try again."
            throwable.message?.contains("500") == true ->
                "Server error. Please try again later."
            throwable.message?.contains("404") == true ->
                "Service not found. Please update the app."
            else -> throwable.localizedMessage ?: "An unexpected error occurred"
        }
    }

    fun getErrorMessageFromCode(code: Int): String {
        return when (code) {
            400 -> "Invalid request. Please check your input."
            401 -> "Unauthorized. Please login again."
            403 -> "Access forbidden."
            404 -> "Service not found."
            429 -> "Too many requests. Please wait a moment."
            500, 502, 503 -> "Server error. Please try again later."
            else -> "Error code: $code"
        }
    }
}

/**
 * Text statistics data class
 */
data class TextStats(
    val wordCount: Int,
    val charCount: Int,
    val charCountNoSpaces: Int,
    val sentenceCount: Int,
    val paragraphCount: Int
)

/**
 * Calculate comprehensive text statistics
 */
fun String.calculateStats(): TextStats {
    val text = this.trim()
    return TextStats(
        wordCount = text.wordCount(),
        charCount = text.length,
        charCountNoSpaces = text.charCountWithoutSpaces(),
        sentenceCount = text.split("[.!?]+".toRegex()).filter { it.isNotBlank() }.size,
        paragraphCount = text.split("\n\n").filter { it.isNotBlank() }.size
    )
}

/**
 * API Response validator
 */
object ResponseValidator {
    fun validateToneResponse(adjustedTexts: List<String>): Boolean {
        return adjustedTexts.isNotEmpty() && adjustedTexts.all { it.isNotBlank() }
    }
}

/**
 * Logger utility for debugging
 */
object AppLogger {
    private const val TAG = "YiglyChecker"

    fun d(message: String) {
        android.util.Log.d(TAG, message)
    }

    fun e(message: String, throwable: Throwable? = null) {
        if (throwable != null) {
            android.util.Log.e(TAG, message, throwable)
        } else {
            android.util.Log.e(TAG, message)
        }
    }

    fun i(message: String) {
        android.util.Log.i(TAG, message)
    }

    fun w(message: String) {
        android.util.Log.w(TAG, message)
    }
}

/**
 * Animation constants
 */
object AnimationConstants {
    const val FAST_ANIMATION = 150
    const val NORMAL_ANIMATION = 300
    const val SLOW_ANIMATION = 500

    const val SHEET_SLIDE_IN_DURATION = 300
    const val SHEET_SLIDE_OUT_DURATION = 250
    const val BUTTON_SNAP_DURATION = 200
}

/**
 * UI Constants
 */
object UIConstants {
    const val FLOATING_BUTTON_SIZE = 56
    const val FLOATING_BUTTON_ICON_SIZE = 24
    const val DRAG_THRESHOLD = 10

    const val SHEET_MIN_HEIGHT = 0.4f
    const val SHEET_HALF_HEIGHT = 0.6f
    const val SHEET_FULL_HEIGHT = 0.95f

    const val CARD_ELEVATION = 4
    const val CARD_CORNER_RADIUS = 16
}

/**
 * Network Constants
 */
object NetworkConstants {
    const val CONNECT_TIMEOUT = 30L
    const val READ_TIMEOUT = 30L
    const val WRITE_TIMEOUT = 30L

    const val MAX_RETRY_ATTEMPTS = 3
    const val RETRY_DELAY_MS = 1000L
}

/**
 * Shared Preferences Keys
 */
object PrefKeys {
    const val PREFS_NAME = "yigly_checker_prefs"
    const val KEY_SHOW_FLOATING_ASSISTANT = "show_floating_assistant"
    const val KEY_BUTTON_X = "button_x_position"
    const val KEY_BUTTON_Y = "button_y_position"
    const val KEY_BUTTON_SIDE = "button_side"
    const val KEY_LAST_USED_TONE = "last_used_tone"
    const val KEY_USAGE_COUNT = "usage_count"
}

/**
 * Validation helpers
 */
object ValidationHelper {
    fun isValidText(text: String): Pair<Boolean, String?> {
        return when {
            text.isBlank() -> false to "Text cannot be empty"
            text.length < 3 -> false to "Text is too short (minimum 3 characters)"
            text.length > 5000 -> false to "Text is too long (maximum 5000 characters)"
            else -> true to null
        }
    }

    fun sanitizeInput(text: String): String {
        return text.trim().replace(Regex("\\s+"), " ")
    }
}

/**
 * Date/Time utilities — single source of truth for all date formatting in the app.
 *
 * Server sends:
 *  - Document lastEdited: Unix epoch milliseconds (Long)
 *  - Quota resetAt: ISO-8601 UTC string (e.g. "2026-02-23T00:00:00.000Z")
 *
 * All formatting functions accept those types directly.
 */
object DateTimeUtils {
    // Always create display formatters fresh so they pick up the current Locale
    // (important when the user changes app language — the JVM singleton persists
    // across Activity restarts, but Locale.getDefault() is updated each call).
    private fun dateFormat() = SimpleDateFormat("MMM dd, yyyy", Locale.getDefault())
    private fun timeFormat() = SimpleDateFormat("hh:mm a", Locale.getDefault())

    /** Format a Unix epoch millisecond timestamp to "MMM dd, yyyy" in the current locale. */
    fun formatDate(epochMs: Long): String = dateFormat().format(Date(epochMs))

    /** Format a Unix epoch millisecond timestamp to "hh:mm a" in the current locale. */
    fun formatTime(epochMs: Long): String = timeFormat().format(Date(epochMs))

    /** Format a Unix epoch millisecond timestamp to "MMM dd, yyyy at hh:mm a". */
    fun formatDateTime(epochMs: Long): String = "${formatDate(epochMs)} at ${formatTime(epochMs)}"

    /**
     * Parse a server ISO-8601 UTC string and format it for display in the current locale.
     * The ISO-8601 parser always uses Locale.US (the format is language-independent).
     * Returns the raw string if parsing fails.
     */
    fun formatIso8601Date(isoString: String): String {
        return try {
            val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            // Must parse as UTC — the server sends midnight UTC, not midnight local.
            // Without this, the date displayed can be off by up to ±1 day depending on timezone.
            parser.timeZone = TimeZone.getTimeZone("UTC")
            parser.parse(isoString)?.let { dateFormat().format(it) } ?: isoString
        } catch (e: Exception) {
            isoString
        }
    }
}

/**
 * Color utilities for tone types
 */
object ToneColors {
    val formal = androidx.compose.ui.graphics.Color(0xFF1976D2)
    val simple = androidx.compose.ui.graphics.Color(0xFFFFA726)
    val standard = androidx.compose.ui.graphics.Color(0xFF66BB6A)
    val longer = androidx.compose.ui.graphics.Color(0xFF42A5F5)
    val shorter = androidx.compose.ui.graphics.Color(0xFFEF5350)
    val academic = androidx.compose.ui.graphics.Color(0xFF7E57C2)
    val funny = androidx.compose.ui.graphics.Color(0xFFFFCA28)

    fun getColorForTone(toneId: String): androidx.compose.ui.graphics.Color {
        return when (toneId) {
            "formal" -> formal
            "simple" -> simple
            "standard" -> standard
            "longer" -> longer
            "shorter" -> shorter
            "academic" -> academic
            "funny" -> funny
            else -> androidx.compose.ui.graphics.Color.Gray
        }
    }
}