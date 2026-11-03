/*******************************************************************************
 * Copyright (C) 2010 Roger Espel Llima
 * Copyright (c) 2011-2017 Buddhist Digital Resource Center (BDRC)
 *
 * If this file is a derivation of another work the license header will appear below;
 * otherwise, this work is licensed under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with the License.
 *
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 ******************************************************************************/
//
// Modified: ported to Kotlin by Kharag Edition (Yigly Checker), 2026, from the Swift port in
// iOS/Packages/YiglyCore/Sources/YiglyCore/Tibetan/WylieConverter.swift; Wylie-to-Unicode direction only.
//
// Source: io.bdrc.ewtsconverter.EwtsConverter (https://github.com/buda-base/ewts-converter).
// Behaviour is that of `new EwtsConverter().toUnicode(str, warns, false)`: mode EWTS, check = true,
// check_strict = true, fix_spacing = true, sloppy = false (see `WylieConverter` for why sloppy is off).
//
// The Java original works on UTF-16 Strings, as Kotlin does, so this port is closer to it than the
// Swift one: tokens are Strings compared with `==`, and the output is a StringBuilder.

package com.kharagedition.yiglychecker.keyboard.core.tibetan

/**
 * Extended Wylie (EWTS) -> Tibetan Unicode.
 *
 * Strict EWTS (Java's sloppy normalization off), except that curly apostrophes (’ ‘ ʼ) count as the
 * a-chung apostrophe, as in jsewts. With this setting all 210 jsewts test vectors match.
 */
object WylieConverter {
    data class Result(val text: String, val warnings: List<String>)

    /** Converts Extended Wylie to Tibetan Unicode. */
    fun toTibetan(wylie: String): String = toTibetanWithWarnings(wylie).text

    /** Same, plus the converter's warnings (for underlining doubtful input in the UI). */
    fun toTibetanWithWarnings(wylie: String): Result =
        EwtsToUnicode.toUnicode(normalizingApostrophes(wylie), sloppy = false)

    internal fun normalizingApostrophes(wylie: String): String {
        if (wylie.none { it == '’' || it == '‘' || it == 'ʼ' }) return wylie
        return wylie.map { if (it == '’' || it == '‘' || it == 'ʼ') '\'' else it }.joinToString("")
    }

    /** Test hook: `sloppy = false` skips normalizeSloppyWylie(), like Java's `toUnicode(str, warns, false)`. */
    internal fun convert(wylie: String, sloppy: Boolean): Result = EwtsToUnicode.toUnicode(wylie, sloppy)
}

/** Java's `String[] tokens` with trailing nulls: reading past the end (or before 0) yields null. */
private class Tokens(val items: List<String>) {
    operator fun get(i: Int): String? = if (i >= 0 && i < items.size) items[i] else null
}

private enum class State { PREFIX, MAIN, SUFF1, SUFF2, NONE }

private class WylieStack(
    val uniString: String,
    val tokensUsed: Int,
    val singleConsonant: String?,
    val singleConsA: String?,
    val warns: List<String>,
    val visarga: Boolean
)

private class WylieTsekbar(val uniString: String, val tokensUsed: Int, val warns: List<String>)

private object EwtsToUnicode {
    private const val check = true
    private const val checkStrict = true
    private const val fixSpacing = true

    private fun consonant(s: String?): String? = s?.let { EwtsTables.consonant[it] }
    private fun subjoined(s: String?): String? = s?.let { EwtsTables.subjoined[it] }
    private fun vowel(s: String?): String? = s?.let { EwtsTables.vowel[it] }
    private fun finalUni(s: String?): String? = s?.let { EwtsTables.finalUni[it] }
    private fun finalClass(s: String?): String? = s?.let { EwtsTables.finalClass[it] }
    private fun other(s: String?): String? = s?.let { EwtsTables.other[it] }

    private fun inSetMap(map: Map<String, Set<String>>, key: String?, member: String?): Boolean {
        if (key == null || member == null) return false
        return map[key]?.contains(member) == true
    }

    private fun isSpecial(s: String) = EwtsTables.special.contains(s)
    private fun isSuperscript(s: String) = EwtsTables.superscripts.containsKey(s)
    private fun superscript(sup: String, below: String?) = inSetMap(EwtsTables.superscripts, sup, below)
    private fun isSubscript(s: String) = EwtsTables.subscripts.containsKey(s)
    private fun subscriptAllowed(sub: String, above: String?) = inSetMap(EwtsTables.subscripts, sub, above)
    private fun isPrefix(s: String) = EwtsTables.prefixes.containsKey(s)
    private fun prefix(pref: String, after: String?) = inSetMap(EwtsTables.prefixes, pref, after)
    private fun isSuffix(s: String?) = s != null && EwtsTables.suffixes.contains(s)
    private fun isSuff2(s: String) = EwtsTables.suff2.containsKey(s)
    private fun suff2(suff: String, before: String?) = inSetMap(EwtsTables.suff2, suff, before)
    private fun ambiguousKey(syll: String): Int? = EwtsTables.ambiguousKey[syll]
    private fun ambiguousWylie(syll: String): String? = EwtsTables.ambiguousWylie[syll]

    private fun String.removingPlus(): String = replace("+", "")

    // MARK: splitIntoTokens

    private fun splitIntoTokens(str: String): Tokens {
        val tokens = ArrayList<String>(str.length)
        var i = 0
        val maxlen = str.length
        TOKEN@ while (i < maxlen) {
            val c = str[i]
            val mlo = EwtsTables.tokensStart[c]
            if (mlo != null) {
                for (len in mlo downTo 2) {
                    if (i <= maxlen - len) {
                        val tr = str.substring(i, i + len)
                        if (EwtsTables.multiTokens.contains(tr)) {
                            tokens.add(tr)
                            i += len
                            continue@TOKEN
                        }
                    }
                }
            }
            if (c == '\\' && i <= maxlen - 2) {
                if (str[i + 1] == 'u' && i <= maxlen - 6) {
                    tokens.add(str.substring(i, i + 6)); i += 6
                } else if (str[i + 1] == 'U' && i <= maxlen - 10) {
                    tokens.add(str.substring(i, i + 10)); i += 10
                } else {
                    tokens.add(str.substring(i, i + 2)); i += 2
                }
                continue@TOKEN
            }
            tokens.add(c.toString())
            i += 1
        }
        return Tokens(tokens)
    }

    // MARK: normalizeSloppyWylie

    private fun removeInitialSpaces(str: String): String {
        var i = 0
        while (i < str.length) {
            when (str[i].code) {
                0x20, 0x09, 0x0A, 0x0B, 0x0C, 0x0D -> i++
                else -> return str.substring(i)
            }
        }
        return ""
    }

    /** Apache commons StringUtils.replaceEach: single pass, earliest-listed match wins. */
    private fun replaceEach(str: String, pairs: List<Pair<String, String>>): String {
        val out = StringBuilder(str.length + 8)
        var i = 0
        SCAN@ while (i < str.length) {
            for ((b, r) in pairs) {
                if (b.isNotEmpty() && str.startsWith(b, i)) {
                    out.append(r)
                    i += b.length
                    continue@SCAN
                }
            }
            out.append(str[i])
            i++
        }
        return out.toString()
    }

    private fun lowerAfter(str: String, target: Char, lower: Char, excluded: Set<Char>): String {
        val out = StringBuilder(str.length)
        val n = str.length
        var i = 0
        while (i < n) {
            if (i == 0 && str[0] == target) { out.append(lower); i = 1; continue }
            if (!excluded.contains(str[i]) && i + 1 < n && str[i + 1] == target) {
                out.append(str[i]); out.append(lower); i += 2; continue
            }
            out.append(str[i]); i++
        }
        return out.toString()
    }

    private val vowelsH = setOf('a', 'e', 'i', 'o', 'u', 'A', 'I', 'U')
    private val vowelsM = setOf('a', 'e', 'i', 'o', 'u', 'A', 'I', 'U', '~')

    private fun normalizeSloppyWylie(input: String): String {
        var str = replaceEach(input, EwtsTables.sloppyPairs)
        str = lowerAfter(str, 'H', 'h', vowelsH)
        str = lowerAfter(str, 'M', 'm', vowelsM)
        str = str.replace("Sh", "ZZZ").replace("S", "s").replace("ZZZ", "Sh")
        return str
    }

    private fun isCombining(x: Char): Boolean {
        val v = x.code
        return (v > 0x0F71 && v < 0x0F84) || (v < 0x0F8D && v > 0x0FBC)
    }

    // MARK: toUnicode

    fun toUnicode(input: String, sloppy: Boolean): WylieConverter.Result {
        val warns = ArrayList<String>()
        val out = StringBuilder()
        var line = 1
        var units = 0

        var str = input
        if (fixSpacing) str = removeInitialSpaces(str)
        if (sloppy) str = normalizeSloppyWylie(str)

        val tokens = splitIntoTokens(str)
        var i = 0

        ITER@ while (true) {
            var t = tokens[i] ?: break

            if (t == "[") {
                var nesting = 1
                i += 1
                ESC@ while (true) {
                    t = tokens[i] ?: break
                    i += 1
                    if (t == "[") nesting += 1
                    if (t == "]") nesting -= 1
                    if (nesting == 0) continue@ITER
                    if (t.startsWith("\\u") || t.startsWith("\\U")) {
                        val o = unicodeEscape(warns, line, t)
                        if (o != null) { out.append(o); continue@ESC }
                    }
                    out.append(if (t.startsWith("\\")) t.substring(1) else t)
                }
                warnl(warns, line, "Unfinished [non-Converter stuff].")
                break@ITER
            }

            other(t)?.let { o ->
                out.append(o)
                i += 1
                units += 1
                if (t == " " && fixSpacing) {
                    while (tokens[i] == " ") i += 1
                }
                continue@ITER
            }

            if (vowel(t) != null || consonant(t) != null) {
                val tb = toUnicodeOneTsekbar(tokens, i)
                val word = StringBuilder()
                for (j in 0 until tb.tokensUsed) word.append(tokens[i + j] ?: "")
                out.append(tb.uniString)
                i += tb.tokensUsed
                units += 1
                for (w in tb.warns) warnl(warns, line, "\"$word\": $w")
                continue@ITER
            }

            if (t == "﻿" || t == "​") { i += 1; continue@ITER }

            if (t.startsWith("\\u") || t.startsWith("\\U")) {
                val o = unicodeEscape(warns, line, t)
                if (o != null) { i += 1; out.append(o); continue@ITER }
            }

            if (t.startsWith("\\")) {
                out.append(t.substring(1)); i += 1; continue@ITER
            }

            if (t == "\r\n" || t == "\n" || t == "\r") {
                line += 1
                out.append(t)
                i += 1
                if (fixSpacing) { while (tokens[i] == " ") i += 1 }
                continue@ITER
            }

            val c = t.firstOrNull()?.code ?: 0
            if (isSpecial(t) || (c in 0x61..0x7A) || (c in 0x41..0x5A)) {
                warnl(warns, line, "Unexpected character \"$t\".")
            }
            out.append(t)
            i += 1
        }

        if (units == 0) warn(warns, "No Tibetan characters found!")
        if (checkStrict && out.isNotEmpty() && isCombining(out[0])) {
            warn(warns, "String starts with combining character '" + out[0] + "'")
        }
        return WylieConverter.Result(out.toString(), warns)
    }

    private fun validHex(t: CharSequence): Boolean = t.all { (it in 'a'..'f') || (it in '0'..'9') }

    /** A Wylie unicode escape (backslash-u + 4 hex digits, or backslash-U + 8); returns the UTF-16 unit, or null. */
    private fun unicodeEscape(warns: MutableList<String>, line: Int, t: String): String? {
        val hex = t.substring(2)
        if (hex.isEmpty()) return null
        if (!validHex(hex)) {
            warnl(warns, line, "\"$t\": invalid hex code.")
            return ""
        }
        var value = 0
        for (c in hex) {
            val digit = if (c >= 'a') c.code - 'a'.code + 10 else c.code - '0'.code
            value = (value shl 4) or digit
        }
        return (value and 0xFFFF).toChar().toString()
    }

    private fun warn(warns: MutableList<String>, str: String) { warns.add(str) }
    private fun warnl(warns: MutableList<String>, line: Int, str: String) { warn(warns, "line $line: $str") }

    // MARK: toUnicodeOneStack

    private fun toUnicodeOneStack(tokens: Tokens, start: Int): WylieStack {
        val origI = start
        var i = start
        var t: String?
        var t2: String?
        var out = StringBuilder()
        val warns = ArrayList<String>()

        var consonants = 0
        var vowelFound: String? = null
        var vowelSign: String? = null
        var singleConsonant: String? = null
        var plus = false
        var caret = 0
        val finalFound = HashMap<String, String>()

        t = tokens[i]
        t2 = tokens[i + 1]
        if (t != null && t2 != null && isSuperscript(t) && superscript(t, t2)) {
            if (checkStrict) {
                var next = consonantString(tokens, i + 1)
                if (!superscript(t, next)) {
                    next = next.removingPlus()
                    warns.add("Superscript \"$t\" does not occur above combination \"$next\".")
                }
            }
            out.append(consonant(t) ?: "")
            consonants += 1
            i += 1
            while (tokens[i] == "^") { caret += 1; i += 1 }
        }

        MAIN@ while (true) {
            t = tokens[i]
            if (consonant(t) != null || (out.isNotEmpty() && subjoined(t) != null)) {
                val tv = t!!
                out.append(if (out.isNotEmpty()) subjoined(tv) ?: "" else consonant(tv) ?: "")
                i += 1
                if (tv == "a") vowelFound = "a" else { consonants += 1; singleConsonant = tv }
                while (tokens[i] == "^") { caret += 1; i += 1 }

                var tPrev = tv
                for (z in 0 until 2) {
                    t2 = tokens[i]
                    if (t2 != null && isSubscript(t2)) {
                        if (t2 == "l" && consonants > 1) break
                        if (checkStrict && !plus) {
                            var prev = consonantStringBackwards(tokens, i - 1, origI)
                            if (!subscriptAllowed(t2, prev)) {
                                prev = prev.removingPlus()
                                warns.add("Subjoined \"$t2\" not expected after \"$prev\".")
                            }
                        } else if (check) {
                            if (!subscriptAllowed(t2, tPrev) && !(z == 1 && t2 == "w" && tPrev == "y")) {
                                warns.add("Subjoined \"$t2\"not expected after \"$tPrev\".")
                            }
                        }
                        out.append(subjoined(t2) ?: "")
                        i += 1
                        consonants += 1
                        while (tokens[i] == "^") { caret += 1; i += 1 }
                        tPrev = t2
                    } else break
                }
            }

            if (caret > 0) {
                if (caret > 1) warns.add("Cannot have more than one \"^\" applied to the same stack.")
                finalFound[finalClass("^") ?: "^"] = "^"
                out.append(finalUni("^") ?: "")
                caret = 0
            }

            t = tokens[i]
            if (t != null && vowel(t) != null) {
                if (out.isEmpty()) out.append(vowel("a") ?: "")
                if (t != "a") out.append(vowel(t) ?: "")
                i += 1
                vowelFound = t
                if (t != "a") vowelSign = t
            }

            t = tokens[i]
            if (t != null && t == "+") {
                i += 1
                plus = true
                t = tokens[i]
                val tn = t
                if (tn == null || (vowel(tn) == null && subjoined(tn) == null)) {
                    if (check) warns.add("Expected vowel or consonant after \"+\".")
                    break@MAIN
                }
                if (check) {
                    val vs = vowelSign
                    if (vowel(tn) == null && vs != null) {
                        warns.add("Cannot subjoin consonant ($tn) after vowel ($vs) in same stack.")
                    } else if (tn == "a" && vs != null) {
                        warns.add("Cannot subjoin a-chen (a) after vowel ($vs) in same stack.")
                    }
                }
                continue@MAIN
            }
            break@MAIN
        }

        t = tokens[i]
        while (t != null) {
            val klass = finalClass(t) ?: break
            val uni = finalUni(t) ?: ""
            val found = finalFound[klass]
            if (found != null) {
                if (found == t) warns.add("Cannot have two \"$t\" applied to the same stack.")
                else warns.add("Cannot have \"$t\" and \"$found\" applied to the same stack.")
            } else {
                finalFound[klass] = t
                out.append(uni)
            }
            i += 1
            singleConsonant = null
            t = tokens[i]
        }

        if (tokens[i] == ".") i += 1

        if (consonants > 1 && vowelFound == null) {
            if (plus) {
                if (check) warns.add("Stack with multiple consonants should end with vowel.")
            } else {
                i = origI + 1
                consonants = 1
                singleConsonant = tokens[origI]
                out = StringBuilder(consonant(singleConsonant) ?: "")
            }
        }

        if (consonants != 1 || plus) singleConsonant = null

        val isA = vowelFound == "a"
        return WylieStack(
            uniString = out.toString(),
            tokensUsed = i - origI,
            singleConsonant = if (vowelFound != null) null else singleConsonant,
            singleConsA = if (isA) singleConsonant else null,
            warns = warns,
            visarga = finalFound.containsKey("H")
        )
    }

    // MARK: toUnicodeOneTsekbar

    private fun toUnicodeOneTsekbar(tokens: Tokens, start: Int): WylieTsekbar {
        val origI = start
        var i = start
        var t = tokens[i]

        var stack: WylieStack? = null
        var prevCons: String? = null
        var visarga = false

        var checkRoot = true
        val consonants = ArrayList<String>()
        var rootIdx = -1

        val out = StringBuilder()
        val warns = ArrayList<String>()
        var state = State.PREFIX

        while (t != null && (vowel(t) != null || consonant(t) != null) && !visarga) {
            stack?.let { prevCons = it.singleConsonant }
            val st = toUnicodeOneStack(tokens, i)
            stack = st
            i += st.tokensUsed
            t = tokens[i]
            out.append(st.uniString)
            warns.addAll(st.warns)
            visarga = st.visarga

            if (!check) continue

            val sc = st.singleConsonant
            if (state == State.PREFIX && sc != null) {
                consonants.add(sc)
                if (isPrefix(sc)) {
                    var next: String? = t
                    if (checkStrict) next = consonantString(tokens, i)
                    if (next != null && !prefix(sc, next)) {
                        val n2 = next.removingPlus()
                        warns.add("Prefix \"$sc\" does not occur before \"$n2\".")
                    }
                } else {
                    warns.add("Invalid prefix consonant: \"$sc\".")
                }
                state = State.MAIN
            } else if (sc == null) {
                state = State.SUFF1
                if (rootIdx >= 0) {
                    checkRoot = false
                } else {
                    val sca = st.singleConsA
                    if (sca != null) { consonants.add(sca); rootIdx = consonants.size - 1 }
                }
            } else if (state == State.MAIN) {
                warns.add("Expected vowel after \"$sc\".")
            } else if (state == State.SUFF1) {
                consonants.add(sc)
                if (checkStrict && !isSuffix(sc)) warns.add("Invalid suffix consonant: \"$sc\".")
                state = State.SUFF2
            } else if (state == State.SUFF2) {
                consonants.add(sc)
                if (isSuff2(sc)) {
                    if (!suff2(sc, prevCons)) {
                        warns.add("Second suffix \"$sc\" does not occur after \"${prevCons ?: "null"}\".")
                    }
                } else {
                    if (!EwtsTables.affixedSuff2.contains(sc) || prevCons != "'") {
                        warns.add("Invalid 2nd suffix consonant: \"$sc\".")
                    }
                }
                state = State.NONE
            } else if (state == State.NONE) {
                warns.add("Cannot have another consonant \"$sc\" after 2nd suffix.")
            }
        }

        val last = stack
        if (state == State.MAIN && last != null) {
            val sc = last.singleConsonant
            if (sc != null && isPrefix(sc)) warns.add("Vowel expected after \"$sc\".")
        }

        if (check && warns.isEmpty() && checkRoot && rootIdx >= 0) {
            if (consonants.size == 2 && rootIdx != 0 && prefix(consonants[0], consonants[1]) && isSuffix(consonants[1])) {
                warns.add("Syllable should probably be \"" + consonants[0] + "a" + consonants[1] + "\".")
            } else if (consonants.size == 3 && isPrefix(consonants[0]) && suff2("s", consonants[1]) && consonants[2] == "s") {
                var cc = consonants.joinToString("")
                cc = cc.map { if (it == '‘' || it == '’') '\'' else it }.joinToString("")
                val expectKey = ambiguousKey(cc)
                if (expectKey != null && expectKey != rootIdx) {
                    warns.add("Syllable should probably be \"" + (ambiguousWylie(cc) ?: "null") + "\".")
                }
            }
        }

        return WylieTsekbar(out.toString(), i - origI, warns)
    }

    private fun consonantString(tokens: Tokens, start: Int): String {
        val out = ArrayList<String>()
        var i = start
        while (true) {
            val t = tokens[i] ?: break
            i += 1
            if (t == "+" || t == "^") continue
            if (consonant(t) == null) break
            out.add(t)
        }
        return out.joinToString("+")
    }

    private fun consonantStringBackwards(tokens: Tokens, start: Int, origI: Int): String {
        val out = ArrayList<String>()
        var i = start
        while (i >= origI) {
            val t = tokens[i] ?: break
            i -= 1
            if (t == "+" || t == "^") continue
            if (consonant(t) == null) break
            out.add(0, t)
        }
        return out.joinToString("+")
    }
}
