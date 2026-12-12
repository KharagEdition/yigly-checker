package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.dictionary.OfferAnswer
import com.kharagedition.yiglychecker.assistant.dictionary.SessionDictionary
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.assistant.rules.spelling
import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.SuggestionReport
import com.kharagedition.yiglychecker.data.feedback.SuggestionStatus
import com.kharagedition.yiglychecker.data.feedback.writingLanguage
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.IssueType
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class CheckStatus { IDLE, CHECKING, READY, ERROR }

data class SessionState(
    /** The text in the field the user is writing in. */
    val text: String = "",
    val status: CheckStatus = CheckStatus.IDLE,
    val issues: List<ReviewIssue> = emptyList(),
    /** Honorific register the model detected (for example `honorific`), if any. */
    val honorific: String? = null,
    val error: String? = null,
    /** The API's own error code, for example `WORD_LIMIT_REACHED`. */
    val errorCode: String? = null,
    /** The check was refused by the plan: text too long, or out of words. */
    val planError: PlanLimitError? = null,
    /** The text the current [issues] belong to; null until a check has finished. */
    val checkedText: String? = null,
    /** Text before the last change (a fix, Accept all, a rewrite or a Redo). Non-null while Undo is on offer. */
    val undoText: String? = null,
    /** Text an Undo took away. Non-null while Redo is on offer. */
    val redoText: String? = null,
    /** The `X-Request-ID` of the check behind [issues], and the model that answered (for feedback). */
    val requestId: String? = null,
    val model: String? = null,
    val provider: String? = null,
    /**
     * The last fix, Accept all or Use could not be written into the field (the app refused it or
     * its text changed). Nothing was marked done; the cards stay so the user can try again.
     */
    val writeFailed: Boolean = false,
    /**
     * The AI was down and the server answered with its grammar rules (`fallback = "rules"`). The
     * check is finished, not running: the Review and Improve tabs say the AI check is unavailable and
     * offer Retry (no automatic retry). Any rules fixes are in [issues] as instant ones. Cleared by
     * the next check and by any change the user makes to the text.
     */
    val aiUnavailable: Boolean = false,
    /**
     * With [aiUnavailable]: when AI is back (ISO), if the rules answered because Premium's fair-use
     * limit is reached (owner's request 2026-11-26: say so with the time, and no Retry). Null otherwise.
     */
    val aiBackAt: String? = null,
    /**
     * A word the user just added to their dictionary from a card: "Added X · Undo" is on offer.
     * Cleared by [CheckSession.clearAdded], [CheckSession.undoAdd] and any change of text.
     */
    val addedWord: String? = null
) {
    /** A finished check found nothing to fix. */
    val isAllGood: Boolean get() = status == CheckStatus.READY && issues.isEmpty()

    /**
     * There are fixes to show: a finished AI check's, or the grammar rules' (on this device, or the
     * server's when the AI was down) while the AI has not checked the text. The rules' fixes stay
     * when the AI check fails (they did not come from it), shown with the error.
     */
    val showsIssues: Boolean
        get() = issues.isNotEmpty() && (status == CheckStatus.READY || issues.any { it.instant })
}

/**
 * Holds the text being checked and the fixes found for it. Pure Kotlin (no Android types) so the
 * floating assistant, the in-app editor and the tutorial all use the same logic and it is unit-tested.
 *
 * Writing the fixed text back into a field is the caller's job. [accept], [acceptAll] and
 * [replaceWholeText] take a `write` that gets the [TextEdit] (just the changed span) and says whether
 * the field took it; only then is the fix marked accepted and the new text made current. If the
 * write fails, nothing changes except [SessionState.writeFailed]. [undo] returns the new full text.
 *
 * [events] gets `check_requested`, `suggestion_shown`, `suggestion_accepted` / `_rejected` and
 * `error_shown` (counts, types and languages only, never the text).
 *
 * The instant check: when [instantRules] is on, [instant] (the Tibetan grammar rules on this device,
 * [com.kharagedition.yiglychecker.assistant.rules.TibetanRules]) reads the text [instantDelayMillis]
 * after it changes, and its fixes are shown until the AI check answers ([setInstant]). Same semantics
 * as the desktop app (`session.rs` `set_instant` / `accept`) and the extension.
 *
 * The personal dictionary ([dictionary], docs/engineering/PERSONAL-DICTIONARY-PLAN.md): the instant
 * check gets the words, the AI check is sent the words that occur in the text, and every answer shown
 * is filtered so no card changes a dictionary word. A card on one word offers "Add to dictionary"
 * ([addToDictionary]); dismissing cards on a word in different fields counts towards offering it
 * ([SessionState.issues] `offerAdd`). The count's text key is random per field, never the text.
 *
 * The rules-results upload ([rulesUpload], shared/basic-check/rules-upload.ts): every run of the
 * on-device rules is reported with its results under this field's random id, and the text is final
 * (sent when signed in and online, by [RulesUploader]) on an AI check of the same text, an accepted fix
 * or rewrite, [reset] (the field lost focus, the keyboard or panel closed) or 12 s without a new run.
 * [rulesUploadAllowed] off (a private keyboard field) reports nothing and drops what is pending.
 */
class CheckSession(
    private val repository: AssistantRepository,
    private val scope: CoroutineScope,
    private val debounceMillis: Long = 1_500,
    private val minChars: Int = 6,
    private val events: EventSink = EventSink.None,
    private val instant: InstantCheck? = null,
    private val instantDelayMillis: Long = 300,
    private val dictionary: SessionDictionary? = null,
    private val rulesUpload: RulesUploadSink? = null
) {
    private val _state = MutableStateFlow(SessionState())
    val state: StateFlow<SessionState> = _state.asStateFlow()

    /** Check automatically a moment after typing stops. Off: only when [check] is called. */
    @Volatile
    var autoCheck: Boolean = false

    /**
     * Run the on-device rules ([instant]) a moment after the text changes. Callers set it from the
     * user's "Check while typing" (auto-check) setting; the keyboard sets it without turning on
     * [autoCheck], so it still sends text to the AI only when its panel asks.
     */
    @Volatile
    var instantRules: Boolean = false

    /**
     * Cards may offer "Add to dictionary" and dismissals are counted. Callers turn it off for a field
     * where nothing may be learned (the keyboard's incognito or no-learning fields); password fields
     * never reach a session at all.
     */
    @Volatile
    var dictionaryActions: Boolean = true

    /** The field being worked on, for the dismissal counter: random, new with each field, never the text. */
    private var textKey: String = newTextKey()

    /**
     * The rules runs of this field may be uploaded. Callers turn it off for a field where nothing may
     * be sent (the keyboard's password, incognito, no-learning or number fields); turning it off drops
     * whatever was waiting. Password fields never reach a session at all.
     */
    @Volatile
    var rulesUploadAllowed: Boolean = true
        set(value) {
            field = value
            if (!value) rulesUpload?.forget(uploadFieldId)
        }

    /** This field's id for the rules-results upload: random, new with each field, never the text or the app. */
    private var uploadFieldId: String = newTextKey()

    /** The cards the last [addToDictionary] took away, for its Undo. */
    private var lastAdded: Pair<String, List<ReviewIssue>>? = null

    private var job: Job? = null
    private var instantJob: Job? = null

    /**
     * Instant fixes were applied while an AI check was on its way. That check is left to finish: the
     * server charges a request the client drops (backend `word-quota.middleware.ts`, BE-3). Its
     * answer is for the old text, so it is not shown, and one check of the current text follows it
     * ([answerDropped]), however many fixes were applied meanwhile.
     */
    private var followUp = false

    /** Fixes the user dismissed, so a re-check of similar text does not bring them back. */
    private val dismissed = mutableSetOf<String>()

    /**
     * What the user did with each suggestion of this text so far (accepted or dismissed), for the
     * full check report (docs/design/FEEDBACK-AND-TRACKING.md, 1.5). Kept while the session is on
     * the same field or document; [reset] clears it.
     */
    private val outcomes = mutableListOf<SuggestionReport>()

    /**
     * Undo / Redo history of changes Yigly made to this text, oldest first. The last entry of
     * [undoStack] is [SessionState.undoText], of [redoStack] [SessionState.redoText]. Typing,
     * switching field and [clearUndo] forget both.
     */
    private val undoStack = ArrayDeque<String>()
    private val redoStack = ArrayDeque<String>()

    // ── Text coming from the field ───────────────────────────────────────

    /** The user typed or switched field. Ignored when the text did not change. */
    fun setText(text: String) {
        if (text == _state.value.text) return
        cancelCheck()
        // The user changed the text themselves: earlier versions no longer line up with it.
        forgetHistory()
        _state.value = SessionState(text = text)
        maybeScheduleAutoCheck(text)
        maybeScheduleInstant(text)
    }

    /**
     * Focus moved to a different field, holding [text]. Unlike [setText] this forgets the old field's
     * results and Undo / Redo even when both fields hold the same text (two empty boxes), so an Undo
     * can never write the old field's text into the new one.
     */
    fun fieldChanged(text: String) {
        reset()
        setText(text)
    }

    /** Runs a check now (for example when the pill is tapped). No-op when already up to date. */
    fun check(trigger: String = TRIGGER_BUTTON) {
        val s = _state.value
        if (s.text.isBlank() || s.status == CheckStatus.CHECKING) return
        if (s.status == CheckStatus.READY && s.checkedText == s.text) return
        cancelCheck()
        job = scope.launch { runCheck(s.text, trigger) }
    }

    /**
     * Forgets the current text and results (field lost focus or keyboard closed). The rules' last
     * reading of the text is final now and uploaded as [upload]; null drops it unsent (sign-out, a
     * field that must not be read).
     */
    fun reset(upload: UploadTrigger? = UploadTrigger.BLUR) {
        rulesUpload?.let { sink ->
            if (upload != null && rulesUploadAllowed) sink.settle(uploadFieldId, upload)
            sink.forget(uploadFieldId)
        }
        uploadFieldId = newTextKey()
        cancelCheck()
        instantJob?.cancel()
        dismissed.clear()
        outcomes.clear()
        forgetHistory()
        textKey = newTextKey()
        lastAdded = null
        _state.value = SessionState()
    }

    /**
     * Every suggestion of the current check and what the user did with it: the ones still shown as
     * `pending`, then the ones accepted or dismissed earlier on this text (most recent last).
     */
    fun suggestionReport(): List<SuggestionReport> =
        _state.value.issues.filterNot { it.instant }.map { it.report(SuggestionStatus.PENDING) } + outcomes

    /** Stops the AI check (for a change the user made, or a new check) and any follow-up. */
    private fun cancelCheck() {
        job?.cancel()
        followUp = false
    }

    /** An AI request is on its way (not just an auto-check waiting for typing to stop). */
    private fun checkRunning(): Boolean = _state.value.status == CheckStatus.CHECKING && job?.isActive == true

    private suspend fun runCheck(text: String, trigger: String) {
        // The AI reads this text: the rules' reading of the same text is final.
        if (rulesUploadAllowed) rulesUpload?.settle(uploadFieldId, UploadTrigger.AI_CHECK, onlyText = text)
        val language = writingLanguage(text)
        events.track("check_requested", mapOf("trigger" to trigger, "language" to language, "text_chars" to text.length))
        _state.update { it.copy(status = CheckStatus.CHECKING, error = null, errorCode = null, planError = null, aiUnavailable = false, aiBackAt = null) }
        val words = dictionaryWords()
        val result = if (words.isEmpty()) repository.checkGrammar(text)
        else repository.checkGrammar(text, dictionary?.wordsInText(text, words).orEmpty())
        // The cards to show, without those on a dictionary word (the server filters too; this also
        // covers a word added after the check was sent). Ready before the text is compared below.
        val prepared = (result as? ApiResult.Success)?.data?.takeUnless { it.isRulesFallback }?.let { response ->
            // Offsets refer to the server's cleaned copy of the text: map them onto the field's
            // text exactly, then make sure each fix sits on its word.
            val onText = ServerOffsets.toFieldOffsets(response.toIssues(), text, response.original)
            shown(text, ReviewIssue.anchor(onText, text).filterNot { issue -> issue.key() in dismissed }, words)
        }
        if (_state.value.text != text) {
            // Yigly put an instant fix in while waiting (typing cancels the check): the answer is
            // for the old text and is not shown. The check that was waiting for it starts.
            answerDropped(trigger)
            return
        }
        // This answer is for the current text: no other check needs to follow it.
        followUp = false
        when (result) {
            is ApiResult.Success -> {
                val response = result.data
                if (response.isRulesFallback) {
                    // The AI was down and the server answered with its rules: shown like the instant
                    // check, not marked checked (Check asks the AI again), no request id or model to
                    // rate. The server charged no words for it. Marked as finished (aiUnavailable),
                    // so the panel never shows "Checking…" for a check that has already answered.
                    setInstantShown(text, response, fromServer = true)
                    _state.update { it.copy(status = CheckStatus.IDLE, aiUnavailable = true, aiBackAt = response.fairUseUntil) }
                    return
                }
                val issues = prepared.orEmpty()
                // A dismissal while the cards were being prepared.
                    .filterNot { issue -> issue.key() in dismissed }
                _state.update {
                    it.copy(
                        status = CheckStatus.READY,
                        issues = issues,
                        honorific = response.honorificRegister,
                        checkedText = text,
                        requestId = result.requestId,
                        model = response.meta?.model?.takeIf { m -> m.isNotBlank() },
                        provider = response.meta?.provider?.takeIf { p -> p.isNotBlank() }
                    )
                }
                if (issues.isNotEmpty()) events.track("suggestion_shown", mapOf("count" to issues.size, "language" to language))
            }
            is ApiResult.Error -> {
                events.track("error_shown", mapOf("code" to (result.errorCode ?: result.code?.toString() ?: "network")))
                _state.update {
                    it.copy(
                        status = CheckStatus.ERROR,
                        // The rules' fixes did not come from the AI: they stay when it fails (offline too).
                        issues = it.issues.filter { i -> i.instant },
                        error = result.message,
                        errorCode = result.errorCode,
                        planError = PlanLimitError.from(result)
                    )
                }
            }
            ApiResult.Loading -> Unit
        }
    }

    /**
     * The instant check (grammar rules on this device) answered for [text]. Its fixes are shown until
     * the AI check answers: only while the field still holds exactly this text and the AI has not
     * checked it. Earlier instant fixes are replaced; other fixes stay, and an instant fix that
     * overlaps one is dropped, as is one the user dismissed. Same safety filters and anchoring as an
     * AI answer. False when it was not applied.
     *
     * [fromServer]: the server's rules answer when the AI was down. It covers the whole text, so it
     * replaces every instant fix. The device's rules replace only their own earlier fixes and keep
     * the server's (in mixed text the server also has fixes the device rules never find).
     */
    fun setInstant(text: String, response: GrammarCheckResponse, fromServer: Boolean = false): Boolean =
        applyInstant(text, instantIssues(text, response), fromServer)

    /** [setInstant] for an answer about to be shown: without cards on a dictionary word, with the card actions. */
    private suspend fun setInstantShown(text: String, response: GrammarCheckResponse, fromServer: Boolean = false): Boolean {
        if (_state.value.text != text) return false
        return applyInstant(text, shown(text, instantIssues(text, response), dictionaryWords()), fromServer)
    }

    private fun instantIssues(text: String, response: GrammarCheckResponse): List<ReviewIssue> =
        ReviewIssue.anchor(ServerOffsets.toFieldOffsets(response.toIssues(), text, response.original), text)

    private fun applyInstant(text: String, anchored: List<ReviewIssue>, fromServer: Boolean): Boolean {
        val s = _state.value
        if (s.text != text || s.checkedText == text) return false
        val kept = s.issues.filterNot { it.instant && (fromServer || !it.serverRules) }
        var nextId = (kept.maxOfOrNull { it.id } ?: -1) + 1
        val fresh = anchored
            .filter { f -> f.key() !in dismissed && kept.none { k -> f.start < k.end && k.start < f.end } }
            .map { it.copy(id = nextId++, instant = true, serverRules = fromServer) }
        val issues = (kept + fresh).sortedBy { it.start }
        if (issues != s.issues) _state.value = s.copy(issues = issues)
        return true
    }

    private fun maybeScheduleInstant(text: String) {
        instantJob?.cancel()
        val check = instant ?: return
        if (!instantRules || text.trim().length < minChars) return
        instantJob = scope.launch {
            delay(instantDelayMillis)
            val words = dictionaryWords()
            // The answer may come after the user moved to another field: the field the text is from
            // decides whether it may be uploaded, not the one that has the keyboard by then.
            val mayUpload = rulesUploadAllowed
            val field = uploadFieldId
            val run = check.run(text, words) ?: return@launch
            setInstantShown(text, run.response)
            if (mayUpload && field == uploadFieldId) run.upload?.let { reportRulesRun(text, it) }
        }
    }

    /** The rules read [text] (still the field's text): the upload gets their results; nothing is sent yet. */
    private fun reportRulesRun(text: String, run: RulesRun) {
        val sink = rulesUpload ?: return
        if (!rulesUploadAllowed || run.text != text || _state.value.text != text) return
        sink.update(uploadFieldId, run)
    }

    /** The user took a fix or a rewrite: the rules' reading of the text before it is final. */
    private fun settleOnAccept() {
        if (rulesUploadAllowed) rulesUpload?.settle(uploadFieldId, UploadTrigger.ACCEPT)
    }

    /**
     * The user moved to another field (the keyboard's next field, or the keyboard went away) without
     * this session's text and results being reset: the rules' last reading is final now ([trigger];
     * null drops it), and the next one counts as a new field with a new random id.
     */
    fun newUploadField(trigger: UploadTrigger? = UploadTrigger.BLUR) {
        rulesUpload?.let { sink ->
            if (trigger != null && rulesUploadAllowed) sink.settle(uploadFieldId, trigger)
            sink.forget(uploadFieldId)
        }
        uploadFieldId = newTextKey()
    }

    /** The text is final now for a reason the caller knows ([UploadTrigger.CLOSE] when the editor closes). */
    fun settleRulesUpload(trigger: UploadTrigger) {
        if (rulesUploadAllowed) rulesUpload?.settle(uploadFieldId, trigger)
    }

    /**
     * Only instant fixes were just applied: the AI has still not read the new text, so it is not
     * marked checked. A check that was running was for the old text: it is not cancelled (the server
     * charges a request the client drops) but left to finish, its answer is not shown, and then one
     * check of the new text follows ([answerDropped]), not one per fix. Otherwise the auto-check
     * restarts on the new text. The rules read the new text too.
     *
     * Without either (the keyboard: no auto-check, its panel open after the AI check failed),
     * accepting the last instant fix used to leave the panel with no fixes, no answer and nothing
     * running, so it showed "Checking…" for ever. The user is in the panel asking for a check, so one
     * check of the new text starts; if it fails the panel shows the error (accepting is the only
     * trigger, so there is no loop). Not when the server already said the AI is down
     * ([SessionState.aiUnavailable]): that is shown as finished with a Retry, never retried by itself.
     */
    private fun afterInstantFixes(text: String, wasChecking: Boolean) {
        if (wasChecking && job?.isActive == true) {
            // Not cancelled: the server charges a dropped request. One check follows it.
            followUp = true
        } else {
            cancelCheck()
            followUpCheck(text, userWaiting = false)
        }
        maybeScheduleInstant(text)
    }

    /**
     * The check for [text] after instant fixes (see [afterInstantFixes]): the auto-check when it is
     * on; otherwise one check when the user was waiting for one ([userWaiting]) or nothing else will
     * answer the panel.
     */
    private fun followUpCheck(text: String, userWaiting: Boolean) {
        val s = _state.value
        if (autoCheck) maybeScheduleAutoCheck(text)
        else if (userWaiting) job = scope.launch { runCheck(text, TRIGGER_BUTTON) }
        else if (s.issues.none { it.instant } && !s.aiUnavailable && text.isNotBlank()) {
            job = scope.launch { runCheck(text, TRIGGER_BUTTON) }
        }
    }

    /**
     * A check's answer is for text Yigly changed since (instant fixes): nothing is shown from it, the
     * status leaves "Checking", and the one check that was waiting for it starts. A check the user
     * asked for ([trigger] `button`) is followed even with auto-check off, as before; an auto-check
     * only while auto-check is on.
     */
    private fun answerDropped(trigger: String) {
        _state.update { if (it.status == CheckStatus.CHECKING) it.copy(status = CheckStatus.IDLE) else it }
        if (!followUp) return
        followUp = false
        val s = _state.value
        if (s.checkedText == s.text) return
        followUpCheck(s.text, userWaiting = trigger == TRIGGER_BUTTON)
    }

    // ── Acting on fixes ──────────────────────────────────────────────────

    /**
     * Applies one fix: [write] puts it into the field first. Returns the new full text, or null if
     * that spot no longer matches or the field did not take it (then the fix stays on offer).
     */
    fun accept(id: Int, write: (TextEdit) -> Boolean = { true }): String? = acceptWith(id, null, write)

    /**
     * [accept] for an unsure place (a misspelt word): writes [option], one of its own options. Any
     * other option is ignored (the first is written). Nothing for an advice-only place.
     */
    fun acceptOption(id: Int, option: String, write: (TextEdit) -> Boolean = { true }): String? = acceptWith(id, option, write)

    private fun acceptWith(id: Int, option: String?, write: (TextEdit) -> Boolean): String? {
        val s = _state.value
        val found = s.issues.firstOrNull { it.id == id } ?: return null
        if (found.adviceOnly) return null
        // An unsure place: the option the user picked (one of its own), else its first.
        val issue = option?.takeIf { it in found.options }?.let { found.copy(replacement = it) } ?: found
        val range = locate(issue, s.text) ?: run {
            // The text moved under us; drop the stale fix instead of corrupting the field.
            _state.update { it.copy(issues = it.issues.filterNot { i -> i.id == id }) }
            return null
        }
        val edit = TextEdit(s.text, range.first, range.last + 1, issue.replacement)
        if (!write(edit)) return writeFailed()
        settleOnAccept()
        val newText = edit.after
        trackSuggestion("suggestion_accepted", issue, s.text)
        record(issue, SuggestionStatus.ACCEPTED)
        val shift = issue.replacement.length - (range.last + 1 - range.first)
        val end = range.last + 1
        val remaining = s.issues.filterNot { it.id == id }.map {
            if (it.start >= end) it.copy(start = it.start + shift, end = it.end + shift) else it
        }
        remember(s.text)
        // An instant (rules) fix: the AI has not read this text, so it is not marked checked.
        val instantFix = issue.instant
        // A check on its way stays on its way (see afterInstantFixes) and keeps saying "Checking".
        val running = checkRunning()
        _state.value = s.copy(
            text = newText,
            issues = remaining,
            checkedText = if (instantFix) s.checkedText else newText,
            undoText = s.text,
            redoText = null,
            status = if (!instantFix) CheckStatus.READY else if (running) CheckStatus.CHECKING else CheckStatus.IDLE,
            writeFailed = false
        )
        if (instantFix) afterInstantFixes(newText, wasChecking = running)
        return newText
    }

    /**
     * Applies every fix at once, written by [write] as one edit (the span from the first change to
     * the last). Returns the new full text, or null if nothing could be applied or written.
     */
    fun acceptAll(write: (TextEdit) -> Boolean = { true }): String? {
        val s = _state.value
        // Unsure places (a misspelt word with options) wait for the user's pick: never in Accept all.
        val sure = s.issues.filterNot { it.unsure }
        if (sure.isEmpty()) return null
        val newText = applyAll(s.text, sure) ?: return null
        if (!write(TextEdit.between(s.text, newText))) return writeFailed()
        settleOnAccept()
        val unapplied = sure.filter { locate(it, s.text) == null }
        val applied = sure - unapplied.toSet()
        val waiting = s.issues.filter { it.unsure }
        applied.forEach {
            trackSuggestion("suggestion_accepted", it, s.text)
            record(it, SuggestionStatus.ACCEPTED)
        }
        remember(s.text)
        // Only instant (rules) fixes applied: the AI has still not read the text (see accept).
        val onlyInstant = applied.all { it.instant }
        val running = checkRunning()
        _state.value = s.copy(
            text = newText,
            issues = (unapplied + shiftedPast(waiting, s.text, applied)).sortedBy { it.start },
            checkedText = if (onlyInstant) s.checkedText else newText,
            undoText = s.text,
            redoText = null,
            status = if (!onlyInstant) CheckStatus.READY else if (running) CheckStatus.CHECKING else CheckStatus.IDLE,
            writeFailed = false
        )
        if (onlyInstant) afterInstantFixes(newText, wasChecking = running)
        return newText
    }

    /**
     * [waiting] (unsure places Accept all left alone) moved to where they are after [applied] were
     * written into [text]; one a fix overlaps is dropped.
     */
    private fun shiftedPast(waiting: List<ReviewIssue>, text: String, applied: List<ReviewIssue>): List<ReviewIssue> {
        val ranges = applied.mapNotNull { a -> locate(a, text)?.let { it to a.replacement.length - (it.last + 1 - it.first) } }
        return waiting.mapNotNull { w ->
            if (ranges.any { (r, _) -> w.start <= r.last && r.first < w.end }) return@mapNotNull null
            val shift = ranges.filter { (r, _) -> r.last < w.start }.sumOf { it.second }
            w.copy(start = w.start + shift, end = w.end + shift)
        }
    }

    /** The field refused the write: keep everything as it was and say so. */
    private fun writeFailed(): String? {
        _state.update { it.copy(writeFailed = true) }
        return null
    }

    /** The text with every fix applied, without changing anything. Null when there are no fixes. */
    fun previewAllApplied(): String? {
        val s = _state.value
        if (s.issues.isEmpty()) return null
        return applyAll(s.text, s.issues)
    }

    fun dismiss(id: Int) {
        val wasInstant = _state.value.issues.firstOrNull { it.id == id }?.instant == true
        countDismissal(_state.value.issues.firstOrNull { it.id == id })
        _state.update { s ->
            val issue = s.issues.firstOrNull { it.id == id }
            if (issue != null) {
                dismissed.add(issue.key())
                trackSuggestion("suggestion_rejected", issue, s.text)
                record(issue, SuggestionStatus.DISMISSED)
            }
            s.copy(issues = s.issues.filterNot { it.id == id })
        }
        if (wasInstant) afterInstantCardsGone()
    }

    /**
     * Dismissing the last instant fix (or adding its word) before the AI has answered: same dead end
     * as accepting it (see afterInstantFixes), unless a check is already on its way.
     */
    private fun afterInstantCardsGone() {
        val s = _state.value
        if (s.status == CheckStatus.IDLE && s.issues.isEmpty() && !s.aiUnavailable &&
            s.text.isNotBlank() && s.checkedText != s.text && job?.isActive != true
        ) {
            job = scope.launch { runCheck(s.text, TRIGGER_BUTTON) }
        }
    }

    // ── Personal dictionary ──────────────────────────────────────────────

    /** "Wrong suggestion" on a card counts like a dismissal towards offering its word (the card stays). */
    fun noteWrong(id: Int) = countDismissal(_state.value.issues.firstOrNull { it.id == id })

    /**
     * "Add to dictionary" on card [id] (or "Add" on its offer): adds its word, then every card that
     * touches the word in this text goes at once, with no new check. "Added X · Undo" is offered.
     */
    fun addToDictionary(id: Int) {
        val word = _state.value.issues.firstOrNull { it.id == id }?.dictionaryWord ?: return
        val dict = dictionary ?: return
        if (!dictionaryActions) return
        scope.launch {
            if (!dict.add(word)) return@launch
            // The word is kept now: its dismissal count (and any offer) is done with.
            dict.answerOffer(word, OfferAnswer.ADD)
            val s = _state.value
            val keptIds = dict.filter(s.text, s.issues, listOf(word)).map { it.id }.toSet()
            val current = _state.value
            if (current.text != s.text) return@launch
            // By id: an offer flag may have changed meanwhile (refreshOffers), the card is the same.
            val checkedIds = s.issues.map { it.id }.toSet()
            val removed = current.issues.filter { it.id !in keptIds && it.id in checkedIds }
            lastAdded = word to removed
            _state.value = current.copy(issues = current.issues - removed.toSet(), addedWord = word)
            if (removed.any { it.instant }) afterInstantCardsGone()
        }
    }

    /** Undo of "Added X": the word leaves the dictionary and its cards come back (same text only). */
    fun undoAdd() {
        val (word, removed) = lastAdded ?: return
        val dict = dictionary ?: return
        lastAdded = null
        val s = _state.value
        _state.value = s.copy(addedWord = null, issues = (s.issues + removed.filter { r -> s.issues.none { it.id == r.id } }).sortedBy { it.start })
        scope.launch { dict.remove(word) }
    }

    /** The "Added X · Undo" note timed out or was closed. */
    fun clearAdded() {
        lastAdded = null
        _state.update { it.copy(addedWord = null) }
    }

    /** "Not now" / "Never for this word" on card [id]'s offer ("Add" is [addToDictionary]). */
    fun answerOffer(id: Int, answer: OfferAnswer) {
        if (answer == OfferAnswer.ADD) return addToDictionary(id)
        val word = _state.value.issues.firstOrNull { it.id == id }?.dictionaryWord ?: return
        val dict = dictionary ?: return
        scope.launch {
            dict.answerOffer(word, answer)
            refreshOffers()
        }
    }

    private fun countDismissal(issue: ReviewIssue?) {
        val word = issue?.dictionaryWord ?: return
        val dict = dictionary ?: return
        if (!dictionaryActions) return
        val key = textKey
        scope.launch {
            dict.noteDismissal(word, key)
            refreshOffers()
        }
    }

    /** The offer flag of every card, again (after a dismissal or an answer changed the counts). */
    private suspend fun refreshOffers() {
        val dict = dictionary ?: return
        val offers = _state.value.issues.mapNotNull { it.dictionaryWord }.distinct()
            .associateWith { dictionaryActions && dict.shouldOffer(it) }
        _state.update { s -> s.copy(issues = s.issues.map { i -> i.copy(offerAdd = i.dictionaryWord?.let(offers::get) ?: false) }) }
    }

    private fun dictionaryWords(): List<String> {
        val dict = dictionary ?: return emptyList()
        dict.beforeCheck()
        return dict.words()
    }

    /**
     * Cards about to be shown for [text]: without those that change a dictionary word, and with the
     * word each card could add and whether to offer it. As they are when there is no dictionary.
     */
    private suspend fun shown(text: String, issues: List<ReviewIssue>, words: List<String>): List<ReviewIssue> {
        val dict = dictionary ?: return issues
        if (issues.isEmpty()) return issues
        val kept = if (words.isEmpty()) issues else dict.filter(text, issues, words)
        if (!dictionaryActions) return kept
        val offers = mutableMapOf<String, Boolean>()
        return kept.map { issue ->
            val word = dict.wordFromSpan(issue.wordChange(text).before)
            if (word == null) issue
            else issue.copy(dictionaryWord = word, offerAdd = offers.getOrPut(word) { dict.shouldOffer(word) })
        }
    }

    /**
     * Replaces the whole text with a rewrite or translation, after [write] put it into the field
     * (only the changed span). Returns [newText], or null when the field did not take it.
     */
    fun replaceWholeText(newText: String, write: (TextEdit) -> Boolean = { true }): String? {
        val s = _state.value
        if (!write(TextEdit.between(s.text, newText))) return writeFailed()
        settleOnAccept()
        cancelCheck()
        remember(s.text)
        _state.value = SessionState(text = newText, undoText = s.text)
        maybeScheduleAutoCheck(newText)
        maybeScheduleInstant(newText)
        return newText
    }

    /**
     * Puts back the text from before the last change, one step at a time. Returns it, or null if
     * there is nothing to undo. The text it replaced can be brought back with [redo].
     */
    fun undo(): String? {
        val previous = undoStack.removeLastOrNull() ?: return null
        val current = _state.value.text
        cancelCheck()
        redoStack.addLast(current)
        _state.value = SessionState(text = previous, undoText = undoStack.lastOrNull(), redoText = current)
        maybeScheduleAutoCheck(previous)
        maybeScheduleInstant(previous)
        return previous
    }

    /** Brings back the text the last [undo] took away. Returns it, or null if there is none. */
    fun redo(): String? {
        val next = redoStack.removeLastOrNull() ?: return null
        val current = _state.value.text
        cancelCheck()
        undoStack.addLast(current)
        _state.value = SessionState(text = next, undoText = current, redoText = redoStack.lastOrNull())
        maybeScheduleAutoCheck(next)
        maybeScheduleInstant(next)
        return next
    }

    /** The Undo / Redo offer ran out (or should not be offered): forget the history. */
    fun clearUndo() {
        forgetHistory()
        _state.update { it.copy(undoText = null, redoText = null) }
    }

    /** A new change made by Yigly: [before] can be undone to, and nothing can be redone any more. */
    private fun remember(before: String) {
        undoStack.addLast(before)
        while (undoStack.size > MAX_HISTORY) undoStack.removeFirst()
        redoStack.clear()
    }

    private fun forgetHistory() {
        undoStack.clear()
        redoStack.clear()
    }

    private fun maybeScheduleAutoCheck(text: String) {
        if (autoCheck && text.trim().length >= minChars) {
            job = scope.launch {
                delay(debounceMillis)
                runCheck(text, TRIGGER_AUTO)
            }
        }
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    private fun trackSuggestion(event: String, issue: ReviewIssue, text: String) {
        events.track(event, mapOf("type" to issue.type.name.lowercase(), "language" to writingLanguage(text)))
    }

    /**
     * Model output is untrusted. Unsafe fixes (hidden characters, far too long, removing a bullet,
     * no change) are dropped first, as the shared review fixtures require; what is left is cleaned
     * ([ModelText], as on iOS), and a fix that cleaning turns into no change is dropped too.
     */
    private fun GrammarCheckResponse.toIssues(): List<ReviewIssue> {
        val fixes = fixIssues()
        // Misspelt English words from the device's rules: unsure places with up to three options.
        val unsure = spelling.mapIndexed { i, p ->
            val options = p.options
                .filter { it != p.original && ReviewIssue.acceptableReplacement(p.original, it) && ReviewIssue.keepsListMarkers(p.original, it) }
                .distinct()
                .take(MAX_OPTIONS)
            ReviewIssue(
                id = fixes.size + i,
                type = IssueType.SPELLING,
                start = p.startIndex,
                end = p.endIndex,
                original = p.original,
                replacement = options.firstOrNull() ?: p.original,
                explanation = ModelText.clean(p.explanation, allowNewlines = true, maxLength = MAX_EXPLANATION),
                options = options,
                unsure = true
            )
        }
        return fixes + unsure
    }

    private fun GrammarCheckResponse.fixIssues(): List<ReviewIssue> =
        corrections
            .filter { ReviewIssue.isSafeFix(it.original, it.replacement) }
            .map { c -> c to ModelText.clean(c.replacement, replacing = c.original) }
            .filter { (c, replacement) -> replacement != c.original }
            .mapIndexed { index, (c, replacement) ->
                ReviewIssue(
                    id = index,
                    type = IssueType.fromErrorType(c.errorType),
                    start = c.startIndex,
                    end = c.endIndex,
                    original = c.original,
                    replacement = replacement,
                    explanation = ModelText.clean(c.explanation, allowNewlines = true, maxLength = MAX_EXPLANATION),
                    confidence = c.confidence
                )
            }

    private fun ReviewIssue.key() = "$original→$replacement"

    private fun ReviewIssue.report(status: SuggestionStatus) =
        SuggestionReport(original, replacement, type.name.lowercase(), status)

    /** Logs what the user did with [issue]; the same fix decided again replaces the earlier entry. */
    private fun record(issue: ReviewIssue, status: SuggestionStatus) {
        // The report is about the AI check's answer: the rules' fixes never came from it.
        if (issue.instant) return
        outcomes.removeAll { it.original == issue.original && it.replacement == issue.replacement }
        outcomes += issue.report(status)
    }

    /**
     * Where the fix really is in [text]. The API checks a cleaned copy of the text, so its offsets can
     * be slightly off; if the expected span does not match, search near it. Null when it is gone.
     */
    private fun locate(issue: ReviewIssue, text: String): IntRange? = issue.locateIn(text)

    private fun applyAll(text: String, issues: List<ReviewIssue>): String? {
        var result = text
        var applied = 0
        // Back to front so earlier offsets stay valid while later spans change length.
        for (issue in issues.sortedByDescending { it.start }) {
            val range = locate(issue, text) ?: continue
            result = result.replaceRange(range.first, range.last + 1, issue.replacement)
            applied++
        }
        return if (applied > 0) result else null
    }

    companion object {
        /** `trigger` of `check_requested`. */
        const val TRIGGER_BUTTON = "button"
        const val TRIGGER_AUTO = "auto"

        /** How many changes Undo can step back through. */
        const val MAX_HISTORY = 20

        /** Most options an unsure place offers (shared/basic-check harper-lints.ts MAX_SPELLING_OPTIONS). */
        const val MAX_OPTIONS = 3

        /** Longest explanation shown under a fix (characters), as on iOS. */
        const val MAX_EXPLANATION = 2000

        /** A fresh key for the dismissal counter: random, so it says nothing about the field or its text. */
        private fun newTextKey(): String = java.util.UUID.randomUUID().toString()
    }
}
