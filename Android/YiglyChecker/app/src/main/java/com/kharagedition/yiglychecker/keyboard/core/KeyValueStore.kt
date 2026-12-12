package com.kharagedition.yiglychecker.keyboard.core

/**
 * The few `UserDefaults` calls the iOS core makes, so the engines stay pure Kotlin. The keyboard
 * backs it with `SharedPreferences`; tests use [InMemoryKeyValueStore].
 */
interface KeyValueStore {
    fun getString(key: String): String?
    fun putString(key: String, value: String?)
    /** Null when the key was never set. */
    fun getBoolean(key: String): Boolean?
    fun putBoolean(key: String, value: Boolean)
}

class InMemoryKeyValueStore : KeyValueStore {
    private val values = HashMap<String, Any>()
    override fun getString(key: String): String? = values[key] as? String
    override fun putString(key: String, value: String?) { if (value == null) values.remove(key) else values[key] = value }
    override fun getBoolean(key: String): Boolean? = values[key] as? Boolean
    override fun putBoolean(key: String, value: Boolean) { values[key] = value }
}

/**
 * Preferences set in the app and read by the keyboard. Same keys as iOS `KeyboardSettings`, so the
 * two apps' settings screens describe the same switches.
 */
class KeyboardSettings(val store: KeyValueStore) {
    object Key {
        const val SCRIPT = "script"
        const val WYLIE = "wylie"
        const val AUTOCORRECT = "autocorrect"
        const val KEY_SOUND = "soundEnabled"
        const val HAPTICS = "hapticsEnabled"
        /** How strong the key vibration is ([KeyVibration]): "light", "medium" or "strong". */
        const val HAPTIC_STRENGTH = "hapticStrength"
        const val SAVE_HISTORY = "saveHistory"
        // Android first (the iOS keyboard reads the same keys once it has these options).
        const val NUMBER_ROW = "numberRow"
        const val KEYBOARD_HEIGHT = "keyboardHeight"
        const val KEY_PREVIEW = "keyPreview"
        const val RECENT_EMOJI = "recentEmoji"
        const val CLIPBOARD_HISTORY = "clipboardHistoryEnabled"
        // Typing switches (Android first; were always on).
        const val DOUBLE_SPACE_PERIOD = "doubleSpacePeriod"
        const val BACKSPACE_UNDOES_AUTOCORRECT = "backspaceUndoesAutocorrect"
        const val AUTO_CAPITALIZE = "autoCapitalize"
        // Clipboard choices (Android first).
        const val CLIPBOARD_KEEP = "clipboardKeep"
        const val CLIPBOARD_LIMIT = "clipboardLimit"
        // Size and fit (Android first). KEYBOARD_HEIGHT now holds a percent; "short", "normal" and
        // "tall" from before are read as 88, 100 and 112.
        const val KEYBOARD_HEIGHT_LANDSCAPE = "keyboardHeightLandscape"
        const val KEY_TEXT_SIZE = "keyTextSize"
        const val BORDERLESS_KEYS = "borderlessKeys"
        const val EMOJI_SKIN_TONE = "emojiSkinTone"
        /** The one-tap AI buttons in the bar, in order ("check,rewrite,translate"); "" = none. */
        const val AI_BUTTONS = "aiBarButtons"
        /** Written by the setup questions (H1): "spelling", "tone" or "translate"; absent = no answer. */
        const val HELP_FOCUS = "aiHelpFocus"
        /** Which key sound plays ([KeySoundStyle]): "soft", "typewriter" or "pop". */
        const val KEY_SOUND_STYLE = "keySoundStyle"
        /** How the keys are laid out in landscape ([LandscapeLayout]): "full", "split" or "splitNumbers". */
        const val LANDSCAPE_LAYOUT = "landscapeLayout"
        /** The room between the halves of the split keyboard, in percent of the width ([SplitGap]). */
        const val SPLIT_GAP = "splitGap"
    }

    /** The script the keyboard opens with. The keyboard also saves the last one used here. */
    var script: TypingEngine.Script
        get() = TypingEngine.Script.fromRaw(store.getString(Key.SCRIPT))
        set(value) = store.putString(Key.SCRIPT, value.raw)

    /** Tibetan is typed with Extended Wylie on Latin keys. */
    var wylie: Boolean
        get() = store.getBoolean(Key.WYLIE) ?: false
        set(value) = store.putBoolean(Key.WYLIE, value)

    /** Autocorrect on space (English and Tibetan). */
    var autocorrect: Boolean
        get() = store.getBoolean(Key.AUTOCORRECT) ?: true
        set(value) = store.putBoolean(Key.AUTOCORRECT, value)

    var keySound: Boolean
        get() = store.getBoolean(Key.KEY_SOUND) ?: true
        set(value) = store.putBoolean(Key.KEY_SOUND, value)

    /** The sound the keys make while [keySound] is on. */
    var keySoundStyle: KeySoundStyle
        get() = KeySoundStyle.fromRaw(store.getString(Key.KEY_SOUND_STYLE))
        set(value) = store.putString(Key.KEY_SOUND_STYLE, value.raw)

    /** The landscape layout: split in two halves unless the user chose otherwise. Portrait is not affected. */
    var landscapeLayout: LandscapeLayout
        get() = LandscapeLayout.fromRaw(store.getString(Key.LANDSCAPE_LAYOUT))
        set(value) = store.putString(Key.LANDSCAPE_LAYOUT, value.raw)

    /** The room between the halves of the split keyboard, in percent of the width. */
    var splitGap: Int
        get() = store.getString(Key.SPLIT_GAP)?.toIntOrNull()?.let(SplitGap::clamp) ?: SplitGap.DEFAULT
        set(value) = store.putString(Key.SPLIT_GAP, SplitGap.clamp(value).toString())

    var haptics: Boolean
        get() = store.getBoolean(Key.HAPTICS) ?: true
        set(value) = store.putBoolean(Key.HAPTICS, value)

    /** How strong the keys vibrate while [haptics] is on. */
    var hapticStrength: KeyVibration
        get() = KeyVibration.fromRaw(store.getString(Key.HAPTIC_STRENGTH))
        set(value) = store.putString(Key.HAPTIC_STRENGTH, value.raw)

    var saveHistory: Boolean
        get() = store.getBoolean(Key.SAVE_HISTORY) ?: true
        set(value) = store.putBoolean(Key.SAVE_HISTORY, value)

    /** A row of digits above the letters (English 1–0, Tibetan ༡–༠). */
    var numberRow: Boolean
        get() = store.getBoolean(Key.NUMBER_ROW) ?: false
        set(value) = store.putBoolean(Key.NUMBER_ROW, value)

    /** Portrait key height, in percent of the default ([KeyboardHeight.MIN]–[KeyboardHeight.MAX]). */
    var keyboardHeight: Int
        get() = KeyboardHeight.percentFromRaw(store.getString(Key.KEYBOARD_HEIGHT))
        set(value) = store.putString(Key.KEYBOARD_HEIGHT, KeyboardHeight.clamp(value).toString())

    /**
     * Landscape key height, in percent, set apart from portrait. Until it is set it follows the
     * portrait height, as landscape did before it had its own. The half-screen cap still applies.
     */
    var landscapeHeight: Int
        get() = store.getString(Key.KEYBOARD_HEIGHT_LANDSCAPE)?.let(KeyboardHeight::percentFromRaw) ?: keyboardHeight
        set(value) = store.putString(Key.KEYBOARD_HEIGHT_LANDSCAPE, KeyboardHeight.clamp(value).toString())

    /** The height scale for the orientation on screen (1 = the default). */
    fun heightScale(landscape: Boolean): Float = (if (landscape) landscapeHeight else keyboardHeight) / 100f

    /** Key label size, in percent of the default ([KeyTextSize.MIN]–[KeyTextSize.MAX]). */
    var keyTextSize: Int
        get() = store.getString(Key.KEY_TEXT_SIZE)?.toIntOrNull()?.let(KeyTextSize::clamp) ?: KeyTextSize.DEFAULT
        set(value) = store.putString(Key.KEY_TEXT_SIZE, KeyTextSize.clamp(value).toString())

    /** Letter keys drawn without a key shape (function keys keep theirs). */
    var borderlessKeys: Boolean
        get() = store.getBoolean(Key.BORDERLESS_KEYS) ?: false
        set(value) = store.putBoolean(Key.BORDERLESS_KEYS, value)

    /** The enlarged balloon over a pressed key. */
    var keyPreview: Boolean
        get() = store.getBoolean(Key.KEY_PREVIEW) ?: true
        set(value) = store.putBoolean(Key.KEY_PREVIEW, value)

    /** The keyboard keeps what you copy for its 📋 page. */
    var clipboardHistory: Boolean
        get() = store.getBoolean(Key.CLIPBOARD_HISTORY) ?: true
        set(value) = store.putBoolean(Key.CLIPBOARD_HISTORY, value)

    /** How long an unpinned clip stays in the 📋 list. Default one hour, as before the choice existed. */
    var clipboardKeep: ClipboardKeep
        get() = ClipboardKeep.fromRaw(store.getString(Key.CLIPBOARD_KEEP))
        set(value) = store.putString(Key.CLIPBOARD_KEEP, value.raw)

    /** How many unpinned clips the 📋 list keeps: one of [CLIPBOARD_LIMITS]. */
    var clipboardLimit: Int
        get() = store.getString(Key.CLIPBOARD_LIMIT)?.toIntOrNull()?.takeIf { it in CLIPBOARD_LIMITS } ?: DEFAULT_CLIPBOARD_LIMIT
        set(value) = store.putString(Key.CLIPBOARD_LIMIT, value.takeIf { it in CLIPBOARD_LIMITS }?.toString())

    /** English: two spaces after a word type ". " (Tibetan's second space turns a tsheg into a space either way). */
    var doubleSpacePeriod: Boolean
        get() = store.getBoolean(Key.DOUBLE_SPACE_PERIOD) ?: true
        set(value) = store.putBoolean(Key.DOUBLE_SPACE_PERIOD, value)

    /** The backspace right after an autocorrection puts back the word as typed. */
    var backspaceUndoesAutocorrect: Boolean
        get() = store.getBoolean(Key.BACKSPACE_UNDOES_AUTOCORRECT) ?: true
        set(value) = store.putBoolean(Key.BACKSPACE_UNDOES_AUTOCORRECT, value)

    /** English: Shift turns on by itself at the start of a sentence. */
    var autoCapitalize: Boolean
        get() = store.getBoolean(Key.AUTO_CAPITALIZE) ?: true
        set(value) = store.putBoolean(Key.AUTO_CAPITALIZE, value)

    /** The skin tone hand and person emoji are drawn and typed in (long-press one to change it). */
    var emojiSkinTone: EmojiSkinTone
        get() = EmojiSkinTone.fromRaw(store.getString(Key.EMOJI_SKIN_TONE))
        set(value) = store.putString(Key.EMOJI_SKIN_TONE, value.raw)

    /** The AI buttons in the suggestion bar, in order ([AiBar]); an empty list hides them. */
    var aiButtons: List<AiAction>
        get() = AiBar.parse(store.getString(Key.AI_BUTTONS), AiBar.defaultFor(store.getString(Key.HELP_FOCUS)))
        set(value) = store.putString(Key.AI_BUTTONS, AiBar.format(value))

    /** Emoji used last, most recent first (at most [RECENT_EMOJI_LIMIT]). */
    var recentEmoji: List<String>
        get() = store.getString(Key.RECENT_EMOJI)?.split(EMOJI_SEPARATOR)?.filter { it.isNotEmpty() } ?: emptyList()
        set(value) = store.putString(Key.RECENT_EMOJI, value.take(RECENT_EMOJI_LIMIT).joinToString(EMOJI_SEPARATOR))

    /** Puts [emoji] first in the recent list (the same emoji in another skin tone is replaced). */
    fun useEmoji(emoji: String) {
        recentEmoji = listOf(emoji) + recentEmoji.filter { !EmojiSkinTone.sameEmoji(it, emoji) }
    }

    companion object {
        const val RECENT_EMOJI_LIMIT = 32
        val CLIPBOARD_LIMITS = listOf(10, 25, 50)
        const val DEFAULT_CLIPBOARD_LIMIT = 25
        private const val EMOJI_SEPARATOR = "\n"
    }
}

/**
 * How the keys are laid out when the phone is in landscape (setting "Landscape layout").
 * - [FULL]: every row across the whole width, as in portrait.
 * - [SPLIT] (the default): each row in two halves with an empty middle, for the thumbs.
 * - [SPLIT_NUMBERS]: the same, with a number pad in the middle.
 * A numeric field's number pad is not split: it is centred in the two split layouts.
 */
enum class LandscapeLayout(val raw: String) {
    FULL("full"),
    SPLIT("split"),
    SPLIT_NUMBERS("splitNumbers");

    val isSplit: Boolean get() = this != FULL

    companion object {
        val DEFAULT = SPLIT

        /** A saved value; anything unknown (or never set) is [DEFAULT]. */
        fun fromRaw(raw: String?): LandscapeLayout = entries.firstOrNull { it.raw == raw } ?: DEFAULT
    }
}

/**
 * The room between the halves of the split landscape keyboard (setting "Space between the halves"),
 * in percent of the keyboard's width, from a slider in steps of [STEP]. Thumbs and phones differ:
 * the fixed 28 % it had before was too wide for many (user report, 2026-12-12).
 */
object SplitGap {
    const val MIN = 4
    const val MAX = 40
    const val STEP = 2
    const val DEFAULT = 16

    fun clamp(value: Int): Int = value.coerceIn(MIN, MAX)
}

/** How long the 📋 list keeps an unpinned clip; null [millis] = until the user deletes it. */
enum class ClipboardKeep(val raw: String, val millis: Long?) {
    HOUR("hour", 60 * 60 * 1000L),
    DAY("day", 24 * 60 * 60 * 1000L),
    UNTIL_DELETED("forever", null);

    companion object {
        fun fromRaw(raw: String?): ClipboardKeep = entries.firstOrNull { it.raw == raw } ?: HOUR
    }
}

/** How tall the keys are, in percent of the default, from a slider in steps of [STEP]. */
object KeyboardHeight {
    const val MIN = 80
    const val MAX = 130
    const val DEFAULT = 100
    const val STEP = 2

    /** The three chips this slider replaced, with the percent each one meant. */
    private val LEGACY = mapOf("short" to 88, "normal" to 100, "tall" to 112)

    fun clamp(percent: Int): Int = percent.coerceIn(MIN, MAX)

    /** A saved value: a percent, or one of the old chip names (migrated). Anything else is [DEFAULT]. */
    fun percentFromRaw(raw: String?): Int {
        if (raw == null) return DEFAULT
        LEGACY[raw]?.let { return it }
        return raw.toIntOrNull()?.let(::clamp) ?: DEFAULT
    }
}

/** Key label size, in percent of the default. */
object KeyTextSize {
    const val MIN = 80
    const val MAX = 140
    const val DEFAULT = 100
    const val STEP = 5

    fun clamp(percent: Int): Int = percent.coerceIn(MIN, MAX)
}

/** Light or dark keys. The host app's request wins; with DEFAULT the keyboard follows the system setting. */
enum class KeyboardTheme {
    LIGHT, DARK;

    enum class HostRequest { DEFAULT, LIGHT, DARK }

    companion object {
        fun resolve(host: HostRequest, systemIsDark: Boolean): KeyboardTheme = when (host) {
            HostRequest.LIGHT -> LIGHT
            HostRequest.DARK -> DARK
            HostRequest.DEFAULT -> if (systemIsDark) DARK else LIGHT
        }
    }
}
