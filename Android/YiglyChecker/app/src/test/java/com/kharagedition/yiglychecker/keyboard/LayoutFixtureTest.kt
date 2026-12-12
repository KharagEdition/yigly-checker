package com.kharagedition.yiglychecker.keyboard

import com.google.gson.GsonBuilder
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import com.kharagedition.yiglychecker.keyboard.core.english.KeyboardGeometry
import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanKeyGrid
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanScript
import com.kharagedition.yiglychecker.keyboard.layout.EnglishLayout
import com.kharagedition.yiglychecker.keyboard.layout.KeyRows
import com.kharagedition.yiglychecker.keyboard.layout.KeyStyle
import com.kharagedition.yiglychecker.keyboard.layout.TibetanLayout
import com.kharagedition.yiglychecker.keyboard.predict.TibetanKeyGridAccess
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/**
 * layout.json: every page of every layout, key by key (label, action, width, style). The file is
 * what the iOS layouts (iOS/Keyboard/Layout) define; the Swift tests check the part of it that
 * lives in YiglyCore (the Tibetan letter rows behind `TibetanKeyGrid`), the rest is checked here.
 *
 * To regenerate after an intended layout change on both platforms: run this class with the
 * environment variable YIGLY_WRITE_FIXTURES=1, then review the diff.
 */
class LayoutFixtureTest {

    private fun describe(rows: KeyRows): JsonArray = JsonArray().also { out ->
        for (row in rows) {
            val r = JsonArray()
            for (key in row) {
                val o = JsonObject()
                o.addProperty("label", key.label)
                when (val a = key.action) {
                    is KeyAction.Text -> if (key.style == KeyStyle.SPACER) o.addProperty("action", "none") else {
                        o.addProperty("action", "text"); o.addProperty("text", a.text)
                    }
                    is KeyAction.Page -> { o.addProperty("action", "page"); o.addProperty("page", a.page.name.lowercase()) }
                    KeyAction.Backspace -> o.addProperty("action", "backspace")
                    KeyAction.Shift -> o.addProperty("action", "shift")
                    KeyAction.Space -> o.addProperty("action", "space")
                    KeyAction.Return -> o.addProperty("action", "return")
                    KeyAction.NextKeyboard -> o.addProperty("action", "nextKeyboard")
                    KeyAction.SwitchScript -> o.addProperty("action", "switchScript")
                    KeyAction.ToggleWylie -> o.addProperty("action", "toggleWylie")
                    // Only on the number pad (number-pad.json, NumberPadTest); no page here has it.
                    KeyAction.ToggleDigits -> o.addProperty("action", "toggleDigits")
                }
                // Six decimals: some widths are sums of fractions of a unit.
                o.addProperty("width", Math.round(key.width * 1e6) / 1e6)
                o.addProperty("style", key.style.name.lowercase())
                r.add(o)
            }
            out.add(r)
        }
    }

    private fun current(): JsonObject {
        val root = JsonObject()
        root.addProperty("_comment", "Key rows of every layout page, as the iOS keyboard defines them (label, action, width in tenths of the row, style). Globe shown, return label 'return'. 'tibetanLetterGrid' is the letter page as TibetanKeyGrid sees it (key strings, width, left offset), the part YiglyCore holds and the Swift tests check ('tibetanShiftedLetters': the Shift page's letters on the same keys). Action 'none' with style 'spacer' is an empty slot.")
        val english = JsonObject()
        for (page in KeyboardPage.entries) english.add(page.name.lowercase(), describe(EnglishLayout.rows(page, showGlobe = true, returnLabel = "return")))
        root.add("english", english)
        val tibetan = JsonObject()
        tibetan.add("letters", describe(TibetanLayout.rows(KeyboardPage.LETTERS, shifted = false, showGlobe = true, returnLabel = "return")))
        tibetan.add("shifted", describe(TibetanLayout.rows(KeyboardPage.LETTERS, shifted = true, showGlobe = true, returnLabel = "return")))
        tibetan.add("numbers", describe(TibetanLayout.rows(KeyboardPage.NUMBERS, shifted = false, showGlobe = true, returnLabel = "return")))
        tibetan.add("symbols", describe(TibetanLayout.rows(KeyboardPage.SYMBOLS, shifted = false, showGlobe = true, returnLabel = "return")))
        tibetan.add("lettersNoGlobe", describe(TibetanLayout.rows(KeyboardPage.LETTERS, shifted = false, showGlobe = false, returnLabel = "return")))
        tibetan.add("wylie", describe(TibetanLayout.wylieRows(showGlobe = true, returnLabel = "return")))
        root.add("tibetan", tibetan)
        root.add("noGlobe", describe(EnglishLayout.rows(KeyboardPage.LETTERS, showGlobe = false, returnLabel = "go")).get(3))
        val grid = JsonArray()
        for (row in TibetanKeyGridAccess.rows()) {
            val o = JsonObject()
            o.add("keys", JsonArray().also { a -> row.first.forEach { a.add(it) } })
            o.addProperty("width", row.second)
            o.addProperty("x0", row.third)
            grid.add(o)
        }
        root.add("tibetanLetterGrid", grid)
        root.add("tibetanShiftedLetters", JsonArray().also { out ->
            TibetanKeyGrid.shiftedLetters.forEach { row -> out.add(JsonArray().also { a -> row.forEach { a.add(it) } }) }
        })
        val qwerty = JsonArray()
        for (key in KeyboardGeometry.qwerty.keys) {
            val o = JsonObject()
            o.addProperty("codePoint", key.codePoint); o.addProperty("x", key.x); o.addProperty("y", key.y)
            o.addProperty("width", key.width); o.addProperty("height", key.height)
            qwerty.add(o)
        }
        root.add("qwertyGeometry", qwerty)
        return root
    }

    @Test
    fun layoutsMatchTheSharedFixture() {
        val file = File(SharedFixtures.dir, "layout.json")
        val gson = GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create()
        val now = current()
        if (System.getenv("YIGLY_WRITE_FIXTURES") == "1" || !file.exists()) {
            file.writeText(gson.toJson(now) + "\n", Charsets.UTF_8)
        }
        val expected = SharedFixtures.json("layout.json")
        assertEquals(gson.toJson(expected), gson.toJson(now))
    }

    /** The error model's key grid must describe the letter page the user actually sees. */
    @Test
    fun errorModelGridMatchesTheLetterPage() {
        val rows = TibetanLayout.rows(KeyboardPage.LETTERS, shifted = false, showGlobe = true, returnLabel = "return")
        val grid = TibetanKeyGridAccess.rows()
        val shifted = TibetanLayout.rows(KeyboardPage.LETTERS, shifted = true, showGlobe = true, returnLabel = "return")
        for ((i, gridRow) in grid.withIndex()) {
            // The grid lists the letter keys ("STACK" is ྄); Shift and Backspace only shift its origin.
            val letterKeys = rows[i].filter { it.action is KeyAction.Text }
            val keys = letterKeys.map { key -> (key.action as KeyAction.Text).text.let { if (it == "\u0F84") "STACK" else it } }
            assertEquals("row $i", gridRow.first, keys)
            assertEquals("row $i width", gridRow.second, letterKeys.first().width, 1e-9)
            // Rows are centred in the 10-unit width; function keys before the first letter shift it further.
            val centring = (10.0 - rows[i].sumOf { it.width }) / 2
            val x0 = centring + rows[i].takeWhile { it.action !is KeyAction.Text }.sumOf { it.width }
            assertEquals("row $i x0", gridRow.third, x0, 1e-9)
            // The Shift page: its consonants, where they differ from the letter on the same key.
            val upper = shifted[i].filter { it.action is KeyAction.Text }.map { (it.action as KeyAction.Text).text }
            val expected = upper.mapIndexed { j, t -> if (TibetanScript.isConsonant(t.codePointAt(0)) && t != keys[j]) t else "" }
            assertEquals("shifted row $i", expected, TibetanKeyGrid.shiftedLetters[i])
        }
    }

    /** Every row of the Monlam pages fills the width, except the two that Monlam centres (9 letters, 10 narrow signs). */
    @Test
    fun tibetanRowsFillTheWidth() {
        for (globe in listOf(true, false)) for (page in KeyboardPage.entries) for (shifted in listOf(false, true)) {
            val rows = TibetanLayout.rows(page, shifted, globe, "return")
            assertEquals(4, rows.size)
            for ((i, row) in rows.withIndex()) {
                val expected = if (i != 1) 10.0 else if (page == KeyboardPage.LETTERS) 9.0 else 9.1
                assertEquals("$page row $i", expected, row.sumOf { it.width }, 1e-9)
            }
            val ids = rows.flatten().map { it.id }
            assertEquals(page.name, ids.size, ids.toSet().size)
        }
    }

    /** Shift changes what a letter key types, not which key it is: a finger on it keeps its press (two-thumb typing). */
    @Test
    fun lettersAndUpperLettersAreTheSameKeys() {
        for (globe in listOf(true, false)) {
            fun ids(shifted: Boolean) = TibetanLayout.rows(KeyboardPage.LETTERS, shifted, globe, "return").map { row -> row.map { it.id } }
            assertEquals(ids(false), ids(true))
        }
    }
}
