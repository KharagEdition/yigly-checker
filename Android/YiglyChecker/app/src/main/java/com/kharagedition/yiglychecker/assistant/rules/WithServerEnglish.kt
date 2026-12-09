package com.kharagedition.yiglychecker.assistant.rules

import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.data.remote.dto.QuickPossibleIssue
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.delay

/**
 * The instant check with the server's quick check (`POST /v1/grammar/quick`: rules only, free) for
 * the English, used only while Harper cannot run on this phone ([DeviceRules] says the English was not
 * read). Tibetan always comes from the device.
 *
 * Thrifty, because it is called as the user types (owner's rules, 2026-12-02):
 * - only after a [PAUSE_MILLIS] pause in typing, or at once when [WORDS_BURST] or more words were
 *   written since the last call;
 * - only the sentences that changed: each English sentence's answer (sure fixes, and misspelt words
 *   with their options, as the device gives them) is cached ([MAX_CACHED]
 *   sentences), so unchanged text is never sent again, and a text whose sentences are all cached makes
 *   no call;
 * - after a failure (offline, signed out, rate limit) no call for [BACKOFF_MILLIS].
 *
 * Sentences are sent together in one request, separated by blank lines, and the answer is cut back
 * into sentences. The text sent is the English only; it is checked in memory on the server and never
 * stored (backend grammar.router.ts).
 */
class WithServerEnglish(
    private val device: DeviceRules,
    private val quick: suspend (text: String, dictionary: List<String>) -> ApiResult<GrammarCheckResponse>,
    private val now: () -> Long = System::currentTimeMillis,
    /** The session already waited this long after the last change before calling (CheckSession.instantDelayMillis). */
    private val alreadyWaitedMillis: Long = 300
) : InstantCheck {

    /** One sentence's answer: sure fixes and spelling issues, offsets in the sentence. */
    private data class Found(val fixes: List<GrammarCorrection>, val spelling: List<QuickPossibleIssue>)

    /** English sentence → its answer. Access order: the oldest goes first. */
    private val cache = object : LinkedHashMap<String, Found>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Found>?) = size > MAX_CACHED
    }
    private var wordsAtLastCall = 0
    private var blockedUntil = 0L

    /** How many requests went to the server (tests and debug logs). */
    @Volatile
    var requests = 0
        private set

    override suspend fun check(text: String): GrammarCheckResponse? = check(text, emptyList())

    override suspend fun check(text: String, words: List<String>): GrammarCheckResponse? = run(text, words)?.response

    /**
     * The answer to show, and for the rules-results upload only what this device read
     * ([DeviceRules.uploadOf]): the server's English answers are shown, never uploaded.
     */
    override suspend fun run(text: String, words: List<String>): InstantRun? {
        val result = device.basicCheck(text, words) ?: return null
        return InstantRun(withServerEnglish(text, words, result), DeviceRules.uploadOf(text, result))
    }

    private suspend fun withServerEnglish(text: String, words: List<String>, result: DeviceRules.DeviceAnswer): GrammarCheckResponse {
        val response = result.answer.toResponse(text)
        if (result.englishChecked) return response

        val sentences = result.plan.inputs.zip(result.plan.starts).flatMap { (input, start) -> sentencesOf(input, start) }
        if (sentences.isEmpty()) return response
        val missing = synchronized(cache) { sentences.filter { it.text !in cache } }.distinctBy { it.text }
        if (missing.isNotEmpty() && now() >= blockedUntil) {
            val wordCount = WORD.findAll(text).count()
            // Wait for a pause in typing unless a burst of new words was written; a change cancels the wait.
            if (wordCount - wordsAtLastCall < WORDS_BURST) delay((PAUSE_MILLIS - alreadyWaitedMillis).coerceAtLeast(0))
            ask(missing, words.filter { w -> missing.any { it.text.contains(w) } })
            wordsAtLastCall = wordCount
        }
        val found = synchronized(cache) { sentences.mapNotNull { s -> cache[s.text]?.let { s.start to it } } }
        val english = found.flatMap { (at, f) -> f.fixes.map { it.copy(startIndex = it.startIndex + at, endIndex = it.endIndex + at) } }
        val tibetan = response.corrections
        val kept = english.filter { e -> tibetan.none { t -> e.startIndex < t.endIndex && t.startIndex < e.endIndex } }
        val taken = tibetan + kept
        val spelling = found.flatMap { (at, f) -> f.spelling.map { it.copy(startIndex = it.startIndex + at, endIndex = it.endIndex + at) } }
            .filter { s -> taken.none { t -> s.startIndex < t.endIndex && t.startIndex < s.endIndex } }
        return response.copy(
            corrections = taken.sortedBy { it.startIndex },
            spellingIssues = (response.spelling + spelling).sortedBy { it.startIndex }
        )
    }

    /** One request for [missing]; their answers go into the cache (empty when the server found nothing). */
    private suspend fun ask(missing: List<Sentence>, dictionary: List<String>) {
        val joined = StringBuilder()
        val at = missing.map { s -> joined.length.also { joined.append(s.text).append(SEPARATOR) } }
        val sent = joined.toString().trimEnd()
        requests++
        when (val result = quick(sent, dictionary)) {
            is ApiResult.Success -> {
                val answer = result.data
                if (answer.original.isNotEmpty() && answer.original != sent) return // offsets would not line up
                synchronized(cache) {
                    missing.forEachIndexed { i, s ->
                        val from = at[i]
                        val to = from + s.text.length
                        val fixes = answer.corrections
                            .filter { it.startIndex >= from && it.endIndex <= to && it.endIndex > it.startIndex }
                            .map { it.copy(startIndex = it.startIndex - from, endIndex = it.endIndex - from) }
                        // Misspelt words: the user picks one of the server's options, as with the device's.
                        val spelling = answer.possibleIssues.orEmpty()
                            .filter { it.ruleId == DeviceRules.SPELLING_RULE && it.startIndex >= from && it.endIndex <= to && it.endIndex > it.startIndex }
                            .map { it.copy(startIndex = it.startIndex - from, endIndex = it.endIndex - from) }
                        cache[s.text] = Found(fixes, spelling)
                    }
                }
            }
            else -> blockedUntil = now() + BACKOFF_MILLIS
        }
    }

    internal data class Sentence(val text: String, val start: Int)

    companion object {
        const val PAUSE_MILLIS = 2_000L
        const val WORDS_BURST = 8
        const val BACKOFF_MILLIS = 60_000L
        const val MAX_CACHED = 300
        private const val SEPARATOR = "\n\n"
        private val WORD = Regex("""\p{L}+""")

        /** A sentence: up to and including its end punctuation, or a line. Trailing spaces are not part of it. */
        private val SENTENCE = Regex("""[^.!?\n]+(?:[.!?]+["'”’)]*)?""")

        /** The sentences of [input] (which starts at [start] in the text) that have a letter, with their offsets in the text. */
        internal fun sentencesOf(input: String, start: Int): List<Sentence> =
            SENTENCE.findAll(input).mapNotNull { m ->
                val lead = m.value.length - m.value.trimStart().length
                val body = m.value.trim()
                if (body.none { it.isLetter() }) null else Sentence(body, start + m.range.first + lead)
            }.toList()
    }
}
