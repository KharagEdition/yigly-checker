package com.kharagedition.yiglychecker.assistant.dictionary

import com.google.gson.Gson
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.google.gson.annotations.SerializedName
import com.kharagedition.yiglychecker.assistant.ReviewIssue
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules

/** The answer to the "Add it to your dictionary?" offer (plan §3.4). */
enum class OfferAnswer(val api: String) { ADD("add"), NOT_NOW("not_now"), NEVER("never") }

/** [validateWord]'s answer: the word as it is stored, or why it cannot be added (a `WordProblem` of the core module). */
data class WordCheck(
    @SerializedName("ok") val ok: Boolean = false,
    @SerializedName("word") val word: String? = null,
    @SerializedName("script") val script: String? = null,
    @SerializedName("problem") val problem: String? = null
)

data class ListRejection(
    @SerializedName("word") val word: String? = null,
    @SerializedName("problem") val problem: String? = null
)

/** [applyListOps]'s answer. */
data class ListOpsResult(
    @SerializedName("words") val words: List<String>? = null,
    @SerializedName("rejected") val rejected: List<ListRejection>? = null
)

/**
 * The personal dictionary's logic, with one copy for every app: the TypeScript core module
 * (backend/src/utils/basic-check/dictionary.ts, contract shared/rule-fixtures/dictionary.json) run in
 * the rules bundle. Nothing here is a Kotlin port. Every call returns null (or keeps everything) when
 * the engine is unavailable; the server filters the AI check's answer too.
 */
interface DictionaryEngine {
    /** [issues] (offsets in [text]) without those that change or remove one of [words]. */
    suspend fun filter(text: String, issues: List<ReviewIssue>, words: List<String>): List<ReviewIssue>

    /** The [words] that occur in [text], in order of first occurrence, at most [max]: sent with an AI check. */
    suspend fun wordsInText(text: String, words: List<String>, max: Int): List<String>

    suspend fun validateWord(raw: String): WordCheck?

    /** The entry a card's span would add (possessive dropped), or null when the span is not one valid word. */
    suspend fun wordFromSpan(span: String): String?

    suspend fun applyListOps(words: List<String>, add: List<String>, remove: List<String>, max: Int): ListOpsResult?

    /** The dismissal counter (JSON, kept as it is on the device). */
    suspend fun emptyDismissals(): String?
    suspend fun noteDismissal(state: String, word: String, textKey: String, now: Long): String?
    suspend fun shouldOffer(state: String, word: String): Boolean
    suspend fun answerOffer(state: String, word: String, answer: OfferAnswer, now: Long): String?
}

/** [DictionaryEngine] in the QuickJS rules bundle ([TibetanRules.call]), the process's one JS context. */
class BundleDictionaryEngine(private val rules: TibetanRules) : DictionaryEngine {
    private val gson = Gson()

    override suspend fun filter(text: String, issues: List<ReviewIssue>, words: List<String>): List<ReviewIssue> {
        if (issues.isEmpty() || words.isEmpty()) return issues
        // Each card as a correction on the text; `i` (its place in the list) comes back on those kept.
        val corrections = issues.mapIndexed { i, issue ->
            JsonObject().apply {
                addProperty("i", i)
                addProperty("start_index", issue.start)
                addProperty("end_index", issue.end)
                addProperty("replacement", issue.replacement)
            }
        }
        val answer = JsonObject().apply { add("corrections", gson.toJsonTree(corrections)) }
        val json = rules.call("filterAnswer", text, answer.toString(), gson.toJson(words)) ?: return issues
        val kept = runCatching {
            JsonParser.parseString(json).asJsonObject["corrections"].asJsonArray.map { it.asJsonObject["i"].asInt }.toSet()
        }.getOrNull() ?: return issues
        return issues.filterIndexed { i, _ -> i in kept }
    }

    override suspend fun wordsInText(text: String, words: List<String>, max: Int): List<String> {
        if (words.isEmpty() || text.isEmpty()) return emptyList()
        val json = rules.call("wordsInText", text, gson.toJson(words), max) ?: return emptyList()
        return strings(json) ?: emptyList()
    }

    override suspend fun validateWord(raw: String): WordCheck? =
        rules.call("validateWord", raw)?.let { runCatching { gson.fromJson(it, WordCheck::class.java) }.getOrNull() }

    override suspend fun wordFromSpan(span: String): String? {
        if (span.isBlank()) return null
        val json = rules.call("wordFromSpan", span) ?: return null
        return runCatching { JsonParser.parseString(json).takeUnless { it.isJsonNull }?.asString }.getOrNull()
    }

    override suspend fun applyListOps(words: List<String>, add: List<String>, remove: List<String>, max: Int): ListOpsResult? {
        val ops = JsonObject().apply {
            add("add", gson.toJsonTree(add))
            add("remove", gson.toJsonTree(remove))
        }
        return rules.call("applyListOps", gson.toJson(words), ops.toString(), max)
            ?.let { runCatching { gson.fromJson(it, ListOpsResult::class.java) }.getOrNull() }
    }

    override suspend fun emptyDismissals(): String? = rules.call("emptyDismissals")

    override suspend fun noteDismissal(state: String, word: String, textKey: String, now: Long): String? =
        rules.call("noteDismissal", state, word, textKey, now)

    override suspend fun shouldOffer(state: String, word: String): Boolean =
        rules.call("shouldOffer", state, word) == "true"

    override suspend fun answerOffer(state: String, word: String, answer: OfferAnswer, now: Long): String? =
        rules.call("answerOffer", state, word, answer.api, now)

    private fun strings(json: String): List<String>? =
        runCatching { JsonParser.parseString(json).asJsonArray.map { it.asString } }.getOrNull()
}
