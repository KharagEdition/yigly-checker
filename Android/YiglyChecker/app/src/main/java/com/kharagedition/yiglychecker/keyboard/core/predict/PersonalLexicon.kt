package com.kharagedition.yiglychecker.keyboard.core.predict

import com.kharagedition.yiglychecker.keyboard.core.KeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanText

// Port of YiglyCore/Predict/PersonalLexicon.swift.

/**
 * A small on-device memory of what this user types: syllable and syllable-pair counts, plus
 * syllables they refused to have corrected. Stored in the keyboard's preferences (never uploaded),
 * capped so it stays a few hundred kilobytes at most.
 */
class PersonalLexicon(
    private val store: KeyValueStore,
    private val key: String = "tibetanPersonal.v1",
    private val limit: Int = 4000
) {
    private val unigrams = HashMap<String, Int>()
    private val bigrams = HashMap<String, Int>()
    private val insisted = LinkedHashSet<String>()
    private var unsaved = 0
    var total: Int = 0
        private set

    init {
        // Lines: "u<TAB>syllable<TAB>count", "b<TAB>prev<US>syllable<TAB>count", "i<TAB>syllable".
        store.getString(key)?.lineSequence()?.forEach { line ->
            val parts = line.split('\t')
            when (parts.getOrNull(0)) {
                "u" -> if (parts.size == 3) parts[2].toIntOrNull()?.let { unigrams[parts[1]] = it }
                "b" -> if (parts.size == 3) parts[2].toIntOrNull()?.let { bigrams[parts[1]] = it }
                "i" -> if (parts.size == 2) insisted.add(parts[1])
            }
        }
        total = unigrams.values.sum()
    }

    companion object {
        const val SEPARATOR = "\u001F"
    }

    /** The user committed [syllable] after [previous] (null at the start of a run). */
    fun record(syllable: String, previous: String?) {
        if (syllable.isEmpty()) return
        unigrams[syllable] = (unigrams[syllable] ?: 0) + 1
        total += 1
        if (previous != null) {
            val k = previous + SEPARATOR + syllable
            bigrams[k] = (bigrams[k] ?: 0) + 1
        }
        trim(unigrams)
        trim(bigrams)
        unsaved += 1
        if (unsaved >= 20) save()
    }

    /** The user undid a correction of [syllable] or tapped it verbatim. */
    fun insist(syllable: String) {
        if (syllable.isEmpty()) return
        insisted.add(syllable)
        if (insisted.size > limit) insisted.remove(insisted.first())
        save()
    }

    fun isInsisted(syllable: String): Boolean = insisted.contains(syllable)

    /** Probability of [syllable] next, from this user's own history (0 when unknown). */
    fun probability(syllable: String, previous: String?): Double {
        if (total <= 0) return 0.0
        val uni = (unigrams[syllable] ?: 0).toDouble() / total
        val prevCount = previous?.let { unigrams[it] } ?: return uni
        if (prevCount <= 0) return uni
        val pair = (bigrams[previous + SEPARATOR + syllable] ?: 0).toDouble()
        return (pair + 0.5 * uni) / (prevCount + 0.5)
    }

    /** Syllables this user often types after [previous] (or at all) that start with [prefix], most used first. */
    fun syllables(prefix: String, previous: String?, limit: Int = 3): List<String> {
        val counts = HashMap<String, Int>()
        if (previous != null) {
            val k = previous + SEPARATOR
            for ((pair, n) in bigrams) {
                if (n >= 2 && pair.startsWith(k)) {
                    val s = pair.substring(k.length)
                    if (TibetanText.hasPrefix(s, prefix)) counts[s] = n
                }
            }
        }
        if (prefix.isNotEmpty()) {
            for ((s, n) in unigrams) if (n >= 2 && TibetanText.hasPrefix(s, prefix)) counts[s] = maxOf(counts[s] ?: 0, n)
        }
        return counts.entries
            .sortedWith { a, b -> if (a.value != b.value) b.value - a.value else a.key.compareTo(b.key) }
            .take(limit).map { it.key }
    }

    /** How much the personal model should count after [previous]: grows with overall use and with how often this user typed after that syllable. */
    fun weight(previous: String?): Double {
        val base = 0.25 * minOf(1.0, total.toDouble() / 500)
        val n = previous?.let { unigrams[it] } ?: return base
        if (n <= 0) return base
        return maxOf(base, 0.6 * n / (n + 10))
    }

    fun save() {
        val sb = StringBuilder()
        for ((s, n) in unigrams) sb.append("u\t").append(s).append('\t').append(n).append('\n')
        for ((s, n) in bigrams) sb.append("b\t").append(s).append('\t').append(n).append('\n')
        for (s in insisted) sb.append("i\t").append(s).append('\n')
        store.putString(key, sb.toString())
        unsaved = 0
    }

    private fun trim(counts: HashMap<String, Int>) {
        if (counts.size <= limit) return
        // Halve everything and drop what reaches zero: old habits fade.
        val it = counts.entries.iterator()
        while (it.hasNext()) {
            val e = it.next()
            val halved = e.value / 2
            if (halved > 0) e.setValue(halved) else it.remove()
        }
        total = unigrams.values.sum()
    }
}
