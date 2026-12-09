package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.DocumentRef
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import com.kharagedition.yiglychecker.data.feedback.SuggestionRef
import com.kharagedition.yiglychecker.data.feedback.languageCode
import com.kharagedition.yiglychecker.data.feedback.writingLanguage
import com.kharagedition.yiglychecker.data.remote.dto.AiMeta
import com.kharagedition.yiglychecker.data.remote.dto.AssistCapabilities
import com.kharagedition.yiglychecker.data.remote.dto.AssistRequest
import com.kharagedition.yiglychecker.data.remote.dto.CustomTone
import com.kharagedition.yiglychecker.data.remote.dto.MyAssistant
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.data.repository.Language
import com.kharagedition.yiglychecker.data.repository.LanguageRepository
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The sheet's tabs, in the order they show (ASSISTANT.md: Review · Rewrite · Reply · Humanize · Translate · More). */
enum class AssistantTab { REVIEW, REWRITE, REPLY, HUMANIZE, TRANSLATE, MORE }

/** The More tab's tiles (`POST /v1/assist/{api}`), in the order they show. */
enum class AssistAction(val api: String) {
    SUMMARY(AssistRequest.SUMMARY),
    CONTINUE(AssistRequest.CONTINUE),
    EXPLAIN(AssistRequest.EXPLAIN),
    /** Tibetan only; shown only while the server says `honorific: true`. */
    HONORIFIC(AssistRequest.HONORIFIC);

    /** Explain is Copy only: it explains the text, it does not replace it. */
    val canUse: Boolean get() = this != EXPLAIN

    /** Continue's Use adds the chosen sentence after the text instead of replacing it. */
    val appends: Boolean get() = this == CONTINUE
}

/** Honorific's direction (`direction`). */
enum class HonorificDirection(val api: String) {
    TO_HONORIFIC("to_honorific"),
    TO_PLAIN("to_plain")
}

/** The More tab (A2). Nothing runs until a tile is tapped. */
data class MoreState(
    val action: AssistAction? = null,
    val direction: HonorificDirection = HonorificDirection.TO_HONORIFIC,
    val loading: Boolean = false,
    /** One result; up to three for Continue (the next sentences only). */
    val results: List<String> = emptyList(),
    val index: Int = 0,
    val error: String? = null,
    val planError: PlanLimitError? = null,
    /** 422 `LANGUAGE_NOT_AVAILABLE`: not switched on for this language yet. No retry. */
    val notAvailable: Boolean = false,
    val origin: ResultOrigin? = null,
    /** The tiles offered: Honorific only when the server's capabilities say so. */
    val actions: List<AssistAction> = AssistAction.entries - AssistAction.HONORIFIC,
    /** One of My assistants (A5) is running or showing, instead of a tile's [action]. */
    val assistantId: String? = null,
    /** My assistants was tapped without Premium: the Upgrade notice shows; nothing was sent. */
    val premiumRequired: Boolean = false
) {
    val current: String? get() = results.getOrNull(index)
}

/**
 * My tones and My assistants (A4, A5, Premium) as saved with the account, for Rewrite and More.
 * Loaded when one of those tabs opens; edited in Profile › My tones & assistants.
 */
data class MyAiState(
    val tones: List<CustomTone> = emptyList(),
    val assistants: List<MyAssistant> = emptyList(),
    val loaded: Boolean = false
)

/**
 * The text with [addition] (Continue's next sentence) added after it: a space between them unless
 * the text already ends with a space or a tsheg (Tibetan syllables join without one).
 */
fun appendContinuation(text: String, addition: String): String {
    val add = addition.trimStart()
    if (text.isEmpty()) return add
    val last = text.last()
    val separator = if (last.isWhitespace() || last == '་') "" else " "
    return text + separator + add
}

/**
 * The Rewrite grid, in order (3 × 3): Improve, Formal, Simple / Friendly, Shorter, Longer / Academic, Funny, Standard.
 * [IMPROVE] applies the grammar fixes; the rest change the tone (`POST /v1/tone/adjust`).
 */
enum class RewriteMode(val apiTone: String?) {
    IMPROVE(null),
    FORMAL("formal"),
    SIMPLE("simple"),
    FRIENDLY("friendly"),
    SHORTER("shorter"),
    LONGER("longer"),
    ACADEMIC("academic"),
    FUNNY("funny"),
    STANDARD("standard");

    /** Counts against the daily words for Rewrite/Tone, Translate and Write (the tone modes). */
    val usesExtras: Boolean get() = apiTone != null

    companion object {
        /** The mode Rewrite opens on for the account's `preferences.rewriteStyle`. Unset or unknown is Simple. */
        fun fromStyle(style: String?): RewriteMode = when (style?.lowercase()) {
            "formal" -> FORMAL
            "friendly" -> FRIENDLY
            "shorter" -> SHORTER
            "longer" -> LONGER
            "academic" -> ACADEMIC
            "funny" -> FUNNY
            "standard" -> STANDARD
            else -> SIMPLE
        }
    }
}

/** Voices for the Humanizer. The first is the default; [MY_VOICE] sends the account's voice sample. */
enum class HumanizeVoice(val api: String) {
    NATURAL("natural"),
    SCHOLAR("scholar"),
    STORYTELLER("storyteller"),
    CONCISE("concise"),
    MY_VOICE("custom")
}

/** Reply moods (`POST /v1/reply` `mood`), in the order the chips show. Neutral is the default. */
enum class ReplyMood(val api: String) {
    POSITIVE("positive"),
    NEUTRAL("neutral"),
    DECLINE("decline"),
    /** Respectful (honorific words in Tibetan). */
    RESPECTFUL("respectful")
}

/** The longest message Reply sends (the server takes 1..3000 characters). */
const val MAX_REPLY_MESSAGE = 3_000

/** The longest "What do you want to say?" (the server takes up to 300 characters). */
const val MAX_REPLY_INTENT = 300

/**
 * The Reply tab (A1): the message the user received, the mood and what to say, and the replies.
 * Nothing is sent until **Write replies** (or "↻ 3 more") is tapped.
 */
data class ReplyState(
    /** The message being replied to: from the selection, pasted, or typed. */
    val message: String = "",
    /** [message] is the field's selected text (so Use writes over the selection). */
    val fromSelection: Boolean = false,
    val mood: ReplyMood = ReplyMood.NEUTRAL,
    /** "What do you want to say?" (optional). */
    val intent: String = "",
    val loading: Boolean = false,
    /** Replies already written for this message and intent, per mood: switching back shows them again. */
    val results: Map<ReplyMood, List<String>> = emptyMap(),
    /** Which call produced each mood's replies (for feedback). */
    val origins: Map<ReplyMood, ResultOrigin> = emptyMap(),
    /** The chosen card. The first is chosen by default. */
    val index: Int = 0,
    val error: String? = null,
    /** Refused by the plan: text too long, or out of words. [error] holds the API's message too. */
    val planError: PlanLimitError? = null,
    /** 422 `LANGUAGE_NOT_AVAILABLE`: Reply in this language is not switched on yet. No retry. */
    val notAvailable: Boolean = false
) {
    /** The current mood's replies. */
    val replies: List<String> get() = results[mood].orEmpty()
    val current: String? get() = replies.getOrNull(index)
    val origin: ResultOrigin? get() = origins[mood]

    /** **Write replies** can be tapped: there is a message and this mood has no replies yet. */
    val canWrite: Boolean get() = message.isNotBlank() && !loading && results[mood] == null
}

/** The server needs at least this many characters of the writer's own text for "My voice". */
const val MIN_VOICE_SAMPLE = 50

data class RewriteState(
    val mode: RewriteMode = RewriteMode.IMPROVE,
    val loading: Boolean = false,
    /** Versions to choose from; the tone endpoint returns up to three. */
    val results: List<String> = emptyList(),
    /** The chosen card. The first is chosen by default. */
    val index: Int = 0,
    val error: String? = null,
    /** Refused by the plan: text too long, or out of words. [error] holds the API's message too. */
    val planError: PlanLimitError? = null,
    /** Which call produced [results] and the model that answered (for feedback). */
    val origin: ResultOrigin? = null,
    /**
     * Improve only: the AI was down and the server answered with its grammar rules
     * ([SessionState.aiUnavailable]). Finished, not loading: the tab says so and offers Retry.
     */
    val aiUnavailable: Boolean = false,
    /** With [aiUnavailable]: when AI is back, if Premium's fair-use limit is the reason ([SessionState.aiBackAt]). */
    val aiBackAt: String? = null,
    /** One of My tones (A4) is chosen instead of [mode]'s tile (`POST /v1/tone/custom`). */
    val customToneId: String? = null,
    /** My tones was tapped without Premium: the Upgrade notice shows; nothing was sent. */
    val premiumRequired: Boolean = false
) {
    val current: String? get() = results.getOrNull(index)
}

/** The `X-Request-ID` of the AI call behind a result and the model that answered (`data.meta`). */
data class ResultOrigin(val requestId: String?, val model: String?, val provider: String?) {
    companion object {
        fun of(requestId: String?, meta: AiMeta?) = ResultOrigin(
            requestId = requestId,
            model = meta?.model?.takeIf { it.isNotBlank() },
            provider = meta?.provider?.takeIf { it.isNotBlank() }
        )
    }
}

data class HumanizeState(
    val voice: HumanizeVoice = HumanizeVoice.NATURAL,
    val loading: Boolean = false,
    val result: String? = null,
    val error: String? = null,
    /** Not on Premium (known before asking, or refused by the server). Nothing is sent. */
    val premiumRequired: Boolean = false,
    val planError: PlanLimitError? = null,
    val origin: ResultOrigin? = null
)

data class TranslateState(
    val source: Language? = null,
    val target: Language? = null,
    val loading: Boolean = false,
    val result: String? = null,
    val error: String? = null,
    /** Refused by the plan: text too long, or out of words. */
    val planError: PlanLimitError? = null,
    val origin: ResultOrigin? = null
)

/**
 * Everything behind the assistant sheet: which tab is open and the Rewrite, Humanize and Translate
 * results. Grammar fixes live in [session]. Like [CheckSession] this is pure Kotlin and unit-tested.
 *
 * [isPaid] says whether the account is on Premium, so a free account sees the Humanize notice without
 * spending a request. [extrasLocked] says whether the plan's daily words for Rewrite/Tone, Translate
 * and Write are used up: then tone and translation show the upgrade notice without a request.
 * Improve (grammar fixes) keeps working.
 *
 * [startMode] is the Rewrite mode a newly opened sheet pre-selects (the account's Rewrite style),
 * [translateTo] the language code Translate defaults to (the account's `translateTo`), and
 * [voiceSample] the account's own writing for the Humanizer's "My voice".
 *
 * [screen] names where the sheet is (`assistant_sheet` over other apps, `editor` in the app) for
 * events and feedback; [feedback] is null where results get no thumbs (the tutorial). [document] is
 * the saved document being edited, when there is one, so feedback can be traced back to it.
 */
class AssistantController(
    private val repository: AssistantRepository,
    val session: CheckSession,
    private val scope: CoroutineScope,
    private val isPaid: () -> Boolean = { true },
    private val extrasLocked: () -> PlanLimitError.ExtrasLimitReached? = { null },
    private val startMode: () -> RewriteMode = { RewriteMode.IMPROVE },
    private val translateTo: () -> String? = { null },
    private val voiceSample: () -> String? = { null },
    private val events: EventSink = EventSink.None,
    val screen: String = SCREEN_EDITOR,
    val feedback: FeedbackSession? = null,
    private val document: () -> DocumentRef? = { null },
    private val selectedText: () -> String? = { null }
) {
    private val _tab = MutableStateFlow(AssistantTab.REVIEW)
    val tab: StateFlow<AssistantTab> = _tab.asStateFlow()

    private val _rewrite = MutableStateFlow(RewriteState())
    val rewrite: StateFlow<RewriteState> = _rewrite.asStateFlow()

    private val _humanize = MutableStateFlow(HumanizeState())
    val humanize: StateFlow<HumanizeState> = _humanize.asStateFlow()

    private val _translate = MutableStateFlow(TranslateState())
    val translate: StateFlow<TranslateState> = _translate.asStateFlow()

    private val _reply = MutableStateFlow(ReplyState())
    val reply: StateFlow<ReplyState> = _reply.asStateFlow()

    private var rewriteJob: Job? = null
    private var humanizeJob: Job? = null
    private var translateJob: Job? = null
    private var replyJob: Job? = null

    private val _more = MutableStateFlow(MoreState())
    val more: StateFlow<MoreState> = _more.asStateFlow()

    /** What the server offers this account (`GET /v1/assist/capabilities`), fetched when the sheet opens. */
    private val _capabilities = MutableStateFlow<AssistCapabilities?>(null)
    val capabilities: StateFlow<AssistCapabilities?> = _capabilities.asStateFlow()

    private var moreJob: Job? = null
    private var capabilitiesJob: Job? = null

    /** Tiles the server refused with 403 `FEATURE_NOT_AVAILABLE` in this session: hidden. */
    private val refusedActions = mutableSetOf<AssistAction>()

    /** More results for the current text, per tile (and Honorific's direction). */
    private val assistResults = mutableMapOf<Pair<AssistAction, HonorificDirection?>, Pair<List<String>, ResultOrigin>>()

    /** The UI language Explain last answered in, for Try again. */
    private var explainIn: String = "auto"

    /** Tone results for the current text, per style: switching back shows them without a request. */
    private val toneResults = mutableMapOf<RewriteMode, Pair<List<String>, ResultOrigin>>()

    private val _myAi = MutableStateFlow(MyAiState())
    val myAi: StateFlow<MyAiState> = _myAi.asStateFlow()
    private var myAiJob: Job? = null

    /** My tones and My assistants results for the current text, per id. */
    private val customToneResults = mutableMapOf<String, Pair<List<String>, ResultOrigin>>()
    private val myAssistantResults = mutableMapOf<String, Pair<List<String>, ResultOrigin>>()

    /** Whether the account is on the Premium plan (the Humanizer needs it). */
    fun isPaidUser(): Boolean = isPaid()

    /** The server's last "extras used up" refusal in this session. */
    private var extrasRefusal: PlanLimitError.ExtrasLimitReached? = null

    /** Why Rewrite/Tone, Translate and Write are locked, or null when they may be used. */
    fun extrasLock(): PlanLimitError.ExtrasLimitReached? = extrasLocked() ?: extrasRefusal

    /** Records a refusal; returns it as the plan error to show. */
    private fun planErrorOf(r: ApiResult.Error): PlanLimitError? =
        PlanLimitError.from(r).also { if (it is PlanLimitError.ExtrasLimitReached) extrasRefusal = it }

    /** The locked state's message, as the API would send it. */
    private fun PlanLimitError.ExtrasLimitReached.message(): String = toApiError().message

    /** Languages offered besides the pair in use. */
    val languages: List<Language> get() = LanguageRepository.getSupportedLanguages()

    // ── Tabs ─────────────────────────────────────────────────────────────

    fun openTab(tab: AssistantTab) {
        if (_tab.value != tab) sheetAction("tab_${tab.name.lowercase()}")
        _tab.value = tab
        when (tab) {
            AssistantTab.REVIEW -> session.check()
            AssistantTab.REWRITE -> onRewriteOpened()
            AssistantTab.REPLY -> onReplyOpened()
            AssistantTab.HUMANIZE -> onHumanizeOpened()
            AssistantTab.TRANSLATE -> ensureTranslation()
            AssistantTab.MORE -> onMoreOpened()
        }
    }

    /** The sheet was opened (or the field changed while it was open): start from the Review tab. */
    fun onSheetOpened(startTab: AssistantTab = AssistantTab.REVIEW) {
        feedback?.dismiss() // left open when the sheet went away
        rewriteJob?.cancel()
        humanizeJob?.cancel()
        replyJob?.cancel()
        moreJob?.cancel()
        toneResults.clear()
        assistResults.clear()
        customToneResults.clear()
        myAssistantResults.clear()
        // Read again when Rewrite or More opens: they may have been edited in Profile meanwhile.
        _myAi.update { it.copy(loaded = false) }
        _rewrite.value = RewriteState(mode = startMode())
        _humanize.value = HumanizeState()
        _translate.value = TranslateState()
        _reply.value = ReplyState()
        _more.value = MoreState(actions = moreActions())
        refreshCapabilities()
        openTab(startTab)
    }

    /**
     * Signed out: forget the text, every result, the plan refusal seen and any open feedback,
     * without sending anything. The next account starts from nothing.
     */
    fun forgetAccount() {
        feedback?.discard()
        rewriteJob?.cancel()
        humanizeJob?.cancel()
        translateJob?.cancel()
        replyJob?.cancel()
        moreJob?.cancel()
        capabilitiesJob?.cancel()
        myAiJob?.cancel()
        toneResults.clear()
        assistResults.clear()
        customToneResults.clear()
        myAssistantResults.clear()
        _myAi.value = MyAiState()
        refusedActions.clear()
        _capabilities.value = null
        _more.value = MoreState()
        extrasRefusal = null
        // Nothing of the last account's text is uploaded.
        session.reset(upload = null)
        _tab.value = AssistantTab.REVIEW
        _rewrite.value = RewriteState()
        _humanize.value = HumanizeState()
        _translate.value = TranslateState()
        _reply.value = ReplyState()
    }

    /** The field text changed: results for the old text no longer apply. */
    fun onTextChanged() {
        rewriteJob?.cancel()
        humanizeJob?.cancel()
        translateJob?.cancel()
        moreJob?.cancel()
        toneResults.clear()
        assistResults.clear()
        customToneResults.clear()
        myAssistantResults.clear()
        _more.update { MoreState(direction = it.direction, actions = it.actions) }
        _rewrite.update { RewriteState(mode = it.mode) }
        _humanize.update { HumanizeState(voice = it.voice) }
        _translate.update { TranslateState(source = it.source, target = it.target) }
    }

    // ── Rewrite ──────────────────────────────────────────────────────────

    /**
     * Opening Rewrite spends nothing: the saved style is only pre-selected. Improve (grammar fixes,
     * free) still runs straight away, as before. A tone runs when its tile is tapped.
     */
    private fun onRewriteOpened() {
        loadMyAi()
        val r = _rewrite.value
        when {
            // One of My tones (or its Upgrade notice) is showing: keep it, send nothing.
            r.customToneId != null || r.premiumRequired -> Unit
            r.mode == RewriteMode.IMPROVE -> refreshRewrite()
            r.mode.usesExtras -> extrasLock()?.let { lock ->
                // Show why the tones are locked; still no request.
                _rewrite.update { it.copy(loading = false, results = emptyList(), error = lock.message(), planError = lock) }
            }
            else -> Unit
        }
    }

    /**
     * The user tapped a tile. Runs [mode], also when it is the pre-selected one. A tone already
     * rewritten for this text shows its versions again without a request.
     */
    fun selectRewriteMode(mode: RewriteMode) {
        events.track("tone_selected", mapOf("tone" to (mode.apiTone ?: "improve")), screen)
        val cached = toneResults[mode]
        if (cached != null && extrasLock() == null) {
            rewriteJob?.cancel()
            _rewrite.value = RewriteState(mode = mode, results = cached.first, origin = cached.second)
            return
        }
        _rewrite.value = RewriteState(mode = mode)
        refreshRewrite()
    }

    /** Chooses the version card at [index]; Use applies the chosen one. */
    fun selectVersion(index: Int) {
        _rewrite.update { r -> if (index in r.results.indices) r.copy(index = index) else r }
    }

    fun retryRewrite() = refreshRewrite()

    /** "3 more {Style} versions": asks again for the same style, skipping the server's cache. */
    fun moreVersions() {
        val mode = _rewrite.value.mode
        _rewrite.value.customToneId?.let { id ->
            customToneResults.remove(id)
            _rewrite.value = RewriteState(mode = mode, customToneId = id)
            runCustomTone(fresh = true)
            return
        }
        if (!mode.usesExtras) return
        toneResults.remove(mode)
        _rewrite.value = RewriteState(mode = mode)
        refreshRewrite(fresh = true)
    }

    /** [fresh]: tones ask the server for new versions instead of cached ones ("3 more"). */
    private fun refreshRewrite(fresh: Boolean = false) {
        if (_rewrite.value.customToneId != null) return runCustomTone(fresh)
        if (_rewrite.value.premiumRequired) return
        val text = session.state.value.text
        val mode = _rewrite.value.mode
        rewriteJob?.cancel()
        if (mode.usesExtras) {
            extrasLock()?.let { lock ->
                _rewrite.update { it.copy(loading = false, results = emptyList(), error = lock.message(), planError = lock) }
                return
            }
        }
        if (text.isBlank()) return

        if (mode == RewriteMode.IMPROVE) {
            // Same fixes as the Review tab, shown as one improved text. Needs a finished check.
            session.check()
            rewriteJob = scope.launch {
                session.state.collect { s ->
                    when (s.status) {
                        CheckStatus.READY -> {
                            val improved = session.previewAllApplied() ?: s.text
                            val origin = ResultOrigin(s.requestId, s.model, s.provider)
                            _rewrite.update { it.copy(results = listOf(improved), index = 0, loading = false, error = null, origin = origin, aiUnavailable = false, aiBackAt = null) }
                        }
                        CheckStatus.ERROR -> _rewrite.update { it.copy(loading = false, error = s.error, planError = s.planError, aiUnavailable = false, aiBackAt = null) }
                        // The server's rules answered for the AI: finished, shown with a Retry (never "loading").
                        else -> if (s.aiUnavailable) {
                            _rewrite.update { it.copy(loading = false, results = emptyList(), error = null, planError = null, aiUnavailable = true, aiBackAt = s.aiBackAt) }
                        } else {
                            _rewrite.update { it.copy(loading = true, error = null, planError = null, aiUnavailable = false, aiBackAt = null) }
                        }
                    }
                }
            }
            return
        }

        val tone = mode.apiTone ?: return
        rewriteJob = scope.launch {
            _rewrite.update { it.copy(loading = true, error = null, planError = null) }
            when (val r = repository.adjustTone(text, tone, fresh)) {
                is ApiResult.Success -> {
                    val origin = ResultOrigin.of(r.requestId, r.data.meta)
                    // Untrusted model output: cleaned as on iOS, empty versions dropped.
                    val versions = r.data.variations.map { ModelText.clean(it, replacing = text).trim() }.filter { it.isNotEmpty() }
                    if (versions.isNotEmpty()) toneResults[mode] = versions to origin
                    _rewrite.update { it.copy(loading = false, results = versions, index = 0, origin = origin) }
                }
                is ApiResult.Error -> {
                    trackError(r)
                    _rewrite.update { it.copy(loading = false, error = r.message, planError = planErrorOf(r)) }
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    /**
     * Puts the chosen version into the field through [write]. Returns the new text, or null if there
     * is none or the field did not take it (then the result stays and the session says why).
     */
    fun useRewrite(write: (TextEdit) -> Boolean = { true }): String? {
        val text = _rewrite.value.current ?: return null
        sheetAction("use_rewrite")
        return session.replaceWholeText(text, write)?.also { onTextChanged() }
    }

    // ── My tones and My assistants (A4, A5, Premium) ─────────────────────

    /**
     * Reads the account's tones and assistants once per sheet opening (no user text is sent). Only
     * for Premium: without it the rows show a crown and the Upgrade notice instead.
     */
    private fun loadMyAi() {
        if (!isPaid() || _myAi.value.loaded || myAiJob?.isActive == true) return
        myAiJob = scope.launch {
            val r = repository.aiPreferences()
            if (r is ApiResult.Success) {
                val prefs = r.data.normalized()
                _myAi.value = MyAiState(
                    tones = prefs.toneList.filter { !it.id.isNullOrBlank() && it.name.isNotBlank() },
                    assistants = prefs.assistantList.filter { !it.id.isNullOrBlank() && it.name.isNotBlank() },
                    loaded = true
                )
            }
        }
    }

    /** A chip in Rewrite's "My tones" row: rewrites in that tone (3 versions, like a built-in tone). */
    fun selectCustomTone(tone: CustomTone) {
        val id = tone.id?.takeIf { it.isNotBlank() } ?: return
        sheetAction("my_tone")
        rewriteJob?.cancel()
        val mode = _rewrite.value.mode
        if (!isPaid()) {
            _rewrite.value = RewriteState(mode = mode, premiumRequired = true)
            return
        }
        val cached = customToneResults[id]
        if (cached != null && extrasLock() == null) {
            _rewrite.value = RewriteState(mode = mode, customToneId = id, results = cached.first, origin = cached.second)
            return
        }
        _rewrite.value = RewriteState(mode = mode, customToneId = id)
        runCustomTone(fresh = false)
    }

    /** The crowned "My tones" chip without Premium: shows the Upgrade notice, sends nothing. */
    fun showMyTonesUpgrade() {
        sheetAction("my_tones_locked")
        rewriteJob?.cancel()
        _rewrite.value = RewriteState(mode = _rewrite.value.mode, premiumRequired = true)
    }

    private fun runCustomTone(fresh: Boolean) {
        val id = _rewrite.value.customToneId ?: return
        val text = session.state.value.text
        rewriteJob?.cancel()
        extrasLock()?.let { lock ->
            _rewrite.update { it.copy(loading = false, results = emptyList(), error = lock.message(), planError = lock) }
            return
        }
        if (text.isBlank()) return
        rewriteJob = scope.launch {
            _rewrite.update { it.copy(loading = true, error = null, planError = null) }
            when (val r = repository.customTone(text, id, fresh)) {
                is ApiResult.Success -> {
                    val origin = ResultOrigin.of(r.requestId, r.data.meta)
                    val raw: List<String>? = r.data.variations
                    // Untrusted model output: cleaned as for the built-in tones, empty versions dropped.
                    val versions = raw.orEmpty().map { ModelText.clean(it, replacing = text).trim() }.filter { it.isNotEmpty() }
                    if (versions.isNotEmpty()) customToneResults[id] = versions to origin
                    _rewrite.update {
                        if (versions.isEmpty()) it.copy(loading = false, error = AssistantErrors.GENERIC)
                        else it.copy(loading = false, results = versions, index = 0, origin = origin)
                    }
                }
                is ApiResult.Error -> if (r.errorCode == PREMIUM_REQUIRED) {
                    // Premium ended meanwhile: the Upgrade notice, as for a free account.
                    _rewrite.update { RewriteState(mode = it.mode, premiumRequired = true) }
                } else {
                    trackError(r)
                    _rewrite.update { it.copy(loading = false, error = r.message, planError = planErrorOf(r)) }
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    /** One of My assistants in the More tab: one result, Copy and Use (replaces the text). */
    fun selectMyAssistant(assistant: MyAssistant) {
        val id = assistant.id?.takeIf { it.isNotBlank() } ?: return
        sheetAction("my_assistant")
        moreJob?.cancel()
        if (!isPaid()) {
            _more.update { MoreState(direction = it.direction, actions = it.actions, premiumRequired = true) }
            return
        }
        val cached = myAssistantResults[id]
        if (cached != null && extrasLock() == null) {
            _more.update { MoreState(direction = it.direction, actions = it.actions, assistantId = id, results = cached.first, origin = cached.second) }
            return
        }
        _more.update { MoreState(direction = it.direction, actions = it.actions, assistantId = id) }
        runMyAssistant()
    }

    /** The crowned "My assistants" entry without Premium: shows the Upgrade notice, sends nothing. */
    fun showMyAssistantsUpgrade() {
        sheetAction("my_assistants_locked")
        moreJob?.cancel()
        _more.update { MoreState(direction = it.direction, actions = it.actions, premiumRequired = true) }
    }

    private fun runMyAssistant() {
        val id = _more.value.assistantId ?: return
        val text = session.state.value.text
        moreJob?.cancel()
        extrasLock()?.let { lock ->
            _more.update { it.copy(loading = false, error = lock.message(), planError = lock) }
            return
        }
        if (text.isBlank()) return
        moreJob = scope.launch {
            _more.update { it.copy(loading = true, error = null, planError = null, notAvailable = false) }
            when (val r = repository.runAssistant(text, assistantId = id, presetId = null)) {
                is ApiResult.Success -> {
                    val origin = ResultOrigin.of(r.requestId, r.data.meta)
                    val raw: List<String>? = r.data.results
                    // Untrusted model output: cleaned, empty results dropped; one card.
                    val results = raw.orEmpty()
                        .map { ModelText.clean(it, allowNewlines = true, maxLength = MAX_REPLY_MESSAGE).trim() }
                        .filter { it.isNotEmpty() }
                        .take(1)
                    if (results.isNotEmpty()) myAssistantResults[id] = results to origin
                    _more.update {
                        if (results.isEmpty()) it.copy(loading = false, error = AssistantErrors.GENERIC)
                        else it.copy(loading = false, results = results, index = 0, origin = origin)
                    }
                }
                is ApiResult.Error -> when (r.errorCode) {
                    PREMIUM_REQUIRED -> _more.update { MoreState(direction = it.direction, actions = it.actions, premiumRequired = true) }
                    LANGUAGE_NOT_AVAILABLE -> _more.update { it.copy(loading = false, notAvailable = true) }
                    else -> {
                        trackError(r)
                        _more.update { it.copy(loading = false, error = r.message, planError = planErrorOf(r)) }
                    }
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    // ── Humanize ─────────────────────────────────────────────────────────

    /** Opening Humanize sends nothing; a free account sees that it is part of Premium. */
    private fun onHumanizeOpened() {
        if (!isPaid()) _humanize.update { it.copy(premiumRequired = true, loading = false) }
    }

    /** The account's voice sample, when it is long enough for "My voice". */
    fun voiceSampleOrNull(): String? = voiceSample()?.trim()?.takeIf { it.length >= MIN_VOICE_SAMPLE }

    /** Whether [voice] can be used now ("My voice" needs a sample of 50+ characters). */
    fun canUseVoice(voice: HumanizeVoice): Boolean = voice != HumanizeVoice.MY_VOICE || voiceSampleOrNull() != null

    /** Chooses a voice. Nothing is sent until Humanize is tapped. */
    fun selectVoice(voice: HumanizeVoice) {
        events.track("humanize_voice_selected", mapOf("voice" to voice.api), screen)
        humanizeJob?.cancel()
        _humanize.update { HumanizeState(voice = voice, premiumRequired = it.premiumRequired) }
    }

    /** Humanize (and "Try again"): rewrites the whole text in the chosen voice. Premium only. */
    fun runHumanize() {
        val text = session.state.value.text
        humanizeJob?.cancel()
        if (!isPaid()) {
            _humanize.update { it.copy(premiumRequired = true, loading = false) }
            return
        }
        if (text.isBlank()) return
        val voice = _humanize.value.voice
        val sample = if (voice == HumanizeVoice.MY_VOICE) voiceSampleOrNull() ?: return else null
        humanizeJob = scope.launch {
            _humanize.update { it.copy(loading = true, error = null, premiumRequired = false, planError = null) }
            when (val r = repository.humanize(text, voice.api, sample)) {
                is ApiResult.Success -> _humanize.update {
                    it.copy(loading = false, result = ModelText.clean(r.data.humanized, replacing = text), origin = ResultOrigin.of(r.requestId, r.data.meta))
                }
                is ApiResult.Error -> {
                    if (r.errorCode != "PREMIUM_REQUIRED") trackError(r)
                    _humanize.update {
                        if (r.errorCode == "PREMIUM_REQUIRED") it.copy(loading = false, premiumRequired = true, result = null)
                        else it.copy(loading = false, error = r.message, planError = PlanLimitError.from(r))
                    }
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    /** Puts the humanized text into the field. Returns the new text, or null if there is none. */
    fun useHumanized(write: (TextEdit) -> Boolean = { true }): String? {
        val text = _humanize.value.result ?: return null
        sheetAction("use_humanize")
        return session.replaceWholeText(text, write)?.also { onTextChanged() }
    }

    // ── Reply ────────────────────────────────────────────────────────────

    /**
     * Opening Reply sends nothing. The message starts as the field's selected text when the host
     * knows one; otherwise it stays empty for Paste or typing. Never another app's chat.
     */
    private fun onReplyOpened() {
        val r = _reply.value
        if (r.message.isBlank()) {
            val selected = selectedText()?.trim()?.take(MAX_REPLY_MESSAGE)
            if (!selected.isNullOrEmpty()) _reply.value = ReplyState(message = selected, fromSelection = true, mood = r.mood, intent = r.intent)
        }
        showReplyLock()
    }

    /** Words for Rewrite/Translate/Write (and Reply) used up: say so, still without a request. */
    private fun showReplyLock() {
        extrasLock()?.let { lock -> _reply.update { it.copy(loading = false, error = lock.message(), planError = lock) } }
    }

    /** The message was typed or pasted: replies written for the old one no longer apply. */
    fun setReplyMessage(text: String) {
        val message = text.take(MAX_REPLY_MESSAGE)
        if (message == _reply.value.message) return
        replyJob?.cancel()
        _reply.update { ReplyState(message = message, mood = it.mood, intent = it.intent) }
        showReplyLock()
    }

    /** Paste: the clipboard's text, read by the screen only when the user tapped Paste. */
    fun pasteReplyMessage(text: String?) {
        val clip = text?.trim().orEmpty()
        if (clip.isEmpty()) return
        sheetAction("reply_paste")
        setReplyMessage(clip)
    }

    /** "What do you want to say?" changed: replies written for the old wish no longer apply. */
    fun setReplyIntent(text: String) {
        val intent = text.take(MAX_REPLY_INTENT)
        if (intent == _reply.value.intent) return
        replyJob?.cancel()
        _reply.update { it.copy(intent = intent, loading = false, results = emptyMap(), origins = emptyMap(), index = 0) }
    }

    /** Chooses a mood. Nothing is sent; replies already written in that mood show again. */
    fun selectReplyMood(mood: ReplyMood) {
        if (mood == _reply.value.mood) return
        sheetAction("reply_mood_${mood.api}")
        replyJob?.cancel()
        _reply.update { it.copy(mood = mood, loading = false, index = 0, error = null, planError = null, notAvailable = false) }
        showReplyLock()
    }

    /** Chooses the reply card at [index]; Use applies the chosen one. */
    fun selectReply(index: Int) {
        _reply.update { r -> if (index in r.replies.indices) r.copy(index = index) else r }
    }

    /** **Write replies**: three replies in the chosen mood. Nothing is sent before this tap. */
    fun writeReplies() {
        val r = _reply.value
        if (r.message.isBlank() || r.results[r.mood] != null) return
        sheetAction("reply_write")
        runReply(fresh = false)
    }

    /** "↻ 3 more": new replies in the same mood, skipping the server's cache. */
    fun moreReplies() {
        val r = _reply.value
        if (r.results[r.mood] == null) return
        sheetAction("reply_more")
        runReply(fresh = true)
    }

    fun retryReply() = runReply(fresh = false)

    private fun runReply(fresh: Boolean) {
        val r = _reply.value
        val message = r.message.trim()
        if (message.isEmpty()) return
        replyJob?.cancel()
        extrasLock()?.let { lock ->
            _reply.update { it.copy(loading = false, error = lock.message(), planError = lock) }
            return
        }
        val mood = r.mood
        val intent = r.intent.trim().takeIf { it.isNotEmpty() }
        replyJob = scope.launch {
            _reply.update { it.copy(loading = true, error = null, planError = null, notAvailable = false) }
            when (val res = repository.reply(message, mood.api, intent, fresh)) {
                is ApiResult.Success -> {
                    val origin = ResultOrigin.of(res.requestId, res.data.meta)
                    // Untrusted model output: cleaned like other results, empty replies dropped.
                    val raw: List<String>? = res.data.replies
                    val replies = raw.orEmpty()
                        .map { ModelText.clean(it, allowNewlines = true, maxLength = MAX_REPLY_MESSAGE).trim() }
                        .filter { it.isNotEmpty() }
                    _reply.update {
                        if (replies.isEmpty()) it.copy(loading = false, error = AssistantErrors.GENERIC)
                        else it.copy(loading = false, results = it.results + (mood to replies), origins = it.origins + (mood to origin), index = 0)
                    }
                }
                is ApiResult.Error -> {
                    if (res.errorCode == LANGUAGE_NOT_AVAILABLE) {
                        // Not switched on yet for this language: a notice, no retry, nothing charged.
                        _reply.update { it.copy(loading = false, notAvailable = true) }
                    } else {
                        trackError(res)
                        _reply.update { it.copy(loading = false, error = res.message, planError = planErrorOf(res)) }
                    }
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    /**
     * Use: puts the chosen reply into the field through [write], the same way Rewrite does: over the
     * text being worked on (the selection, when the host works on one, else the field's text).
     * Returns the new text, or null if there is none or the field did not take it.
     */
    fun useReply(write: (TextEdit) -> Boolean = { true }): String? {
        val text = _reply.value.current ?: return null
        sheetAction("use_reply")
        return session.replaceWholeText(text, write)?.also { onTextChanged() }
    }

    /** A reply was copied (long-press on its card). */
    fun onReplyCopied() {
        events.track("text_copied", mapOf("feature" to FeedbackFeature.REPLY.api), screen)
        sheetAction("copy_reply")
    }

    // ── More (A2) ────────────────────────────────────────────────────────

    /**
     * Asks the server what it offers (no user text). A failure hides Honorific; the last answer is
     * kept while a new one is on its way.
     */
    private fun refreshCapabilities() {
        capabilitiesJob?.cancel()
        capabilitiesJob = scope.launch {
            val caps = (repository.capabilities() as? ApiResult.Success)?.data
            _capabilities.value = caps
            _more.update { it.copy(actions = moreActions()) }
        }
    }

    /** The tiles to show: Honorific only when the server offers it and did not refuse it. */
    private fun moreActions(): List<AssistAction> = AssistAction.entries.filter {
        it !in refusedActions && (it != AssistAction.HONORIFIC || _capabilities.value?.honorific == true)
    }

    /** Opening More sends nothing; with the words used up it says so at once. */
    private fun onMoreOpened() {
        loadMyAi()
        _more.update { it.copy(actions = moreActions()) }
        extrasLock()?.let { lock -> _more.update { it.copy(loading = false, error = lock.message(), planError = lock) } }
    }

    /**
     * A tile was tapped: runs [action] on the text (also when it is already selected). Results already
     * made for this text show again without a request. [uiLanguage] is the app's language (Explain).
     */
    fun selectAssist(action: AssistAction, uiLanguage: String) {
        if (action !in _more.value.actions) return
        sheetAction("more_${action.api}")
        explainIn = uiLanguage
        val direction = _more.value.direction
        val cached = assistResults[action to direction.takeIf { action == AssistAction.HONORIFIC }]
        if (cached != null && extrasLock() == null) {
            moreJob?.cancel()
            _more.update { it.copy(action = action, assistantId = null, premiumRequired = false, loading = false, results = cached.first, origin = cached.second, index = 0, error = null, planError = null, notAvailable = false) }
            return
        }
        _more.update { it.copy(action = action, assistantId = null, premiumRequired = false, results = emptyList(), index = 0, origin = null, error = null, planError = null, notAvailable = false) }
        runAssist(fresh = false)
    }

    /** To honorific / To plain. With Honorific chosen, it runs again in the new direction. */
    fun setHonorificDirection(direction: HonorificDirection, uiLanguage: String) {
        if (direction == _more.value.direction) return
        _more.update { it.copy(direction = direction) }
        if (_more.value.action == AssistAction.HONORIFIC) selectAssist(AssistAction.HONORIFIC, uiLanguage)
    }

    /** Chooses Continue's card at [index]. */
    fun selectAssistResult(index: Int) {
        _more.update { m -> if (index in m.results.indices) m.copy(index = index) else m }
    }

    /** "↻ 3 more" on Continue: new sentences, skipping the server's cache. */
    fun moreContinuations() {
        if (_more.value.action != AssistAction.CONTINUE || _more.value.results.isEmpty()) return
        sheetAction("more_continue_again")
        runAssist(fresh = true)
    }

    fun retryAssist() = if (_more.value.assistantId != null) runMyAssistant() else runAssist(fresh = false)

    private fun runAssist(fresh: Boolean) {
        val m = _more.value
        val action = m.action ?: return
        val text = session.state.value.text
        moreJob?.cancel()
        extrasLock()?.let { lock ->
            _more.update { it.copy(loading = false, error = lock.message(), planError = lock) }
            return
        }
        if (text.isBlank()) return
        val direction = m.direction.takeIf { action == AssistAction.HONORIFIC }
        val language = explainIn.takeIf { action == AssistAction.EXPLAIN }
        moreJob = scope.launch {
            _more.update { it.copy(loading = true, error = null, planError = null, notAvailable = false) }
            when (val r = repository.assist(action.api, text, fresh, direction?.api, language)) {
                is ApiResult.Success -> {
                    val origin = ResultOrigin.of(r.requestId, r.data.meta)
                    val raw: List<String>? = r.data.results
                    // Untrusted model output: cleaned, empty results dropped; at most three cards.
                    val results = raw.orEmpty()
                        .map { ModelText.clean(it, allowNewlines = true, maxLength = MAX_REPLY_MESSAGE).trim() }
                        .filter { it.isNotEmpty() }
                        .take(if (action == AssistAction.CONTINUE) 3 else 1)
                    if (results.isNotEmpty()) assistResults[action to direction] = results to origin
                    _more.update {
                        if (results.isEmpty()) it.copy(loading = false, error = AssistantErrors.GENERIC)
                        else it.copy(loading = false, results = results, index = 0, origin = origin)
                    }
                }
                is ApiResult.Error -> when (r.errorCode) {
                    LANGUAGE_NOT_AVAILABLE -> _more.update { it.copy(loading = false, notAvailable = true) }
                    FEATURE_NOT_AVAILABLE -> {
                        // Switched off on the server: the tile goes away for this session.
                        refusedActions += action
                        _more.update { MoreState(direction = it.direction, actions = moreActions()) }
                    }
                    else -> {
                        trackError(r)
                        _more.update { it.copy(loading = false, error = r.message, planError = planErrorOf(r)) }
                    }
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    /**
     * Use: Summary and Honorific replace the text, Continue adds the chosen sentence after it,
     * Explain has no Use. Returns the new text, or null if nothing was written.
     */
    fun useAssist(write: (TextEdit) -> Boolean = { true }): String? {
        val m = _more.value
        if (m.assistantId != null) {
            // My assistants: the result replaces the text.
            if (m.loading) return null
            val result = m.current ?: return null
            sheetAction("use_my_assistant")
            return session.replaceWholeText(result, write)?.also { onTextChanged() }
        }
        val action = m.action ?: return null
        if (!action.canUse || m.loading) return null
        val result = m.current ?: return null
        val current = session.state.value.text
        val newText = if (action.appends) appendContinuation(current, result) else result
        sheetAction("use_${action.api}")
        return session.replaceWholeText(newText, write)?.also { onTextChanged() }
    }

    /** A More result was copied. */
    fun onAssistCopied() {
        events.track("text_copied", mapOf("feature" to FeedbackFeature.ASSIST.api), screen)
        val m = _more.value
        if (m.assistantId != null) sheetAction("copy_my_assistant") else m.action?.let { sheetAction("copy_${it.api}") }
    }

    // ── Translate ────────────────────────────────────────────────────────

    /**
     * Translates to the account's [translateTo] (Tibetan when unset). Tibetan text is read as Tibetan,
     * anything else as English; when that is already the target, it goes to the other one of the two.
     */
    private fun defaultPair(text: String): Pair<Language, Language> {
        val tibetan = LanguageRepository.getLanguageByCode("tibetan")!!
        val english = LanguageRepository.getLanguageByCode("english")!!
        val source = if (text.any { it.code in 0x0F00..0x0FFF }) tibetan else english
        val preferred = translateTo()?.let { LanguageRepository.getLanguageByCode(it.lowercase()) } ?: tibetan
        val target = when {
            preferred.code != source.code -> preferred
            source.code == tibetan.code -> english
            else -> tibetan
        }
        return source to target
    }

    private fun ensureTranslation() {
        val text = session.state.value.text
        if (text.isBlank()) {
            // Nothing to translate yet, but the language pair should still show (and be pickable).
            if (_translate.value.source == null) {
                val (s, t) = defaultPair(text)
                _translate.value = TranslateState(source = s, target = t)
            }
            extrasLock()?.let { lock -> _translate.update { it.copy(error = lock.message(), planError = lock) } }
            return
        }
        val t = _translate.value
        val (source, target) =
            if (t.source != null && t.target != null) t.source to t.target else defaultPair(text)
        if (t.result != null && t.source == source && t.target == target) return
        runTranslation(source, target)
    }

    fun swapLanguages() {
        val t = _translate.value
        val source = t.source ?: return
        val target = t.target ?: return
        // Translating back: the result becomes the text to translate.
        val result = t.result
        if (result != null) {
            session.replaceWholeText(result)
            session.clearUndo()
        }
        trackPair(target, source)
        runTranslation(target, source)
    }

    /** Picks the language to translate from. Choosing the current target swaps the pair. */
    fun selectSource(language: Language) {
        val (source, target) = currentPair()
        if (language.code == source.code) return
        val newTarget = if (language.code == target.code) source else target
        trackPair(language, newTarget)
        runTranslation(language, newTarget)
    }

    /** Picks the language to translate to. Choosing the current source swaps the pair. */
    fun selectTarget(language: Language) {
        val (source, target) = currentPair()
        if (language.code == target.code) return
        val newSource = if (language.code == source.code) target else source
        trackPair(newSource, language)
        runTranslation(newSource, language)
    }

    private fun currentPair(): Pair<Language, Language> {
        val t = _translate.value
        return if (t.source != null && t.target != null) t.source to t.target else defaultPair(session.state.value.text)
    }

    fun retryTranslation() {
        val t = _translate.value
        val source = t.source ?: return
        val target = t.target ?: return
        runTranslation(source, target)
    }

    private fun runTranslation(source: Language, target: Language) {
        val text = session.state.value.text
        translateJob?.cancel()
        extrasLock()?.let { lock ->
            _translate.value = TranslateState(source = source, target = target, error = lock.message(), planError = lock)
            return
        }
        translateJob = scope.launch {
            _translate.value = TranslateState(source = source, target = target, loading = true)
            when (val r = repository.translate(text, target.code, source.code)) {
                is ApiResult.Success -> _translate.update {
                    it.copy(loading = false, result = ModelText.clean(r.data.translated, replacing = text), origin = ResultOrigin.of(r.requestId, r.data.meta))
                }
                is ApiResult.Error -> {
                    trackError(r)
                    _translate.update { it.copy(loading = false, error = r.message, planError = planErrorOf(r)) }
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    /** Puts the translation into the field. Returns the new text, or null if there is none. */
    fun useTranslation(write: (TextEdit) -> Boolean = { true }): String? {
        val text = _translate.value.result ?: return null
        sheetAction("use_translation")
        return session.replaceWholeText(text, write)?.also { onTextChanged() }
    }

    /** The translation was copied. */
    fun onTranslationCopied() {
        events.track("text_copied", mapOf("feature" to FeedbackFeature.TRANSLATION.api), screen)
        sheetAction("copy_translation")
    }

    /** A fix was accepted or dismissed in the Review tab (counted for the floating assistant only). */
    fun onReviewAction(action: String) = sheetAction(action)

    // ── Events ───────────────────────────────────────────────────────────

    /** `assistant_sheet_action`, for the floating assistant's sheet only. */
    private fun sheetAction(action: String) {
        if (screen == SCREEN_ASSISTANT) events.track("assistant_sheet_action", mapOf("action" to action), screen)
    }

    private fun trackPair(source: Language, target: Language) {
        events.track(
            "translate_pair_selected",
            mapOf("source" to languageCode(source.code), "target" to languageCode(target.code)),
            screen
        )
    }

    private fun trackError(r: ApiResult.Error) {
        events.track("error_shown", mapOf("code" to (r.errorCode ?: r.code?.toString() ?: "network"), "screen" to screen), screen)
    }

    // ── Feedback targets (what a thumbs up / down is about) ──────────────

    /**
     * The finished grammar check, or null while there is none. There is one whatever the check found
     * (also "No suggestions", after Accept all, or when Check now had nothing new to send).
     */
    fun grammarTarget(): FeedbackTarget? {
        val s = session.state.value
        if (s.status != CheckStatus.READY) return null
        val input = s.checkedText ?: s.text
        return FeedbackTarget(
            feature = FeedbackFeature.GRAMMAR,
            screen = screen,
            requestId = s.requestId,
            inputText = input,
            outputText = session.previewAllApplied() ?: input,
            model = s.model,
            provider = s.provider,
            language = writingLanguage(input),
            document = savedDocument()
        )
    }

    /**
     * "Report a problem with this check": the check with every suggestion and what the user did with
     * it (docs/design/FEEDBACK-AND-TRACKING.md, 1.5). Null while there is no finished check.
     */
    fun checkReportTarget(): FeedbackTarget? =
        grammarTarget()?.copy(suggestions = session.suggestionReport())

    /** The document being edited, once it is saved (a new draft has no id yet). */
    private fun savedDocument(): DocumentRef? = document()?.takeIf { it.id.isNotBlank() }

    /**
     * "Wrong suggestion?" on one fix: the suggestion, with the whole text as input. A grammar rules'
     * fix (instant) is reported as the rules', never as the last AI check's.
     */
    fun suggestionTarget(issue: ReviewIssue): FeedbackTarget {
        val s = session.state.value
        return FeedbackTarget(
            feature = FeedbackFeature.GRAMMAR,
            screen = screen,
            requestId = if (issue.instant) null else s.requestId,
            inputText = s.text,
            model = if (issue.instant) GrammarCheckResponse.RULES else s.model,
            provider = if (issue.instant) null else s.provider,
            language = writingLanguage(s.text),
            suggestion = SuggestionRef(issue.original, issue.replacement, issue.type.name.lowercase())
        )
    }

    /** Rewrite version [index] on screen. Improve is the grammar check behind it. */
    fun rewriteTarget(index: Int): FeedbackTarget? {
        val r = _rewrite.value
        val output = r.results.getOrNull(index) ?: return null
        if (r.loading) return null
        val input = session.state.value.text
        val origin = r.origin
        // My tones go as tone "custom": the user's own tone name never goes to feedback.
        val improve = r.customToneId == null && r.mode == RewriteMode.IMPROVE
        return FeedbackTarget(
            feature = if (improve) FeedbackFeature.GRAMMAR else FeedbackFeature.TONE,
            screen = screen,
            requestId = origin?.requestId,
            inputText = input,
            outputText = output,
            model = origin?.model,
            provider = origin?.provider,
            language = writingLanguage(input),
            tone = if (r.customToneId != null) CUSTOM else r.mode.apiTone,
            variant = if (improve) "improve" else "v$index"
        )
    }

    fun humanizeTarget(): FeedbackTarget? {
        val h = _humanize.value
        val output = h.result ?: return null
        if (h.loading) return null
        val input = session.state.value.text
        return FeedbackTarget(
            feature = FeedbackFeature.HUMANIZE,
            screen = screen,
            requestId = h.origin?.requestId,
            inputText = input,
            outputText = output,
            model = h.origin?.model,
            provider = h.origin?.provider,
            language = writingLanguage(input),
            voice = h.voice.api
        )
    }

    /** Reply card [index] on screen: the message as input, the reply as output, the mood as `tone`. */
    fun replyTarget(index: Int): FeedbackTarget? {
        val r = _reply.value
        if (r.loading) return null
        val output = r.replies.getOrNull(index) ?: return null
        val origin = r.origin
        return FeedbackTarget(
            feature = FeedbackFeature.REPLY,
            screen = screen,
            requestId = origin?.requestId,
            inputText = r.message,
            outputText = output,
            model = origin?.model,
            provider = origin?.provider,
            language = writingLanguage(r.message),
            tone = r.mood.api,
            variant = "v$index"
        )
    }

    /** More result [index] on screen: feature `assist`, the action as `variant`. */
    fun assistTarget(index: Int): FeedbackTarget? {
        val m = _more.value
        if (m.loading) return null
        // My assistants are sent as "custom": the user's own name and instruction never go to feedback.
        val action = if (m.assistantId != null) CUSTOM else m.action?.api ?: return null
        val output = m.results.getOrNull(index) ?: return null
        val input = session.state.value.text
        return FeedbackTarget(
            feature = FeedbackFeature.ASSIST,
            screen = screen,
            requestId = m.origin?.requestId,
            inputText = input,
            outputText = output,
            model = m.origin?.model,
            provider = m.origin?.provider,
            language = writingLanguage(input),
            variant = "$action-v$index",
            assistAction = action
        )
    }

    fun translateTarget(): FeedbackTarget? {
        val t = _translate.value
        val output = t.result ?: return null
        if (t.loading) return null
        return FeedbackTarget(
            feature = FeedbackFeature.TRANSLATION,
            screen = screen,
            requestId = t.origin?.requestId,
            inputText = session.state.value.text,
            outputText = output,
            model = t.origin?.model,
            provider = t.origin?.provider,
            sourceLanguage = languageCode(t.source?.code),
            targetLanguage = languageCode(t.target?.code)
        )
    }

    companion object {
        /** `screen` for events and feedback. */
        const val SCREEN_ASSISTANT = "assistant_sheet"
        const val SCREEN_EDITOR = "editor"

        /** 422 from the AI actions while a language (Tibetan) is not switched on yet. */
        const val LANGUAGE_NOT_AVAILABLE = "LANGUAGE_NOT_AVAILABLE"

        /** 403 from an AI action switched off on the server (Honorific until reviewed). */
        const val FEATURE_NOT_AVAILABLE = "FEATURE_NOT_AVAILABLE"

        /** 403 from My tones / My assistants without Premium. */
        const val PREMIUM_REQUIRED = "PREMIUM_REQUIRED"

        /** Feedback's tone / assist action for My tones and My assistants (never the user's own names). */
        const val CUSTOM = "custom"
    }
}
