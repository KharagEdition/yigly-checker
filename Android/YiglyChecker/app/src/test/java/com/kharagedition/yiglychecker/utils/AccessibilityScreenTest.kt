package com.kharagedition.yiglychecker.utils


import android.provider.Settings
import com.kharagedition.yiglychecker.presentation.components.PopupAccessTap
import com.kharagedition.yiglychecker.service.GrammarAccessibilityService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * The "Yigly pop-up (Accessibility)" entry on Home and in Settings: which settings screen a tap
 * opens, and when Play's disclosure comes first.
 */
class AccessibilityScreenTest {
    /** Stands in for ActivityNotFoundException (a RuntimeException too). */
    private class NoSuchScreen : RuntimeException()

    private val pkg = "com.kharagedition.yiglychecker"
    private val service = "com.kharagedition.yiglychecker.service.GrammarAccessibilityService"

    @Test
    fun android13AndLaterOpenYiglysOwnPage() {
        for (sdk in listOf(33, 34, 35, 36)) {
            val screen = AccessibilityScreen.forYigly(sdk, pkg, service)
            assertEquals("android.settings.ACCESSIBILITY_DETAILS_SETTINGS", screen.action)
            assertEquals("$pkg/$service", screen.component)
        }
    }

    @Test
    fun olderAndroidOpensTheListOfServices() {
        for (sdk in listOf(26, 29, 32)) {
            val screen = AccessibilityScreen.forYigly(sdk, pkg, service)
            assertEquals(Settings.ACTION_ACCESSIBILITY_SETTINGS, screen.action)
            assertNull(screen.component)
        }
    }

    /** The component must name the service the manifest declares, or the page opens on nothing. */
    @Test
    fun componentIsTheServiceInTheManifest() {
        assertEquals(service, GrammarAccessibilityService::class.java.name)
        val manifest = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
            .newDocumentBuilder().parse(File("src/main/AndroidManifest.xml")).documentElement
        val services = manifest.getElementsByTagName("service")
        val names = (0 until services.length).map {
            (services.item(it) as Element).getAttributeNS("http://schemas.android.com/apk/res/android", "name")
        }
        assertEquals(true, ".service.GrammarAccessibilityService" in names)
    }

    @Test
    fun opensTheWantedScreenWhenThePhoneHasIt() {
        val wanted = AccessibilityScreen.forYigly(34, pkg, service)
        val started = mutableListOf<AccessibilityScreen>()
        assertEquals(wanted, AccessibilityScreen.open(wanted) { started += it })
        assertEquals(listOf(wanted), started)
    }

    @Test
    fun fallsBackToTheListWhenThePhoneHasNoPageForOneService() {
        val wanted = AccessibilityScreen.forYigly(34, pkg, service)
        for (error in listOf(NoSuchScreen(), SecurityException("not exported"))) {
            val started = mutableListOf<AccessibilityScreen>()
            val opened = AccessibilityScreen.open(wanted) {
                started += it
                if (it.component != null) throw error
            }
            assertEquals(AccessibilityScreen.LIST, opened)
            assertEquals(listOf(wanted, AccessibilityScreen.LIST), started)
        }
    }

    @Test
    fun aPhoneWithoutTheListStillFailsLoudly() {
        assertThrows(NoSuchScreen::class.java) {
            AccessibilityScreen.open(AccessibilityScreen.LIST) { throw NoSuchScreen() }
        }
    }

    @Test
    fun turningOnAsksConsentFirstTurningOffDoesNot() {
        assertEquals(PopupAccessTap.ASK_CONSENT, PopupAccessTap.whenPopupIs(on = false))
        assertEquals(PopupAccessTap.OPEN_SETTINGS, PopupAccessTap.whenPopupIs(on = true))
    }
}
