package com.kharagedition.yiglychecker.assistant

/**
 * One change to write into a field: [before] is the text the field should hold now, and
 * [start, end) of it (UTF-16 offsets) becomes [replacement]. Writers replace just that span, so the
 * rest of the field (its formatting, spans, the app's own state) is left alone.
 */
data class TextEdit(val before: String, val start: Int, val end: Int, val replacement: String) {
    init {
        require(start in 0..end && end <= before.length) { "edit outside the text" }
    }

    /** The whole text after the edit. */
    val after: String get() = before.replaceRange(start, end, replacement)

    companion object {
        /**
         * The smallest span that turns [before] into [after] (common start and end kept), never
         * splitting a surrogate pair.
         */
        fun between(before: String, after: String): TextEdit {
            var prefix = 0
            val maxPrefix = minOf(before.length, after.length)
            while (prefix < maxPrefix && before[prefix] == after[prefix]) prefix++
            if (prefix > 0 && prefix < before.length && Character.isLowSurrogate(before[prefix])) prefix--
            var suffix = 0
            val maxSuffix = minOf(before.length, after.length) - prefix
            while (suffix < maxSuffix && before[before.length - 1 - suffix] == after[after.length - 1 - suffix]) suffix++
            // The kept end would start in the middle of a pair: keep the whole pair inside the span.
            if (suffix > 0 && Character.isLowSurrogate(before[before.length - suffix])) suffix--
            return TextEdit(before, prefix, before.length - suffix, after.substring(prefix, after.length - suffix))
        }
    }
}
