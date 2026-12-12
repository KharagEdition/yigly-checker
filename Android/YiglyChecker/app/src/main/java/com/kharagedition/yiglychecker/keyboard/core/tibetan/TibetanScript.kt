package com.kharagedition.yiglychecker.keyboard.core.tibetan

// Port of YiglyCore/Tibetan/TibetanScript.swift.

/**
 * Tibetan script rules the keyboard needs while typing.
 *
 * Sources: Unicode core spec §13.4 (Tibetan) and the Windows "Tibetan (PRC) - Updated" layout's
 * stack dead key (CLDR keyboards/windows/bo-t-k0-windows-extended.xml, Unicode License V3).
 */
object TibetanScript {
    /** Intersyllabic tsheg U+0F0B. */
    const val TSHEG = "་"
    /** Shad U+0F0D. */
    const val SHAD = "།"
    /** Halanta U+0F84: the stack key. The next consonant takes its place, subjoined. */
    const val HALANTA = "\u0F84"

    /** Head consonants U+0F40–U+0F6C. */
    fun isConsonant(cp: Int): Boolean = cp in 0x0F40..0x0F6C

    /** Subjoined (stacked) consonants U+0F90–U+0FBC. */
    fun isSubjoined(cp: Int): Boolean = cp in 0x0F90..0x0FBC

    /** Anything that belongs inside a syllable: consonants, subjoined letters, vowel signs and syllable marks. */
    fun isSyllablePart(cp: Int): Boolean =
        isConsonant(cp) || isSubjoined(cp) || cp in 0x0F71..0x0F87 || cp == 0x0F39

    /**
     * The form [key] takes under another letter (after the ྄ key), or null if the key has none.
     *
     * Consonants: base + 0x50, except འ → U+0F71 (a-chung), ཝ → U+0FAD (wa-zur) and fixed-form
     * ཪ → U+0FBC. Vowel keys give their variants as in the PRC layout: ི → U+0F80, ེ → U+0F7B,
     * ོ → U+0F7D, ུ → U+0FAD.
     */
    fun subjoined(key: String): String? {
        if (key.isEmpty() || key.codePointCount(0, key.length) != 1) return null
        val cp = key.codePointAt(0)
        val value = when (cp) {
            0x0F60 -> 0x0F71
            0x0F5D -> 0x0FAD
            0x0F6A -> 0x0FBC
            0x0F72 -> 0x0F80
            0x0F7A -> 0x0F7B
            0x0F7C -> 0x0F7D
            0x0F74 -> 0x0FAD
            // Precomposed letters (GHA, DDHA, DHA, BHA, DZHA, KSSA) are composition exclusions.
            0x0F43, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69 -> return null
            in 0x0F40..0x0F6C -> cp + 0x50
            else -> return null
        }
        return String(Character.toChars(value))
    }

    /** Stacking only makes sense under a consonant or another subjoined letter. */
    fun canStack(textBeforeCursor: String): Boolean {
        val last = lastCodePoint(textBeforeCursor) ?: return false
        return isConsonant(last) || isSubjoined(last)
    }

    /** True when the cursor is right after a syllable, so the space key should type a tsheg rather than a real space. */
    fun isAfterSyllable(textBeforeCursor: String): Boolean {
        val last = lastCodePoint(textBeforeCursor) ?: return false
        return isSyllablePart(last)
    }

    data class ShadInsertion(val deleteBackward: Int, val insert: String)

    /**
     * What to insert for a shad given the text before the cursor, following Tibetan orthography:
     * after ང a tsheg is kept (ང་།); after any other syllable a pending tsheg is dropped (ཀ། not ཀ་།).
     */
    fun shadInsertion(textBeforeCursor: String): ShadInsertion {
        val cps = textBeforeCursor.codePoints().toArray()
        if (cps.isEmpty()) return ShadInsertion(0, SHAD)
        val last = cps[cps.size - 1]
        if (last == 0x0F44) return ShadInsertion(0, TSHEG + SHAD)
        if (last == 0x0F0B && cps.size >= 2) {
            return if (cps[cps.size - 2] == 0x0F44) ShadInsertion(0, SHAD) else ShadInsertion(1, SHAD)
        }
        return ShadInsertion(0, SHAD)
    }

    internal fun lastCodePoint(text: String): Int? =
        if (text.isEmpty()) null else text.codePointBefore(text.length)
}
