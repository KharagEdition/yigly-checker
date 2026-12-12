package com.kharagedition.yiglychecker.keyboard.layout

import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage

// Port of iOS/Keyboard/Layout/KeyLayout.swift and TibetanLayout.swift. The shared fixture
// shared/keyboard-fixtures/layout.json is generated from these rows and checked on both platforms.

/** SPACER: an empty slot (the number pad, the Tibetan symbol pages); nothing is drawn and nothing can be pressed. */
enum class KeyStyle { CHARACTER, FUNCTION, PRIMARY, SPACER }

/** One key: what it shows, what it does, and its width in units (a full row is 10 units). */
data class KeySpec(
    val label: String,
    val action: KeyAction,
    val width: Double = 1.0,
    val style: KeyStyle = KeyStyle.CHARACTER,
    val id: String = "$label|$width"
) {
    companion object {
        fun char(c: String) = KeySpec(c, KeyAction.Text(c), id = "c:$c")

        /** An empty slot, [width] units wide. */
        fun spacer(id: String, width: Double) = KeySpec("", KeyAction.Text(""), width, KeyStyle.SPACER, id = id)
    }

    /**
     * The page's wide bar: space, or the Tibetan letter page's tsheg. Sliding along it moves the
     * cursor, and the split keyboard cuts it in two.
     */
    val isBar: Boolean
        get() = width >= 2 && (action == KeyAction.Space || action == KeyAction.Text("་"))
}

typealias KeyRows = List<List<KeySpec>>

/**
 * The optional number row above the letters (setting "Number row"): ASCII digits for English and
 * Wylie (EWTS turns them into Tibetan digits), Tibetan digits for the standard layout.
 */
object NumberRow {
    fun keys(tibetanDigits: Boolean): List<KeySpec> =
        (if (tibetanDigits) listOf("༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩", "༠") else "1234567890".map { it.toString() })
            .map { KeySpec(it, KeyAction.Text(it), id = "num:$it") }
}

/** English QWERTY pages. Letters are stored lowercase; Shift is applied on insert. */
object EnglishLayout {
    const val SCRIPT_LABEL = "བོད"

    fun rows(page: KeyboardPage, showGlobe: Boolean, returnLabel: String): KeyRows = when (page) {
        KeyboardPage.LETTERS -> listOf(
            "qwertyuiop".map { KeySpec.char(it.toString()) },
            "asdfghjkl".map { KeySpec.char(it.toString()) },
            listOf(KeySpec("⇧", KeyAction.Shift, 1.4, KeyStyle.FUNCTION)) +
                "zxcvbnm".map { KeySpec.char(it.toString()) } +
                listOf(KeySpec("⌫", KeyAction.Backspace, 1.4, KeyStyle.FUNCTION)),
            bottomRow(KeySpec("123", KeyAction.Page(KeyboardPage.NUMBERS), 1.25, KeyStyle.FUNCTION), SCRIPT_LABEL, showGlobe, returnLabel)
        )
        KeyboardPage.NUMBERS -> symbolPage(
            listOf("+", "×", "÷", "=", "/", "_", "<", ">", "[", "]"),
            listOf("!", "@", "#", "$", "%", "^", "&", "*", "(", ")"),
            KeySpec("1/2", KeyAction.Page(KeyboardPage.SYMBOLS), 1.4, KeyStyle.FUNCTION),
            listOf("-", "'", "\"", ":", ";", ",", "?"),
            showGlobe, returnLabel
        )
        KeyboardPage.SYMBOLS -> symbolPage(
            listOf("`", "~", "\\", "|", "{", "}", "€", "£", "¥", "₹"),
            listOf("°", "•", "○", "●", "□", "■", "♤", "♡", "◇", "♧"),
            KeySpec("2/2", KeyAction.Page(KeyboardPage.NUMBERS), 1.4, KeyStyle.FUNCTION),
            listOf("☆", "▪", "¤", "«", "»", "¡", "¿"),
            showGlobe, returnLabel
        )
    }

    /**
     * The two symbol pages (1/2 and 2/2) have the letter page's grid, so 123 does not change the
     * keyboard's shape: the digits on top (sized as the number row), two rows of ten, a row of seven
     * between the page key and ⌫ (the widths of ⇧ z…m ⌫), and the letters' bottom row with ABC.
     * Every symbol the earlier pages had is on one of them, "." in the bottom row.
     */
    private fun symbolPage(
        first: List<String>, second: List<String>, pageKey: KeySpec, third: List<String>,
        showGlobe: Boolean, returnLabel: String
    ): KeyRows = listOf(
        "1234567890".map { KeySpec.char(it.toString()) },
        first.map(KeySpec::char),
        second.map(KeySpec::char),
        listOf(pageKey) + third.map(KeySpec::char) + listOf(KeySpec("⌫", KeyAction.Backspace, 1.4, KeyStyle.FUNCTION)),
        bottomRow(KeySpec("ABC", KeyAction.Page(KeyboardPage.LETTERS), 1.25, KeyStyle.FUNCTION), SCRIPT_LABEL, showGlobe, returnLabel, period = true)
    )

    /**
     * Shared bottom row: page key, 🌐 (only when the system asks for it), script key, space, return.
     * Without the globe (Android, where the navigation bar switches keyboards) comma and period sit
     * either side of space, as on Samsung's and Gboard's keyboards. With the globe, [period] puts a
     * "." after space (the symbol pages, where it is the only period).
     */
    fun bottomRow(
        pageKey: KeySpec, scriptLabel: String, showGlobe: Boolean, returnLabel: String,
        spaceLabel: String = "space", period: Boolean = false
    ): List<KeySpec> {
        val row = ArrayList<KeySpec>()
        row.add(pageKey)
        if (showGlobe) row.add(KeySpec("🌐", KeyAction.NextKeyboard, 1.25, KeyStyle.FUNCTION))
        row.add(KeySpec(scriptLabel, KeyAction.SwitchScript, 1.25, KeyStyle.FUNCTION))
        if (showGlobe) {
            row.add(KeySpec(spaceLabel, KeyAction.Space, if (period) 3.5 else 4.5, id = "space"))
            if (period) row.add(KeySpec(".", KeyAction.Text("."), 1.0, id = "b:."))
            row.add(KeySpec(returnLabel, KeyAction.Return, 1.75, KeyStyle.PRIMARY, id = "return"))
        } else {
            row.add(KeySpec(",", KeyAction.Text(","), 1.0, id = "b:,"))
            row.add(KeySpec(spaceLabel, KeyAction.Space, 3.75, id = "space"))
            row.add(KeySpec(".", KeyAction.Text("."), 1.0, id = "b:."))
            row.add(KeySpec(returnLabel, KeyAction.Return, 1.5, KeyStyle.PRIMARY, id = "return"))
        }
        return row
    }
}

/**
 * Tibetan pages: the key positions of the Monlam Tibetan keyboard, which Tibetan typists already
 * know (decision of 2026-12-12; it replaces the layout adapted from Windows' Tibetan keyboard).
 * Only the arrangement of the keys follows Monlam; the code and the drawings are Yigly's own.
 *
 * Four pages of four rows: the letters, the upper letters (Shift), numbers and Tibetan marks
 * (༡༢༣), and Latin symbols (#+=). The ྄ key stacks: it is typed, and the next consonant takes its
 * place in subjoined form (TypingEngine). Vowel signs and marks are labelled on a dotted circle
 * (◌) but insert the bare sign. The wide bar types ་; ␣ beside it types a real space.
 */
object TibetanLayout {
    /** Row 3 of the letter pages: Shift and ⌫ at the edges, seven letters between them (ten units). */
    private const val EDGE = 1.395
    private const val LETTER = 1.03
    /** The keyboard switch key's label; drawn as a globe. */
    const val SWITCH_LABEL = "🌐"

    private fun isMark(item: String): Boolean {
        if (item.isEmpty()) return false
        val cp = item.codePointAt(0)
        return cp in 0x0F71..0x0F87 || cp in 0x0F90..0x0FBC || cp == 0x0F39
    }

    private fun keys(items: List<String>, width: Double = 1.0, prefix: String): List<KeySpec> =
        items.map { item -> KeySpec(if (isMark(item)) "◌$item" else item, KeyAction.Text(item), width, id = prefix + item) }

    private fun keys(items: String, width: Double = 1.0, prefix: String) = keys(items.split(" "), width, prefix)

    /**
     * The same, with the place in the row as the id, so a key is the same key on the letters and the
     * upper letters: a finger that is on it while Shift goes off still types (two-thumb typing).
     */
    private fun placed(items: String, width: Double = 1.0, prefix: String) =
        keys(items, width, prefix).mapIndexed { i, key -> key.copy(id = "$prefix$i") }

    fun rows(page: KeyboardPage, shifted: Boolean, showGlobe: Boolean, returnLabel: String): KeyRows = when (page) {
        KeyboardPage.LETTERS ->
            if (shifted) letterPage("྄ ཝ ཻ ྲ ཐ ྱ ྭ ྀ ཽ ཕ", "ཨ ཤ ཌ ཋ ཊ ཿ ཇ ཁ ླ", "ཞ ཥ ཆ ཚ བ ཎ ཾ", showGlobe, returnLabel)
            else letterPage("྄ ཉ ེ ར ཏ ཡ ུ ི ོ པ", "འ ས ད ང ག ཧ ཇ ཀ ལ", "ཟ ཛ ཅ ཙ བ ན མ", showGlobe, returnLabel)
        KeyboardPage.NUMBERS -> symbolPage(
            "༡ ༢ ༣ ༤ ༥ ༦ ༧ ༨ ༩ ༠", "- / : ; ༼ ༽ $ ༕ @ ”",
            KeySpec("#+=", KeyAction.Page(KeyboardPage.SYMBOLS), 1.44, KeyStyle.FUNCTION, id = "page:symbols"),
            "࿂ ༜ ༴ ། ༄", "n", showGlobe, returnLabel
        )
        KeyboardPage.SYMBOLS -> symbolPage(
            "[ ] { } # % ^ * + =", "_ \\ | ~ < > ( ) & •",
            KeySpec("༡༢༣", KeyAction.Page(KeyboardPage.NUMBERS), 1.44, KeyStyle.FUNCTION, id = "page:numbers"),
            ". , ? ! '", "s", showGlobe, returnLabel
        )
    }

    private fun letterPage(
        first: String, second: String, third: String, showGlobe: Boolean, returnLabel: String
    ): KeyRows = listOf(
        placed(first, prefix = "t1:"),
        placed(second, prefix = "t2:"),
        listOf(KeySpec("⇧", KeyAction.Shift, EDGE, KeyStyle.FUNCTION)) +
            placed(third, LETTER, "t3:") +
            listOf(KeySpec("⌫", KeyAction.Backspace, EDGE, KeyStyle.FUNCTION)),
        listOf(KeySpec("༡༢༣", KeyAction.Page(KeyboardPage.NUMBERS), 1.35, KeyStyle.FUNCTION)) +
            switchKeys(showGlobe, 1.0) +
            listOf(
                KeySpec("space", KeyAction.Space, 1.0, id = "space"),
                KeySpec("་", KeyAction.Text("་"), if (showGlobe) 3.3 else 4.3, id = "tsheg"),
                KeySpec("།", KeyAction.Text("།"), 1.0, id = "shad"),
                KeySpec(returnLabel, KeyAction.Return, 1.35, KeyStyle.FUNCTION, id = "return")
            )
    )

    private fun symbolPage(
        first: String, second: String, pageKey: KeySpec, third: String, id: String,
        showGlobe: Boolean, returnLabel: String
    ): KeyRows = listOf(
        keys(first, prefix = "${id}1:"),
        keys(second, 0.91, "${id}2:"),
        listOf(pageKey, KeySpec.spacer("${id}3:left", 0.885)) + keys(third, 1.07, "${id}3:") +
            listOf(KeySpec.spacer("${id}3:right", 0.885), KeySpec("⌫", KeyAction.Backspace, 1.44, KeyStyle.FUNCTION)),
        listOf(KeySpec("ཀཁག", KeyAction.Page(KeyboardPage.LETTERS), EDGE, KeyStyle.FUNCTION)) +
            switchKeys(showGlobe, LETTER) +
            listOf(
                KeySpec("space", KeyAction.Space, if (showGlobe) 6.18 - LETTER else 6.18, id = "space"),
                KeySpec(returnLabel, KeyAction.Return, EDGE, KeyStyle.FUNCTION, id = "return")
            )
    )

    /**
     * Where Monlam has its 🌐: the key to the English keyboard (held: English or Wylie). When the
     * system needs its own 🌐 key in the row (iOS on some phones), that one takes the slot and
     * English gets an ABC key beside it.
     */
    private fun switchKeys(showGlobe: Boolean, width: Double): List<KeySpec> =
        if (showGlobe) listOf(
            KeySpec("🌐", KeyAction.NextKeyboard, width, KeyStyle.FUNCTION, id = "next"),
            KeySpec("ABC", KeyAction.SwitchScript, width, KeyStyle.FUNCTION, id = "script")
        )
        else listOf(KeySpec(SWITCH_LABEL, KeyAction.SwitchScript, width, KeyStyle.FUNCTION, id = "script"))

    /** The Wylie page's bottom row, with the key back to the Tibetan letters. */
    private fun wylieBottomRow(showGlobe: Boolean, returnLabel: String): List<KeySpec> {
        val row = ArrayList<KeySpec>()
        row.add(KeySpec("༡༢༣", KeyAction.Page(KeyboardPage.NUMBERS), 1.25, KeyStyle.FUNCTION))
        if (showGlobe) row.add(KeySpec("🌐", KeyAction.NextKeyboard, 1.25, KeyStyle.FUNCTION))
        row.add(KeySpec("ABC", KeyAction.SwitchScript, 1.25, KeyStyle.FUNCTION))
        row.add(KeySpec("wylie", KeyAction.ToggleWylie, 1.25, KeyStyle.FUNCTION))
        row.add(KeySpec("space ་", KeyAction.Space, if (showGlobe) 3.25 else 4.5, id = "space"))
        row.add(KeySpec(returnLabel, KeyAction.Return, 1.75, KeyStyle.PRIMARY, id = "return"))
        return row
    }

    /** Wylie mode: Latin keys feed the converter. `'` is a-chung, `.` blocks stacking (g.yag), `/` is a shad. */
    fun wylieRows(showGlobe: Boolean, returnLabel: String): KeyRows = listOf(
        "qwertyuiop".map { KeySpec.char(it.toString()) },
        "asdfghjkl".map { KeySpec.char(it.toString()) } + listOf(KeySpec.char("'")),
        listOf(KeySpec("⇧", KeyAction.Shift, 1.2, KeyStyle.FUNCTION)) +
            "zxcvbnm".map { KeySpec(it.toString(), KeyAction.Text(it.toString()), 0.85, id = "c:$it") } +
            listOf(KeySpec(".", KeyAction.Text("."), 0.85, id = "w:."), KeySpec("/", KeyAction.Text("/"), 0.85, id = "w:/")) +
            listOf(KeySpec("⌫", KeyAction.Backspace, 1.15, KeyStyle.FUNCTION)),
        wylieBottomRow(showGlobe, returnLabel)
    )
}
