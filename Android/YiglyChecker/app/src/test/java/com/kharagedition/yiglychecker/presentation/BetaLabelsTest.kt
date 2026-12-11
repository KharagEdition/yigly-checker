package com.kharagedition.yiglychecker.presentation

import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.data.repository.LanguageRepository
import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.keyboard.core.AiBar
import com.kharagedition.yiglychecker.presentation.components.isBeta
import com.kharagedition.yiglychecker.presentation.screens.home.QuickTool
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

/**
 * The Beta pill: every AI feature that is still being improved (Rewrite / tone, Reply, Humanize,
 * Translate, More) carries it; grammar and spelling checking (Review / Check) never does.
 * The same rule drives the assistant sheet tabs, the keyboard's ✨ panel tabs and AI bar buttons,
 * the Home tiles and the editor toolbar.
 */
class BetaLabelsTest {

    @Test
    fun reviewTabIsNotBeta() {
        assertFalse(AssistantTab.REVIEW.isBeta)
    }

    @Test
    fun everyOtherAssistantTabIsBeta() {
        val beta = AssistantTab.entries.filter { it.isBeta }
        assertEquals(
            listOf(AssistantTab.REWRITE, AssistantTab.REPLY, AssistantTab.HUMANIZE, AssistantTab.TRANSLATE, AssistantTab.MORE),
            beta,
        )
    }

    @Test
    fun keyboardCheckButtonIsNotBetaTheOthersAre() {
        assertFalse(AiAction.CHECK.isBeta)
        assertTrue(AiAction.REWRITE.isBeta)
        assertTrue(AiAction.HUMANIZE.isBeta)
        assertTrue(AiAction.TRANSLATE.isBeta)
    }

    @Test
    fun homeCheckTileIsNotBetaTheOthersAre() {
        assertFalse(QuickTool.CHECK.isBeta)
        assertTrue(QuickTool.TONE.isBeta)
        assertTrue(QuickTool.TRANSLATE.isBeta)
        assertTrue(QuickTool.HUMANIZE.isBeta)
    }

    /**
     * The picker says "95 languages · Beta". The number is the list's own size, put into the
     * string's placeholder, so the line cannot drift from the list; 95 is what the website says too.
     */
    @Test
    fun languagePickerOffers95Languages() {
        assertEquals(95, LanguageRepository.getSupportedLanguages().size)
        assertEquals(LanguageRepository.getSupportedLanguages().size, LanguageRepository.search("").size)
    }

    /** No number is written into the line itself: it would go stale when a language is added. */
    @Test
    fun languageLineTakesTheCountAsAPlaceholder() {
        for (dir in listOf("values", "values-bo")) {
            val line = strings(dir).getValue("a_translate_languages")
            assertTrue("$dir: $line", line.contains("%1\$s"))
            assertFalse("$dir: $line", line.replace("%1\$s", "").any { it.isDigit() })
        }
    }

    /** The Tibetan pill is wide: named AI-bar buttons need more room before their names show. */
    @Test
    fun keyboardBarCountsTheWiderTibetanPill() {
        assertTrue(AiBar.BETA_PILL_DP_TIBETAN > 2 * AiBar.BETA_PILL_DP)
        // Three buttons, two of them beta (Check, Rewrite, Translate: the default bar).
        val english = 330 + 3 * 70 + 2 * AiBar.BETA_PILL_DP
        assertTrue(AiBar.labelsFit(english, 3, 2, AiBar.BETA_PILL_DP))
        assertFalse(AiBar.labelsFit(english - 1, 3, 2, AiBar.BETA_PILL_DP))
        // The same screen is too narrow for the Tibetan pills: icons only, no cut-off pill.
        assertFalse(AiBar.labelsFit(english, 3, 2, AiBar.BETA_PILL_DP_TIBETAN))
        assertTrue(AiBar.labelsFit(330 + 3 * 70 + 2 * AiBar.BETA_PILL_DP_TIBETAN, 3, 2, AiBar.BETA_PILL_DP_TIBETAN))
        // No beta button (Check alone): the pill width does not matter.
        assertTrue(AiBar.labelsFit(400, 1, 0, AiBar.BETA_PILL_DP_TIBETAN))
    }

    private val res = listOf(File("src/main/res"), File("app/src/main/res")).first { it.isDirectory }

    private fun strings(dir: String): Map<String, String> {
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(File(res, "$dir/strings_assistant.xml")).documentElement
        val nodes = root.getElementsByTagName("string")
        return (0 until nodes.length).associate { i ->
            val el = nodes.item(i) as Element
            el.getAttribute("name") to el.textContent.trim()
        }
    }

    @Test
    fun betaStringsExistInEnglishAndTibetan() {
        val en = strings("values")
        val bo = strings("values-bo")
        assertEquals("Beta", en["beta_label"])
        assertEquals("%1\$s, beta", en["beta_cd"])
        assertEquals("%1\$s languages · Beta", en["a_translate_languages"])

        assertEquals("ཚོད་ལྟའི་པར་གཞི།", bo["beta_label"])
        assertTrue("Tibetan beta_cd keeps the feature name", bo["beta_cd"]!!.contains("%1\$s"))
        assertTrue("Tibetan line keeps the count", bo["a_translate_languages"]!!.contains("%1\$s"))
    }
}
