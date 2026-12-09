package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.domain.model.IssueType

/**
 * One suggested fix in the text being checked.
 *
 * [start] and [end] are character offsets into the text at the moment of the check (end exclusive).
 * They are kept up to date as other fixes are accepted.
 *
 * [instant]: found by the grammar rules on this device ([CheckSession.setInstant]), not by the AI
 * check. Shown until the AI answers; accepting one does not mark the text as checked by the AI.
 * [serverRules]: an instant fix from the server's rules answer when the AI was down, not from this
 * device. The device's rules re-reading the text do not replace it.
 *
 * [unsure]: a place the rules are not sure about (a misspelt English word, harper-lints.ts
 * spellingIssues): the user picks one of [options] (best first; [replacement] is the first), or
 * keeps the word. Never part of Accept all. No options: advice only ([replacement] == [original]),
 * nothing to accept.
 */
data class ReviewIssue(
    val id: Int,
    val type: IssueType,
    val start: Int,
    val end: Int,
    val original: String,
    val replacement: String,
    val explanation: String,
    val confidence: Double = 0.0,
    val instant: Boolean = false,
    val serverRules: Boolean = false,
    /** The personal-dictionary entry the card is on (its whole word), offered as "Add to dictionary"; null when it is not one word. */
    val dictionaryWord: String? = null,
    /** The user kept dismissing [dictionaryWord]: the card asks "Add it to your dictionary?" (plan §3.4). */
    val offerAdd: Boolean = false,
    val options: List<String> = emptyList(),
    val unsure: Boolean = false
) {
    /** An unsure place with nothing to accept (Harper had no suggestion). */
    val adviceOnly: Boolean get() = unsure && options.isEmpty()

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

        /** Longest replacement accepted from the API (UTF-16 units): this many, or 4 times the original. */
        const val MAX_REPLACEMENT = 200

        /**
         * Characters that change how text is entered or shown without being visible: C0/C1 controls
         * (a typed U+0008 is Backspace), line breaks and tabs, bidi embeddings/overrides/isolates,
         * zero-width and other format characters, invisible fillers, variation selectors and tag
         * characters ("ASCII smuggling"). Same list as Desktop `issue.rs` and the extension
         * (`shared/review-fixtures/safety-filters.json`).
         */
        fun isHiddenChar(cp: Int): Boolean =
            cp <= 0x1f || cp in 0x7f..0x9f ||
                cp == 0x00ad || cp == 0x061c || cp == 0x180e ||
                cp in 0x200b..0x200f || cp in 0x2028..0x202e || cp in 0x2060..0x206f ||
                cp == 0xfeff || cp in 0xfff9..0xfffb ||
                cp == 0x034f || cp == 0x115f || cp == 0x1160 || cp == 0x3164 || cp == 0xffa0 ||
                cp in 0xfe00..0xfe0f || cp in 0xe0000..0xe007f || cp in 0xe0100..0xe01ef

        /**
         * Whether a fix from the model may be shown and written: it brings in no hidden character
         * that [original] did not already have, and it is not far longer. A fix that fails this is
         * dropped, not cleaned.
         */
        fun acceptableReplacement(original: String, replacement: String): Boolean {
            if (replacement.length > maxOf(MAX_REPLACEMENT, original.length * 4)) return false
            var i = 0
            while (i < replacement.length) {
                val cp = replacement.codePointAt(i)
                val ch = String(Character.toChars(cp))
                if (isHiddenChar(cp) && !original.contains(ch)) return false
                i += Character.charCount(cp)
            }
            return true
        }

        /** Bullets reported as part of a list item's text but drawn by the app, never typed. */
        private val LIST_MARKERS = listOf("•", "◦", "▪", "‣", "⁃")

        /** False when the fix would remove a list bullet. */
        fun keepsListMarkers(original: String, replacement: String): Boolean =
            LIST_MARKERS.all { m -> original.split(m).size - 1 <= replacement.split(m).size - 1 }

        /** A server fix is kept when it changes something and passes both safety rules. */
        fun isSafeFix(original: String, replacement: String): Boolean =
            replacement != original && acceptableReplacement(original, replacement) && keepsListMarkers(original, replacement)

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
