package com.kharagedition.yiglychecker.assistant

import java.text.BreakIterator

/**
 * Model output (corrections, rewrites, translations) is untrusted text that the keyboard and the
 * floating assistant write into someone else's app. Port of iOS `ModelText`
 * (`iOS/Packages/YiglyCore/Sources/YiglyCore/Text/ModelText.swift`), so both platforms clean the
 * same way. Before it is shown or written:
 *
 * - newlines become spaces unless the user's own text had them: Return in a chat app can press
 *   Send, and a newline written into a one-line field can submit it;
 * - control characters (other than tab and allowed newlines) and format characters (bidi
 *   overrides and isolates, zero-width and tag characters, soft hyphen) are removed, so nothing
 *   hidden or reordered is written. ZWJ/ZWNJ stay (emoji and some scripts need them), and so do
 *   the tags of a subdivision flag (🏴 + tag characters);
 * - the text is cut to `maxLength` characters (user-perceived characters, as Swift counts).
 */
object ModelText {
    /** Format characters that are kept: ZWNJ and ZWJ. */
    private val joiners = setOf(0x200C, 0x200D)
    private const val BLACK_FLAG = 0x1F3F4
    private val tags = 0xE0020..0xE007F
    private const val CANCEL_TAG = 0xE007F

    /** LF, CR, NEL, line and paragraph separators: treated like "\n". */
    private val lineBreaks = setOf(0x0A, 0x0D, 0x85, 0x2028, 0x2029)

    fun clean(text: String, allowNewlines: Boolean, maxLength: Int): String {
        val out = StringBuilder(text.length)
        var previousWasCR = false
        var inFlag = false // after 🏴, until its tag sequence ends
        var i = 0
        while (i < text.length) {
            val cp = text.codePointAt(i)
            i += Character.charCount(cp)
            val wasCR = previousWasCR
            previousWasCR = cp == 0x0D
            if (cp in lineBreaks) {
                inFlag = false
                if (cp == 0x0A && wasCR) continue // CRLF counts once
                out.append(if (allowNewlines) '\n' else ' ')
                continue
            }
            if (cp in tags) {
                if (inFlag) out.appendCodePoint(cp)
                if (cp == CANCEL_TAG) inFlag = false
                continue
            }
            inFlag = cp == BLACK_FLAG
            when (Character.getType(cp).toByte()) {
                Character.CONTROL -> if (cp != 0x09) continue
                Character.FORMAT -> if (cp !in joiners) continue
            }
            out.appendCodePoint(cp)
        }
        return prefix(out.toString(), maxOf(0, maxLength))
    }

    /**
     * Cleans [output] for a place where it replaces [source]: newlines only if the source had them,
     * and at most four times its length (1000 characters at least).
     */
    fun clean(output: String, replacing: String): String {
        val hadNewline = replacing.codePoints().anyMatch { it in lineBreaks }
        return clean(output, allowNewlines = hadNewline, maxLength = maxOf(4 * characterCount(replacing), 1000))
    }

    /** User-perceived characters (grapheme clusters) in [text]. */
    fun characterCount(text: String): Int {
        val it = BreakIterator.getCharacterInstance().apply { setText(text) }
        var count = 0
        while (it.next() != BreakIterator.DONE) count++
        return count
    }

    /** The first [max] user-perceived characters of [text]. */
    private fun prefix(text: String, max: Int): String {
        if (text.length <= max) return text
        val breaks = BreakIterator.getCharacterInstance().apply { setText(text) }
        var end = 0
        repeat(max) {
            val next = breaks.next()
            if (next == BreakIterator.DONE) return text
            end = next
        }
        return text.substring(0, end)
    }
}
