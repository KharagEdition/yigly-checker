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
     * Where [original] really is in [text]: at [start]..[end] when it matches, otherwise the nearest
     * place within [MAX_DRIFT] characters (offsets can drift, for example after another fix moved the
     * text). Null when it is not there any more.
     */
    fun locateIn(text: String): IntRange? {
        val s = start
        val e = end
        if (s in 0..e && e <= text.length && text.regionMatches(s, original, 0, original.length) && e - s == original.length) {
            return s until e
        }
        if (original.isEmpty()) return null
        val from = (s - MAX_DRIFT).coerceAtLeast(0)
        val to = (s + MAX_DRIFT).coerceAtMost(text.length)
        var best = -1
        var at = text.indexOf(original, from)
        while (at in 0..to) {
            if (best < 0 || kotlin.math.abs(at - s) < kotlin.math.abs(best - s)) best = at
            at = text.indexOf(original, at + 1)
        }
        return if (best < 0) null else best until (best + original.length)
    }

    /**
     * The whole word (or Tibetan syllable) around the change, before and after. The API reports the
     * smallest change, so `dont` to `don't` arrives as just an apostrophe; people read the whole word.
     */
    fun wordChange(text: String): WordChange {
        // Never splice the fix into text that is not [original]: show the bare change instead.
        val range = locateIn(text)
            ?: return WordChange(before = original, after = replacement, start = start.coerceIn(0, text.length), end = start.coerceIn(0, text.length))
        val s = range.first
        val e = range.last + 1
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

    companion object {
        /** How far (in characters) a fix may have drifted from its reported offset and still be found. */
        const val MAX_DRIFT = 40

        /**
         * Puts each fix where its [original] really is in [text] and drops fixes that cannot be found
         * or that overlap an earlier one, so cards, the pill and Accept all never splice a fix into
         * the wrong place (which showed as "iosiOS" or "canyouu").
         */
        fun anchor(issues: List<ReviewIssue>, text: String): List<ReviewIssue> {
            val placed = issues.mapNotNull { issue ->
                issue.locateIn(text)?.let { r -> issue.copy(start = r.first, end = r.last + 1) }
            }.sortedWith(compareBy({ it.start }, { it.end }))
            val kept = ArrayList<ReviewIssue>(placed.size)
            var lastEnd = -1
            var lastStart = -1
            for (issue in placed) {
                val overlaps = issue.start < lastEnd || (issue.start == lastStart && issue.start == issue.end)
                if (overlaps) continue
                kept += issue
                lastEnd = maxOf(lastEnd, issue.end)
                lastStart = issue.start
            }
            return kept.sortedBy { it.id }
        }
    }
}

/** [before] and [after] are the word around a change; [start] and [end] place [before] in the text. */
data class WordChange(val before: String, val after: String, val start: Int, val end: Int)
