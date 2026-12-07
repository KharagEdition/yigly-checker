package com.kharagedition.yiglychecker.presentation.screens.profile.help

import com.kharagedition.yiglychecker.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Help and support's Premium questions (docs/design/KEYBOARD-FEATURE-PLAN.md, H3). The answers are
 * promises to paying users, so their wording is checked here: never "unlimited", the fair-use number,
 * payments by Google Play, Restore purchase after signing in with the same account.
 */
class SubscriptionFaqTest {

    private val res = listOf(File("src/main/res"), File("app/src/main/res")).first { it.isDirectory }

    private fun strings(dir: String): Map<String, String> {
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(File(res, "$dir/strings_help.xml")).documentElement
        val nodes = root.getElementsByTagName("string")
        return (0 until nodes.length).associate {
            val el = nodes.item(it) as Element
            el.getAttribute("name") to el.textContent.trim()
        }
    }

    private val en by lazy { strings("values") }
    private val bo by lazy { strings("values-bo") }

    @Test
    fun premiumHasTheFivePlannedQuestionsInOrder() {
        assertEquals(
            listOf(
                R.string.h_faq_includes_q, R.string.h_faq_payment_q, R.string.h_faq_desktop_q,
                R.string.h_faq_change_plan_q, R.string.h_faq_restore_q,
            ),
            HelpFaq.premium.map { it.question },
        )
        val all = HelpFaq.general + HelpFaq.premium
        assertEquals("a question is listed twice", all.size, all.map { it.question }.toSet().size)
    }

    @Test
    fun neverPromisesUnlimitedAndStatesTheFairUseLimit() {
        en.forEach { (k, v) -> assertFalse("$k says unlimited", v.contains("unlimited", ignoreCase = true)) }
        assertTrue(en.getValue("h_faq_includes_a").contains("25,000 AI words every 5 hours"))
        // The Tibetan answer keeps the same number.
        assertTrue(bo.getValue("h_faq_includes_a").contains("25,000"))
    }

    @Test
    fun paymentsAreByGooglePlay() {
        assertTrue(en.getValue("h_faq_payment_a").contains("Google Play"))
        assertTrue(bo.getValue("h_faq_payment_a").contains("Google Play"))
    }

    @Test
    fun restoreSaysSameAccountThenRestorePurchase() {
        val a = en.getValue("h_faq_restore_a")
        assertTrue(a.contains("same account"))
        assertTrue(a.indexOf("same account") < a.indexOf("Restore purchase"))
    }

    @Test
    fun desktopAnswerClaimsOnlyWhatIsShared() {
        // Settings and history do not sync between apps; only account, plan and dictionary are shared.
        val a = en.getValue("h_faq_desktop_a")
        assertTrue(a.contains("account, plan and personal dictionary are the same everywhere"))
        assertFalse(a.contains("sync", ignoreCase = true))
        assertFalse("no Mac app yet", a.contains("Mac"))
    }

    @Test
    fun everyHelpStringHasATibetanValue() {
        assertEquals(en.keys, bo.keys)
    }
}
