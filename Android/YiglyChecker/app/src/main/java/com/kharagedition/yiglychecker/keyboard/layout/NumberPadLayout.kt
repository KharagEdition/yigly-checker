package com.kharagedition.yiglychecker.keyboard.layout

import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.NumberPad
import com.kharagedition.yiglychecker.keyboard.core.NumberPadKind

/**
 * The number pad ([NumberPad]): four rows of four columns, each column a quarter of the row (2.5
 * of its 10 units). Digits fill the first three columns as on a phone's dial pad; the fourth holds
 * delete, the symbols the field needs and the action key. A slot the field has no use for stays
 * empty ([KeyStyle.SPACER]) so the digits never move; a slot can hold two half-width keys.
 *
 * ```
 * number    1 2 3 ⌫     pin   1 2 3 ⌫     phone  1 2 3 ⌫      date/time  1 2 3 ⌫
 *           4 5 6 -¹          4 5 6              4 5 6 + -               4 5 6 / -
 *           7 8 9             7 8 9              7 8 9 , ;               7 8 9 : .
 *          ³  0 .² ⏎            0   ⏎            * 0 # ⏎                ³  0   ⏎
 * ```
 * ¹ signed fields only · ² decimal fields only · ³ the 123 ⇄ ༡༢༣ key, Tibetan keyboard only.
 *
 * `shared/keyboard-fixtures/number-pad.json` is generated from these rows (NumberPadFixtureTest).
 */
object NumberPadLayout {
    /** One column: a quarter of the row. */
    const val COLUMN = 2.5
    private const val HALF = COLUMN / 2

    /** On the key that switches the digits: it names the digits it switches to. */
    const val TO_TIBETAN_LABEL = "༡༢༣"
    const val TO_ASCII_LABEL = "123"

    /** 1–9 then 0, in the order a pad shows them. */
    val ASCII_DIGITS = "1234567890".map { it.toString() }
    val TIBETAN_DIGITS = listOf("༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩", "༠")

    /**
     * @param keyboardIsTibetan the keyboard's language is Tibetan (standard or Wylie)
     * @param tibetanDigitsChosen the user switched the pad to ༡༢༣; ignored where the field does not
     *   allow Tibetan digits (PIN, phone) or the keyboard is English
     */
    fun rows(pad: NumberPad, keyboardIsTibetan: Boolean, tibetanDigitsChosen: Boolean, returnLabel: String): KeyRows {
        val toggle = pad.showsDigitToggle(keyboardIsTibetan)
        val tibetan = pad.typesTibetanDigits(keyboardIsTibetan, tibetanDigitsChosen)
        val digits = (if (tibetan) TIBETAN_DIGITS else ASCII_DIGITS).map { KeySpec(it, KeyAction.Text(it), COLUMN, id = "pad:$it") }
        val toggleKey =
            if (toggle) KeySpec(if (tibetan) TO_ASCII_LABEL else TO_TIBETAN_LABEL, KeyAction.ToggleDigits, COLUMN, KeyStyle.FUNCTION, id = "pad:digits")
            else spacer("bottomLeft")

        val second: List<KeySpec>
        val third: List<KeySpec>
        val bottomLeft: KeySpec
        val bottomRight: KeySpec
        when (pad.kind) {
            NumberPadKind.NUMBER -> {
                second = listOf(if (pad.signed) symbol("-") else spacer("second"))
                third = listOf(spacer("third"))
                bottomLeft = toggleKey
                bottomRight = if (pad.decimal) symbol(".") else spacer("bottomRight")
            }
            NumberPadKind.PIN -> {
                second = listOf(spacer("second"))
                third = listOf(spacer("third"))
                bottomLeft = spacer("bottomLeft")
                bottomRight = spacer("bottomRight")
            }
            NumberPadKind.PHONE -> {
                second = listOf(symbol("+", HALF), symbol("-", HALF))
                third = listOf(symbol(",", HALF), symbol(";", HALF))
                bottomLeft = symbol("*")
                bottomRight = symbol("#")
            }
            NumberPadKind.DATETIME -> {
                second = listOf(symbol("/", HALF), symbol("-", HALF))
                third = listOf(symbol(":", HALF), symbol(".", HALF))
                bottomLeft = toggleKey
                bottomRight = spacer("bottomRight")
            }
        }
        return listOf(
            digits.subList(0, 3) + KeySpec("⌫", KeyAction.Backspace, COLUMN, KeyStyle.FUNCTION, id = "pad:delete"),
            digits.subList(3, 6) + second,
            digits.subList(6, 9) + third,
            listOf(bottomLeft, digits[9], bottomRight, KeySpec(returnLabel, KeyAction.Return, COLUMN, KeyStyle.PRIMARY, id = "return"))
        )
    }

    private fun symbol(text: String, width: Double = COLUMN) = KeySpec(text, KeyAction.Text(text), width, id = "pad:$text")

    /** An empty slot: nothing is drawn and nothing can be pressed. */
    private fun spacer(slot: String) = KeySpec("", KeyAction.Text(""), COLUMN, KeyStyle.SPACER, id = "pad:empty:$slot")
}
