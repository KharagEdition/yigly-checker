package com.kharagedition.yiglychecker.service

import android.text.InputType
import com.kharagedition.yiglychecker.data.local.DefaultBlocklist
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.service.ScreenPolicy.Focus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The pill on a bank's "Enter M-PIN" screen (owner's report, 2026-12-10): no pill and nothing read
 * in bank and payment apps, on a screen that shows a password or PIN field, or when the app in
 * front is not the app the last text field was read in.
 */
class ScreenPolicyTest {
    private val settings = OverlaySettings()
    private val gpay = "com.google.android.apps.nbu.paisa.user"

    private fun allows(
        foreground: String? = "com.whatsapp",
        fieldPackage: String? = "com.whatsapp",
        focus: Focus = Focus.READABLE,
        passwordOnScreen: Boolean = false,
        s: OverlaySettings = settings
    ) = ScreenPolicy.allows(foreground, fieldPackage, focus, passwordOnScreen, s::isBlocked)

    @Test
    fun ordinaryFieldInTheAppInFrontIsAllowed() {
        assertTrue(allows())
        // The window could not be read: the field rules alone decide.
        assertTrue(allows(foreground = null))
        assertTrue(allows(foreground = null, focus = Focus.NONE))
        // The field is known from its focus event, though it cannot be found again.
        assertTrue(allows(focus = Focus.NONE))
    }

    @Test
    fun paymentAppInFrontHidesThePillWhateverHasFocus() {
        for (pkg in listOf(gpay, "com.phonepe.app", "net.one97.paytm", "in.org.npci.upiapp", "com.sbi.lotusintouch", "com.csam.icici.bank.imobile")) {
            for (focus in Focus.values()) {
                assertFalse("$pkg $focus", allows(foreground = pkg, fieldPackage = pkg, focus = focus))
                // Regression: the last field read was in the chat app before.
                assertFalse("$pkg $focus", allows(foreground = pkg, fieldPackage = "com.whatsapp", focus = focus))
            }
        }
    }

    /** Regression: a PIN pad the bank draws itself is no text field, so the app before stayed "current". */
    @Test
    fun appInFrontThatIsNotTheFieldsAppHidesThePill() {
        assertFalse(allows(foreground = "com.unlisted.app", fieldPackage = "com.whatsapp", focus = Focus.NONE))
        // A field found in the app in front is that app's: allowed again.
        assertTrue(allows(foreground = "com.unlisted.app", fieldPackage = "com.unlisted.app", focus = Focus.READABLE))
    }

    @Test
    fun screenWithAPasswordFieldHidesThePillInEveryField() {
        assertFalse(allows(passwordOnScreen = true))
        assertFalse(allows(passwordOnScreen = true, focus = Focus.NONE))
    }

    @Test
    fun refusedFieldHidesThePill() {
        assertFalse(allows(focus = Focus.REFUSED))
    }

    @Test
    fun userBlockedAppInFrontHidesThePill() {
        val s = OverlaySettings(blockedPackages = setOf("com.whatsapp"))
        assertFalse(allows(s = s))
    }

    // ── Bank and payment apps by name ────────────────────────────────────

    @Test
    fun unlistedBankAndPaymentAppsAreBlockedByName() {
        for (pkg in listOf(
            "com.examplebank.mobile",
            "com.hdfcbank.android.now",
            "in.co.somebank.netbanking",
            "com.example.upi",
            "com.upi.axispay",
            "com.amazonpay.app",
            "com.example.pay",
            "com.payu.merchant",
            "com.example.mywallet",
            "com.example.mpin",
            "com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge",
            "com.Example_Bank.app"
        )) {
            assertFalse("listed: $pkg", pkg in DefaultBlocklist.packages)
            assertTrue(pkg, DefaultBlocklist.blocksByName(pkg))
            assertTrue(pkg, settings.isBlocked(pkg))
            assertFalse(pkg, mayRead(pkg, settings))
        }
    }

    @Test
    fun ordinaryAppsAreNotBlockedByName() {
        for (pkg in listOf(
            "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "com.google.android.gm",
            "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.instagram.android",
            "com.facebook.orca", "com.facebook.katana", "com.twitter.android", "com.linkedin.android",
            "com.snapchat.android", "com.discord", "com.Slack", "com.microsoft.teams",
            "com.microsoft.office.outlook", "com.microsoft.office.word", "com.google.android.keep",
            "com.google.android.apps.docs.editors.docs", "com.android.chrome", "org.mozilla.firefox",
            "com.google.android.youtube", "com.spotify.music", "com.netflix.mediaclient",
            "com.amazon.mShop.android.shopping", "com.flipkart.android", "in.swiggy.android",
            "com.application.zomato", "com.ubercab", "com.truecaller", "org.thoughtcrime.securesms",
            "com.google.android.apps.playconsole", "com.android.vending", "com.reddit.frontpage",
            "com.notion.id", "com.openai.chatgpt", "com.anthropic.claude", "com.tencent.mm",
            "jp.naver.line.android", "com.viber.voip", "com.kharagedition.yiglychecker"
        )) {
            assertFalse(pkg, DefaultBlocklist.blocksByName(pkg))
            assertFalse(pkg, settings.isBlocked(pkg))
        }
    }

    /** A listed app follows the list, so the user's unblock of it still works; a name match cannot be unblocked. */
    @Test
    fun listedAppsFollowTheListNotTheName() {
        assertTrue(settings.isBlocked("net.one97.paytm"))
        assertFalse(DefaultBlocklist.blocksByName("net.one97.paytm"))
        val unblocked = OverlaySettings(unblockedDefaults = setOf("net.one97.paytm", "com.examplebank.mobile"))
        assertFalse(unblocked.isBlocked("net.one97.paytm"))
        assertTrue(unblocked.isBlocked("com.examplebank.mobile"))
    }

    @Test
    fun indianPaymentAndBankAppsAreListed() {
        for (pkg in listOf(
            gpay, "com.phonepe.app", "net.one97.paytm", "in.org.npci.upiapp", "com.sbi.lotusintouch",
            "com.csam.icici.bank.imobile", "com.axis.mobile", "com.dreamplug.androidapp", "com.mobikwik_new",
            "com.google.android.apps.walletnfcrel", "com.samsung.android.spay", "com.Version1"
        )) assertTrue(pkg, pkg in DefaultBlocklist.packages)
    }

    private fun mayRead(pkg: String, s: OverlaySettings) = FieldPolicy.mayRead(
        packageName = pkg,
        ownPackage = "com.kharagedition.yiglychecker",
        isDebug = false,
        blockedPackages = emptySet(),
        isPassword = false,
        inputType = InputType.TYPE_CLASS_TEXT,
        blocked = s::isBlocked
    )

    // ── Looking for a password field ─────────────────────────────────────

    private class Node(val password: Boolean = false, vararg val children: Node) {
        var asked = false
        var released = false
    }

    private fun scan(root: Node, limit: Int = ScreenPolicy.SCAN_LIMIT) = ScreenPolicy.hasPasswordField(
        root = root,
        childCount = { it.children.size },
        child = { n, i -> n.children[i] },
        isPassword = { it.asked = true; it.password },
        release = { it.released = true },
        limit = limit
    )

    @Test
    fun findsAPasswordFieldAnywhereInTheWindow() {
        val pin = Node(password = true)
        val root = Node(false, Node(false, Node()), Node(false, Node(false, pin)))
        assertTrue(scan(root))
        assertFalse(scan(Node(false, Node(), Node(false, Node()))))
        assertTrue(scan(Node(password = true)))
    }

    @Test
    fun everyChildObtainedIsReleasedButNotTheRoot() {
        val a = Node(false, Node(), Node())
        val b = Node(password = true)
        val c = Node(false, Node())
        val root = Node(false, a, b, c)
        assertTrue(scan(root))
        assertFalse(root.released)
        for (n in listOf(a, b, c)) assertTrue(n.released)
        for (n in a.children) assertTrue(n.released)
        // Nothing is asked of a node after the answer is known.
        assertFalse(c.asked)
    }

    @Test
    fun looksAtNoMoreThanTheLimit() {
        val nodes = List(50) { Node() }
        val pin = Node(password = true)
        val root = Node(false, *nodes.toTypedArray(), pin)
        assertFalse(scan(root, limit = 10))
        assertEquals(9, nodes.count { it.asked })
        assertFalse(pin.asked)
        assertTrue(pin.released)
        assertTrue(scan(root, limit = 100))
    }

    // ── The window root lookAtScreen gets (AI review of release PR #529) ────────

    @Test
    fun theRootIsRecycledBeforeAndroid13Only() {
        assertTrue(ScreenPolicy.needsRecycle(26))
        assertTrue(ScreenPolicy.needsRecycle(32))
        assertFalse(ScreenPolicy.needsRecycle(33))
        assertFalse(ScreenPolicy.needsRecycle(36))
    }

    @Test
    fun withRootReleasesTheRootAfterUseOnOlderAndroid() {
        val released = mutableListOf<String>()
        val answer = ScreenPolicy.withRoot("root", sdkInt = 32, release = { released += it }) { root ->
            assertTrue(released.isEmpty()) // still usable inside the block
            root?.length
        }
        assertEquals(4, answer)
        assertEquals(listOf("root"), released)
    }

    @Test
    fun withRootLeavesTheRootAloneFromAndroid13() {
        val released = mutableListOf<String>()
        ScreenPolicy.withRoot("root", sdkInt = 33, release = { released += it }) { it }
        assertTrue(released.isEmpty())
    }

    @Test
    fun withRootReleasesWhenTheBlockThrowsAndSkipsANullRoot() {
        val released = mutableListOf<String>()
        try {
            ScreenPolicy.withRoot("root", sdkInt = 28, release = { released += it }) { error("could not read") }
        } catch (_: IllegalStateException) {
        }
        assertEquals(listOf("root"), released)

        val none: String? = null
        assertEquals(null, ScreenPolicy.withRoot(none, sdkInt = 28, release = { released += it }) { it })
        assertEquals(1, released.size)
    }
}
