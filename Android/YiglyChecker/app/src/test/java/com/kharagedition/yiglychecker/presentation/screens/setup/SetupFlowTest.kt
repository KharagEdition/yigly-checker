package com.kharagedition.yiglychecker.presentation.screens.setup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SetupFlowTest {

    private fun walk(start: SetupFlowState): List<SetupStep> {
        val seen = mutableListOf(start.step)
        var s = start
        while (s.step != SetupStep.READY) { s = SetupFlow.next(s); seen += s.step }
        return seen
    }

    @Test
    fun tibetanOrBothAsksTheLayout() {
        val all = listOf(SetupStep.LANGUAGES, SetupStep.LAYOUT, SetupStep.HELP, SetupStep.STYLE, SetupStep.ASSISTANT, SetupStep.READY)
        assertEquals(all, walk(SetupFlowState(languages = WritingLanguages.TIBETAN)))
        assertEquals(all, walk(SetupFlowState(languages = WritingLanguages.BOTH)))
        // Skipped: the keyboard still opens in Tibetan, so the layout is asked.
        assertEquals(all, walk(SetupFlowState()))
    }

    @Test
    fun englishOnlySkipsTheLayout() {
        assertEquals(
            listOf(SetupStep.LANGUAGES, SetupStep.HELP, SetupStep.STYLE, SetupStep.ASSISTANT, SetupStep.READY),
            walk(SetupFlowState(languages = WritingLanguages.ENGLISH)),
        )
    }

    @Test
    fun progressCountsTheQuestionsShown() {
        assertEquals(1 to 5, SetupFlow.position(SetupFlowState()))
        assertEquals(2 to 5, SetupFlow.position(SetupFlowState(step = SetupStep.LAYOUT)))
        assertEquals(1 to 4, SetupFlow.position(SetupFlowState(languages = WritingLanguages.ENGLISH)))
        assertEquals(4 to 4, SetupFlow.position(SetupFlowState(step = SetupStep.ASSISTANT, languages = WritingLanguages.ENGLISH)))
        assertEquals(5 to 5, SetupFlow.position(SetupFlowState(step = SetupStep.READY)))
    }

    @Test
    fun backGoesToThePreviousStepAndNullOnTheFirst() {
        assertNull(SetupFlow.back(SetupFlowState()))
        assertEquals(SetupStep.LANGUAGES, SetupFlow.back(SetupFlowState(step = SetupStep.LAYOUT))?.step)
        assertEquals(SetupStep.LANGUAGES, SetupFlow.back(SetupFlowState(step = SetupStep.HELP, languages = WritingLanguages.ENGLISH))?.step)
        assertEquals(SetupStep.ASSISTANT, SetupFlow.back(SetupFlowState(step = SetupStep.READY))?.step)
    }

    @Test
    fun changeFromTheReadyCardReturnsToIt() {
        val ready = SetupFlowState(step = SetupStep.READY, languages = WritingLanguages.TIBETAN)
        val editing = SetupFlow.change(ready, SetupStep.HELP)
        assertEquals(SetupStep.HELP, editing.step)
        assertEquals(SetupStep.READY, SetupFlow.next(editing).step)
        assertEquals(SetupStep.READY, SetupFlow.back(editing)?.step)
        assertEquals(false, SetupFlow.next(editing).fromSummary)
    }
}
