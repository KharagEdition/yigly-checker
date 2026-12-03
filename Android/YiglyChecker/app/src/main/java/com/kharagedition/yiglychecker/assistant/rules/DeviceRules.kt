package com.kharagedition.yiglychecker.assistant.rules

import android.content.Context
import android.util.Log
import com.google.gson.Gson
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.assistant.RulesRun
import com.kharagedition.yiglychecker.assistant.RulesUpload
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.HarperPlan
import com.kharagedition.yiglychecker.data.remote.dto.QuickCheckAnswer
import com.kharagedition.yiglychecker.data.remote.dto.QuickPossibleIssue
import com.kharagedition.yiglychecker.data.repository.AssistantRepository

/**
 * The instant check on this device, English and Tibetan, exactly as the web app, extension and desktop
 * app run it (shared/basic-check/basic.ts `basicCheck`): the QuickJS rules bundle ([rules]) decides
 * what Harper reads (`harperPlan`), Harper ([harper], native harper-core 3.2.0, in its own process: [RemoteHarper]) lints it, and the
 * bundle turns the lints into fixes with the shared filter (`basicCheckFromLints`: the same lint
 * groups, the spelling guards, the "is this English" test, the Himalayan words and the personal
 * dictionary). Nothing of the filter is in Kotlin, so it cannot drift; the parity fixture
 * shared/rule-fixtures/english-basic-check.json proves it (HarperParityTest).
 *
 * Misspelt words come back as [GrammarCheckResponse.spellingIssues] (pick one of up to three options),
 * sure fixes as corrections. When Harper is unavailable (no library for this ABI, it failed to load),
 * or the phone has too little memory ([HarperService.phoneCanRunHarper]),
 * the Tibetan rules still answer and [DeviceAnswer.englishChecked] is false, so the caller may ask
 * the server for the English ([WithServerEnglish]). The text never leaves the device here.
 */
class DeviceRules(
    private val rules: TibetanRules,
    private val harper: EnglishLinter?,
    /** Timings and counts only, never the text. */
    private val log: (String) -> Unit = {}
) : InstantCheck {

    /** A device answer, and whether the English in it (if any) was read. */
    data class DeviceAnswer(val answer: QuickCheckAnswer, val plan: HarperPlan, val englishChecked: Boolean)

    @Volatile
    private var himalayan: List<String>? = null

    /** The last personal dictionary in Harper's form, so the bundle is not asked again for the same list. */
    @Volatile
    private var lastWords: Pair<List<String>, Set<String>>? = null

    override suspend fun check(text: String): GrammarCheckResponse? = check(text, emptyList())

    override suspend fun check(text: String, words: List<String>): GrammarCheckResponse? =
        basicCheck(text, words)?.answer?.toResponse(text)

    /** The answer, and every result for the rules-results upload ([uploadOf]). */
    override suspend fun run(text: String, words: List<String>): InstantRun? =
        basicCheck(text, words)?.let { InstantRun(it.answer.toResponse(text), uploadOf(text, it)) }

    /**
     * The whole basic check of [text]: null for blank or over-long text, or when the rules bundle
     * failed. An English-only text Harper could not read gives an empty answer with
     * [DeviceAnswer.englishChecked] false.
     */
    suspend fun basicCheck(text: String, words: List<String> = emptyList()): DeviceAnswer? {
        if (text.isBlank() || text.length > TibetanRules.MAX_CHARS) return null
        val started = System.nanoTime()
        val plan = rules.call("harperPlan", text)?.let { runCatching { gson.fromJson(it, HarperPlan::class.java) }.getOrNull() } ?: return null
        suspend fun tibetanOnly(english: Boolean): DeviceAnswer {
            val tibetan = if (TibetanRules.hasTibetan(text)) rules.quickCheck(text, words) else null
            return DeviceAnswer(tibetan ?: QuickCheckAnswer(original = text), plan, englishChecked = english)
        }
        if (plan.inputs.isEmpty()) return tibetanOnly(true)
        val lints = harper?.lint(plan.inputs) { wordLists(words) }
        if (lints == null || lints.size != plan.inputs.size || (!plan.mixed && lints[0] == null)) return tibetanOnly(false)
        val lintsJson = lints.joinToString(",", "[", "]") { it ?: "null" }
        val json = (if (words.isEmpty()) rules.call("basicCheckFromLints", text, lintsJson)
        else rules.call("basicCheckFromLints", text, lintsJson, gson.toJson(words))) ?: return tibetanOnly(false)
        val answer = runCatching { gson.fromJson(json, QuickCheckAnswer::class.java) }.getOrNull()?.takeIf { it.original == text }
            ?: return tibetanOnly(false)
        log("check: ${answer.corrections.size} fixes, ${answer.possibleIssues.size} unsure, ${text.length} chars, ${(System.nanoTime() - started) / 1_000_000} ms")
        return DeviceAnswer(answer, plan, englishChecked = answer.englishSkipped != true)
    }

    private suspend fun wordLists(words: List<String>): WordLists {
        val fixed = himalayan ?: rules.call("himalayanWords")?.let { parseStrings(it) }?.also { himalayan = it } ?: emptyList()
        val user = lastWords?.takeIf { it.first == words }?.second
            ?: (if (words.isEmpty()) emptySet() else rules.call("harperWordsFor", gson.toJson(words))?.let { parseStrings(it).toSet() } ?: emptySet())
                .also { lastWords = words to it }
        return WordLists(fixed, user)
    }

    /** Frees Harper (low memory, app in the background); the next check loads it again. */
    suspend fun release() {
        harper?.release()
    }

    companion object {
        /** `rule_id` of Harper's spelling issues (harper-lints.ts spellingIssues). */
        const val SPELLING_RULE = "harper:spelling"

        private val gson = Gson()

        /**
         * What this device's rules found in [text], for the rules-results upload, as the web app and
         * extension upload their basic check: every sure fix and every unsure place (Harper's misspelt
         * words with their options), and the engine that read each language. Tibetan is always read
         * here; English only when Harper on this phone read it ([DeviceAnswer.englishChecked]), so
         * English paragraphs the device did not read (Harper unavailable: the server answered them)
         * are not uploaded.
         */
        internal fun uploadOf(text: String, result: DeviceAnswer): RulesRun =
            RulesRun(
                text,
                RulesUpload.fixesFromAnswer(result.answer),
                if (result.englishChecked) mapOf("bo" to RulesUpload.ENGINE_TIBETAN, "en" to RulesUpload.ENGINE_HARPER)
                else mapOf("bo" to RulesUpload.ENGINE_TIBETAN)
            )

        private fun parseStrings(json: String): List<String> =
            runCatching { gson.fromJson(json, Array<String>::class.java)?.toList() }.getOrNull() ?: emptyList()

        @Volatile
        private var shared: DeviceRules? = null

        /** The one instance of this process: the app's screens, the floating pill and the keyboard share it. */
        fun shared(context: Context): DeviceRules {
            shared?.let { return it }
            return synchronized(this) {
                shared ?: DeviceRules(
                    TibetanRules.shared(context),
                    // Harper in its own process (HarperService), on phones with the memory for it.
                    if (HarperService.phoneCanRunHarper(context)) RemoteHarper(context) else null,
                    log = { if (BuildConfig.DEBUG) Log.d(TibetanRules.LOG_TAG, it) }
                ).also { shared = it }
            }
        }

        /**
         * The instant check for one session: this device's rules, and the server's quick check for
         * English while Harper is unavailable on this phone ([WithServerEnglish], throttled).
         */
        fun forSession(context: Context, repository: AssistantRepository): InstantCheck =
            WithServerEnglish(shared(context), quick = { text, words -> repository.quickCheck(text, words) })

        /** Frees Harper if it is loaded (the system is low on memory). */
        suspend fun releaseShared() {
            shared?.release()
        }
    }
}

/** The device answer as the session reads it: sure fixes, and Harper's spelling issues for the option cards. */
internal fun QuickCheckAnswer.toResponse(text: String): GrammarCheckResponse =
    GrammarCheckResponse(
        original = text,
        language = if (TibetanRules.hasTibetan(text)) "bo" else "en",
        corrections = corrections,
        spellingIssues = possibleIssues.filter { it.ruleId == DeviceRules.SPELLING_RULE }
    )

/** Spelling issues of an answer, never null (a server answer parsed by Gson has none). */
internal val GrammarCheckResponse.spelling: List<QuickPossibleIssue> get() = spellingIssues ?: emptyList()
