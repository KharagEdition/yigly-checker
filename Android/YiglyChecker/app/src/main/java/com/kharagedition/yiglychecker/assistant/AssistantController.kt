package com.kharagedition.yiglychecker.assistant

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

enum class AssistantTab { REVIEW, REWRITE, TRANSLATE }

/** What the Rewrite tab produces. [IMPROVE] applies the grammar fixes; the rest change the tone. */
enum class RewriteMode(val apiTone: String?, val isPremium: Boolean = false) {
    IMPROVE(null),
    FORMAL("formal"),
    SIMPLE("simple"),
    SHORTER("shorter"),
    LONGER("longer"),
    ACADEMIC("academic"),
    FUNNY("funny"),
    HUMANIZE(null, isPremium = true);

    /** Counts against the daily words for Rewrite/Tone, Translate and Write (the tone modes). */
    val usesExtras: Boolean get() = apiTone != null

    companion object {
        /**
         * The mode Rewrite opens on for the account's `preferences.rewriteStyle`. Unset or unknown is
         * Simple. "standard" (neutral register) has no tile of its own, so it opens on Improve.
         */
        fun fromStyle(style: String?): RewriteMode = when (style?.lowercase()) {
            "formal" -> FORMAL
            "shorter" -> SHORTER
            "longer" -> LONGER
            "academic" -> ACADEMIC
            "funny" -> FUNNY
            "standard" -> IMPROVE
            else -> SIMPLE
        }
    }
}

/** Voices for the Humanizer. The first is the default. */
enum class HumanizeVoice(val api: String) {
    NATURAL("natural"),
    SCHOLAR("scholar"),
    STORYTELLER("storyteller"),
    CONCISE("concise")
}

data class RewriteState(
    val mode: RewriteMode = RewriteMode.IMPROVE,
    val voice: HumanizeVoice = HumanizeVoice.NATURAL,
    val loading: Boolean = false,
    /** Versions to choose from; the tone endpoint returns up to three. */
    val results: List<String> = emptyList(),
    val index: Int = 0,
    val error: String? = null,
    /** The Humanizer was refused because the account is not on the Premium plan. */
    val premiumRequired: Boolean = false,
    /** Refused by the plan: text too long, or out of words. [error] holds the API's message too. */
    val planError: PlanLimitError? = null
) {
    val current: String? get() = results.getOrNull(index)
}

data class TranslateState(
    val source: Language? = null,
    val target: Language? = null,
    val loading: Boolean = false,
    val result: String? = null,
    val error: String? = null,
    /** Refused by the plan: text too long, or out of words. */
    val planError: PlanLimitError? = null
)

/**
 * Everything behind the assistant sheet: which tab is open and the Rewrite and Translate results.
 * Grammar fixes live in [session]. Like [CheckSession] this is pure Kotlin and unit-tested.
 *
 * [isPaid] is asked when the Humanizer is chosen so a free account sees the upgrade message without
 * spending a request. [extrasLocked] says whether the plan's daily words for Rewrite/Tone, Translate
 * and Write are used up: then tone and translation show the upgrade notice without a request.
 * Improve (grammar fixes) keeps working.
 *
 * [startMode] is the Rewrite mode a newly opened sheet starts on (the account's Rewrite style), and
 * [translateTo] the language code Translate defaults to (the account's `translateTo`).
 */
class AssistantController(
    private val repository: AssistantRepository,
    val session: CheckSession,
    private val scope: CoroutineScope,
    private val isPaid: () -> Boolean = { true },
    private val extrasLocked: () -> PlanLimitError.ExtrasLimitReached? = { null },
    private val startMode: () -> RewriteMode = { RewriteMode.IMPROVE },
    private val translateTo: () -> String? = { null }
) {
    private val _tab = MutableStateFlow(AssistantTab.REVIEW)
    val tab: StateFlow<AssistantTab> = _tab.asStateFlow()

    private val _rewrite = MutableStateFlow(RewriteState())
    val rewrite: StateFlow<RewriteState> = _rewrite.asStateFlow()

    private val _translate = MutableStateFlow(TranslateState())
    val translate: StateFlow<TranslateState> = _translate.asStateFlow()

    private var rewriteJob: Job? = null
    private var translateJob: Job? = null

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
        _tab.value = tab
        when (tab) {
            AssistantTab.REVIEW -> session.check()
            AssistantTab.REWRITE -> onRewriteOpened()
            AssistantTab.TRANSLATE -> ensureTranslation()
        }
    }

    /** The sheet was opened (or the field changed while it was open): start from the Review tab. */
    fun onSheetOpened(startTab: AssistantTab = AssistantTab.REVIEW) {
        _rewrite.value = RewriteState(mode = startMode().takeUnless { it == RewriteMode.HUMANIZE } ?: RewriteMode.IMPROVE)
        _translate.value = TranslateState()
        openTab(startTab)
    }

    /** The field text changed: results for the old text no longer apply. */
    fun onTextChanged() {
        rewriteJob?.cancel()
        translateJob?.cancel()
        _rewrite.update { RewriteState(mode = it.mode, voice = it.voice) }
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

    /** Runs [mode], also when it is already the selected one (tapping the pre-selected tile runs it). */
    fun selectRewriteMode(mode: RewriteMode) {
        _rewrite.update { RewriteState(mode = mode, voice = it.voice) }
        refreshRewrite()
    }

    fun selectVoice(voice: HumanizeVoice) {
        _rewrite.update { RewriteState(mode = RewriteMode.HUMANIZE, voice = voice) }
        refreshRewrite()
    }

    /** Cycles through the versions the tone endpoint returned. */
    fun nextVersion() {
        _rewrite.update { r ->
            if (r.results.size < 2) r else r.copy(index = (r.index + 1) % r.results.size)
        }
    }

    fun retryRewrite() = refreshRewrite()

    /** "3 more versions": asks again for the same style and shows the new versions. */
    fun moreVersions() {
        if (!_rewrite.value.mode.usesExtras) return
        _rewrite.update { RewriteState(mode = it.mode, voice = it.voice) }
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

        when (mode) {
            RewriteMode.IMPROVE -> {
                // Same fixes as the Review tab, shown as one improved text. Needs a finished check.
                session.check()
                rewriteJob = scope.launch {
                    session.state.collect { s ->
                        when (s.status) {
                            CheckStatus.READY -> {
                                val improved = session.previewAllApplied() ?: s.text
                                _rewrite.update { it.copy(results = listOf(improved), index = 0, loading = false, error = null) }
                            }
                            CheckStatus.ERROR -> _rewrite.update { it.copy(loading = false, error = s.error, planError = s.planError) }
                            else -> _rewrite.update { it.copy(loading = true, error = null, planError = null) }
                        }
                    }
                }
            }

            RewriteMode.HUMANIZE -> {
                if (!isPaid()) {
                    _rewrite.update { it.copy(premiumRequired = true, loading = false) }
                    return
                }
                val voice = _rewrite.value.voice
                rewriteJob = scope.launch {
                    _rewrite.update { it.copy(loading = true, error = null, premiumRequired = false, planError = null) }
                    when (val r = repository.humanize(text, voice.api)) {
                        is ApiResult.Success -> _rewrite.update {
                            it.copy(loading = false, results = listOf(r.data.humanized), index = 0)
                        }
                        is ApiResult.Error -> _rewrite.update {
                            if (r.errorCode == "PREMIUM_REQUIRED") it.copy(loading = false, premiumRequired = true)
                            else it.copy(loading = false, error = r.message, planError = PlanLimitError.from(r))
                        }
                        ApiResult.Loading -> Unit
                    }
                }
            }

            else -> {
                val tone = mode.apiTone ?: return
                rewriteJob = scope.launch {
                    _rewrite.update { it.copy(loading = true, error = null, planError = null) }
                    when (val r = repository.adjustTone(text, tone, fresh)) {
                        is ApiResult.Success -> _rewrite.update {
                            it.copy(loading = false, results = r.data.variations, index = 0)
                        }
                        is ApiResult.Error -> _rewrite.update {
                            it.copy(loading = false, error = r.message, planError = planErrorOf(r))
                        }
                        ApiResult.Loading -> Unit
                    }
                }
            }
        }
    }

    /** Puts the shown rewrite into the field. Returns the new text, or null if there is none. */
    fun useRewrite(): String? {
        val text = _rewrite.value.current ?: return null
        return session.replaceWholeText(text).also { onTextChanged() }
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
        runTranslation(target, source)
    }

    /** Picks the language to translate from. Choosing the current target swaps the pair. */
    fun selectSource(language: Language) {
        val (source, target) = currentPair()
        if (language.code == source.code) return
        runTranslation(language, if (language.code == target.code) source else target)
    }

    /** Picks the language to translate to. Choosing the current source swaps the pair. */
    fun selectTarget(language: Language) {
        val (source, target) = currentPair()
        if (language.code == target.code) return
        runTranslation(if (language.code == source.code) target else source, language)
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
                is ApiResult.Success -> _translate.update { it.copy(loading = false, result = r.data.translated) }
                is ApiResult.Error -> _translate.update {
                    it.copy(loading = false, error = r.message, planError = planErrorOf(r))
                }
                ApiResult.Loading -> Unit
            }
        }
    }

    /** Puts the translation into the field. Returns the new text, or null if there is none. */
    fun useTranslation(): String? {
        val text = _translate.value.result ?: return null
        return session.replaceWholeText(text).also { onTextChanged() }
    }
}
