package com.kharagedition.yiglychecker.keyboard.core

/** An action of the ✨ panel that can sit in the suggestion bar as a one-tap button. */
enum class AiAction(val raw: String) {
    CHECK("check"), REWRITE("rewrite"), HUMANIZE("humanize"), TRANSLATE("translate");

    companion object {
        fun fromRaw(raw: String): AiAction? = entries.firstOrNull { it.raw == raw }
    }
}

/**
 * The one-tap AI buttons at the start of the suggestion bar (K1): they share the bar with the word
 * suggestions, no second row. Plain Kotlin so the rules are unit-tested:
 *
 * - nothing is sent until the user taps a button. A tap opens the ✨ panel on that action, which
 *   then starts on the field's text (Check checks, Rewrite rewrites, Translate translates), as
 *   opening ✨ starts Review today;
 * - the buttons are hidden in password, incognito, no-suggestion and number fields
 *   ([FieldPrivacy.maySend]: the panel may not read those fields anyway), and while a Wylie
 *   syllable is being typed (the bar shows its preview);
 * - with no words in the bar they show their names; with words, icons only.
 *
 * The user picks and orders them ([KeyboardSettings.aiButtons]); at most [MAX] show.
 */
object AiBar {
    const val MAX = 3
    val DEFAULT = listOf(AiAction.CHECK, AiAction.REWRITE, AiAction.TRANSLATE)
    private const val SEPARATOR = ","

    /** A saved list: unknown and repeated names dropped, at most [MAX]. Never saved: [DEFAULT]. */
    fun parse(raw: String?): List<AiAction> {
        if (raw == null) return DEFAULT
        return raw.split(SEPARATOR).mapNotNull { AiAction.fromRaw(it.trim()) }.distinct().take(MAX)
    }

    fun format(actions: List<AiAction>): String = actions.distinct().take(MAX).joinToString(SEPARATOR) { it.raw }

    /** The buttons to draw now. */
    fun shown(saved: List<AiAction>, privacy: FieldPrivacy, typingWylie: Boolean): List<AiAction> =
        if (!privacy.maySend || typingWylie) emptyList() else saved.take(MAX)

    /** Names next to the icons only when the bar has no words to show. */
    fun showsLabels(suggestionCount: Int): Boolean = suggestionCount == 0
}
