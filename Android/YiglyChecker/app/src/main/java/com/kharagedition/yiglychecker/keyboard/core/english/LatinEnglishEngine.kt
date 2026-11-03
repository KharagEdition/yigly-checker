package com.kharagedition.yiglychecker.keyboard.core.english

import com.kharagedition.yiglychecker.keyboard.core.EditDistance
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.WordCase

// Port of YiglyEnglish/LatinEnglishEngine.swift.

/**
 * English suggestions from the LatinIME port ([LatinSuggest]): typo correction that knows which keys
 * are neighbours, completions, next-word prediction, and the user's learned words. Fully offline.
 *
 * The bar and autocorrect follow LatinIME's rules with three deliberately safer choices: a word that
 * is in the dictionary (or learned) is never autocorrected, whitelist shortcuts only replace words
 * that aren't real words, and a completion is never applied automatically.
 */
class LatinEnglishEngine(
    private val main: Lexicon,
    private val learned: LearnedWords,
    private val geometry: KeyboardGeometry = KeyboardGeometry.qwerty,
    autocorrect: Autocorrect = Autocorrect.MODEST
) : SuggestionEngine {

    /** LatinIME's autocorrect thresholds (config-auto-correction-thresholds.xml). */
    enum class Autocorrect(val threshold: Float) { MODEST(0.185f), AGGRESSIVE(0.067f) }

    companion object {
        /** Probability given to learned words: 150, +10 per time learned, up to 230. */
        fun learnedProbability(count: Int): Int = minOf(150 + 10 * count, 230)
    }

    private val threshold = autocorrect.threshold
    private var userLexicon: Lexicon? = null
    private var userLexiconIsStale = true
    private var cache: Pair<String, Analysis>? = null

    /**
     * An extra source of valid words, asked only about words whose letters aren't in the dictionary
     * at all (iOS plugs in UITextChecker; Android has nothing comparable offline, so it stays null).
     */
    var isKnownWord: ((String) -> Boolean)? = null

    /** Size of the mapped dictionary file, for diagnostics. */
    val dictionaryBytes: Int get() = main.byteCount

    // MARK: - SuggestionEngine

    override fun suggestions(context: TypingContext): List<Suggestion> {
        val typed = context.currentWord
        if (typed.isEmpty()) return predictions(context)
        if (typed.none { it.isLetter() }) return emptyList()

        val analysis = analyze(context)
        val result = ArrayList<Suggestion>()
        fun add(text: String, kind: Suggestion.Kind, autocorrect: Boolean = false) {
            if (result.size >= 3 || result.any { it.text == text }) return
            result.add(Suggestion(text, kind, autocorrect))
        }

        val fix = analysis.autocorrect
        if (fix != null) {
            add(typed, Suggestion.Kind.VERBATIM)
            add(WordCase.match(fix.text, typed), Suggestion.Kind.CORRECTION, autocorrect = true)
        } else if (analysis.typedIsValid) {
            add(typed, Suggestion.Kind.VERBATIM)
        }
        val typedKeyLength = Lexicon.key(typed).size
        for (word in analysis.results) {
            val isCompletion = word.isCompletion && Lexicon.key(word.text).size > typedKeyLength
            add(WordCase.match(word.text, typed), if (isCompletion) Suggestion.Kind.COMPLETION else Suggestion.Kind.CORRECTION)
        }
        if (result.isEmpty()) add(typed, Suggestion.Kind.VERBATIM)
        return result
    }

    override fun autocorrection(word: String, context: TypingContext): String? {
        val ctx = TypingContext(word, context.previousWords, context.startsSentence)
        val fix = analyze(ctx).autocorrect ?: return null
        val cased = WordCase.match(fix.text, word)
        return if (cased == word) null else cased
    }

    override fun learn(word: String) {
        learned.learn(word)
        userLexiconIsStale = true
        cache = null
    }

    // MARK: - Analysis

    class Analysis(
        /** Best first, the typed word excluded. */
        val results: List<ScoredWord>,
        val typedIsValid: Boolean,
        val autocorrect: ScoredWord?
    )

    internal fun analyze(context: TypingContext): Analysis {
        val typed = context.currentWord
        val cacheKey = typed + "|" + context.startsSentence + "|" + (context.previousWords.lastOrNull() ?: "")
        cache?.let { if (it.first == cacheKey) return it.second }

        val input = ProximityState(typed.map { TouchPoint(it) }, geometry)
        val merged = HashMap<String, ScoredWord>()
        val mainResults = LatinSuggest(main, input, contextProbability(context)).run()
        val user = currentUserLexicon()?.let { LatinSuggest(it, input, emptyMap()).run() } ?: emptyList()
        for (word in mainResults + user) {
            val existing = merged[word.text]
            if (existing == null || existing.score < word.score) merged[word.text] = word
        }
        val results = merged.values
            .filter { it.text != typed }
            .sortedWith { a, b -> if (a.score != b.score) b.score.compareTo(a.score) else a.text.compareTo(b.text) }

        val typedIsValid = isValid(typed)
        var autocorrect: ScoredWord? = null
        if (!typedIsValid && typed.all { it.isLetter() || it == '\'' || it == '’' }) {
            val best = results.firstOrNull { WordCase.match(it.text, typed) != typed }
            if (best != null && (best.kind == ScoredWord.Kind.WHITELIST || allowsAutocorrection(typed, best))) autocorrect = best
        }
        val analysis = Analysis(results, typedIsValid, autocorrect)
        cache = Pair(cacheKey, analysis)
        return analysis
    }

    /** `AutoCorrectionUtils.suggestionExceedsThreshold` with `AutocorrectionThresholdUtils::calcNormalizedScore`. */
    private fun allowsAutocorrection(typed: String, word: ScoredWord): Boolean {
        if (word.isCompletion || word.isOffensive || word.score <= 0) return false
        // Compared with the typed capitalization applied, as LatinIME does ("Teh" → "The").
        val candidate = WordCase.match(word.text, typed)
        val length = candidate.codePointCount(0, candidate.length)
        val distance = EditDistance.between(typed, candidate)
        if (distance >= length) return false
        val weight = 1 - distance.toFloat() / length.toFloat()
        val normalized = word.score.toFloat() / LatinSuggest.OUTPUT_SCALE * weight
        return normalized >= threshold
    }

    /** In the dictionary as typed or lowercased ("The" → "the"), or learned. */
    internal fun isValid(word: String): Boolean {
        if (learned.contains(word)) return true
        if (word.any { it.isDigit() }) return true
        val lowered = word.lowercase()
        val entries = main.words(Lexicon.key(word))
        if (entries.isEmpty()) return isKnownWord?.invoke(word) ?: false
        return entries.any { !it.isNotAWord && (it.text == word || it.text == lowered) }
    }

    // MARK: - Next word

    private fun predictions(context: TypingContext): List<Suggestion> {
        val bigrams = bigrams(context) ?: return emptyList()
        val seen = HashSet<String>()
        return bigrams
            .map { Pair(main.word(it.offset), it.encoded) }
            .filter { !it.first.isOffensive && !it.first.isNotAWord }
            .map { Pair(it.first.text, Probability.forBigram(it.first.probability, it.second)) }
            .sortedWith { a, b -> if (a.second != b.second) b.second - a.second else a.first.compareTo(b.first) }
            .mapNotNull { item ->
                val text = if (context.startsSentence) item.first.substring(0, 1).uppercase() + item.first.substring(1) else item.first
                if (!seen.add(text.lowercase())) null else Suggestion(text, Suggestion.Kind.PREDICTION)
            }
            .take(3)
    }

    /** Bigram probabilities for the word being typed, keyed by word offset. */
    private fun contextProbability(context: TypingContext): Map<Int, Int> {
        val bigrams = bigrams(context) ?: return emptyMap()
        val result = HashMap<Int, Int>()
        for (bigram in bigrams) {
            val unigram = main.word(bigram.offset).probability
            result[bigram.offset] = Probability.forBigram(unigram, bigram.encoded)
        }
        return result
    }

    private fun bigrams(context: TypingContext): List<Lexicon.Bigram>? {
        if (context.startsSentence) return main.bigrams(null)
        val previous = context.previousWords.lastOrNull() ?: return null
        val candidates = main.words(Lexicon.key(previous)).filter { !it.isNotAWord }
        val lowered = previous.lowercase()
        val word = candidates.firstOrNull { it.text == previous }
            ?: candidates.firstOrNull { it.text == lowered }
            ?: candidates.firstOrNull() ?: return null
        return main.bigrams(word)
    }

    // MARK: - User dictionary

    private fun currentUserLexicon(): Lexicon? {
        if (userLexiconIsStale) {
            val entries = learned.all.map { Pair(it.key, learnedProbability(it.value)) }
            userLexicon = if (entries.isEmpty()) null else runCatching { Lexicon.fromBytes(TrieBuilder.build(entries)) }.getOrNull()
            userLexiconIsStale = false
        }
        return userLexicon
    }
}
