package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.keyboard.core.AiAction.CHECK
import com.kharagedition.yiglychecker.keyboard.core.AiAction.HUMANIZE
import com.kharagedition.yiglychecker.keyboard.core.AiAction.REWRITE
import com.kharagedition.yiglychecker.keyboard.core.AiAction.TRANSLATE
import com.kharagedition.yiglychecker.keyboard.core.AiBar
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import org.junit.Assert.assertEquals
import org.junit.Test

/** A3: choosing and ordering the AI buttons (saved ordered list; the same order leads the ✨ panel). */
class AiButtonsChoiceTest {

    @Test
    fun othersAreTheActionsNotInTheBarInPanelOrder() {
        assertEquals(listOf(HUMANIZE), AiBar.others(listOf(CHECK, REWRITE, TRANSLATE)))
        assertEquals(AiAction.entries.toList(), AiBar.others(emptyList()))
    }

    @Test
    fun addAppendsUpToTheLimit() {
        assertEquals(listOf(TRANSLATE, HUMANIZE), AiBar.add(listOf(TRANSLATE), HUMANIZE))
        val full = listOf(CHECK, REWRITE, TRANSLATE)
        assertEquals(full, AiBar.add(full, HUMANIZE))
        assertEquals(listOf(CHECK), AiBar.add(listOf(CHECK), CHECK))
    }

    @Test
    fun removeTakesOneOut() {
        assertEquals(listOf(CHECK, TRANSLATE), AiBar.remove(listOf(CHECK, REWRITE, TRANSLATE), REWRITE))
        assertEquals(emptyList<AiAction>(), AiBar.remove(listOf(CHECK), CHECK))
    }

    @Test
    fun moveReorders() {
        val list = listOf(CHECK, REWRITE, TRANSLATE)
        assertEquals(listOf(REWRITE, CHECK, TRANSLATE), AiBar.move(list, 0, 1))
        assertEquals(listOf(TRANSLATE, CHECK, REWRITE), AiBar.move(list, 2, 0))
        assertEquals(listOf(REWRITE, TRANSLATE, CHECK), AiBar.move(list, 0, 2))
    }

    @Test
    fun moveOutOfRangeChangesNothing() {
        val list = listOf(CHECK, REWRITE)
        assertEquals(list, AiBar.move(list, 0, 5))
        assertEquals(list, AiBar.move(list, -1, 0))
        assertEquals(list, AiBar.move(list, 1, 1))
    }

    @Test
    fun panelTabsLeadWithTheUsersOrder() {
        assertEquals(listOf(TRANSLATE, CHECK, REWRITE, HUMANIZE), AiBar.panelOrder(listOf(TRANSLATE, CHECK)))
        assertEquals(listOf(CHECK, REWRITE, HUMANIZE, TRANSLATE), AiBar.panelOrder(emptyList()))
    }

    @Test
    fun theChoiceIsSavedInOrder() {
        val store = freshStore()
        var chosen = KeyboardSettings(store).aiButtons
        chosen = AiBar.remove(chosen, REWRITE)
        chosen = AiBar.add(chosen, HUMANIZE)
        chosen = AiBar.move(chosen, 2, 0)
        KeyboardSettings(store).aiButtons = chosen
        assertEquals(listOf(HUMANIZE, CHECK, TRANSLATE), KeyboardSettings(store).aiButtons)
        assertEquals("humanize,check,translate", store.getString(KeyboardSettings.Key.AI_BUTTONS))
    }

    @Test
    fun theSetupAnswerPutsItsButtonFirstUntilTheUserChooses() {
        val store = freshStore()
        assertEquals(listOf(CHECK, REWRITE, TRANSLATE), KeyboardSettings(store).aiButtons)
        store.putString(KeyboardSettings.Key.HELP_FOCUS, "tone")
        assertEquals(listOf(REWRITE, CHECK, TRANSLATE), KeyboardSettings(store).aiButtons)
        store.putString(KeyboardSettings.Key.HELP_FOCUS, "translate")
        assertEquals(listOf(TRANSLATE, CHECK, REWRITE), KeyboardSettings(store).aiButtons)
        store.putString(KeyboardSettings.Key.HELP_FOCUS, "spelling")
        assertEquals(listOf(CHECK, REWRITE, TRANSLATE), KeyboardSettings(store).aiButtons)
        store.putString(KeyboardSettings.Key.HELP_FOCUS, "nonsense")
        assertEquals(AiBar.DEFAULT, KeyboardSettings(store).aiButtons)
        // The user's own choice wins over the setup answer.
        store.putString(KeyboardSettings.Key.HELP_FOCUS, "tone")
        KeyboardSettings(store).aiButtons = listOf(HUMANIZE)
        assertEquals(listOf(HUMANIZE), KeyboardSettings(store).aiButtons)
    }
}
