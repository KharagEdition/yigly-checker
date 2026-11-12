package com.kharagedition.yiglychecker.keyboard.core

// Kotlin port of iOS/Packages/YiglyCore/Sources/YiglyCore/Suggest/SuggestionEngine.swift.
// Keep the two in step: the shared fixtures (shared/keyboard-fixtures) are run against both.

/** One entry of the suggestion bar. */
data class Suggestion(
    val text: String,
    val kind: Kind,
    /** The suggestion that will be applied automatically when the word ends. */
    val isAutocorrect: Boolean = false
) {
    enum class Kind {
        /** Exactly what the user typed (lets them refuse an autocorrection). */
        VERBATIM,
        /** Completion of the word being typed. */
        COMPLETION,
        /** Spelling fix for the word being typed. */
        CORRECTION,
        /** Next word, shown when no word is being typed. */
        PREDICTION
    }
}

/** What the keyboard knows about the text around the cursor. */
data class TypingContext(
    /** Letters typed so far in the current word ("" right after a space). */
    val currentWord: String,
    /** Up to the last two complete words before it, oldest first. */
    val previousWords: List<String> = emptyList(),
    /**
     * The current word starts a sentence (nothing before it, or `.`, `!`, `?` or a line break), so
     * next-word prediction uses sentence starts.
     */
    val startsSentence: Boolean = previousWords.isEmpty()
) {
    companion object {
        private fun isWordCharacter(c: Char): Boolean =
            c.isLetter() || c.isDigit() || c == '\'' || c == '’' || c == '-'

        private fun isNewline(c: Char): Boolean =
            c == '\n' || c == '\r' || c == '\u000B' || c == '\u000C' || c == '\u0085' || c == ' ' || c == ' '

        /** Parses the end of [textBeforeCursor]. A word is a run of letters, digits, apostrophes or in-word hyphens. */
        fun of(textBeforeCursor: String): TypingContext {
            var start = textBeforeCursor.length
            while (start > 0 && isWordCharacter(textBeforeCursor[start - 1])) start--
            val current = textBeforeCursor.substring(start)
            val rest = textBeforeCursor.substring(0, start)
            val words = rest.split { !isWordCharacter(it) }.takeLast(2)
            val lastMark = rest.lastOrNull { !it.isWhitespace() || isNewline(it) }
            val startsSentence = lastMark?.let { ".!?".contains(it) || isNewline(it) } ?: true
            return TypingContext(current, words, startsSentence)
        }

        /** Swift's `split(whereSeparator:)`: non-empty pieces between separators. */
        private fun String.split(isSeparator: (Char) -> Boolean): List<String> {
            val out = ArrayList<String>()
            val piece = StringBuilder()
            for (c in this) {
                if (isSeparator(c)) {
                    if (piece.isNotEmpty()) { out.add(piece.toString()); piece.setLength(0) }
                } else piece.append(c)
            }
            if (piece.isNotEmpty()) out.add(piece.toString())
            return out
        }
    }
}

/** A source of word suggestions and autocorrections for one language. */
interface SuggestionEngine {
    /** Up to three suggestions for the suggestion bar. */
    fun suggestions(context: TypingContext): List<Suggestion>

    /** The word to substitute automatically when the user ends [word] (space or punctuation), or null to leave it alone. */
    fun autocorrection(word: String, context: TypingContext): String?

    /** Remember a word the user insisted on, so it isn't "corrected" again. */
    fun learn(word: String)
}

object WordCase {
    /** Gives [suggestion] the capitalization pattern of what the user typed: "Teh" -> "The", "TEH" -> "THE", "teh" -> "the". */
    fun match(suggestion: String, typed: String): String {
        if (typed.isEmpty() || suggestion.isEmpty()) return suggestion
        if (typed.length > 1 && typed == typed.uppercase() && typed != typed.lowercase()) return suggestion.uppercase()
        if (typed[0].isUpperCase()) return suggestion.substring(0, 1).uppercase() + suggestion.substring(1)
        return suggestion
    }
}

object EditDistance {
    /** Optimal string alignment distance (Damerau–Levenshtein with adjacent transpositions), case-sensitive, on code points. */
    fun between(a: String, b: String): Int {
        val s = a.codePoints().toArray()
        val t = b.codePoints().toArray()
        if (s.isEmpty()) return t.size
        if (t.isEmpty()) return s.size
        val d = Array(s.size + 1) { IntArray(t.size + 1) }
        for (i in 0..s.size) d[i][0] = i
        for (j in 0..t.size) d[0][j] = j
        for (i in 1..s.size) {
            for (j in 1..t.size) {
                val cost = if (s[i - 1] == t[j - 1]) 0 else 1
                d[i][j] = minOf(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
                if (i > 1 && j > 1 && s[i - 1] == t[j - 2] && s[i - 2] == t[j - 1]) {
                    d[i][j] = minOf(d[i][j], d[i - 2][j - 2] + 1)
                }
            }
        }
        return d[s.size][t.size]
    }
}
