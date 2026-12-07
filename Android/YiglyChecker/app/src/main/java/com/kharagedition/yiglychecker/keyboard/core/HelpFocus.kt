package com.kharagedition.yiglychecker.keyboard.core

/**
 * What the user wants the AI's help with most, asked once in setup (docs/design/KEYBOARD-FEATURE-PLAN.md,
 * H1). The keyboard's one-tap AI buttons (K1) put this one first.
 *
 * Stored in the keyboard's settings store (`yigly_keyboard` shared preferences, next to `script` and
 * `wylie`) under [KEY] as [raw]. Absent means no answer: the keyboard keeps its own order. It stays on
 * the phone; nothing about it is sent anywhere.
 */
enum class HelpFocus(val raw: String) {
    /** Spelling and grammar: the Check button. */
    SPELLING("spelling"),
    /** Tone: the Rewrite button. */
    TONE("tone"),
    /** The Translate button. */
    TRANSLATE("translate");

    companion object {
        /** Settings key. iOS should use the same key in its App Group defaults. */
        const val KEY = "aiHelpFocus"

        fun fromRaw(raw: String?): HelpFocus? = entries.firstOrNull { it.raw == raw }

        fun read(store: KeyValueStore): HelpFocus? = fromRaw(store.getString(KEY))

        fun write(store: KeyValueStore, value: HelpFocus?) = store.putString(KEY, value?.raw)
    }
}
