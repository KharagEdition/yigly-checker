package com.kharagedition.yiglychecker.keyboard.core.english

// Port of YiglyEnglish/KeyboardGeometry.swift.

/**
 * Where each letter key sits, so the engine knows which keys are neighbours (LatinIME
 * `ProximityInfo`). Units are arbitrary but must be the same on both axes.
 */
class KeyboardGeometry(val keys: List<Key>, val mostCommonKeyWidth: Double) {
    class Key(character: Char, val x: Double, val y: Double, val width: Double, val height: Double) {
        val codePoint: Int = Lexicon.key(character.toString()).firstOrNull() ?: 0
        val centerX: Double get() = x + width / 2
        val centerY: Double get() = y + height / 2
    }

    /** One row item: a character key or (null) a function key, with its width in key units. */
    class Item(val character: Char?, val width: Double)

    private val index: Map<Int, Int> = HashMap<Int, Int>().also { map ->
        keys.forEachIndexed { i, key -> if (!map.containsKey(key.codePoint)) map[key.codePoint] = i }
    }

    fun key(codePoint: Int): Key? = index[codePoint]?.let { keys[it] }

    companion object {
        /** Builds rows of keys, each row centred like the keyboard view does. */
        fun ofRows(rows: List<List<Item>>, rowHeight: Double): KeyboardGeometry {
            val widest = rows.maxOfOrNull { row -> row.sumOf { it.width } } ?: 0.0
            val keys = ArrayList<Key>()
            rows.forEachIndexed { r, row ->
                var x = (widest - row.sumOf { it.width }) / 2
                for (item in row) {
                    if (item.character != null) keys.add(Key(item.character, x, r * rowHeight, item.width, rowHeight))
                    x += item.width
                }
            }
            return KeyboardGeometry(keys, 1.0)
        }

        /** The English letter page of `EnglishLayout` (10-unit rows, Shift and Backspace 1.4 wide), rows 1.5 units tall. */
        val qwerty: KeyboardGeometry by lazy {
            fun letters(s: String) = s.map { Item(it, 1.0) }
            val function = listOf(Item(null, 1.4))
            ofRows(listOf(letters("qwertyuiop"), letters("asdfghjkl"), function + letters("zxcvbnm") + function), 1.5)
        }
    }
}

/** One typed character, optionally with where the finger landed (in [KeyboardGeometry] units). */
class TouchPoint(val character: Char, val x: Double? = null, val y: Double? = null)

enum class ProximityType { MATCH, PROXIMITY, ADDITIONAL_PROXIMITY, SUBSTITUTION }

/** Per-input proximity data (LatinIME `ProximityInfoState` for typing). */
class ProximityState(points: List<TouchPoint>, private val geometry: KeyboardGeometry) {
    companion object {
        /** `ScoringParams::MAX_SPATIAL_DISTANCE`, the cap of `getPointToKeyLength`. */
        const val MAX_POINT_TO_KEY_LENGTH = 1.0f
        /** `ProximityInfo.SEARCH_DISTANCE`: keys whose edge is this many key widths from the touch are "near". */
        const val SEARCH_DISTANCE = 1.2
        const val NOT_ON_KEYBOARD = 10_000_000f

        /** LatinIME `AdditionalProximityChars` for English: any vowel for a vowel. */
        private val additional: Map<Int, List<Int>> = run {
            val vowels = "aeiou".map { it.code }
            vowels.associateWith { v -> vowels.filter { it != v } }
        }

        /** `CharUtils::isIntentionalOmissionCodePoint`: apostrophe and hyphen. */
        fun isIntentionalOmission(codePoint: Int): Boolean = codePoint == 0x27 || codePoint == 0x2D

        private fun nearKeys(geometry: KeyboardGeometry, tx: Double, ty: Double, primary: Int): IntArray {
            val threshold = geometry.mostCommonKeyWidth * SEARCH_DISTANCE
            return geometry.keys
                .map { key ->
                    val dx = maxOf(key.x - tx, 0.0, tx - (key.x + key.width))
                    val dy = maxOf(key.y - ty, 0.0, ty - (key.y + key.height))
                    Pair(key.codePoint, dx * dx + dy * dy)
                }
                .filter { it.first != primary && it.second < threshold * threshold }
                .sortedBy { it.second }
                .map { it.first }.toIntArray()
        }
    }

    val size: Int = points.size
    /** What was typed, base-lowercased (LatinIME "primary code point"). */
    val primary: IntArray = IntArray(size) { Lexicon.key(points[it].character.toString()).firstOrNull() ?: 0 }
    /** What was typed, as typed (for case checks). */
    val typed: String = String(points.map { it.character }.toCharArray())
    private val near: Array<IntArray>
    private val touches: Array<DoubleArray?>

    init {
        touches = Array(size) { i ->
            val p = points[i]
            if (p.x != null && p.y != null) doubleArrayOf(p.x, p.y)
            else geometry.key(primary[i])?.let { doubleArrayOf(it.centerX, it.centerY) }
        }
        near = Array(size) { i -> touches[i]?.let { nearKeys(geometry, it[0], it[1], primary[i]) } ?: IntArray(0) }
    }

    /** `ProximityInfoState::getProximityType`; [codePoint] is a trie (base-lowercase) character. */
    fun proximityType(index: Int, codePoint: Int): ProximityType {
        if (primary[index] == codePoint) return ProximityType.MATCH
        if (near[index].contains(codePoint)) return ProximityType.PROXIMITY
        if (additional[primary[index]]?.contains(codePoint) == true) return ProximityType.ADDITIONAL_PROXIMITY
        return ProximityType.SUBSTITUTION
    }

    fun isMatchOrProximity(index: Int, codePoint: Int): Boolean {
        if (index >= size) return false
        val type = proximityType(index, codePoint)
        return type == ProximityType.MATCH || type == ProximityType.PROXIMITY
    }

    /** `ProximityInfoState::getPointToKeyLength`: squared distance from the touch to the key centre in key widths, capped at 1. */
    fun pointToKeyLength(index: Int, codePoint: Int): Float {
        if (index >= size) return NOT_ON_KEYBOARD
        val key = geometry.key(codePoint)
        val touch = touches[index]
        if (key != null && touch != null) {
            val dx = (touch[0] - key.centerX) / geometry.mostCommonKeyWidth
            val dy = (touch[1] - key.centerY) / geometry.mostCommonKeyWidth
            return minOf((dx * dx + dy * dy).toFloat(), MAX_POINT_TO_KEY_LENGTH)
        }
        if (codePoint == primary[index]) return 0f
        if (isIntentionalOmission(codePoint)) return 0f
        return NOT_ON_KEYBOARD
    }

    /** `ProximityInfoState::existsAdjacentProximityChars`. */
    fun existsAdjacentProximityChars(index: Int): Boolean {
        val current = primary[index]
        for (n in intArrayOf(index - 1, index + 1)) {
            if (n < 0 || n >= size) continue
            if (primary[n] == current || near[n].contains(current)) return true
        }
        return false
    }
}
