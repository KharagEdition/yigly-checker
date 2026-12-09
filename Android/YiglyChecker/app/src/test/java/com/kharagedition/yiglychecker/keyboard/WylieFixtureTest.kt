package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.tibetan.WylieConverter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Wylie -> Unicode port against jsewts' test.txt and the extra cases, both shared with iOS. */
class WylieFixtureTest {

    private class Vector(val line: Int, val wylie: String, val unicode: String, val warnLevel: Int)

    /** Parses ewts-test.txt like wylie.test.js: skip '#' lines, split on tabs, stop at the first line with fewer than 6 fields. */
    private fun vectors(): List<Vector> {
        val out = ArrayList<Vector>()
        SharedFixtures.text("ewts-test.txt").split("\n").forEachIndexed { index, l ->
            if (l.startsWith("#")) return@forEachIndexed
            val a = l.split("\t")
            if (a.size < 6) return out
            out.add(Vector(index + 1, a[0], a[1], a[2].toIntOrNull() ?: -1))
        }
        return out
    }

    @Test
    fun vectorFileParses() {
        assertEquals(210, vectors().size)
    }

    @Test
    fun allVectorsUnicode() {
        for (v in vectors()) {
            val got = WylieConverter.toTibetan(v.wylie)
            assertEquals("test.txt line ${v.line}: Wylie (${v.wylie}): expected ${v.unicode} [${v.unicode.hex()}], got $got [${got.hex()}]", v.unicode, got)
        }
    }

    @Test
    fun allVectorsWarningLevel() {
        for (v in vectors()) {
            val warnings = WylieConverter.toTibetanWithWarnings(v.wylie).warnings
            when (v.warnLevel) {
                0 -> assertTrue("line ${v.line}: ${v.wylie}: no warnings expected, got $warnings", warnings.isEmpty())
                1, 2 -> assertFalse("line ${v.line}: ${v.wylie}: warnings expected", warnings.isEmpty())
                else -> throw AssertionError("line ${v.line}: unexpected warning level ${v.warnLevel}")
            }
        }
    }

    @Test
    fun extraCases() {
        val fixture = SharedFixtures.json("wylie-extra.json")
        for (case in fixture.objects("cases")) {
            val wylie = case.str("wylie")
            val result = WylieConverter.toTibetanWithWarnings(wylie)
            val expected = case.str("unicode")
            assertEquals("Wylie ($wylie): expected [${expected.hex()}], got [${result.text.hex()}]", expected, result.text)
            case.strings("warnings")?.let { assertEquals("Wylie ($wylie) warnings", it, result.warnings) }
        }
    }

    /** Every prefix of the inputs (half-typed escapes and brackets included) must convert without throwing. */
    @Test
    fun everyPrefixConverts() {
        val fixture = SharedFixtures.json("wylie-extra.json")
        for (input in fixture.strings("prefixes")!!) {
            for (n in 0..input.length) WylieConverter.toTibetanWithWarnings(input.substring(0, n))
        }
    }
}
