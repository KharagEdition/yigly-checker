package com.kharagedition.yiglychecker.keyboard

import com.google.gson.GsonBuilder
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.LandscapeLayout
import com.kharagedition.yiglychecker.keyboard.core.SplitGap
import com.kharagedition.yiglychecker.keyboard.layout.EnglishLayout
import com.kharagedition.yiglychecker.keyboard.layout.KeyRows
import com.kharagedition.yiglychecker.keyboard.layout.KeySpec
import com.kharagedition.yiglychecker.keyboard.layout.KeyStyle
import com.kharagedition.yiglychecker.keyboard.layout.NumberRow
import com.kharagedition.yiglychecker.keyboard.layout.SplitLayout
import com.kharagedition.yiglychecker.keyboard.layout.TibetanLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * The landscape split keyboard: the setting, where each row of the English and Tibetan layouts is
 * cut, and the number pad in the middle.
 */
class SplitLayoutTest {

    /** What a key is, in a word: its text, or a name for the function keys. */
    private fun name(key: KeySpec): String = when (val a = key.action) {
        is KeyAction.Text -> if (key.style == KeyStyle.SPACER) "" else a.text
        KeyAction.Backspace -> "⌫"
        KeyAction.Shift -> "⇧"
        KeyAction.Space -> "space"
        KeyAction.Return -> "⏎"
        KeyAction.NextKeyboard -> "globe"
        is KeyAction.Page -> "page"
        KeyAction.SwitchScript -> "script"
        KeyAction.ToggleWylie -> "wylie"
        KeyAction.ToggleDigits -> "digits:${key.label}"
    }

    private fun names(rows: KeyRows): List<String> = rows.map { row -> row.joinToString(" ", transform = ::name) }

    private val englishLetters = EnglishLayout.rows(KeyboardPage.LETTERS, showGlobe = false, returnLabel = "return")
    private val tibetanLetters = TibetanLayout.rows(KeyboardPage.LETTERS, shifted = false, showGlobe = false, returnLabel = "return")

    /** Every page the keyboard can show, as Android shows them (no 🌐 key) and with it (iOS). */
    private fun everyPage(): Map<String, KeyRows> {
        val pages = LinkedHashMap<String, KeyRows>()
        for (globe in listOf(false, true)) {
            val g = if (globe) "globe" else "noGlobe"
            for (page in KeyboardPage.entries) {
                pages["english.${page.name.lowercase()}.$g"] = EnglishLayout.rows(page, globe, "return")
            }
            pages["tibetan.letters.$g"] = TibetanLayout.rows(KeyboardPage.LETTERS, false, globe, "return")
            pages["tibetan.shifted.$g"] = TibetanLayout.rows(KeyboardPage.LETTERS, true, globe, "return")
            pages["tibetan.numbers.$g"] = TibetanLayout.rows(KeyboardPage.NUMBERS, false, globe, "return")
            pages["tibetan.symbols.$g"] = TibetanLayout.rows(KeyboardPage.SYMBOLS, false, globe, "return")
            pages["tibetan.wylie.$g"] = TibetanLayout.wylieRows(globe, "return")
        }
        pages["english.letters.numberRow"] = listOf(NumberRow.keys(false)) + englishLetters
        pages["tibetan.letters.numberRow"] = listOf(NumberRow.keys(true)) + tibetanLetters
        return pages
    }

    // The setting

    @Test
    fun splitIsTheDefaultAndTheChoiceIsSaved() {
        val store = InMemoryKeyValueStore()
        assertEquals(LandscapeLayout.SPLIT, KeyboardSettings(store).landscapeLayout)
        assertEquals(listOf("full", "split", "splitNumbers"), LandscapeLayout.entries.map { it.raw })
        for (layout in LandscapeLayout.entries) {
            KeyboardSettings(store).landscapeLayout = layout
            assertEquals(layout.raw, store.getString(KeyboardSettings.Key.LANDSCAPE_LAYOUT))
            assertEquals(layout, KeyboardSettings(store).landscapeLayout)
        }
        store.putString(KeyboardSettings.Key.LANDSCAPE_LAYOUT, "sideways")
        assertEquals(LandscapeLayout.SPLIT, KeyboardSettings(store).landscapeLayout)
    }

    @Test
    fun onlyFullWidthIsNotSplit() {
        assertFalse(LandscapeLayout.FULL.isSplit)
        assertTrue(LandscapeLayout.SPLIT.isSplit)
        assertTrue(LandscapeLayout.SPLIT_NUMBERS.isSplit)
    }

    @Test
    fun theHalvesAndTheMiddleFillTheWidthAtEveryGap() {
        for (gap in SplitGap.MIN..SplitGap.MAX) for (pad in listOf(false, true)) {
            val shares = SplitLayout.shares(gap, pad)
            assertEquals("gap $gap", 1f, shares.half * 2 + shares.middle, 1e-6f)
            assertTrue("gap $gap: a half keeps at least 30 %", shares.half >= 0.3f - 1e-6f)
        }
        assertEquals(0.16f, SplitLayout.shares(16, withNumberPad = false).middle, 1e-6f)
    }

    @Test
    fun theMiddleNumberPadIsNeverSquashed() {
        assertEquals(0.22f, SplitLayout.shares(SplitGap.MIN, withNumberPad = true).middle, 1e-6f)
        assertEquals(0.30f, SplitLayout.shares(30, withNumberPad = true).middle, 1e-6f)
    }

    @Test
    fun theGapIsKeptWithinItsRange() {
        val store = InMemoryKeyValueStore()
        val settings = KeyboardSettings(store)
        assertEquals("narrower than the 28 % it had", 16, settings.splitGap)
        settings.splitGap = 30
        assertEquals(30, KeyboardSettings(store).splitGap)
        settings.splitGap = 90
        assertEquals(SplitGap.MAX, settings.splitGap)
        store.putString(KeyboardSettings.Key.SPLIT_GAP, "wide")
        assertEquals(SplitGap.DEFAULT, settings.splitGap)
    }

    // Where the rows are cut

    /** The approved design: q–t / a–g / ⇧ z–v / 123, language, comma, space | y–p / h–l / b–m ⌫ / space, period, return. */
    @Test
    fun englishLettersAreCutAsDesigned() {
        val split = SplitLayout.split(englishLetters)
        assertEquals(listOf("q w e r t", "a s d f g", "⇧ z x c v", "page script , space"), names(split.left))
        assertEquals(listOf("y u i o p", "h j k l", "b n m ⌫", "space . ⏎"), names(split.right))
    }

    @Test
    fun tibetanLettersAreCutAtTheMiddleOfEachRow() {
        val split = SplitLayout.split(tibetanLetters)
        assertEquals(
            listOf("྄ ཉ ེ ར ཏ", "འ ས ད ང ག", "⇧ ཟ ཛ ཅ ཙ", "page script space ་"),
            names(split.left)
        )
        assertEquals(
            listOf("ཡ ུ ི ོ པ", "ཧ ཇ ཀ ལ", "བ ན མ ⌫", "་ ། ⏎"),
            names(split.right)
        )
    }

    @Test
    fun wylieAndTheTibetanShiftLayerAreCutToo() {
        val wylie = SplitLayout.split(TibetanLayout.wylieRows(showGlobe = false, returnLabel = "return"))
        assertEquals(listOf("q w e r t", "a s d f g", "⇧ z x c v", "page script wylie space"), names(wylie.left))
        assertEquals(listOf("y u i o p", "h j k l '", "b n m . / ⌫", "space ⏎"), names(wylie.right))
        val shifted = SplitLayout.split(TibetanLayout.rows(KeyboardPage.LETTERS, shifted = true, showGlobe = false, returnLabel = "return"))
        assertEquals(5, shifted.left[0].size)
        assertEquals(5, shifted.right[0].size)
        assertEquals("⇧", name(shifted.left[2].first()))
        assertEquals("⌫", name(shifted.right[2].last()))
    }

    @Test
    fun aNumberRowAndTheSymbolPagesAreCutFiveAndFive() {
        val withNumbers = SplitLayout.split(listOf(NumberRow.keys(false)) + englishLetters)
        assertEquals("1 2 3 4 5", names(withNumbers.left)[0])
        assertEquals("6 7 8 9 0", names(withNumbers.right)[0])
        val tibetanNumbers = SplitLayout.split(listOf(NumberRow.keys(true)) + tibetanLetters)
        assertEquals("༡ ༢ ༣ ༤ ༥", names(tibetanNumbers.left)[0])
        assertEquals("༦ ༧ ༨ ༩ ༠", names(tibetanNumbers.right)[0])
        val symbols = SplitLayout.split(EnglishLayout.rows(KeyboardPage.NUMBERS, showGlobe = false, returnLabel = "return"))
        assertEquals("1 2 3 4 5", names(symbols.left)[0])
        assertEquals("6 7 8 9 0", names(symbols.right)[0])
        assertEquals("⌫", name(symbols.right[3].last()))
    }

    /** No key is lost, repeated or moved out of order; only the page's wide bar (space, or ་ on the Tibetan letters) is on both sides. */
    @Test
    fun everyPageKeepsEveryKeyInOrderWithTheBarOnBothSides() {
        for ((page, rows) in everyPage()) {
            val split = SplitLayout.split(rows)
            assertEquals(page, rows.size, split.left.size)
            assertEquals(page, rows.size, split.right.size)
            for (i in rows.indices) {
                val original = rows[i].map(::name)
                val both = (split.left[i] + split.right[i]).map(::name)
                val bar = rows[i].singleOrNull { it.isBar }?.let(::name)
                assertEquals("$page row $i", i == rows.lastIndex, bar != null)
                // Put the two halves of the bar back together.
                val joined = if (bar == null) both else both.toMutableList().apply { removeAt(split.left[i].lastIndex) }
                assertEquals("$page row $i", original, joined)
                assertTrue("$page row $i left", split.left[i].isNotEmpty())
                assertTrue("$page row $i right", split.right[i].isNotEmpty())
                if (bar != null) {
                    assertEquals("$page row $i", bar, name(split.left[i].last()))
                    assertEquals("$page row $i", bar, name(split.right[i].first()))
                }
            }
        }
    }

    /** Each half-row fills its half (ten units, as a full row), keys keep their proportions, ids stay unique. */
    @Test
    fun everyHalfRowFillsItsHalfAndIdsAreUnique() {
        for ((page, rows) in everyPage()) {
            val split = SplitLayout.split(rows)
            for (half in listOf(split.left, split.right)) for ((i, row) in half.withIndex()) {
                assertEquals("$page row $i", SplitLayout.HALF_UNITS, row.sumOf { it.width }, 1e-9)
                assertTrue("$page row $i", row.all { it.width > 0.5 })
            }
            val ids = (split.left.flatten() + split.right.flatten()).map { it.id }
            assertEquals(page, ids.size, ids.toSet().size)
        }
        // Proportions: in ⇧ z x c v the shift key is still 1.4 letters wide.
        val third = SplitLayout.split(englishLetters).left[2]
        assertEquals(1.4, third[0].width / third[1].width, 1e-9)
        // The two halves of the space bar are the same width before stretching: half the bar each.
        val (left, right) = SplitLayout.splitRow(listOf(KeySpec("space", KeyAction.Space, 4.0, id = "space")))
        assertEquals(left.single().width, right.single().width, 1e-9)
        assertEquals(listOf("space:left", "space:right"), listOf(left.single().id, right.single().id))
    }

    /** A key whose centre is exactly on the middle goes left: g of a–l, v of ⇧ z–m ⌫. */
    @Test
    fun aKeyOnTheMiddleLineGoesLeft() {
        val keys = "abc".map { KeySpec.char(it.toString()) }
        val (left, right) = SplitLayout.splitRow(keys)
        assertEquals(listOf("a", "b"), left.map(::name))
        assertEquals(listOf("c"), right.map(::name))
    }

    // The number pad in the middle

    @Test
    fun theMiddlePadIsThreeByFourWithDigitsZeroAndAPoint() {
        val english = SplitLayout.numberPad(keyboardIsTibetan = false, tibetanDigits = false)
        assertEquals(listOf("1 2 3", "4 5 6", "7 8 9", " 0 ."), names(english))
        for (row in english) {
            assertEquals(3, row.size)
            assertEquals(SplitLayout.HALF_UNITS, row.sumOf { it.width }, 1e-9)
        }
        val ids = english.flatten().map { it.id }
        assertEquals(ids.size, ids.toSet().size)
        assertTrue(ids.all { it.startsWith(SplitLayout.PAD_ID_PREFIX) })
        // No key of a page has such an id, so a pad key is never mistaken for a page key.
        assertTrue(everyPage().values.flatten().flatten().none { it.id.startsWith(SplitLayout.PAD_ID_PREFIX) })
    }

    /** The same rule as the number pad of number fields: Tibetan digits first on a Tibetan keyboard. */
    @Test
    fun theMiddlePadFollowsTheTibetanDigitRule() {
        // English keyboard: ASCII, and no key to change it, whatever was chosen.
        for (chosen in listOf(false, true)) {
            assertEquals(listOf("1 2 3", "4 5 6", "7 8 9", " 0 ."), names(SplitLayout.numberPad(false, chosen)))
        }
        // Tibetan keyboard, as it opens: Tibetan digits, the key offers 123.
        assertEquals(
            listOf("༡ ༢ ༣", "༤ ༥ ༦", "༧ ༨ ༩", "digits:123 ༠ ."),
            names(SplitLayout.numberPad(keyboardIsTibetan = true, tibetanDigits = true))
        )
        // After the key: ASCII digits, the key offers ༡༢༣.
        assertEquals(
            listOf("1 2 3", "4 5 6", "7 8 9", "digits:༡༢༣ 0 ."),
            names(SplitLayout.numberPad(keyboardIsTibetan = true, tibetanDigits = false))
        )
    }

    // The shared fixture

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
                    KeyAction.ToggleDigits -> o.addProperty("action", "toggleDigits")
                }
                // Six decimals: widths are fractions (a half-row is stretched to ten units).
                o.addProperty("width", Math.round(key.width * 1e6) / 1e6)
                o.addProperty("style", key.style.name.lowercase())
                r.add(o)
            }
            out.add(r)
        }
    }

    private fun current(): JsonObject {
        val root = JsonObject()
        root.addProperty(
            "_comment",
            "The landscape split keyboard. 'rule': how a row is cut. 'shares': gapPercent is the room " +
                "between the halves the user chooses, in percent of the width (with the number pad never less than " +
                "minWithNumberPad), each half gets half of the rest; centredNumberPad is a numeric field's pad's share. 'pages': for every page of layout.json " +
                "(same names; globe shown, return label 'return') the 'left' and 'right' rows after the cut, in " +
                "layout.json's key format; a half-row's widths add up to 10 (it is stretched to fill its half, keys " +
                "keeping their proportions; widths are rounded to six decimals); the wide bar is on both sides. " +
                "'noGlobe': Android's letter pages, which have no globe key. 'middlePad': the number pad between the " +
                "halves for each keyboard language (keyboardTibetan) and digit choice (tibetanDigits; it starts as " +
                "keyboardTibetan, the toggleDigits key flips it), three keys of width 10/3 per row; action 'none' with " +
                "style 'spacer' is an empty slot."
        )
        root.addProperty(
            "rule",
            "A key goes left when its centre is at or before the middle of its row (a centre exactly on the middle goes left), " +
                "right otherwise. The wide bar (a space or ་ key at least 2 units wide) is cut in two: each half keeps a bar of half its width. Then each half-row " +
                "is stretched so its widths add up to 10."
        )
        val shares = JsonObject()
        val gap = JsonObject()
        gap.addProperty("min", SplitGap.MIN)
        gap.addProperty("max", SplitGap.MAX)
        gap.addProperty("step", SplitGap.STEP)
        gap.addProperty("default", SplitGap.DEFAULT)
        gap.addProperty("minWithNumberPad", SplitLayout.MIN_PAD_PERCENT)
        shares.add("gapPercent", gap)
        shares.addProperty("centredNumberPad", SplitLayout.CENTRED_PAD_SHARE)
        root.add("shares", shares)

        fun halves(rows: KeyRows) = JsonObject().also {
            val split = SplitLayout.split(rows)
            it.add("left", describe(split.left))
            it.add("right", describe(split.right))
        }
        val pages = JsonObject()
        val english = JsonObject()
        for (page in KeyboardPage.entries) english.add(page.name.lowercase(), halves(EnglishLayout.rows(page, showGlobe = true, returnLabel = "return")))
        pages.add("english", english)
        val tibetan = JsonObject()
        tibetan.add("letters", halves(TibetanLayout.rows(KeyboardPage.LETTERS, shifted = false, showGlobe = true, returnLabel = "return")))
        tibetan.add("shifted", halves(TibetanLayout.rows(KeyboardPage.LETTERS, shifted = true, showGlobe = true, returnLabel = "return")))
        tibetan.add("numbers", halves(TibetanLayout.rows(KeyboardPage.NUMBERS, shifted = false, showGlobe = true, returnLabel = "return")))
        tibetan.add("symbols", halves(TibetanLayout.rows(KeyboardPage.SYMBOLS, shifted = false, showGlobe = true, returnLabel = "return")))
        tibetan.add("wylie", halves(TibetanLayout.wylieRows(showGlobe = true, returnLabel = "return")))
        pages.add("tibetan", tibetan)
        root.add("pages", pages)
        val noGlobe = JsonObject()
        noGlobe.add("englishLetters", halves(englishLetters))
        noGlobe.add("tibetanLetters", halves(tibetanLetters))
        root.add("noGlobe", noGlobe)
        val pads = JsonArray()
        for ((keyboardTibetan, digits) in listOf(false to false, true to true, true to false)) {
            val o = JsonObject()
            o.addProperty("keyboardTibetan", keyboardTibetan)
            o.addProperty("tibetanDigits", digits)
            o.add("rows", describe(SplitLayout.numberPad(keyboardTibetan, digits)))
            pads.add(o)
        }
        root.add("middlePad", pads)
        return root
    }

    /**
     * split-layout.json is generated from the Kotlin cut (run this class with YIGLY_WRITE_FIXTURES=1
     * after an intended change, then review the diff); the iOS split must produce the same halves.
     */
    @Test
    fun theHalvesMatchTheSharedFixture() {
        val file = File(SharedFixtures.dir, "split-layout.json")
        val gson = GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create()
        val now = current()
        if (System.getenv("YIGLY_WRITE_FIXTURES") == "1" || !file.exists()) {
            file.writeText(gson.toJson(now) + "\n", Charsets.UTF_8)
        }
        assertEquals(gson.toJson(SharedFixtures.json("split-layout.json")), gson.toJson(now))
    }
}
