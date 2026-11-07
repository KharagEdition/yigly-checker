package com.kharagedition.yiglychecker.service

import android.text.InputType
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FieldPolicyTest {
    private val own = "com.kharagedition.yiglychecker"
    private val text = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE

    private fun mayRead(
        pkg: String? = "com.whatsapp",
        isDebug: Boolean = false,
        blocked: Set<String> = emptySet(),
        isPassword: Boolean = false,
        inputType: Int = text
    ) = FieldPolicy.mayRead(pkg, own, isDebug, blocked, isPassword, inputType)

    @Test
    fun ordinaryFieldInAnotherAppIsRead() {
        assertTrue(mayRead())
        assertTrue(mayRead(pkg = null))
    }

    @Test
    fun blockedPackageIsNeverRead() {
        assertFalse(mayRead(blocked = setOf("com.whatsapp")))
        assertFalse(mayRead(blocked = setOf("com.whatsapp"), isDebug = true))
        assertTrue(mayRead(blocked = setOf("com.other")))
    }

    @Test
    fun ownAppIsReadOnlyInDebugBuilds() {
        assertFalse(mayRead(pkg = own))
        assertTrue(mayRead(pkg = own, isDebug = true))
    }

    @Test
    fun passwordFlagIsNeverRead() {
        assertFalse(mayRead(isPassword = true))
    }

    @Test
    fun visiblePasswordIsNeverRead() {
        // "Show password" switches the field to VISIBLE_PASSWORD and the node reports isPassword == false.
        assertFalse(mayRead(inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD))
        assertFalse(mayRead(inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD))
        assertFalse(mayRead(inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD))
    }
}
