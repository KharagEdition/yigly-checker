package com.kharagedition.yiglychecker.service

import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy

/**
 * Whether the accessibility service may read a text field at all: its text is copied into the
 * check session (and sent when "check while typing" is on) only when this says yes. Plain Kotlin
 * so the rule is unit-tested; the service passes the node's fields.
 *
 * The field rules are the keyboard's [FieldPrivacy] (`maySend`), so the floating assistant and the
 * keyboard never disagree about a field:
 * - Password fields: `isPassword`, or a password `inputType` (also a password switched to "show").
 * - No-suggestion fields (`TYPE_TEXT_FLAG_NO_SUGGESTIONS`) and number/phone fields (PINs, one-time
 *   codes, card numbers).
 * - Incognito fields: accessibility cannot see `imeOptions`, so when the Yigly keyboard is typing
 *   in the same app it passes its own reading of the field ([keyboardPrivacy]).
 * - Fields whose view id names a secret (one-time code, CVV, card number, PIN).
 * - Blocked apps: the user's (pill dropped on the X) and the default list of password managers,
 *   authenticators, banking apps and credential screens, and any other app whose name says bank
 *   or payments: never read, not only "no pill". The service passes [blocked]
 *   (`OverlaySettings.isBlocked`); [blockedPackages] alone is the plain list.
 * - Yigly's own screens: never read in release builds (debug builds allow them for testing).
 */
object FieldPolicy {
    fun mayRead(
        packageName: String?,
        ownPackage: String,
        isDebug: Boolean,
        blockedPackages: Set<String>,
        isPassword: Boolean,
        inputType: Int,
        viewId: String? = null,
        keyboardPrivacy: FieldPrivacy? = null,
        blocked: (String) -> Boolean = { it in blockedPackages }
    ): Boolean {
        if (isPassword || !FieldPrivacy.of(inputType).maySend) return false
        if (keyboardPrivacy != null && !keyboardPrivacy.maySend) return false
        if (isSecretViewId(viewId)) return false
        if (packageName == null) return true
        if (blocked(packageName)) return false
        return isDebug || packageName != ownPackage
    }

    private val SECRET_ID = Regex("(^|[^a-z])(otp|cvv|cvc|cvn|pin|pincode|passcode|one_?time_?(code|password)|card_?number|cc_?number|credit_?card)($|[^a-z])")

    /** A view id such as `com.bank:id/otp_input` or `card_number`; the part after `:id/` is checked. */
    fun isSecretViewId(viewId: String?): Boolean {
        val name = viewId?.substringAfter(":id/")?.lowercase() ?: return false
        return SECRET_ID.containsMatchIn(name)
    }
}
