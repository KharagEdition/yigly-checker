package com.kharagedition.yiglychecker.keyboard.core

/**
 * The field the Yigly keyboard is typing in right now, for the floating assistant (same process).
 * Accessibility cannot see a field's `imeOptions`, so an incognito field
 * (`IME_FLAG_NO_PERSONALIZED_LEARNING`) looks normal to it; the keyboard can.
 */
object KeyboardField {
    @Volatile
    private var current: Pair<String, FieldPrivacy>? = null

    /** The keyboard started typing in a field of [packageName]. */
    fun started(packageName: String?, privacy: FieldPrivacy) {
        current = packageName?.let { it to privacy }
    }

    /** The keyboard left the field. */
    fun finished() {
        current = null
    }

    /** The keyboard's rules for the field it is in, when that field is in [packageName]. */
    fun privacyFor(packageName: String?): FieldPrivacy? =
        current?.takeIf { packageName != null && it.first == packageName }?.second
}
