package com.kharagedition.yiglychecker.assistant

/**
 * Word-level diff used to highlight what a rewrite changed.
 *
 * Text is split into tokens that keep their trailing separator, so Tibetan splits after each tsheg
 * (་), shad (།) and space, and English splits after each space. That makes a token roughly a syllable
 * or a word, which is the unit people recognise as "changed".
 */
object TextDiff {

    /** Above this many token pairs the diff is skipped (nothing is highlighted) to stay instant. */
    private const val MAX_CELLS = 4_000_000

    private val SEPARATORS = setOf('་', '།', ' ', '\n', '\t', '༎')

    /** Splits [text] into tokens; concatenating them gives back [text] exactly. */
    fun tokenize(text: String): List<String> {
        val tokens = ArrayList<String>()
        val current = StringBuilder()
        for (ch in text) {
            current.append(ch)
            if (ch in SEPARATORS) {
                tokens.add(current.toString())
                current.setLength(0)
            }
        }
        if (current.isNotEmpty()) tokens.add(current.toString())
        return tokens
    }

    /**
     * Character ranges of [new] that are not part of [old] (inserted or replaced words).
     * Adjacent changed tokens are merged into one range. Empty when nothing changed.
     */
    fun changedRanges(old: String, new: String): List<IntRange> {
        if (old == new) return emptyList()
        val a = tokenize(old)
        val b = tokenize(new)
        if (a.size.toLong() * b.size > MAX_CELLS) return emptyList()

        // Longest common subsequence of tokens.
        val lcs = Array(a.size + 1) { IntArray(b.size + 1) }
        for (i in a.size - 1 downTo 0) {
            for (j in b.size - 1 downTo 0) {
                lcs[i][j] = if (a[i] == b[j]) lcs[i + 1][j + 1] + 1
                else maxOf(lcs[i + 1][j], lcs[i][j + 1])
            }
        }

        val changed = BooleanArray(b.size) { true }
        var i = 0
        var j = 0
        while (i < a.size && j < b.size) {
            when {
                a[i] == b[j] -> { changed[j] = false; i++; j++ }
                lcs[i + 1][j] >= lcs[i][j + 1] -> i++
                else -> j++
            }
        }

        val ranges = ArrayList<IntRange>()
        var offset = 0
        var runStart = -1
        for (k in b.indices) {
            val end = offset + b[k].length
            if (changed[k]) {
                if (runStart < 0) runStart = offset
            } else if (runStart >= 0) {
                ranges.add(runStart until offset)
                runStart = -1
            }
            offset = end
        }
        if (runStart >= 0) ranges.add(runStart until offset)
        return ranges
    }
}
