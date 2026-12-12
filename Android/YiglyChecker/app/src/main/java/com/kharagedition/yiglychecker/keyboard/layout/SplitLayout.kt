package com.kharagedition.yiglychecker.keyboard.layout

import com.kharagedition.yiglychecker.keyboard.core.KeyAction

/** A page of keys cut in two for the thumbs: row i of [left] and row i of [right] are one row of the page. */
data class SplitKeyboard(val left: KeyRows, val right: KeyRows)

/**
 * The landscape split keyboard (setting "Landscape layout"): every page of every layout is cut
 * into a left and a right half with an empty middle, so both thumbs reach all keys of a wide
 * phone. Plain Kotlin so the cut is unit-tested; `shared/keyboard-fixtures/split-layout.json` is
 * generated from it (SplitLayoutTest).
 *
 * **Where a row is cut.** One rule for every row of every page: a key goes left when its centre
 * is at or before the middle of its row, right otherwise; the page's wide bar (space, or ་ on the
 * Tibetan letters) is cut in two and each half keeps one. That gives:
 *
 * ```
 * English   q w e r t | y u i o p        Tibetan   ྄ ཉ ེ ར ཏ | ཡ ུ ི ོ པ
 *           a s d f g | h j k l                    འ ས ད ང ག | ཧ ཇ ཀ ལ
 *           ⇧ z x c v | b n m ⌫                    ⇧ ཟ ཛ ཅ ཙ | བ ན མ ⌫
 *    123 བོད , space  | space . ⏎              ༡༢༣ 🌐 ␣ ་ | ་ ། ⏎
 * ```
 * The number row, the symbol pages, the Tibetan shift layer and Wylie are cut by the same rule
 * (a row of ten: five and five).
 *
 * **Widths.** Each half-row is stretched to fill its half: its keys keep their proportions and
 * their widths add up to [HALF_UNITS], the same ten units a full row has, so a half is drawn by
 * the code that draws a full row.
 */
object SplitLayout {
    /** The widths of a half-row add up to this (as a full row's do). */
    const val HALF_UNITS = 10.0

    /** The number pad in the middle is never narrower than this, whatever gap the user chose. */
    const val MIN_PAD_PERCENT = 22

    /** The parts of the keyboard's width each half and the middle get; they add up to 1. */
    data class Shares(val half: Float, val middle: Float)

    /** [gapPercent]: the user's "Space between the halves" ([com.kharagedition.yiglychecker.keyboard.core.SplitGap]). */
    fun shares(gapPercent: Int, withNumberPad: Boolean): Shares {
        val middle = if (withNumberPad) maxOf(gapPercent, MIN_PAD_PERCENT) else gapPercent
        return Shares((100 - middle) / 200f, middle / 100f)
    }

    /** A numeric field's number pad in landscape: centred, this share of the width. */
    const val CENTRED_PAD_SHARE = 0.5f

    /** Ids of the middle number pad's keys start with this (they are typed as they are). */
    const val PAD_ID_PREFIX = "mid:"

    private const val EPSILON = 1e-9

    fun split(rows: KeyRows): SplitKeyboard {
        val halves = rows.map(::splitRow)
        return SplitKeyboard(halves.map { it.first }, halves.map { it.second })
    }

    /** One row cut at its middle; see the rule above. */
    fun splitRow(row: List<KeySpec>): Pair<List<KeySpec>, List<KeySpec>> {
        val middle = row.sumOf { it.width } / 2
        val left = ArrayList<KeySpec>()
        val right = ArrayList<KeySpec>()
        var x = 0.0
        for (key in row) {
            val centre = x + key.width / 2
            when {
                key.isBar -> {
                    left.add(key.copy(width = key.width / 2, id = key.id + ":left"))
                    right.add(key.copy(width = key.width / 2, id = key.id + ":right"))
                }
                centre <= middle + EPSILON -> left.add(key)
                else -> right.add(key)
            }
            x += key.width
        }
        return stretch(left) to stretch(right)
    }

    private fun stretch(half: List<KeySpec>): List<KeySpec> {
        val total = half.sumOf { it.width }
        if (total <= 0.0) return half
        return half.map { it.copy(width = it.width * HALF_UNITS / total) }
    }

    /**
     * The number pad in the middle ("Split with number pad"): 1–9, then the 123 ⇄ ༡༢༣ key, 0 and
     * a point. Three columns of a third of the pad's width each.
     *
     * Digits follow the number pad's rule for number fields ([com.kharagedition.yiglychecker.keyboard.core.NumberPad]):
     * on a Tibetan keyboard the pad shows ༡–༠ and the key offers 123 (and back); on an English
     * keyboard it shows 1–0 and the key's slot is empty.
     */
    fun numberPad(keyboardIsTibetan: Boolean, tibetanDigits: Boolean): KeyRows {
        val column = HALF_UNITS / 3
        val tibetan = keyboardIsTibetan && tibetanDigits
        val digits = (if (tibetan) NumberPadLayout.TIBETAN_DIGITS else NumberPadLayout.ASCII_DIGITS)
            .map { KeySpec(it, KeyAction.Text(it), column, id = "$PAD_ID_PREFIX$it") }
        val toggle =
            if (keyboardIsTibetan) KeySpec(
                if (tibetan) NumberPadLayout.TO_ASCII_LABEL else NumberPadLayout.TO_TIBETAN_LABEL,
                KeyAction.ToggleDigits, column, KeyStyle.FUNCTION, id = "${PAD_ID_PREFIX}digits"
            )
            else KeySpec("", KeyAction.Text(""), column, KeyStyle.SPACER, id = "${PAD_ID_PREFIX}empty")
        return listOf(
            digits.subList(0, 3),
            digits.subList(3, 6),
            digits.subList(6, 9),
            listOf(toggle, digits[9], KeySpec(".", KeyAction.Text("."), column, id = "$PAD_ID_PREFIX."))
        )
    }
}
