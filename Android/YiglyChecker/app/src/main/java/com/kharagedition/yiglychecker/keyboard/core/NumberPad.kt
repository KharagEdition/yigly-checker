package com.kharagedition.yiglychecker.keyboard.core

/** What a number-only field is for, as far as its keys go. */
enum class NumberPadKind(val raw: String) {
    /** A plain number: digits, and `-` / `.` when the field allows a sign or a decimal. */
    NUMBER("number"),
    /** A number password (PIN, M-PIN): digits only. */
    PIN("pin"),
    /** A phone number: the dial pad's digits with `*`, `#`, `+`, `-`, `,` (pause) and `;` (wait). */
    PHONE("phone"),
    /** A date or a time: digits with `/`, `-`, `:` and `.`. */
    DATETIME("datetime")
}

/**
 * The phone-style number pad a field gets instead of the letters, read from its
 * `EditorInfo.inputType`. Plain Kotlin so the rule is unit-tested; the constants are the
 * framework's (`android.text.InputType`).
 *
 * - `TYPE_CLASS_NUMBER`: [NumberPadKind.NUMBER]; `-` only with `TYPE_NUMBER_FLAG_SIGNED`, `.` only
 *   with `TYPE_NUMBER_FLAG_DECIMAL`. With `TYPE_NUMBER_VARIATION_PASSWORD` it is a
 *   [NumberPadKind.PIN]: digits only, whatever the flags say.
 * - `TYPE_CLASS_PHONE`: [NumberPadKind.PHONE].
 * - `TYPE_CLASS_DATETIME` (any variation): [NumberPadKind.DATETIME].
 * - Every other class (text, and fields that state no type): no pad, the usual keyboard.
 *
 * Tibetan digits (༠–༩): offered, through a key that switches between 123 and ༡༢༣, only when the
 * keyboard's language is Tibetan and only in number and date fields. PIN and phone fields always
 * type ASCII digits and have no such key: banking apps and diallers accept nothing else. The pad
 * opens on ASCII digits in every field, because most number fields filter out any other digit and
 * a pad whose keys type nothing looks broken; ༡༢༣ is one tap away where the field takes them.
 */
data class NumberPad(
    val kind: NumberPadKind,
    /** The field takes a leading minus. Only ever true for [NumberPadKind.NUMBER]. */
    val signed: Boolean = false,
    /** The field takes a decimal point. Only ever true for [NumberPadKind.NUMBER]. */
    val decimal: Boolean = false
) {
    /** Tibetan digits may be typed here at all (never in PIN and phone fields). */
    val allowsTibetanDigits: Boolean
        get() = kind == NumberPadKind.NUMBER || kind == NumberPadKind.DATETIME

    /** The 123 ⇄ ༡༢༣ key shows: the field allows Tibetan digits and the keyboard's language is Tibetan. */
    fun showsDigitToggle(keyboardIsTibetan: Boolean): Boolean = allowsTibetanDigits && keyboardIsTibetan

    /** The digits the pad types now: Tibetan only where the key shows and the user chose them. */
    fun typesTibetanDigits(keyboardIsTibetan: Boolean, chosen: Boolean): Boolean =
        chosen && showsDigitToggle(keyboardIsTibetan)

    companion object {
        // android.text.InputType
        const val TYPE_MASK_CLASS = 0x0000000f
        const val TYPE_MASK_VARIATION = 0x00000ff0
        const val TYPE_CLASS_NUMBER = 0x00000002
        const val TYPE_CLASS_PHONE = 0x00000003
        const val TYPE_CLASS_DATETIME = 0x00000004
        const val TYPE_NUMBER_VARIATION_PASSWORD = 0x00000010
        const val TYPE_NUMBER_FLAG_SIGNED = 0x00001000
        const val TYPE_NUMBER_FLAG_DECIMAL = 0x00002000

        /** The pad for a field of [inputType], or null when the field keeps the usual keyboard. */
        fun of(inputType: Int): NumberPad? = when (inputType and TYPE_MASK_CLASS) {
            TYPE_CLASS_NUMBER ->
                if ((inputType and TYPE_MASK_VARIATION) == TYPE_NUMBER_VARIATION_PASSWORD) NumberPad(NumberPadKind.PIN)
                else NumberPad(
                    NumberPadKind.NUMBER,
                    signed = (inputType and TYPE_NUMBER_FLAG_SIGNED) != 0,
                    decimal = (inputType and TYPE_NUMBER_FLAG_DECIMAL) != 0
                )
            TYPE_CLASS_PHONE -> NumberPad(NumberPadKind.PHONE)
            TYPE_CLASS_DATETIME -> NumberPad(NumberPadKind.DATETIME)
            else -> null
        }
    }
}
