package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.AlternatesHold
import com.kharagedition.yiglychecker.keyboard.core.AlternatesStrip
import com.kharagedition.yiglychecker.keyboard.core.KeyboardTheme
import com.kharagedition.yiglychecker.keyboard.core.LongPressAlternates
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.text.Normalizer

/** alternates.json: long-press alternates, their labels, the strip's drag math and the theme switch. */
class AlternatesFixtureTest {
    private val fixture = SharedFixtures.json("alternates.json")

    private fun table(name: String): Map<String, List<String>> =
        fixture.getAsJsonObject(name).entrySet().associate { it.key to it.value.asJsonArray.map { v -> v.asString } }

    @Test
    fun englishTableMatches() {
        assertEquals(table("english"), LongPressAlternates.english)
        for ((key, expected) in table("englishUppercase")) {
            assertEquals(key, expected, LongPressAlternates.alternates(key, LongPressAlternates.Layout.ENGLISH, uppercase = true))
        }
        assertEquals(listOf("è", "é", "ê", "ë", "ē", "ė", "ę"), LongPressAlternates.alternates("E", LongPressAlternates.Layout.ENGLISH))
    }

    @Test
    fun tibetanTableMatches() {
        assertEquals(table("tibetan"), LongPressAlternates.tibetan)
        for (key in fixture.strings("tibetanNone")!!) {
            assertEquals(key, emptyList<String>(), LongPressAlternates.alternates(key, LongPressAlternates.Layout.TIBETAN))
        }
    }

    @Test
    fun tibetanAlternatesAreAllTibetanAndNeverPrecomposedExclusions() {
        val exclusions = setOf(0x0F43, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69, 0x0F73, 0x0F75, 0x0F76, 0x0F77, 0x0F78, 0x0F79, 0x0F81)
        for ((key, alternates) in LongPressAlternates.tibetan) {
            assertFalse("$key lists itself", alternates.contains(key))
            assertEquals("$key has duplicates", alternates.toSet().size, alternates.size)
            for (alternate in alternates) {
                for (cp in alternate.codePoints()) {
                    // The letter pages type Tibetan only; signs and digits also offer their Latin form.
                    if (key.codePointAt(0) in 0x0F40..0x0FBC) assertTrue("$alternate under $key", cp in 0x0F00..0x0FFF)
                    assertFalse("$alternate is a discouraged precomposed form", exclusions.contains(cp))
                }
                assertEquals("$alternate under $key is not in canonical order", Normalizer.normalize(alternate, Normalizer.Form.NFD), alternate)
            }
        }
    }

    @Test
    fun labels() {
        for ((text, label) in fixture.getAsJsonObject("labels").entrySet()) {
            assertEquals(text.hex(), label.asString, LongPressAlternates.label(text))
        }
    }

    @Test
    fun strips() {
        for (case in fixture.objects("strips")) {
            val name = case.str("name")
            val strip = AlternatesStrip(case.int("count")!!, case.double("keyMinX")!!, case.double("keyWidth")!!,
                case.double("preferredCellWidth")!!, case.double("containerWidth")!!, case.double("margin") ?: 3.0)
            case.double("originX")?.let { assertEquals("$name: originX", it, strip.originX, 0.001) }
            case.double("rightEdge")?.let { assertEquals("$name: right edge", it, strip.originX + strip.width, 0.001) }
            case.double("cellWidth")?.let { assertEquals("$name: cellWidth", it, strip.cellWidth, 0.001) }
            case.int("initialIndex")?.let { assertEquals("$name: initialIndex", it, strip.initialIndex) }
            for (probe in case.objects("indexAt")) {
                val xValue = probe.get("x")
                val x = if (xValue.isJsonPrimitive && xValue.asJsonPrimitive.isString) {
                    val m = Regex("cell(\\d+)\\+(\\d+)").matchEntire(xValue.asString)!!
                    strip.cellMinX(m.groupValues[1].toInt()) + m.groupValues[2].toDouble()
                } else xValue.asDouble
                assertEquals("$name: index at $x", probe.int("expect"), strip.index(x))
            }
            for (sel in case.objects("selections")) {
                val expected: Int? = when {
                    sel.get("expect").isJsonNull -> null
                    sel.get("expect").isJsonPrimitive && sel.get("expect").asJsonPrimitive.isString -> strip.initialIndex
                    else -> sel.int("expect")
                }
                assertEquals("$name: selection", expected, strip.selection(sel.double("x")!!, sel.double("below")!!, sel.double("cancel")!!))
            }
        }
    }

    @Test
    fun theme() {
        for (case in fixture.objects("theme")) {
            val host = KeyboardTheme.HostRequest.valueOf(case.str("host").uppercase())
            assertEquals(case.str("expect"), KeyboardTheme.resolve(host, case.bool("systemIsDark")!!).name.lowercase())
        }
    }

    /** A 360 dp phone: the ་ bar (5 cells), a letter, and ༄ near the edge (11 cells). */
    private val held = listOf(
        Triple(5, 120.0, 150.0), Triple(4, 150.0, 33.0), Triple(11, 260.0, 36.0)
    )

    private fun strip(count: Int, x: Double, width: Double) =
        AlternatesStrip(count, x, width, width.coerceIn(30.0, 48.0), containerWidth = 360.0)

    /** Held anywhere on the key, also with a trembling finger, it types the key's own character. */
    @Test
    fun holdingAKeyKeepsItsOwnCharacter() {
        for ((count, x, width) in held) for (start in listOf(x + 1, x + width / 3, x + width / 2, x + width - 1)) {
            val strip = strip(count, x, width)
            val hold = AlternatesHold(strip, start)
            for (tremble in listOf(0.0, -8.0, 8.0, 0.0)) {
                assertEquals("$count $start $tremble", strip.initialIndex, hold.selection(start + tremble, -20.0, 45.0))
            }
            assertEquals(null, hold.selection(start, 46.0, 45.0))
        }
    }

    /** From every place on the key every cell can be chosen, at its centre. */
    @Test
    fun everyCellCanBeReachedFromEveryPlaceOnTheKey() {
        for ((count, x, width) in held) for (start in listOf(x + 1, x + width / 3, x + width / 2, x + width - 1)) {
            val strip = strip(count, x, width)
            for (cell in 0 until count) {
                val hold = AlternatesHold(strip, start)
                // Out to the far end and back to the cell, as a finger that looks for it does.
                hold.selection(if (start < 180) 350.0 else 10.0, -20.0, 45.0)
                assertEquals("$count $start", cell, hold.selection(strip.cellMinX(cell) + strip.cellWidth / 2, -20.0, 45.0))
            }
        }
    }
}
