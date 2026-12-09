package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackIssue
import com.kharagedition.yiglychecker.data.feedback.FeedbackRating
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** How the "What went wrong?" sheet was opened (`entry` of `feedback_opened`). */
enum class FeedbackEntry(val api: String) {
    THUMBS_DOWN("thumbs_down"),
    SUGGESTION("suggestion"),
    REPORT("report"),

    /** "Report a problem with this check": the full grammar check report (1.5). */
    CHECK("check")
}

/** The open "What went wrong?" / "Report a problem" sheet. */
data class FeedbackDraft(
    val target: FeedbackTarget,
    val entry: FeedbackEntry,
    val issues: Set<FeedbackIssue> = emptySet(),
    val comment: String = "",
    /** Report a problem: "Include the text I'm working on" (off by default). */
    val includeText: Boolean = false,
    /** "What should it be?": what the result should have been. Pre-filled with the text in check mode. */
    val expectedText: String = "",
    val sending: Boolean = false,
    /** The last Send failed: "Couldn't send — try again". The sheet stays open with the comment. */
    val failed: Boolean = false
) {
    /** Reports (Report a problem, the check report) carry no rating; the 👎 sheet sends `down`. */
    val rating: FeedbackRating?
        get() = if (entry == FeedbackEntry.REPORT || entry == FeedbackEntry.CHECK) null else FeedbackRating.DOWN

    /** The comment is required on reports ("What happened?"); optional under a 👎. */
    val commentRequired: Boolean get() = entry == FeedbackEntry.REPORT || entry == FeedbackEntry.CHECK

    /** "What should it be?" is offered under a 👎 and on the check report, not on Report a problem. */
    val offersExpectedText: Boolean get() = entry != FeedbackEntry.REPORT

    /**
     * The chips offered: the feature's; Report a problem always offers the general ones; the check
     * report puts "Missed a mistake" first.
     */
    val issueChoices: List<FeedbackIssue>
        get() = when (entry) {
            FeedbackEntry.REPORT -> FeedbackFeature.GENERAL.issues
            FeedbackEntry.CHECK -> FeedbackFeature.GRAMMAR.issues.sortedBy { it != FeedbackIssue.MISSED_ERROR }
            else -> target.feature.issues
        }

    /** Reports need a comment; the 👎 sheet can be sent as it is. */
    val canSend: Boolean get() = !sending && (!commentRequired || comment.isNotBlank())
}

/**
 * Thumbs and the feedback sheet for AI results (docs/design/FEEDBACK-AND-TRACKING.md, Part 1).
 * Pure Kotlin, like [CheckSession]; [send] posts one request and says whether it was stored.
 *
 *  - 👍 sends at once and shows "Thanks!" for 2 s; 👎 opens the sheet.
 *  - Closing the sheet after 👎 without Send still sends the 👎 alone: one record either way.
 *  - Once a result has a rating, its pair stays filled and does nothing more.
 */
class FeedbackSession(
    private val scope: CoroutineScope,
    private val send: suspend (FeedbackRequest) -> Boolean,
    private val events: EventSink = EventSink.None,
    private val anonId: suspend () -> String? = { null },
    private val appVersion: String? = null,
    /**
     * False in the keyboard's ✨ panel: it cannot type into its own comment box and has no room for
     * the sheet, so 👎 is sent at once (like 👍) and the sheet-only actions are not offered (as iOS).
     */
    val canType: Boolean = true
) {
    private val _ratings = MutableStateFlow<Map<String, FeedbackRating>>(emptyMap())

    /** Results that have a rating, by [FeedbackTarget.key]. */
    val ratings: StateFlow<Map<String, FeedbackRating>> = _ratings.asStateFlow()

    private val _thanks = MutableStateFlow<String?>(null)

    /** The result showing "Thanks!" right now. */
    val thanks: StateFlow<String?> = _thanks.asStateFlow()

    private val _draft = MutableStateFlow<FeedbackDraft?>(null)
    val draft: StateFlow<FeedbackDraft?> = _draft.asStateFlow()

    private val _sent = MutableStateFlow(0)

    /** How many sheets were sent successfully (a screen may say "Thanks" when it goes up). */
    val sent: StateFlow<Int> = _sent.asStateFlow()

    private val prompted = mutableSetOf<String>()
    private var thanksJob: Job? = null

    /** The pair appeared for [target]: counted once per result. */
    fun promptShown(target: FeedbackTarget) {
        if (prompted.add(target.key)) events.track("feedback_prompt_shown", mapOf("feature" to target.feature.api), target.screen)
    }

    fun thumbsUp(target: FeedbackTarget) {
        if (target.key in _ratings.value) return
        _ratings.update { it + (target.key to FeedbackRating.UP) }
        thanksJob?.cancel()
        _thanks.value = target.key
        thanksJob = scope.launch {
            delay(THANKS_MS)
            _thanks.value = null
        }
        scope.launch { send(request(target, FeedbackRating.UP)) }
    }

    /** Fills 👎 and opens the sheet. Nothing is sent until Send or close. Without a sheet: sent at once. */
    fun thumbsDown(target: FeedbackTarget) {
        if (target.key in _ratings.value) return
        _ratings.update { it + (target.key to FeedbackRating.DOWN) }
        if (!canType) {
            showThanks(target)
            scope.launch { send(request(target, FeedbackRating.DOWN)) }
            return
        }
        open(FeedbackDraft(target, FeedbackEntry.THUMBS_DOWN))
    }

    private fun showThanks(target: FeedbackTarget) {
        thanksJob?.cancel()
        _thanks.value = target.key
        thanksJob = scope.launch {
            delay(THANKS_MS)
            _thanks.value = null
        }
    }

    /** "Wrong suggestion?" on a grammar card: the sheet with "Wrong correction" ticked. */
    fun wrongSuggestion(target: FeedbackTarget) {
        if (target.key in _ratings.value) return
        open(FeedbackDraft(target, FeedbackEntry.SUGGESTION, issues = setOf(FeedbackIssue.WRONG_CORRECTION)))
    }

    /** "Report a problem": no rating, comment required. */
    fun reportProblem(target: FeedbackTarget) {
        open(FeedbackDraft(target, FeedbackEntry.REPORT))
    }

    /**
     * "Report a problem with this check": the full report of a grammar check. [target] carries the
     * whole text, the document and every suggestion with its status; "What should it be?" starts as
     * the text so it can be corrected in place. Opens even after the check was rated.
     */
    fun reportCheck(target: FeedbackTarget) {
        open(FeedbackDraft(target, FeedbackEntry.CHECK, expectedText = target.inputText.orEmpty().take(FeedbackRequest.MAX_EXPECTED)))
    }

    private fun open(draft: FeedbackDraft) {
        _draft.value = draft
        events.track("feedback_opened", mapOf("feature" to draft.target.feature.api, "entry" to draft.entry.api), draft.target.screen)
    }

    fun toggleIssue(issue: FeedbackIssue) = edit {
        it.copy(issues = if (issue in it.issues) it.issues - issue else it.issues + issue)
    }

    fun setComment(comment: String) = edit { it.copy(comment = comment.take(FeedbackRequest.MAX_COMMENT)) }

    fun setIncludeText(include: Boolean) = edit { it.copy(includeText = include) }

    fun setExpectedText(text: String) = edit { it.copy(expectedText = text.take(FeedbackRequest.MAX_EXPECTED)) }

    /** Report a problem: what it is about. */
    fun setFeature(feature: FeedbackFeature) = edit { it.copy(target = it.target.copy(feature = feature)) }

    private fun edit(change: (FeedbackDraft) -> FeedbackDraft) {
        _draft.update { d -> d?.let { change(it).copy(failed = false) } }
    }

    /** Send. On failure the sheet stays open with what was typed. */
    fun submit() {
        val d = _draft.value ?: return
        if (!d.canSend) return
        _draft.value = d.copy(sending = true, failed = false)
        scope.launch {
            val ok = send(
                request(
                    target = d.target,
                    rating = d.rating,
                    issues = d.issues.filter { it in d.issueChoices },
                    comment = d.comment,
                    includeText = d.entry != FeedbackEntry.REPORT || d.includeText,
                    expectedText = d.expectedText.takeIf { d.offersExpectedText }
                )
            )
            if (ok) {
                if (d.entry == FeedbackEntry.SUGGESTION) _ratings.update { it + (d.target.key to FeedbackRating.DOWN) }
                _draft.value = null
                _sent.update { it + 1 }
            } else {
                _draft.update { it?.copy(sending = false, failed = true) }
            }
        }
    }

    /** Cancel or swipe away. After 👎 the bare 👎 is still sent, once. */
    /** Signed out: drop the open sheet and the thumbs given, sending nothing. */
    fun discard() {
        _draft.value = null
        _ratings.value = emptyMap()
        _thanks.value = null
        prompted.clear()
    }

    fun dismiss() {
        val d = _draft.value ?: return
        if (d.sending) return
        _draft.value = null
        events.track("feedback_dismissed", mapOf("feature" to d.target.feature.api), d.target.screen)
        if (d.entry == FeedbackEntry.THUMBS_DOWN) {
            scope.launch { send(request(d.target, FeedbackRating.DOWN)) }
        }
    }

    private suspend fun request(
        target: FeedbackTarget,
        rating: FeedbackRating?,
        issues: Collection<FeedbackIssue> = emptyList(),
        comment: String? = null,
        includeText: Boolean = true,
        expectedText: String? = null
    ): FeedbackRequest = FeedbackRequest.build(
        target = target,
        rating = rating,
        issues = issues,
        comment = comment,
        anonId = runCatching { anonId() }.getOrNull(),
        appVersion = appVersion,
        includeText = includeText,
        expectedText = expectedText
    )

    companion object {
        const val THANKS_MS = 2_000L
    }
}
