package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanScript
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanSyllable
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanText
import org.junit.Assert.assertEquals
import org.junit.Test

/** tibetan-script.json: the typing-time script rules, syllable checks, normalization and context parsing. */
class TibetanScriptFixtureTest {
    private val fixture = SharedFixtures.json("tibetan-script.json")

    @Test
    fun subjoined() {
        for ((key, value) in fixture.getAsJsonObject("subjoined").entrySet()) {
            val expected = if (value.isJsonNull) null else value.asString
            assertEquals("subjoined($key)", expected, TibetanScript.subjoined(key))
        }
    }

    @Test
    fun canStack() {
        for ((text, value) in fixture.getAsJsonObject("canStack").entrySet()) {
            assertEquals("canStack($text)", value.asBoolean, TibetanScript.canStack(text))
        }
    }

    @Test
    fun isAfterSyllable() {
        for ((text, value) in fixture.getAsJsonObject("isAfterSyllable").entrySet()) {
            assertEquals("isAfterSyllable($text)", value.asBoolean, TibetanScript.isAfterSyllable(text))
        }
    }

    @Test
    fun shadInsertion() {
        for ((text, value) in fixture.getAsJsonObject("shadInsertion").entrySet()) {
            val o = value.asJsonObject
            val got = TibetanScript.shadInsertion(text)
            assertEquals("shadInsertion($text).deleteBackward", o.int("deleteBackward"), got.deleteBackward)
            assertEquals("shadInsertion($text).insert", o.str("insert"), got.insert)
        }
    }

    @Test
    fun syllables() {
        for ((s, value) in fixture.getAsJsonObject("isStandard").entrySet()) {
            assertEquals("isStandard($s)", value.asBoolean, TibetanSyllable.isStandard(s))
        }
        for ((s, value) in fixture.getAsJsonObject("isPlausible").entrySet()) {
            assertEquals("isPlausible($s)", value.asBoolean, TibetanSyllable.isPlausible(s))
        }
    }

    @Test
    fun text() {
        for ((input, value) in fixture.getAsJsonObject("normalize").entrySet()) {
            val got = TibetanText.normalize(input)
            assertEquals("normalize(${input.hex()}): got ${got.hex()}", value.asString, got)
        }
        for (case in fixture.objects("hasPrefix")) {
            assertEquals("hasPrefix(${case.str("text")}, ${case.str("prefix")})", case.bool("expect"), TibetanText.hasPrefix(case.str("text"), case.str("prefix")))
        }
        for ((input, value) in fixture.getAsJsonObject("trailingSyllable").entrySet()) {
            assertEquals("trailingSyllable($input)", value.asString, TibetanText.trailingSyllable(input))
        }
        for (case in fixture.objects("context")) {
            val got = TibetanText.context(case.str("before"))
            assertEquals("context(${case.str("before")}).history", case.strings("history"), got.history)
            assertEquals("context(${case.str("before")}).current", case.str("current"), got.current)
        }
    }
}
