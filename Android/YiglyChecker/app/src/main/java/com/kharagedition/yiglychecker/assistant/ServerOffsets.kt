package com.kharagedition.yiglychecker.assistant

import java.text.BreakIterator
import java.text.Normalizer

/**
 * Puts fixes whose offsets refer to the server's copy of the text onto the text in the field.
 *
 * The server checks a cleaned copy (`original` in the response): it is normalised to NFC, which
 * splits some precomposed letters a keyboard may type, for example Tibetan ཱི (U+0F73) into
 * U+0F71 U+0F72 or གྷ (U+0F43) into U+0F42 U+0FB7. Every such letter before a fix moves the fix one
 * place, and a fix inside such a letter does not match the field's text at all. This maps the offsets
 * back exactly, letter cluster by letter cluster, instead of guessing.
 */
object ServerOffsets {

    /**
     * [issues] with offsets into [serverText] moved onto [text]. Returned unchanged when the two texts
     * are the same, or when [serverText] is not [text] normalised (then [ReviewIssue.anchor] still
     * places each fix on its word).
     */
    fun remap(issues: List<ReviewIssue>, text: String, serverText: String): List<ReviewIssue> {
        if (issues.isEmpty() || serverText.isEmpty() || serverText == text) return issues
        val map = ClusterMap.of(text) ?: return issues
        if (map.nfc != serverText) return issues
        return issues.map { map.toClient(it, text) }
    }

    /**
     * The fixes for [part] (sent from [offset] in the field) placed on the field's text: undo the
     * server's trim, undo NFC, add the window start. A fix whose offsets would not fit is dropped.
     * Callers still run [ReviewIssue.anchor]. Port of the extension's `toFieldOffsets`.
     */
    fun toFieldOffsets(issues: List<ReviewIssue>, part: String, serverText: String, offset: Int = 0): List<ReviewIssue> {
        val lead = trimmedLead(part)
        val onPart = remap(issues, jsTrim(part), serverText)
        return onPart.mapNotNull { i ->
            val start = i.start.toLong() + offset + lead
            val end = i.end.toLong() + offset + lead
            if (start < 0 || end < 0 || end > Int.MAX_VALUE) null else i.copy(start = start.toInt(), end = end.toInt())
        }
    }

    /** JavaScript's `String.prototype.trim` whitespace (the server trims with it). */
    fun isJsWhitespace(c: Char): Boolean =
        c == '\t' || c == '\u000B' || c == '\u000C' || c == ' ' || c == '\u00A0' || c == '\uFEFF' ||
            c == '\n' || c == '\r' || c == '\u2028' || c == '\u2029' ||
            Character.getType(c) == Character.SPACE_SEPARATOR.toInt()

    fun jsTrim(s: String): String = s.trim(::isJsWhitespace)

    /** Leading whitespace the server's trim removed from [part], in UTF-16 units. */
    fun trimmedLead(part: String): Int = part.length - part.trimStart(::isJsWhitespace).length

    /** Where each letter cluster of the field's text starts, there and in its NFC form. */
    private class ClusterMap(val nfc: String, private val clientStarts: IntArray, private val nfcStarts: IntArray) {

        /** Index of the cluster that holds NFC offset [n] (the last one starting at or before it). */
        private fun clusterAt(n: Int): Int {
            var lo = 0
            var hi = nfcStarts.size - 1
            while (lo < hi) {
                val mid = (lo + hi + 1) / 2
                if (nfcStarts[mid] <= n) lo = mid else hi = mid - 1
            }
            return lo
        }

        fun toClient(issue: ReviewIssue, text: String): ReviewIssue {
            val s = issue.start
            val e = issue.end
            if (s < 0 || e < s || e > nfc.length || nfc.substring(s, e) != issue.original) return issue
            // Widen to whole clusters, so a fix inside a precomposed letter replaces the whole letter.
            val first = clusterAt(s)
            val nfcStart = nfcStarts[first]
            val last = if (e == s) first else clusterAt(e - 1)
            val nfcEnd = if (e == s && e == nfcStart) nfcStart else nfcStarts[last + 1]
            val start = clientStarts[first]
            val end = if (nfcEnd == nfcStart) start else clientStarts[last + 1]
            return issue.copy(
                start = start,
                end = end,
                original = text.substring(start, end),
                replacement = nfc.substring(nfcStart, s) + issue.replacement + nfc.substring(e, nfcEnd)
            )
        }

        companion object {
            fun of(text: String): ClusterMap? {
                val clientStarts = ArrayList<Int>()
                val nfcStarts = ArrayList<Int>()
                val nfc = StringBuilder(text.length + 8)
                val clusters = BreakIterator.getCharacterInstance().apply { setText(text) }
                var from = clusters.first()
                var to = clusters.next()
                while (to != BreakIterator.DONE) {
                    clientStarts += from
                    nfcStarts += nfc.length
                    nfc.append(Normalizer.normalize(text.substring(from, to), Normalizer.Form.NFC))
                    from = to
                    to = clusters.next()
                }
                clientStarts += text.length
                nfcStarts += nfc.length
                // Cluster by cluster must give the same as the whole text, or the map would be wrong.
                val whole = nfc.toString()
                if (whole != Normalizer.normalize(text, Normalizer.Form.NFC)) return null
                return ClusterMap(whole, clientStarts.toIntArray(), nfcStarts.toIntArray())
            }
        }
    }
}
