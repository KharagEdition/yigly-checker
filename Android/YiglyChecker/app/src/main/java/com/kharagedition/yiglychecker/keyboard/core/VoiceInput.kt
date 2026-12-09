package com.kharagedition.yiglychecker.keyboard.core

/**
 * The 🎤 key: switches to the phone's own voice keyboard (Google voice typing and the like), so
 * English voice typing costs us nothing and no audio passes through Yigly. Plain Kotlin so the
 * choice is unit-tested; the service feeds it `InputMethodManager.enabledInputMethodList`.
 */
object VoiceInput {
    /** `InputMethodSubtype.getMode()` of a voice input subtype. */
    const val VOICE_MODE = "voice"

    /** An enabled input method and the modes of its subtypes, in order. */
    data class Ime(val id: String, val packageName: String, val subtypeModes: List<String>)

    /** The input method and the index of its voice subtype to switch to. */
    data class Target(val id: String, val subtypeIndex: Int)

    /** The first enabled input method, not Yigly itself, with a voice subtype; null when the phone has none. */
    fun pick(enabled: List<Ime>, ownPackage: String): Target? {
        for (ime in enabled) {
            if (ime.packageName == ownPackage) continue
            val index = ime.subtypeModes.indexOfFirst { it.equals(VOICE_MODE, ignoreCase = true) }
            if (index >= 0) return Target(ime.id, index)
        }
        return null
    }

    /** The key shows when there is a voice keyboard, and never in a password field. */
    fun showsKey(target: Target?, privacy: FieldPrivacy): Boolean = target != null && !privacy.isPassword
}
