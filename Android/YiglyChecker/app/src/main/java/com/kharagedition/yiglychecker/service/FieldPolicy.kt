package com.kharagedition.yiglychecker.service

import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy

/**
 * Whether the accessibility service may read a text field at all: its text is copied into the
 * check session (and sent when "check while typing" is on) only when this says yes. Plain Kotlin
 * so the rule is unit-tested; the service passes the node's fields.
 *
 * - Blocked apps: the user's (pill dropped on the X) and the default list of password managers,
 *   authenticators, banking apps and credential screens: never read, not only "no pill".
 * - Yigly's own screens: never read in release builds (debug builds allow them for testing).
 * - Password fields: `isPassword`, or a password `inputType` — which also covers a password the
 *   user switched to "show", where the framework reports `isPassword == false`.
 */
object FieldPolicy {
    fun mayRead(
        packageName: String?,
        ownPackage: String,
        isDebug: Boolean,
        blockedPackages: Set<String>,
        isPassword: Boolean,
        inputType: Int
    ): Boolean {
        if (isPassword || FieldPrivacy.isPasswordType(inputType)) return false
        if (packageName == null) return true
        if (packageName in blockedPackages) return false
        return isDebug || packageName != ownPackage
    }
}
