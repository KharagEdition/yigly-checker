package com.kharagedition.yiglychecker.keyboard.layout

import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage

// Port of iOS/Keyboard/Layout/KeyLayout.swift and TibetanLayout.swift. The shared fixture
// shared/keyboard-fixtures/layout.json is generated from these rows and checked on both platforms.

/** SPACER: an empty slot of the number pad ([NumberPadLayout]); nothing is drawn and nothing can be pressed. */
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
    }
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
 * Tibetan pages.
 *
 * The letter page is a phone-sized adaptation of the Windows "Tibetan (PRC) - Updated" layout
 * (CLDR keyboards/windows/bo-t-k0-windows-extended.xml, © Unicode, Inc., Unicode License V3). It
 * keeps that layout's relative key positions; keys from the outer columns move to a top row, and
 * the `m` stack dead key becomes a visible Stack key. Vowel signs are labelled on a dotted circle
 * (◌) but insert the bare sign.
 */
object TibetanLayout {
    private fun vowel(sign: String) = KeySpec("◌$sign", KeyAction.Text(sign), id = "v:$sign")

    private fun isMark(item: String): Boolean {
        if (item.isEmpty()) return false
        val cp = item.codePointAt(0)
        return cp in 0x0F71..0x0F87 || cp in 0x0F90..0x0FBC || cp == 0x0F39
    }

    private fun keys(items: List<String>, width: Double = 1.0, prefix: String): List<KeySpec> =
        items.map { item -> KeySpec(if (isMark(item)) "◌$item" else item, KeyAction.Text(item), width, id = prefix + item) }

    fun rows(page: KeyboardPage, shifted: Boolean, showGlobe: Boolean, returnLabel: String): KeyRows = when (page) {
        KeyboardPage.LETTERS -> if (shifted) shiftedLetters(showGlobe, returnLabel) else letters(showGlobe, returnLabel)
        KeyboardPage.NUMBERS, KeyboardPage.SYMBOLS -> listOf(
            keys(listOf("༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩", "༠"), prefix = "n:"),
            keys(listOf("།", "༎", "༔", "༑", "༏", "༈", "༼", "༽", "༺", "༻"), prefix = "p:"),
            keys(listOf("-", "/", ":", "(", ")", ".", ",", "?", "!"), 0.9, "l:") +
                listOf(KeySpec("⌫", KeyAction.Backspace, 1.9, KeyStyle.FUNCTION)),
            // A symbol row, so every Tibetan page has five rows and keys keep their height.
            keys(listOf("@", "#", "&", "%", "*", "\"", "'", ";", "=", "~"), prefix = "q:"),
            bottomRow(KeySpec("ཀཁག", KeyAction.Page(KeyboardPage.LETTERS), 1.25, KeyStyle.FUNCTION), showGlobe, returnLabel)
        )
    }

    private fun letters(showGlobe: Boolean, returnLabel: String): KeyRows = listOf(
        keys(listOf("ཨ", "ཙ", "ཚ", "ཛ", "ཝ", "ཧ", "ཞ", "།"), 1.25, "r0:"),
        listOf(KeySpec.char("ཅ"), KeySpec.char("ཆ"), vowel("ེ"), KeySpec.char("ར"), KeySpec.char("ཏ"),
            KeySpec.char("ཡ"), vowel("ུ"), vowel("ི"), vowel("ོ"), KeySpec.char("ཕ")),
        keys(listOf("འ", "ས", "ད", "བ", "ང", "མ", "་", "ག", "ལ"), prefix = "r2:"),
        stackRow,
        bottomRow(KeySpec("༡༢༣", KeyAction.Page(KeyboardPage.NUMBERS), 1.25, KeyStyle.FUNCTION), showGlobe, returnLabel)
    )

    /** Shift layer (one-shot): Sanskrit letters, marks and ornaments. */
    private fun shiftedLetters(showGlobe: Boolean, returnLabel: String): KeyRows = listOf(
        keys(listOf("༄", "༅", "༔", "༑", "༈", "༎", "༼", "༽"), 1.25, "s0:"),
        keys(listOf("ཊ", "ཋ", "ཌ", "ཎ", "ཥ"), prefix = "s1:") +
            // KSSA as ཀ + subjoined ཥ: the precomposed U+0F69 is a composition exclusion.
            listOf(KeySpec("ཀྵ", KeyAction.Text("\u0F40\u0FB5"), id = "s1:kssa")) +
            keys(listOf("\u0F71", "\u0FBB", "\u0FBC", "\u0F7E"), prefix = "s1:"),
        keys(listOf("\u0F7F", "\u0F83", "\u0F84", "\u0F80", "\u0F7B", "\u0F7D", "\u0F39", "ཪ", "༌"), prefix = "s2:"),
        stackRow,
        bottomRow(KeySpec("༡༢༣", KeyAction.Page(KeyboardPage.NUMBERS), 1.25, KeyStyle.FUNCTION), showGlobe, returnLabel)
    )

    private val stackRow: List<KeySpec>
        get() = listOf(KeySpec("⇧", KeyAction.Shift, 1.0, KeyStyle.FUNCTION)) +
            keys(listOf("ཟ", "ཤ", "ཀ", "ཁ", "པ", "ན"), 0.8, "r3:") +
            listOf(KeySpec("◌ྐ", KeyAction.Subjoin, 0.8, KeyStyle.FUNCTION, id = "stack")) +
            keys(listOf("ཐ", "ཇ", "ཉ"), 0.8, "r3:") +
            listOf(KeySpec("⌫", KeyAction.Backspace, 1.0, KeyStyle.FUNCTION))

    private fun bottomRow(pageKey: KeySpec, showGlobe: Boolean, returnLabel: String): List<KeySpec> {
        val row = ArrayList<KeySpec>()
        row.add(pageKey)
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
        bottomRow(KeySpec("༡༢༣", KeyAction.Page(KeyboardPage.NUMBERS), 1.25, KeyStyle.FUNCTION), showGlobe, returnLabel)
    )
}
