package com.kharagedition.yiglychecker.data.local

import android.text.InputType
import com.kharagedition.yiglychecker.service.FieldPolicy
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** AND-7: credentials and money apps are off until the user unblocks them. */
class DefaultBlocklistTest {

    private fun mayRead(pkg: String, settings: OverlaySettings) = FieldPolicy.mayRead(
        packageName = pkg,
        ownPackage = "com.kharagedition.yiglychecker",
        isDebug = false,
        blockedPackages = settings.allBlocked,
        isPassword = false,
        inputType = InputType.TYPE_CLASS_TEXT
    )

    @Test
    fun defaultBlocklistContainsPasswordManagersAuthenticatorsBanksAndSettings() {
        for (pkg in listOf(
            "com.x8bit.bitwarden",
            "com.lastpass.lpandroid",
            "com.google.android.apps.authenticator2",
            "com.phonepe.app",
            "com.paypal.android.p2pmobile",
            "com.android.settings",
            "com.android.systemui"
        )) assertTrue(pkg, pkg in DefaultBlocklist.packages)
    }

    @Test
    fun freshInstallBlocksDefaultsButNotOrdinaryApps() {
        val settings = OverlaySettings()
        assertFalse(mayRead("com.x8bit.bitwarden", settings))
        assertFalse(mayRead("com.android.settings", settings))
        assertTrue(mayRead("com.whatsapp", settings))
    }

    @Test
    fun userCanUnblockADefault() {
        val settings = OverlaySettings(unblockedDefaults = setOf("com.phonepe.app"))
        assertTrue(mayRead("com.phonepe.app", settings))
        assertFalse(mayRead("com.x8bit.bitwarden", settings))
    }

    @Test
    fun userBlocksAddToTheDefaults() {
        val settings = OverlaySettings(blockedPackages = setOf("com.whatsapp"))
        assertFalse(mayRead("com.whatsapp", settings))
        assertFalse(mayRead("com.x8bit.bitwarden", settings))
    }
}
