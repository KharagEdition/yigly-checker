package com.kharagedition.yiglychecker.keyboard

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.assistant.CheckSession
import com.kharagedition.yiglychecker.assistant.RewriteMode
import com.kharagedition.yiglychecker.data.repository.DemoAssistantRepository
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardAssistantTabs
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardMetrics
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.YiglyTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The keyboard's ✨ panel must show the results themselves (fix cards, versions, the humanized text,
 * the translation), not only the headers and buttons around them. They once measured at zero height
 * because the panel wrapped the tabs in a vertically scrolling Column.
 */
@RunWith(AndroidJUnit4::class)
class KeyboardAssistantTabsTest {

    @get:Rule
    val compose = createComposeRule()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    @After
    fun tearDown() = scope.cancel()

    /** The panel's room for the tabs today (keys + extra, minus the panel's 14 dp of padding). */
    private val panelHeight = KeyboardMetrics.keysHeight + KeyboardMetrics.assistantExtra - 14.dp

    /** The smallest keys area (English letters with the number row), without the extra height. */
    private val smallHeight = 235.dp

    private fun show(height: Dp, text: String, open: (AssistantController) -> Unit) {
        val repo = DemoAssistantRepository(latencyMillis = 0)
        val session = CheckSession(repo, scope)
        val controller = AssistantController(repo, session, scope, isPaid = { true })
        compose.setContent {
            YiglyTheme(darkTheme = false) {
                BwTheme {
                    Box(Modifier.fillMaxWidth().height(height)) {
                        KeyboardAssistantTabs(controller, onWriteText = { true }, onUpgrade = {}, onClose = {})
                    }
                }
            }
        }
        compose.runOnUiThread {
            session.setText(text)
            open(controller)
        }
    }

    /** Waits for a node showing [text] and checks it is on screen with a real height. */
    private fun assertResultVisible(text: String) {
        compose.waitUntil(5_000) { compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }
        val node = compose.onAllNodesWithText(text, substring = true)[0]
        node.assertIsDisplayed()
        val semantics: SemanticsNode = node.fetchSemanticsNode()
        assertTrue("\"$text\" has no height: ${semantics.size}", semantics.size.height > 0)
    }

    private fun review(height: Dp) {
        show(height, "She dont like teh cat") { it.onSheetOpened(AssistantTab.REVIEW) }
        assertResultVisible("don't")
    }

    private fun rewrite(height: Dp) {
        show(height, "She dont like teh cat") {
            it.onSheetOpened(AssistantTab.REWRITE)
            it.selectRewriteMode(RewriteMode.FORMAL)
        }
        assertResultVisible("[formal 1]")
    }

    private fun humanize(height: Dp) {
        show(height, "Can u help me build my profile") {
            it.onSheetOpened(AssistantTab.HUMANIZE)
            it.runHumanize()
        }
        assertResultVisible("[natural]")
    }

    private fun translate(height: Dp) {
        show(height, "Can u help me build my profile") { it.onSheetOpened(AssistantTab.TRANSLATE) }
        assertResultVisible("[english → tibetan]")
    }

    @Test fun reviewShowsTheFixes() = review(panelHeight)
    @Test fun rewriteShowsTheVersions() = rewrite(panelHeight)
    @Test fun humanizeShowsTheResult() = humanize(panelHeight)
    @Test fun translateShowsTheTranslation() = translate(panelHeight)

    @Test fun reviewShowsTheFixesInTheSmallestPanel() = review(smallHeight)
    @Test fun rewriteShowsTheVersionsInTheSmallestPanel() = rewrite(smallHeight)
    @Test fun humanizeShowsTheResultInTheSmallestPanel() = humanize(smallHeight)
    @Test fun translateShowsTheTranslationInTheSmallestPanel() = translate(smallHeight)
}
