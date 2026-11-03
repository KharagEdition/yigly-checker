package com.kharagedition.yiglychecker.keyboard.core.tibetan

// Port of YiglyCore/Tibetan/TibetanSyllable.swift.

/**
 * Spelling rules for one Tibetan syllable (tsheg bar).
 *
 * [isStandard] follows the eroux/tibetan-spellchecker rule set (CC0, the data behind hunspell-bo):
 * a root stack (with any prefix) from [TibetanSyllableRules] plus an ending its class allows.
 * [isPlausible] is a looser structural check for Sanskrit and loan syllables. Autocorrect only
 * touches syllables that fail both.
 */
object TibetanSyllable {
    private val vowels = listOf("ི", "ུ", "ེ", "ོ")  // ི ུ ེ ོ
    private val suffixes = listOf("ག", "གས", "ང", "ངས", "ད", "ན", "བ", "བས", "མ", "མས",
        "འི", "འོ", "འིའོ", "འང", "འམ", "ར", "ལ", "ས")
    private val grammatical: Set<String> = hashSetOf("", "འི", "འོ", "འིའོ", "ར", "ས", "འང", "འམ")

    /** Endings for class A roots: optional vowel, then optional suffix. */
    private val endingsA: Set<String> = HashSet<String>().apply {
        add("")
        addAll(suffixes)
        for (v in vowels) { add(v); for (s in suffixes) add(v + s) }
    }

    /** Endings for class NB roots: a vowel, a-chung or a suffix is required. */
    private val endingsNB: Set<String> = HashSet(endingsA).apply { remove(""); add("འ") }

    /** True for a syllable the standard orthography allows. */
    fun isStandard(syllable: String): Boolean {
        val cps = syllable.codePoints().toArray()
        if (cps.isEmpty() || cps.size > 10) return false
        // Try every split into root + ending; roots are at most 4 code points long.
        for (cut in minOf(cps.size, 5) downTo 1) {
            val root = String(cps, 0, cut)
            val ending = String(cps, cut, cps.size - cut)
            if (root in TibetanSyllableRules.rootsA && ending in endingsA) return true
            if (root in TibetanSyllableRules.rootsNB && ending in endingsNB) return true
            if (root in TibetanSyllableRules.rootsC && ending in grammatical) return true
            if (root in TibetanSyllableRules.rootsAlone && ending.isEmpty()) return true
        }
        return false
    }

    private val plausibleVowels = intArrayOf(0x0F72, 0x0F74, 0x0F7A, 0x0F7B, 0x0F7C, 0x0F7D, 0x0F80)
    private val plausibleMarks = intArrayOf(0x0F7E, 0x0F7F, 0x0F82, 0x0F83, 0x0F35, 0x0F37, 0x0F39)

    /** True when the syllable is standard or at least has a well-formed stack structure (Sanskrit, transliterated names). */
    fun isPlausible(syllable: String): Boolean {
        if (isStandard(syllable)) return true
        val cps = syllable.codePoints().toArray()
        var units = 0
        var i = 0
        while (i < cps.size) {
            if (cps[i] !in 0x0F40..0x0F6C) return false
            i++
            while (i < cps.size && cps[i] in 0x0F90..0x0FBC) i++
            if (i < cps.size && cps[i] == 0x0F71) i++
            if (i < cps.size && cps[i] in plausibleVowels) i++
            while (i < cps.size && cps[i] in plausibleMarks) i++
            units++
            if (units > 4) return false
        }
        return units > 0
    }
}
