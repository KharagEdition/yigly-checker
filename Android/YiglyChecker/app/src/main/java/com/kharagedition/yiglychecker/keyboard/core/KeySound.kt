package com.kharagedition.yiglychecker.keyboard.core

/**
 * The key sound the user picked (Settings › Yigly keyboard › Key sound). The samples are Yigly's
 * own, made by `tools/key-sounds/generate.py`.
 */
enum class KeySoundStyle(val raw: String) {
    SOFT("soft"),
    TYPEWRITER("typewriter"),
    POP("pop");

    companion object {
        val DEFAULT = SOFT

        /** A saved value; anything unknown (or never set) is [DEFAULT]. */
        fun fromRaw(raw: String?): KeySoundStyle = entries.firstOrNull { it.raw == raw } ?: DEFAULT
    }
}

/** What was pressed, as far as the sound goes. */
enum class KeySoundKind { KEY, SPACE, DELETE, RETURN }

/**
 * The rules of the key sound, in plain Kotlin so they are unit-tested: which sample a key plays,
 * and when the keyboard stays quiet. The player (`ime/KeySoundPlayer`) only does what this says.
 *
 * The sound is the keyboard's own switch. It does not depend on the phone's "Touch sounds"
 * setting (which is off on many phones, and made the first version of this setting silent); it
 * does follow the ringer: no sound on silent, vibrate or Do Not Disturb.
 */
object KeySound {
    /** Each style has two samples: one for the keys that type a character, a lower one for the rest. */
    enum class Sample { KEY, MODIFIER }

    /** One press: the sample, its playback rate (1 = as recorded) and its volume (0–1 of the system volume). */
    data class Play(val sample: Sample, val rate: Float, val volume: Float)

    // android.media.AudioManager
    const val RINGER_MODE_SILENT = 0
    const val RINGER_MODE_VIBRATE = 1
    const val RINGER_MODE_NORMAL = 2
    // android.app.NotificationManager
    const val INTERRUPTION_FILTER_UNKNOWN = 0
    const val INTERRUPTION_FILTER_ALL = 1

    /** Below the samples' full level: a key sound sits under ringtones and notifications. */
    const val VOLUME = 0.7f

    fun kind(action: KeyAction): KeySoundKind = when (action) {
        KeyAction.Space -> KeySoundKind.SPACE
        KeyAction.Backspace -> KeySoundKind.DELETE
        KeyAction.Return -> KeySoundKind.RETURN
        else -> KeySoundKind.KEY
    }

    /** Space, delete and return share the lower sample, each at its own pitch, so they can be told apart. */
    fun play(kind: KeySoundKind): Play = when (kind) {
        KeySoundKind.KEY -> Play(Sample.KEY, 1f, VOLUME)
        KeySoundKind.SPACE -> Play(Sample.MODIFIER, 1f, VOLUME)
        KeySoundKind.DELETE -> Play(Sample.MODIFIER, 1.12f, VOLUME)
        KeySoundKind.RETURN -> Play(Sample.MODIFIER, 0.88f, VOLUME)
    }

    /** The sample's file in `res/raw` (without the extension). */
    fun resourceName(style: KeySoundStyle, sample: Sample): String =
        "key_${style.raw}" + if (sample == Sample.MODIFIER) "_mod" else ""

    /**
     * Whether a press makes a sound: the user's switch is on, the ringer is on (not silent, not
     * vibrate) and Do Not Disturb is off. [interruptionFilter] UNKNOWN (the phone could not say)
     * counts as off. The phone's "Touch sounds" setting is not asked.
     */
    fun audible(enabled: Boolean, ringerMode: Int, interruptionFilter: Int): Boolean =
        enabled && ringerMode == RINGER_MODE_NORMAL &&
            (interruptionFilter == INTERRUPTION_FILTER_ALL || interruptionFilter == INTERRUPTION_FILTER_UNKNOWN)
}
