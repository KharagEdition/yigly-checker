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

    /** The last change can be undone. */
    data object Undo : PillContent
}

/**
 * Turns the session into what the pill shows and runs the two timers: the green tick fades back to
 * idle after [allGoodMillis], and an offered Undo expires after [undoMillis].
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

    private var previous = SessionState()
    private var tickVisible = false
    private var tickJob: Job? = null
    private var undoJob: Job? = null

    private val collector = scope.launch {
        session.state.collect { onSession(it) }
    }

    private fun onSession(s: SessionState) {
        // The Undo offer lasts [undoMillis] from the latest replacement.
        if (s.undoText != null && undoEnabled()) {
            if (previous.undoText != s.undoText || previous.text != s.text) {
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
        publish(s)
    }

    private fun publish(s: SessionState) {
        _content.value = when {
            s.undoText != null && undoEnabled() -> PillContent.Undo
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
