package com.kharagedition.yiglychecker.presentation

import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.data.repository.LanguageRepository
import com.kharagedition.yiglychecker.keyboard.core.AiAction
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

    /** The picker says "95 languages · Beta": keep the list and the line in step. */
    @Test
    fun languagePickerOffers95Languages() {
        assertEquals(95, LanguageRepository.search("").size)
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
        assertEquals("95 languages · Beta", en["a_translate_languages"])

        assertEquals("ཚོད་ལྟའི་པར་གཞི།", bo["beta_label"])
        assertTrue("Tibetan beta_cd keeps the feature name", bo["beta_cd"]!!.contains("%1\$s"))
        assertTrue("Tibetan line says 95", bo["a_translate_languages"]!!.contains("༩༥"))
    }
}
