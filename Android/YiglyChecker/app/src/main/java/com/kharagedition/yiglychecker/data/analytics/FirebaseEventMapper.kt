package com.kharagedition.yiglychecker.data.analytics

/**
 * Fits our events to Firebase Analytics' rules: names and parameter keys are letters, digits and
 * underscores, start with a letter and are at most 40 characters; string values at most 100
 * characters; values are strings or numbers (no booleans). The parameter count stays under Firebase's
 * 25 because [EventTracker.cleanProps] keeps at most 20.
 * Pure Kotlin so it is unit-tested without Android.
 */
internal object FirebaseEventMapper {

    private const val MAX_NAME = 40
    private const val MAX_VALUE = 100
    private const val SCREEN_KEY = "screen"

    fun eventName(event: String): String = sanitizeKey(event, fallback = "event")

    /** Parameters of String, Long or Double values. [screen] is added as `screen` unless props set it. */
    fun params(props: Map<String, Any?>, screen: String?): Map<String, Any> {
        val out = LinkedHashMap<String, Any>()
        val all = EventTracker.cleanProps(props).orEmpty() + listOfNotNull(screen?.let { SCREEN_KEY to it })
        for ((key, value) in all) {
            val k = sanitizeKey(key, fallback = "param")
            if (k in out) continue
            out[k] = when (value) {
                is Boolean -> value.toString()
                is Int, is Long, is Short, is Byte -> (value as Number).toLong()
                is Number -> value.toDouble()
                else -> value.toString().take(MAX_VALUE)
            }
        }
        return out
    }

    private fun sanitizeKey(raw: String, fallback: String): String {
        val cleaned = raw.map { if (it.isLetterOrDigit() && it.code < 128 || it == '_') it else '_' }.joinToString("")
        val startsWithLetter = cleaned.firstOrNull()?.let { it.isLetter() } == true
        return when {
            cleaned.isEmpty() -> fallback
            startsWithLetter -> cleaned
            else -> "${fallback.first()}_$cleaned"
        }.take(MAX_NAME)
    }
}
