package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.data.analytics.EventSink
import com.kharagedition.yiglychecker.data.feedback.DocumentRef
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import com.kharagedition.yiglychecker.data.feedback.SuggestionRef
import com.kharagedition.yiglychecker.data.feedback.languageCode
import com.kharagedition.yiglychecker.data.feedback.writingLanguage
import com.kharagedition.yiglychecker.data.remote.dto.AiMeta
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

/** The sheet's tabs, in the order they show (ASSISTANT.md: Review · Rewrite · Humanize · Translate). */
enum class AssistantTab { REVIEW, REWRITE, HUMANIZE, TRANSLATE }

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
    val aiBackAt: String? = null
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
    private val document: () -> DocumentRef? = { null }
) {
    private val _tab = MutableStateFlow(AssistantTab.REVIEW)
    val tab: StateFlow<AssistantTab> = _tab.asStateFlow()

    private val _rewrite = MutableStateFlow(RewriteState())
    val rewrite: StateFlow<RewriteState> = _rewrite.asStateFlow()

    private val _humanize = MutableStateFlow(HumanizeState())
    val humanize: StateFlow<HumanizeState> = _humanize.asStateFlow()

    private val _translate = MutableStateFlow(TranslateState())
    val translate: StateFlow<TranslateState> = _translate.asStateFlow()

    private var rewriteJob: Job? = null
    private var humanizeJob: Job? = null
    private var translateJob: Job? = null

    /** Tone results for the current text, per style: switching back shows them without a request. */
    private val toneResults = mutableMapOf<RewriteMode, Pair<List<String>, ResultOrigin>>()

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
            AssistantTab.HUMANIZE -> onHumanizeOpened()
            AssistantTab.TRANSLATE -> ensureTranslation()
        }
    }

    /** The sheet was opened (or the field changed while it was open): start from the Review tab. */
    fun onSheetOpened(startTab: AssistantTab = AssistantTab.REVIEW) {
        feedback?.dismiss() // left open when the sheet went away
        rewriteJob?.cancel()
        humanizeJob?.cancel()
        toneResults.clear()
        _rewrite.value = RewriteState(mode = startMode())
        _humanize.value = HumanizeState()
        _translate.value = TranslateState()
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
        toneResults.clear()
        extrasRefusal = null
        // Nothing of the last account's text is uploaded.
        session.reset(upload = null)
        _tab.value = AssistantTab.REVIEW
        _rewrite.value = RewriteState()
        _humanize.value = HumanizeState()
        _translate.value = TranslateState()
    }

    /** The field text changed: results for the old text no longer apply. */
    fun onTextChanged() {
        rewriteJob?.cancel()
        humanizeJob?.cancel()
        translateJob?.cancel()
        toneResults.clear()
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
        val r = _rewrite.value
        when {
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
        if (!mode.usesExtras) return
        toneResults.remove(mode)
        _rewrite.value = RewriteState(mode = mode)
        refreshRewrite(fresh = true)
    }

    /** [fresh]: tones ask the server for new versions instead of cached ones ("3 more"). */
    private fun refreshRewrite(fresh: Boolean = false) {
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
        return FeedbackTarget(
            feature = if (r.mode == RewriteMode.IMPROVE) FeedbackFeature.GRAMMAR else FeedbackFeature.TONE,
            screen = screen,
            requestId = origin?.requestId,
            inputText = input,
            outputText = output,
            model = origin?.model,
            provider = origin?.provider,
            language = writingLanguage(input),
            tone = r.mode.apiTone,
            variant = if (r.mode == RewriteMode.IMPROVE) "improve" else "v$index"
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
    }
}
