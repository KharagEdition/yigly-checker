package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.domain.model.IssueType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** What the floating pill shows. */
sealed interface PillContent {
    /** Keyboard open, nothing checked yet. */
    data object Idle : PillContent

    data object Checking : PillContent

    /** [count] fixes found; [type] and [fix] describe the first one (used unless the pill is compact). */
    data class Found(val count: Int, val type: IssueType, val fix: String) : PillContent

    /** A finished check found nothing to fix. Shown briefly, then [Idle]. */
    data object AllGood : PillContent
}

/**
 * The Undo / Redo chip shown just above the pill after Yigly changed the text. It never replaces
 * the pill, so the pill can still be tapped while Undo is on offer.
 */
data class UndoOffer(val canUndo: Boolean, val canRedo: Boolean)

/**
 * Turns the session into what the pill shows and runs the two timers: the green tick fades back to
 * idle after [allGoodMillis], and the Undo / Redo chip ([undo]) goes away [undoMillis] after the
 * latest change, Undo or Redo.
 */
class PillState(
    private val session: CheckSession,
    private val scope: CoroutineScope,
    /** Whether Undo is offered at all (a setting). */
    private val undoEnabled: () -> Boolean = { true },
    private val allGoodMillis: Long = 2_000,
    private val undoMillis: Long = 5_000
) {
    private val _content = MutableStateFlow<PillContent>(PillContent.Idle)
    val content: StateFlow<PillContent> = _content.asStateFlow()

    private val _undo = MutableStateFlow<UndoOffer?>(null)

    /** The Undo / Redo chip above the pill; null when it is not shown. */
    val undo: StateFlow<UndoOffer?> = _undo.asStateFlow()

    private var previous = SessionState()
    private var tickVisible = false
    private var tickJob: Job? = null
    private var undoJob: Job? = null

    private val collector = scope.launch {
        session.state.collect { onSession(it) }
    }

    private fun onSession(s: SessionState) {
        // The Undo / Redo offer lasts [undoMillis] from the latest change.
        val offered = (s.undoText != null || s.redoText != null) && undoEnabled()
        if (offered) {
            if (previous.undoText != s.undoText || previous.redoText != s.redoText || previous.text != s.text) {
                undoJob?.cancel()
                undoJob = scope.launch {
                    delay(undoMillis)
                    session.clearUndo()
                }
            }
        } else {
            undoJob?.cancel()
        }

        // The green tick shows for [allGoodMillis] after a check comes back clean.
        if (s.isAllGood && !previous.isAllGood) {
            tickVisible = true
            tickJob?.cancel()
            tickJob = scope.launch {
                delay(allGoodMillis)
                tickVisible = false
                publish(session.state.value)
            }
        } else if (!s.isAllGood) {
            tickVisible = false
            tickJob?.cancel()
        }

        previous = s
        _undo.value = if (offered) UndoOffer(canUndo = s.undoText != null, canRedo = s.redoText != null) else null
        publish(s)
    }

    private fun publish(s: SessionState) {
        _content.value = when {
            s.status == CheckStatus.CHECKING -> PillContent.Checking
            s.status == CheckStatus.READY && s.issues.isNotEmpty() -> {
                val first = s.issues.first()
                PillContent.Found(s.issues.size, first.type, first.wordChange(s.text).after)
            }
            s.isAllGood && tickVisible -> PillContent.AllGood
            else -> PillContent.Idle
        }
    }

    fun stop() {
        collector.cancel()
        tickJob?.cancel()
        undoJob?.cancel()
    }
}
