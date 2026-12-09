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

    /**
     * The buttons before the user chose any: [DEFAULT], with the setup answer to "What do you want
     * help with most?" ([KeyboardSettings.Key.HELP_FOCUS]: spelling, tone or translate) first.
     */
    fun defaultFor(helpFocus: String?): List<AiAction> {
        val first = when (helpFocus) {
            "spelling" -> AiAction.CHECK
            "tone" -> AiAction.REWRITE
            "translate" -> AiAction.TRANSLATE
            else -> return DEFAULT
        }
        return listOf(first) + DEFAULT.filter { it != first }
    }

    /** A saved list: unknown and repeated names dropped, at most [MAX]. Never saved: [default]. */
    fun parse(raw: String?, default: List<AiAction> = DEFAULT): List<AiAction> {
        if (raw == null) return default
        return raw.split(SEPARATOR).mapNotNull { AiAction.fromRaw(it.trim()) }.distinct().take(MAX)
    }

    fun format(actions: List<AiAction>): String = actions.distinct().take(MAX).joinToString(SEPARATOR) { it.raw }

    /** The buttons to draw now. */
    fun shown(saved: List<AiAction>, privacy: FieldPrivacy, typingWylie: Boolean): List<AiAction> =
        if (!privacy.maySend || typingWylie) emptyList() else saved.take(MAX)

    /** Names next to the icons only when the bar has no words to show. */
    fun showsLabels(suggestionCount: Int): Boolean = suggestionCount == 0

    // MARK: - Choose your AI buttons (A3)

    /** The actions not in the bar, in the panel's usual order, for the chooser's "More" list. */
    fun others(chosen: List<AiAction>): List<AiAction> = AiAction.entries.filter { it !in chosen }

    /** Adds [action] at the end; unchanged when it is there already or the bar is full. */
    fun add(chosen: List<AiAction>, action: AiAction): List<AiAction> =
        if (action in chosen || chosen.size >= MAX) chosen else chosen + action

    fun remove(chosen: List<AiAction>, action: AiAction): List<AiAction> = chosen - action

    /** Moves the button at [from] to [to] (drag handle, or the move up/down actions). Out of range: unchanged. */
    fun move(chosen: List<AiAction>, from: Int, to: Int): List<AiAction> {
        if (from !in chosen.indices || to !in chosen.indices || from == to) return chosen
        val list = chosen.toMutableList()
        list.add(to, list.removeAt(from))
        return list
    }

    /** The ✨ panel's tabs: the user's buttons first, in their order, then the rest. */
    fun panelOrder(chosen: List<AiAction>): List<AiAction> = chosen.distinct() + others(chosen)
}
