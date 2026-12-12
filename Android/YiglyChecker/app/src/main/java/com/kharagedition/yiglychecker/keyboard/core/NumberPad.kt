package com.kharagedition.yiglychecker.keyboard.core

/** What a number-only field is for, as far as its keys go. */
enum class NumberPadKind(val raw: String) {
    /** A plain number: digits, and `-` / `.` when the field allows a sign or a decimal. */
    NUMBER("number"),
    /** A number password (PIN, M-PIN): digits only, shown as 123 or ༡༢༣, typed as 0–9. */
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
 * Tibetan digits (༠–༩): typed, through a key that switches between 123 and ༡༢༣, only when the
 * keyboard's language is Tibetan and only in number and date fields. A phone field types ASCII
 * digits and has no such key: diallers accept nothing else.
 *
 * A PIN field has the key on every keyboard (the owner's decision, 2026-12-12), for people who read
 * ༡༢༣ more easily, but only the keys' faces change: ༡ still types 1. A PIN is hidden as it is
 * typed and banking apps accept only 0–9, so a Tibetan digit would be a wrong PIN nobody can see.
 *
 * Which digits a number or date pad opens on (the owner's decision, 2026-12-10): Tibetan when the
 * keyboard's language is Tibetan ("Open with: Tibetan" in the keyboard settings, which is also the
 * script last used), with 123 on the key; ASCII otherwise. The key's choice lasts for that field.
 * A standard Android number field drops any digit that is not ASCII, so there the user taps 123.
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

    /**
     * The 123 ⇄ ༡༢༣ key shows: in a PIN field always, elsewhere when the field allows Tibetan digits
     * and the keyboard's language is Tibetan.
     */
    fun showsDigitToggle(keyboardIsTibetan: Boolean): Boolean =
        kind == NumberPadKind.PIN || (allowsTibetanDigits && keyboardIsTibetan)

    /**
     * The pad opens on Tibetan digits: a number or date field on a Tibetan keyboard. Never a PIN or
     * phone field, and never an English keyboard.
     */
    fun opensOnTibetanDigits(keyboardIsTibetan: Boolean): Boolean = allowsTibetanDigits && keyboardIsTibetan

    /** The digits on the keys now: Tibetan only where the key shows and they are the ones chosen. */
    fun showsTibetanDigits(keyboardIsTibetan: Boolean, chosen: Boolean): Boolean =
        chosen && showsDigitToggle(keyboardIsTibetan)

    /** The digits the pad types now: the ones on its keys, except that a PIN is always typed in 0–9. */
    fun typesTibetanDigits(keyboardIsTibetan: Boolean, chosen: Boolean): Boolean =
        allowsTibetanDigits && showsTibetanDigits(keyboardIsTibetan, chosen)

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
