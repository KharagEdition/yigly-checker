package com.kharagedition.yiglychecker.keyboard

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

    /** The ་ bar is three keys wide and its cell one: held near its end, it still types ་. */
    @Test
    fun holdingAWideKeyOffItsCentreKeepsItsOwnCharacter() {
        val strip = AlternatesStrip(count = 5, keyMinX = 128.0, keyWidth = 156.0, preferredCellWidth = 48.0, containerWidth = 375.0)
        for (start in listOf(130.0, 150.0, 206.0, 280.0)) {
            for (tremble in listOf(-8.0, 0.0, 8.0)) {
                assertEquals("$start $tremble", strip.initialIndex, strip.selection(start + tremble, -20.0, 45.0, startX = start))
            }
        }
        // A real slide picks the cell under the finger, and sliding down still cancels.
        assertEquals(strip.index(250.0), strip.selection(250.0, -20.0, 45.0, startX = 206.0))
        assertEquals(null, strip.selection(206.0, 46.0, 45.0, startX = 206.0))
    }
}
