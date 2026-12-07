package com.kharagedition.yiglychecker.presentation.screens.setup

import com.kharagedition.yiglychecker.keyboard.core.HelpFocus

/** What the user writes. Decides the script the keyboard opens in and whether the layout question is asked. */
enum class WritingLanguages { TIBETAN, ENGLISH, BOTH }

/** The steps of first-run setup (docs/design/KEYBOARD-FEATURE-PLAN.md, H1), in order. */
enum class SetupStep { LANGUAGES, LAYOUT, HELP, STYLE, ASSISTANT, READY }

/**
 * Where setup is and what was answered on this visit. Every answer is also written to its real setting
 * at once (see [SetupViewModel]); these fields only drive which choice looks selected and which steps
 * are shown.
 */
data class SetupFlowState(
    val step: SetupStep = SetupStep.LANGUAGES,
    val languages: WritingLanguages? = null,
    val wylie: Boolean? = null,
    val help: HelpFocus? = null,
    val rewriteStyle: String? = null,
    /** The step was opened with "Change" on the ready card: Next goes back there. */
    val fromSummary: Boolean = false,
)

/** Pure step logic, so it is tested without Compose. */
object SetupFlow {

    /** The question steps shown for these answers. The layout question only matters when Tibetan is typed. */
    fun steps(state: SetupFlowState): List<SetupStep> = buildList {
        add(SetupStep.LANGUAGES)
        if (state.languages != WritingLanguages.ENGLISH) add(SetupStep.LAYOUT)
        add(SetupStep.HELP)
        add(SetupStep.STYLE)
        add(SetupStep.ASSISTANT)
    }

    /** Next (or Skip): the following step; from a "Change" it returns to the ready card. */
    fun next(state: SetupFlowState): SetupFlowState {
        if (state.fromSummary || state.step == SetupStep.READY) return state.copy(step = SetupStep.READY, fromSummary = false)
        val steps = steps(state)
        val i = steps.indexOf(state.step)
        val next = if (i < 0 || i == steps.lastIndex) SetupStep.READY else steps[i + 1]
        return state.copy(step = next)
    }

    /** Back: the step before, or null on the first step (the screen then leaves setup). */
    fun back(state: SetupFlowState): SetupFlowState? {
        if (state.fromSummary) return state.copy(step = SetupStep.READY, fromSummary = false)
        if (state.step == SetupStep.READY) return state.copy(step = steps(state).last())
        val steps = steps(state)
        val i = steps.indexOf(state.step)
        return if (i <= 0) null else state.copy(step = steps[i - 1])
    }

    /** "Change" on the ready card. */
    fun change(state: SetupFlowState, step: SetupStep): SetupFlowState =
        state.copy(step = step, fromSummary = true)

    /** 1-based position and total for the progress bar and "Step n of m"; the ready card is full. */
    fun position(state: SetupFlowState): Pair<Int, Int> {
        val steps = steps(state)
        val total = steps.size
        return if (state.step == SetupStep.READY) total to total else (steps.indexOf(state.step) + 1).coerceAtLeast(1) to total
    }
}
