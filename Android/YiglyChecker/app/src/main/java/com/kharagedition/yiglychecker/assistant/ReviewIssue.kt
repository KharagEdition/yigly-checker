package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.domain.model.IssueType

/**
 * One suggested fix in the text being checked.
 *
 * [start] and [end] are character offsets into the text at the moment of the check (end exclusive).
 * They are kept up to date as other fixes are accepted.
 */
data class ReviewIssue(
    val id: Int,
    val type: IssueType,
    val start: Int,
    val end: Int,
    val original: String,
    val replacement: String,
    val explanation: String,
    val confidence: Double = 0.0
) {
    val delta: Int get() = replacement.length - (end - start)

    /**
     * The whole word (or Tibetan syllable) around the change, before and after. The API reports the
     * smallest change, so `dont` to `don't` arrives as just an apostrophe; people read the whole word.
     */
    fun wordChange(text: String): WordChange {
        val s = start.coerceIn(0, text.length)
        val e = end.coerceIn(s, text.length)
        var ws = s
        while (ws > 0 && !isWordBoundary(text[ws - 1])) ws--
        var we = e
        while (we < text.length && !isWordBoundary(text[we])) we++
        val before = text.substring(ws, we)
        val after = before.replaceRange(s - ws, e - ws, replacement)
        return WordChange(before = before, after = after, start = ws, end = we)
    }

    private fun isWordBoundary(c: Char): Boolean =
        c.isWhitespace() || c in "་།༎,.;:!?()[]{}\"“”‘’"
}

/** [before] and [after] are the word around a change; [start] and [end] place [before] in the text. */
data class WordChange(val before: String, val after: String, val start: Int, val end: Int)
