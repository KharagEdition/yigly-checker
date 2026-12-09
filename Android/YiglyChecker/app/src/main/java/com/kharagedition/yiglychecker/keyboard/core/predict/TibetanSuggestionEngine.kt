package com.kharagedition.yiglychecker.keyboard.core.predict

import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanScript
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanSyllable
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanText
import kotlin.math.exp

// Port of YiglyCore/Predict/TibetanSuggestionEngine.swift.

/** Engines that want to see what the user actually commits (for personal learning). */
interface CommitObserving {
    /** [syllable] was committed (tsheg, space or a tapped suggestion) after `context.previousWords`. */
    fun didCommit(syllable: String, context: TypingContext)
}

/**
 * Tibetan next-syllable prediction, syllable/word completion and conservative autocorrection,
 * fully on device.
 *
 * - Language model: syllable 3-gram ([TibetanLanguageModel]).
 * - Completion: every vocabulary syllable starting with the typed prefix, ranked by the 3-gram; the
 *   top one may be extended to a whole word from the model's word list when the rest is likely.
 * - Correction: noisy channel, ln P(candidate | context) − cost(typed | candidate) with
 *   [TibetanErrorModel], plus splitting a missing tsheg.
 * - Autocorrect replaces only syllables that are not in the vocabulary nor the start of any
 *   vocabulary syllable, and only when the best fix wins by a clear margin.
 */
class TibetanSuggestionEngine(
    val model: TibetanLanguageModel,
    private val personal: PersonalLexicon? = null,
    private val errors: TibetanErrorModel = TibetanErrorModel()
) : SuggestionEngine, CommitObserving {
    data class Tuning(
        /** Score a correction must beat the typed syllable by (nats). */
        var autocorrectMargin: Float = 4.0f,
        /** ... and beat the runner-up correction by. */
        var runnerUpMargin: Float = 1.0f,
        /** Extra margin when the typed syllable is a standard (if unseen) spelling. */
        var standardPenalty: Float = 3.0f,
        /** Score given to an out-of-vocabulary syllable as typed. */
        var unknownPlausible: Float = -13f,
        var unknownImplausible: Float = -18f,
        /** Offer a whole word when P(rest of word | first syllable) is at least this. */
        var wordContinuation: Float = 0.35f
    )

    var tuning = Tuning()
    /** Refused corrections, kept for the session even without a personal store. */
    private val insisted = HashSet<String>()

    data class Correction(val text: String, val score: Float)

    // MARK: - SuggestionEngine

    override fun suggestions(context: TypingContext): List<Suggestion> {
        val typed = TibetanText.normalize(context.currentWord)
        val history = context.previousWords.map(TibetanText::normalize)
        val ids = history.map { model.id(it) ?: TibetanLanguageModel.UNK }

        if (typed.isEmpty()) {
            return ranked(ids, history, "", 3).map { Suggestion(it, Suggestion.Kind.PREDICTION) }
        }

        val completions = ranked(ids, history, typed, 3)
        if (completions.isNotEmpty()) {
            return completions.map { Suggestion(it, if (it == typed) Suggestion.Kind.VERBATIM else Suggestion.Kind.COMPLETION) }
        }
        // Nothing starts with what was typed: it is misspelled or unknown.
        val found = corrections(typed, history, 3)
        val fix = decideAutocorrection(typed, found)
        if (fix != null) {
            val other = found.firstOrNull { it.text != fix }?.text
            return listOf(Suggestion(fix, Suggestion.Kind.CORRECTION, isAutocorrect = true), Suggestion(typed, Suggestion.Kind.VERBATIM)) +
                (other?.let { listOf(Suggestion(it, Suggestion.Kind.CORRECTION)) } ?: emptyList())
        }
        return listOf(Suggestion(typed, Suggestion.Kind.VERBATIM)) + found.take(2).map { Suggestion(it.text, Suggestion.Kind.CORRECTION) }
    }

    override fun autocorrection(word: String, context: TypingContext): String? {
        val typed = TibetanText.normalize(word)
        if (!mayCorrect(typed)) return null
        val history = context.previousWords.map(TibetanText::normalize)
        return decideAutocorrection(typed, corrections(typed, history, 2))
    }

    /** Only syllables that are unknown, not insisted on, and not the start of a known syllable are candidates for autocorrect. */
    private fun mayCorrect(typed: String): Boolean {
        if (typed.isEmpty() || insisted.contains(typed) || personal?.isInsisted(typed) == true) return false
        return model.id(typed) == null && model.idRange(typed).isEmpty()
    }

    private fun decideAutocorrection(typed: String, found: List<Correction>): String? {
        if (!mayCorrect(typed)) return null
        val best = found.firstOrNull() ?: return null
        val standard = TibetanSyllable.isStandard(typed)
        val typedScore = if (standard || TibetanSyllable.isPlausible(typed)) tuning.unknownPlausible else tuning.unknownImplausible
        val needed = tuning.autocorrectMargin + (if (standard) tuning.standardPenalty else 0f)
        if (best.score - typedScore < needed) return null
        if (found.size > 1 && best.score - found[1].score < tuning.runnerUpMargin) return null
        return best.text
    }

    override fun learn(word: String) {
        val w = TibetanText.normalize(word)
        insisted.add(w)
        personal?.insist(w)
    }

    override fun didCommit(syllable: String, context: TypingContext) {
        personal?.record(TibetanText.normalize(syllable), context.previousWords.lastOrNull()?.let(TibetanText::normalize))
    }

    // MARK: - Ranking

    private class Scored(val text: String, val id: Int, val score: Double)

    /** Up to [count] suggestions: syllables completing [prefix], best first. The best may be extended into a multi-syllable word. */
    fun ranked(ids: List<Int>, history: List<String>, prefix: String, count: Int): List<String> {
        val range = model.idRange(prefix)
        val scorer = model.scorer(ids)
        val candidates = ArrayList<Int>()
        scorer.listed(range, candidates)
        candidates.addAll(model.topByUnigram(range, minOf(64, count + candidates.size)))
        val previous = history.lastOrNull()
        val mix = personal?.weight(previous) ?: 0.0
        val userOnly = ArrayList<String>()
        if (personal != null && mix > 0) {
            for (s in personal.syllables(prefix, previous)) {
                val id = model.id(s)
                if (id != null) candidates.add(id) else userOnly.add(s)
            }
        }
        val scored = ArrayList<Scored>()
        val seen = HashSet<Int>()
        for (id in candidates) {
            if (!seen.add(id)) continue
            var p = exp(scorer.logProb(id)).toDouble()
            if (mix > 0 && personal != null) {
                p = (1 - mix) * p + mix * personal.probability(model.syllable(id), previous)
            }
            scored.add(Scored("", id, p))
        }
        // Syllables only this user types (names, dialect) can be suggested too.
        for (s in userOnly) scored.add(Scored(s, -1, mix * (personal?.probability(s, previous) ?: 0.0)))
        scored.sortWith { a, b -> if (a.score != b.score) b.score.compareTo(a.score) else a.id.compareTo(b.id) }
        val out = scored.take(count).map { if (it.id >= 0) model.syllable(it.id) else it.text }.toMutableList()
        val top = scored.firstOrNull()
        if (top != null && top.id >= 0 && out.size == count) {
            val word = wordExtension(top.id, ids, scored[count - 1].score / top.score)
            if (word != null) out[count - 1] = word
        }
        return out
    }

    /** The likeliest whole word starting with syllable [first], if the rest of it is likely enough, as text joined by tsheg. */
    internal fun wordExtension(first: Int, history: List<Int>, minimum: Double): String? {
        var bestRest: List<Int>? = null
        var bestP = Float.NEGATIVE_INFINITY
        for (word in model.words(first, limit = 8)) {
            val context = ArrayList(history).apply { add(first) }
            var lp = 0f
            for (id in word.rest) {
                lp += model.scorer(context.takeLast(2)).logProb(id)
                context.add(id)
            }
            if (lp > bestP) { bestP = lp; bestRest = word.rest }
        }
        val rest = bestRest ?: return null
        if (exp(bestP) < tuning.wordContinuation || exp(bestP).toDouble() <= minimum) return null
        return (listOf(first) + rest).joinToString(TibetanScript.TSHEG) { model.syllable(it) }
    }

    // MARK: - Correction

    /** Correction candidates for a typed syllable, best first, scored as ln P(candidate | history) − edit cost. Includes splitting at a missing tsheg. */
    fun corrections(typed: String, history: List<String>, limit: Int): List<Correction> {
        val ids = history.map { model.id(it) ?: TibetanLanguageModel.UNK }
        val scorer = model.scorer(ids)
        val out = ArrayList<Correction>()
        for ((candidate, cost) in errors.candidates(typed, prefilter = model::mightContain, accept = { model.id(it) != null })) {
            val id = model.id(candidate) ?: continue
            out.add(Correction(candidate, scorer.logProb(id) - cost))
        }
        // Two syllables typed without the tsheg between them.
        val cps = typed.codePoints().toArray()
        if (cps.size >= 2) {
            for (cut in 1 until cps.size) {
                val a = String(cps, 0, cut)
                val b = String(cps, cut, cps.size - cut)
                val ia = model.id(a) ?: continue
                val ib = model.id(b) ?: continue
                val lp = scorer.logProb(ia) + model.scorer((ids + ia).takeLast(2)).logProb(ib)
                out.add(Correction(a + TibetanScript.TSHEG + b, lp - errors.costs.missingTsheg))
            }
        }
        out.sortWith { x, y -> if (x.score != y.score) y.score.compareTo(x.score) else x.text.compareTo(y.text) }
        return out.take(limit)
    }
}
