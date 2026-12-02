package com.kharagedition.yiglychecker.keyboard

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.assistant.CheckSession
import com.kharagedition.yiglychecker.assistant.dictionary.BundleDictionaryEngine
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.dictionary.DictionaryRemote
import com.kharagedition.yiglychecker.data.dictionary.MemoryDictionaryStore
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.data.dictionary.RemoteResult
import com.kharagedition.yiglychecker.data.repository.DemoAssistantRepository
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardAssistantTabs
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.YiglyTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** "Add to dictionary" on a card in the keyboard's panel (the same ReviewTab the app's sheet uses). */
@RunWith(AndroidJUnit4::class)
class DictionaryCardTest {

    @get:Rule
    val compose = createComposeRule()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    @After
    fun tearDown() = scope.cancel()

    private object Offline : DictionaryRemote {
        override suspend fun get(since: Long?) = RemoteResult.Failed(retry = true)
        override suspend fun update(add: List<String>, remove: List<String>, since: Long?) = RemoteResult.Failed(retry = true)
    }

    @Test
    fun addingTheCardsWordTakesTheCardAwayAndOffersUndo() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val dictionary = PersonalDictionary(
            store = MemoryDictionaryStore(),
            engine = BundleDictionaryEngine(TibetanRules.shared(context)),
            remote = Offline,
            signedIn = { false },
            scope = scope
        )
        val repo = DemoAssistantRepository(latencyMillis = 0)
        val session = CheckSession(repo, scope, dictionary = dictionary)
        val controller = AssistantController(repo, session, scope, isPaid = { true })
        compose.setContent {
            YiglyTheme(darkTheme = false) {
                BwTheme {
                    Box(Modifier.fillMaxWidth().height(320.dp)) {
                        KeyboardAssistantTabs(controller, onWriteText = { true }, onUpgrade = {}, onClose = {})
                    }
                }
            }
        }
        compose.runOnUiThread {
            session.setText("I like teh cat")
            controller.onSheetOpened(AssistantTab.REVIEW)
        }
        compose.waitUntil(5_000) { compose.onAllNodesWithText("Add to dictionary").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Add to dictionary").performClick()
        compose.waitUntil(5_000) { compose.onAllNodesWithText("Added “teh”").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(listOf("teh"), dictionary.list.value)
        compose.onNodeWithText("Undo").performClick()
        compose.waitUntil(5_000) { dictionary.list.value.isEmpty() }
    }
}
