package com.kharagedition.yiglychecker.keyboard.core.predict

// Port of YiglyCore/Predict/TibetanErrorModel.swift.

/**
 * How a typed Tibetan syllable may differ from the one the user meant: the channel half of the
 * noisy-channel corrector. Each edit has a cost in nats (−ln probability).
 *
 * Error sources covered: key proximity on our standard layout ([TibetanKeyGrid]), stacking (a letter
 * typed full-size instead of subjoined, or the reverse), sound-alikes, visually similar letters,
 * inner swaps and random insert/delete (the synthetic corruptions of TiSpell, MIT), and a missing
 * tsheg (handled by the engine).
 */
class TibetanErrorModel(val costs: Costs = Costs()) {
    data class Costs(
        var proximity: Float = 3.0f,
        var stacking: Float = 2.5f,
        var soundAlike: Float = 3.0f,
        var lookAlike: Float = 3.5f,
        var silentInsertOrDelete: Float = 3.0f,
        var doubleTap: Float = 2.5f,
        var swap: Float = 3.0f,
        var otherSubstitution: Float = 6.0f,
        var otherInsertOrDelete: Float = 5.5f,
        var missingTsheg: Float = 2.5f
    )

    /** A candidate spelling (code points) and its cost. */
    class Edit(val cps: IntArray, val cost: Float)

    companion object {
        private val excludedConsonants = setOf(0x0F43, 0x0F48, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69)
        val consonants: IntArray = (0x0F40..0x0F6A).filter { it !in excludedConsonants }.toIntArray()
        val subjoinedLetters: IntArray = consonants.map { it + 0x50 }.toIntArray()
        val vowelSigns: IntArray = intArrayOf(0x0F72, 0x0F74, 0x0F7A, 0x0F7C)
        val alphabet: IntArray = consonants + subjoinedLetters + vowelSigns

        /** Letters that are written but not pronounced in some position: prefixes, superscripts, subscripts, second suffixes, a-chung. */
        val silent: Set<Int> = setOf('ག', 'ད', 'བ', 'མ', 'འ', 'ར', 'ལ', 'ས').map { it.code }.toSet() +
            setOf(0x0FB1, 0x0FB2, 0x0FB3, 0x0FAD)

        private fun cps(s: String): IntArray = s.codePoints().toArray()

        /** Letters pronounced alike (or near enough to be confused) in Central Tibetan. */
        val soundGroups: List<IntArray> = listOf(
            "ཁག", "ཆཇ", "ཐད", "ཕབ", "ཚཛ", "ཤཞ", "སཟ",
            "ཀག", "ཅཇ", "ཏད", "པབ", "ཙཛ", "ཧའ",
            "གབད",                                   // unreleased final stops
            "ིེ", "ོུ",          // i~e, u~o
            "ྐྒ", "ྟྡ", "ྤྦ", "ྩྫ"
        ).map(::cps)

        /** Multi-letter spellings with the same sound (whole stacks). */
        val soundStacks: List<List<String>> = listOf(
            listOf("ཀྱ", "ཅ", "པྱ"), listOf("ཁྱ", "ཆ", "ཕྱ"), listOf("གྱ", "ཇ", "བྱ"),
            listOf("ཀྲ", "ཏྲ", "པྲ", "ཏ"), listOf("ཁྲ", "ཐྲ", "ཕྲ", "ཐ"), listOf("གྲ", "དྲ", "བྲ", "ད", "ཟླ"),
            listOf("མྱ", "ཉ"), listOf("ཀླ", "གླ", "བླ", "རླ", "སླ", "ལ")
        )

        /** Visually similar letters (TiSpell's homomorphic table). */
        val lookAlikes: List<IntArray> = listOf(
            "ཀགཁ", "ངདཏར", "ཅཙ", "ཆཚ", "ཇཛཟ", "ཐཟ", "པབཕ", "ཤཨ", "མས", "ཞཡ"
        ).map(::cps)

        private fun groupMap(groups: List<IntArray>): Map<Int, Set<Int>> {
            val map = HashMap<Int, MutableSet<Int>>()
            for (g in groups) for (a in g) for (b in g) if (b != a) map.getOrPut(a) { LinkedHashSet() }.add(b)
            return map
        }

        val soundMap = groupMap(soundGroups)
        val lookMap = groupMap(lookAlikes)

        fun fullForm(s: Int): Int? = if (s in 0x0F90..0x0FBC) s - 0x50 else null
        fun subjoinedForm(s: Int): Int? = if (s in 0x0F40..0x0F6C) s + 0x50 else null
    }

    /** Cost of replacing [typed] by [intended], or null for "any other letter". */
    fun substitutionCost(typed: Int, intended: Int): Float? {
        var best: Float? = null
        fun consider(c: Float) { best = minOf(best ?: c, c) }
        if (fullForm(typed) == intended || subjoinedForm(typed) == intended) consider(costs.stacking)
        if (soundMap[typed]?.contains(intended) == true) consider(costs.soundAlike)
        if (TibetanKeyGrid.areNeighbours(typed, intended)) consider(costs.proximity)
        if (lookMap[typed]?.contains(intended) == true) consider(costs.lookAlike)
        return best
    }

    private fun IntArray.removedAt(i: Int): IntArray {
        val t = IntArray(size - 1)
        System.arraycopy(this, 0, t, 0, i)
        System.arraycopy(this, i + 1, t, i, size - i - 1)
        return t
    }

    private fun IntArray.insertedAt(i: Int, x: Int): IntArray {
        val t = IntArray(size + 1)
        System.arraycopy(this, 0, t, 0, i)
        t[i] = x
        System.arraycopy(this, i, t, i + 1, size - i)
        return t
    }

    /** Strings within one edit of [typed], with their costs. [cheapOnly] leaves out "any letter" substitutions and insertions. */
    fun edits(typed: IntArray, cheapOnly: Boolean, out: MutableList<Edit>) {
        val n = typed.size
        // Deletions (an extra key).
        for (i in 0 until n) {
            val t = typed.removedAt(i)
            if (t.isEmpty()) continue
            val doubled = i > 0 && typed[i - 1] == typed[i]
            val cost = if (doubled) costs.doubleTap
            else if (silent.contains(typed[i]) || silent.contains(fullForm(typed[i]) ?: -1)) costs.silentInsertOrDelete
            else costs.otherInsertOrDelete
            if (cheapOnly && cost > costs.silentInsertOrDelete) continue
            out.add(Edit(t, cost))
        }
        // Adjacent swaps.
        for (i in 0 until maxOf(0, n - 1)) {
            if (typed[i] == typed[i + 1]) continue
            val t = typed.copyOf()
            t[i] = typed[i + 1]; t[i + 1] = typed[i]
            out.add(Edit(t, costs.swap))
        }
        // Substitutions.
        for (i in 0 until n) {
            val c = typed[i]
            val seen = HashSet<Int>().apply { add(c) }
            fun add(r: Int, cost: Float) {
                if (!seen.add(r)) return
                val t = typed.copyOf(); t[i] = r
                out.add(Edit(t, cost))
            }
            fullForm(c)?.let { add(it, costs.stacking) }
            subjoinedForm(c)?.let { add(it, costs.stacking) }
            soundMap[c]?.forEach { add(it, costs.soundAlike) }
            TibetanKeyGrid.neighbours(c).forEach { add(it, costs.proximity) }
            lookMap[c]?.forEach { add(it, costs.lookAlike) }
            if (!cheapOnly) {
                val pool = if (c in 0x0F90..0x0FBC) subjoinedLetters else if (vowelSigns.contains(c)) vowelSigns else consonants
                for (r in pool) add(r, costs.otherSubstitution)
            }
        }
        // Insertions (a missed key).
        for (i in 0..n) {
            for (x in silent) out.add(Edit(typed.insertedAt(i, x), costs.silentInsertOrDelete))
            if (i > 0) for (v in vowelSigns) out.add(Edit(typed.insertedAt(i, v), costs.silentInsertOrDelete))
            if (!cheapOnly) {
                for (x in alphabet) {
                    if (silent.contains(x) || vowelSigns.contains(x)) continue
                    out.add(Edit(typed.insertedAt(i, x), costs.otherInsertOrDelete))
                }
            }
        }
        // Whole-stack sound-alikes (ཀྱ~ཅ ...), replaced wherever they occur.
        val text = String(typed, 0, typed.size)
        for (group in soundStacks) {
            for (a in group) {
                if (!text.contains(a)) continue
                for (b in group) {
                    if (b == a) continue
                    out.add(Edit(text.replace(a, b).codePoints().toArray(), costs.soundAlike))
                }
            }
        }
    }

    /**
     * Candidate intended spellings for [typed]: every string one edit away, plus two cheap edits,
     * each with its lowest cost. [prefilter] and [accept] filter early so only real syllables are kept.
     */
    fun candidates(
        typed: String,
        maxCost: Float = 9f,
        prefilter: (IntArray) -> Boolean = { true },
        accept: (String) -> Boolean
    ): List<Pair<String, Float>> {
        val cps = typed.codePoints().toArray()
        if (cps.isEmpty() || cps.size > 12) return emptyList()
        val best = HashMap<String, Float>()
        val first = ArrayList<Edit>(1024)
        edits(cps, cheapOnly = false, out = first)
        for (e in first) {
            if (e.cost > maxCost || !prefilter(e.cps)) continue
            val s = String(e.cps, 0, e.cps.size)
            if (accept(s)) best[s] = minOf(best[s] ?: e.cost, e.cost)
        }
        best.remove(typed)
        // Two edits only when no cheap single edit explains the typo.
        if ((best.values.minOrNull() ?: Float.POSITIVE_INFINITY) > costs.lookAlike) {
            val second = ArrayList<Edit>()
            for (e in first) {
                if (e.cost > costs.silentInsertOrDelete) continue
                second.clear()
                edits(e.cps, cheapOnly = true, out = second)
                for (e2 in second) {
                    val total = e.cost + e2.cost
                    if (total > maxCost || !prefilter(e2.cps)) continue
                    val s2 = String(e2.cps, 0, e2.cps.size)
                    if (s2 != typed && accept(s2)) best[s2] = minOf(best[s2] ?: total, total)
                }
            }
        }
        return best.map { Pair(it.key, it.value) }
    }
}

/**
 * Key positions of the Tibetan letter page (keyboard/layout/TibetanLayout.kt, adapted from the
 * Windows "Tibetan (PRC) - Updated" layout). x is in key widths from the left edge, y in rows.
 * Subjoined letters are typed on the same key as their full form (after Stack), so they share its position.
 */
object TibetanKeyGrid {
    class Row(val keys: List<String>, val width: Double, val x0: Double)

    /** Keep in sync with TibetanLayout.letters(): row strings and key widths. Checked by the shared layout fixture. */
    val rows: List<Row> = listOf(
        Row(listOf("ཨ", "ཙ", "ཚ", "ཛ", "ཝ", "ཧ", "ཞ", "།"), 1.25, 0.0),
        Row(listOf("ཅ", "ཆ", "ེ", "ར", "ཏ", "ཡ", "ུ", "ི", "ོ", "ཕ"), 1.0, 0.0),
        Row(listOf("འ", "ས", "ད", "བ", "ང", "མ", "་", "ག", "ལ"), 1.0, 0.5),
        Row(listOf("ཟ", "ཤ", "ཀ", "ཁ", "པ", "ན", "STACK", "ཐ", "ཇ", "ཉ"), 0.8, 1.0)
    )

    private val positions: Map<Int, DoubleArray> = LinkedHashMap<Int, DoubleArray>().apply {
        rows.forEachIndexed { y, row ->
            row.keys.forEachIndexed { i, key ->
                if (key.codePointCount(0, key.length) != 1) return@forEachIndexed
                put(key.codePointAt(0), doubleArrayOf(row.x0 + (i + 0.5) * row.width, y.toDouble()))
            }
        }
    }

    private val neighbourMap: Map<Int, List<Int>> = HashMap<Int, List<Int>>().apply {
        val keys = positions.keys.toList()
        for (a in keys) {
            val p = positions[a]!!
            val list = ArrayList<Int>()
            for (b in keys) {
                if (b == a) continue
                val q = positions[b]!!
                val dx = p[0] - q[0]; val dy = p[1] - q[1]
                if (dx * dx + dy * dy <= 1.3 * 1.3) list.add(b)
            }
            if (list.isNotEmpty()) put(a, list)
        }
    }

    /** Keys next to [s] (same form: subjoined letters map to subjoined neighbours). */
    fun neighbours(s: Int): List<Int> {
        val full = TibetanErrorModel.fullForm(s)
        if (full != null) return (neighbourMap[full] ?: emptyList()).mapNotNull(TibetanErrorModel::subjoinedForm)
        return neighbourMap[s] ?: emptyList()
    }

    fun areNeighbours(a: Int, b: Int): Boolean = neighbours(a).contains(b)
}
