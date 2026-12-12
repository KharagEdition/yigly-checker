package com.kharagedition.yiglychecker.keyboard.core

/**
 * What the field being typed in allows, read from its `EditorInfo.inputType` and `imeOptions`
 * (the keyboard) or `AccessibilityNodeInfo.inputType` (the pill). Plain Kotlin so the rule is
 * unit-tested; the constants are the framework's (`android.text.InputType`, `EditorInfo`).
 *
 * - Password fields (text, web, visible and number passwords): nothing is learned, no suggestions
 *   or autocorrect, and nothing is read for or sent to the server.
 * - `IME_FLAG_NO_PERSONALIZED_LEARNING` (incognito tabs, banking apps): nothing is learned or sent;
 *   suggestions and autocorrect stay.
 * - `TYPE_TEXT_FLAG_NO_SUGGESTIONS` (chat boxes in games, some AI apps): nothing is learned, nothing
 *   is autocorrected and nothing is sent by itself, but the suggestion bar still shows, as on
 *   Samsung's keyboard; its words come from the keyboard's own on-device dictionaries. The flag asks
 *   for no suggestions, it does not mark a secret, so the AI actions work there when the user taps
 *   one ([maySendOnTap]).
 * - Number and phone fields (PINs, one-time codes, card numbers, phone numbers): nothing is
 *   learned or sent, as iOS does for number pads.
 */
data class FieldPrivacy(
    val isPassword: Boolean,
    val noLearning: Boolean,
    val noSuggestions: Boolean,
    /** An email or web address, where a capital first letter is wrong. */
    val isAddress: Boolean = false
) {
    /** Shift may go on by itself at the start of a sentence: a hidden capital makes a wrong password. */
    val mayCapitalize: Boolean get() = !isPassword && !isAddress

    /** Words typed here may be remembered (learned words, the Tibetan personal lexicon). */
    val mayLearn: Boolean get() = !isPassword && !noLearning && !noSuggestions

    /** The suggestion bar may show (on-device only; tapping a word teaches it only when [mayLearn]). */
    val maySuggest: Boolean get() = !isPassword

    /** A typed word may be replaced by the bar's correction when it ends. */
    val mayAutocorrect: Boolean get() = !isPassword && !noSuggestions

    /**
     * The bar may offer to paste what was just copied ([PasteOffer]): not in password fields, nor in
     * incognito, banking or number fields (PINs, one-time codes), where a stray tap could paste
     * something the user did not mean to put there.
     */
    val mayOfferPaste: Boolean get() = !isPassword && !noLearning

    /**
     * A copy seen while this field has the keyboard may go into the 📋 page's history: not while a
     * password or PIN is being typed (the page still shows and pastes what it already holds).
     */
    val mayRecordClipboard: Boolean get() = !isPassword

    /**
     * The field's text may be read and sent without a tap for it: checks while typing, the floating
     * assistant, the rules' uploads.
     */
    val maySend: Boolean get() = mayLearn

    /**
     * The field's text may be read and sent for the check, rewrite or translation the user just
     * tapped for (the ✨ panel and the bar's AI buttons). Never a password, incognito or number field.
     */
    val maySendOnTap: Boolean get() = !isPassword && !noLearning

    companion object {
        val NORMAL = FieldPrivacy(isPassword = false, noLearning = false, noSuggestions = false)

        // android.text.InputType
        const val TYPE_MASK_CLASS = 0x0000000f
        const val TYPE_MASK_VARIATION = 0x00000ff0
        const val TYPE_CLASS_TEXT = 0x00000001
        const val TYPE_CLASS_NUMBER = 0x00000002
        const val TYPE_CLASS_PHONE = 0x00000003
        const val TYPE_TEXT_VARIATION_PASSWORD = 0x00000080
        const val TYPE_TEXT_VARIATION_VISIBLE_PASSWORD = 0x00000090
        const val TYPE_TEXT_VARIATION_WEB_PASSWORD = 0x000000e0
        const val TYPE_TEXT_VARIATION_URI = 0x00000010
        const val TYPE_TEXT_VARIATION_EMAIL_ADDRESS = 0x00000020
        const val TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS = 0x000000d0
        const val TYPE_NUMBER_VARIATION_PASSWORD = 0x00000010
        const val TYPE_TEXT_FLAG_NO_SUGGESTIONS = 0x00080000
        // android.view.inputmethod.EditorInfo
        const val IME_FLAG_NO_PERSONALIZED_LEARNING = 0x01000000

        /** True for every password variation, including a password shown in clear ("show password"). */
        fun isPasswordType(inputType: Int): Boolean {
            val variation = inputType and TYPE_MASK_VARIATION
            return when (inputType and TYPE_MASK_CLASS) {
                TYPE_CLASS_TEXT -> variation == TYPE_TEXT_VARIATION_PASSWORD ||
                    variation == TYPE_TEXT_VARIATION_VISIBLE_PASSWORD ||
                    variation == TYPE_TEXT_VARIATION_WEB_PASSWORD
                TYPE_CLASS_NUMBER -> variation == TYPE_NUMBER_VARIATION_PASSWORD
                else -> false
            }
        }

        private val addressVariations =
            setOf(TYPE_TEXT_VARIATION_URI, TYPE_TEXT_VARIATION_EMAIL_ADDRESS, TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS)

        /** Digits-only fields: PINs, one-time codes, card and phone numbers. */
        fun isNumberType(inputType: Int): Boolean {
            val cls = inputType and TYPE_MASK_CLASS
            return cls == TYPE_CLASS_NUMBER || cls == TYPE_CLASS_PHONE
        }

        fun of(inputType: Int, imeOptions: Int = 0): FieldPrivacy {
            val textClass = (inputType and TYPE_MASK_CLASS) == TYPE_CLASS_TEXT
            return FieldPrivacy(
                isPassword = isPasswordType(inputType),
                noLearning = (imeOptions and IME_FLAG_NO_PERSONALIZED_LEARNING) != 0 || isNumberType(inputType),
                noSuggestions = textClass && (inputType and TYPE_TEXT_FLAG_NO_SUGGESTIONS) != 0,
                isAddress = textClass && (inputType and TYPE_MASK_VARIATION) in addressVariations
            )
        }
    }
}
