package com.kharagedition.yiglychecker.keyboard.core.tibetan

import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import java.text.Normalizer

// Port of YiglyCore/Tibetan/TibetanText.swift.

/**
 * Normalization and context parsing for Tibetan suggestions. Same rules as the model build
 * (tools/tibetan-lm/ylm/tibetan.py), so live input and training text look alike.
 */
object TibetanText {
    /** Discouraged or deprecated code points and their recommended spellings (Unicode core spec §13.4). */
    private val replacements: Map<Int, String> = mapOf(
        0x0F0C to "་",
        0x0F73 to "ཱི",
        0x0F75 to "ཱུ",
        0x0F81 to "ཱྀ",
        0x0F77 to "ྲཱྀ",
        0x0F79 to "ླཱྀ"
    )

    /** NFC plus the replacements above. */
    fun normalize(text: String): String {
        var changed = false
        val sb = StringBuilder(text.length)
        var i = 0
        while (i < text.length) {
            val cp = text.codePointAt(i)
            val r = replacements[cp]
            if (r != null) { sb.append(r); changed = true } else sb.appendCodePoint(cp)
            i += Character.charCount(cp)
        }
        return Normalizer.normalize(if (changed) sb.toString() else text, Normalizer.Form.NFC)
    }

    /** Letters that make up a syllable: consonants, subjoined letters, vowel signs and in-syllable marks. */
    fun isSyllableScalar(cp: Int): Boolean = when (cp) {
        in 0x0F40..0x0F6C, in 0x0F71..0x0F84, 0x0F86, 0x0F87, in 0x0F90..0x0FBC, 0x0F35, 0x0F37, 0x0F39 -> true
        else -> false
    }

    /** The syllable letters right before the cursor, exactly as typed (what has to be deleted to replace that syllable). */
    fun trailingSyllable(text: String): String {
        var start = text.length
        while (start > 0) {
            val cp = text.codePointBefore(start)
            if (!isSyllableScalar(cp)) break
            start -= Character.charCount(cp)
        }
        return text.substring(start)
    }

    /** Prefix test on code points (Swift's `hasPrefix` compares grapheme clusters, so this exists on both sides). */
    fun hasPrefix(text: String, prefix: String): Boolean = text.startsWith(prefix)

    internal fun isSeparator(cp: Int): Boolean = cp == 0x0F0B || cp == 0x0F0C || cp == 0x20 || cp == 0x09

    data class Context(val history: List<String>, val current: String)

    /**
     * The syllables of the current context run before the cursor, and the partial syllable being
     * typed. A run ends at a shad, digit, Latin text or newline; inside it, syllables are separated
     * by tsheg or space.
     */
    fun context(before: String, maxHistory: Int = 3): Context {
        val run = ArrayList<Int>()
        var i = before.length
        while (i > 0) {
            val cp = before.codePointBefore(i)
            if (!(isSyllableScalar(cp) || isSeparator(cp)) || run.size >= 24 * (maxHistory + 1)) break
            run.add(cp)
            i -= Character.charCount(cp)
        }
        run.reverse()
        val pieces = ArrayList<String>()
        val piece = StringBuilder()
        for (cp in run) {
            if (isSeparator(cp)) { pieces.add(piece.toString()); piece.setLength(0) } else piece.appendCodePoint(cp)
        }
        val history = pieces.filter { it.isNotEmpty() }.takeLast(maxHistory).map(::normalize)
        return Context(history, normalize(piece.toString()))
    }

    /** Context for Tibetan: `currentWord` is the syllable being typed and `previousWords` the up to three syllables before it. */
    fun typingContext(textBeforeCursor: String): TypingContext {
        val parsed = context(textBeforeCursor)
        return TypingContext(parsed.current, parsed.history)
    }
}
