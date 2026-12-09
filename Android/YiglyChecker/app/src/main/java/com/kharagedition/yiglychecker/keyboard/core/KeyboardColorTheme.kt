package com.kharagedition.yiglychecker.keyboard.core

import kotlin.math.pow

/**
 * One keyboard colour set, as `0xAARRGGBB`: the tokens of docs/design/COLORS.md, "Keyboard themes".
 * The keyboard view reads its colours from here only. Pure Kotlin, so the table is tested on the JVM.
 */
data class KeyboardTokens(
    /** Behind the keys. */
    val ground: Long,
    /** Behind the suggestion bar. */
    val bar: Long,
    /** Letter keys. */
    val key: Long,
    /** Shift, ⌫, 123, language. */
    val keyFn: Long,
    /** Letters on every key, suggestions. */
    val keyText: Long,
    /** Bar icons, Wylie Latin in the bar. */
    val keySub: Long,
    /** A letter key while held. */
    val pressed: Long,
    /** Return key, chosen long-press letter. */
    val accent: Long,
    val onAccent: Long,
    /** Key preview and long-press strip. */
    val popup: Long,
    val shadow: Long
)

/**
 * The keyboard's colour themes. Each has a light and a dark set; which one shows follows the app
 * ([KeyboardTheme.resolve]). Colour themes are free. Mistake red and fix green are not here: they
 * belong to the ✨ panel, which keeps the app palette in every theme.
 */
enum class KeyboardColorTheme(val raw: String, val lightSet: KeyboardTokens, val darkSet: KeyboardTokens) {
    PAPER(
        "paper",
        light(0xD1D4D9, 0xFFFFFF, 0xABB0BA, 0x000000, 0x555557, 0x1155CC, 0xFFFFFF, 0xFFFFFF),
        dark(0x2B2B2D, 0x6B6B6D, 0x464648, 0xFFFFFF, 0xB0B0B0, 0x8AB4F8, 0x062E6F, 0x717174)
    ),
    NIGHT(
        "night",
        light(0xC9CEE0, 0xF1F3FA, 0xA9B0CC, 0x14182B, 0x434A66, 0x1F4FB8, 0xFFFFFF, 0xF1F3FA),
        dark(0x0B1020, 0x28304C, 0x181E33, 0xE8ECF8, 0x9AA3C0, 0x8AB4F8, 0x0B1F4A, 0x323B5C)
    ),
    SNOW(
        "snow",
        light(0xDCE7EE, 0xFFFFFF, 0xB9CBD8, 0x0E1A24, 0x45596A, 0x1155CC, 0xFFFFFF, 0xFFFFFF),
        dark(0x1A2229, 0x3A4853, 0x27323B, 0xF2F7FA, 0xA9BAC6, 0x9CC2FA, 0x0B2550, 0x45545F)
    ),
    SAFFRON(
        "saffron",
        light(0xF0D49C, 0xFFF8EA, 0xDDB461, 0x2A1A05, 0x5E4313, 0x1150C0, 0xFFFFFF, 0xFFF8EA),
        dark(0x2A1C0A, 0x5A3E14, 0x3D2A0D, 0xFFF1D6, 0xD9B98A, 0x9CC2FA, 0x0B2550, 0x6A4A1A)
    ),
    MAROON(
        "maroon",
        light(0xE6CFCF, 0xFFF7F6, 0xC79797, 0x2B0D10, 0x62323A, 0x1155CC, 0xFFFFFF, 0xFFF7F6),
        dark(0x2A0E12, 0x5C1F27, 0x40141A, 0xFBEDEE, 0xD7A9AE, 0x9CC2FA, 0x0B2550, 0x6B2731)
    ),
    TURQUOISE(
        "turquoise",
        light(0xBFE3DF, 0xF4FBFA, 0x8CC9C2, 0x06231F, 0x2A5550, 0x1150C0, 0xFFFFFF, 0xF4FBFA),
        dark(0x0C2624, 0x1E4A46, 0x143532, 0xE6F7F5, 0x9CCFC8, 0x9CC2FA, 0x0B2550, 0x285A55)
    ),
    JUNIPER(
        "juniper",
        light(0xCFDCCB, 0xF7FAF5, 0xA6BDA0, 0x13200F, 0x3A5034, 0x1155CC, 0xFFFFFF, 0xF7FAF5),
        dark(0x141E13, 0x2F432C, 0x1F2D1D, 0xEEF5EC, 0xA9C2A3, 0x9CC2FA, 0x0B2550, 0x3A5236)
    );

    /** The set to draw with: dark when the keyboard follows a dark app or phone. */
    fun tokens(dark: Boolean): KeyboardTokens = if (dark) darkSet else lightSet

    companion object {
        val DEFAULT = PAPER

        /** An unknown or missing value (an older or newer app wrote it) falls back to Paper. */
        fun fromRaw(raw: String?): KeyboardColorTheme = entries.firstOrNull { it.raw == raw } ?: DEFAULT
    }
}

private const val OPAQUE = 0xFF000000L

/** Light set: the bar is the ground and a held letter key takes the function-key colour, as today. */
private fun light(ground: Long, key: Long, keyFn: Long, keyText: Long, keySub: Long, accent: Long, onAccent: Long, popup: Long) =
    tokens(ground, key, keyFn, keyText, keySub, accent, onAccent, popup, shadow = 0x4D000000L)

private fun dark(ground: Long, key: Long, keyFn: Long, keyText: Long, keySub: Long, accent: Long, onAccent: Long, popup: Long) =
    tokens(ground, key, keyFn, keyText, keySub, accent, onAccent, popup, shadow = 0x99000000L)

private fun tokens(
    ground: Long, key: Long, keyFn: Long, keyText: Long, keySub: Long,
    accent: Long, onAccent: Long, popup: Long, shadow: Long
) = KeyboardTokens(
    ground = OPAQUE or ground, bar = OPAQUE or ground, key = OPAQUE or key, keyFn = OPAQUE or keyFn,
    keyText = OPAQUE or keyText, keySub = OPAQUE or keySub, pressed = OPAQUE or keyFn,
    accent = OPAQUE or accent, onAccent = OPAQUE or onAccent, popup = OPAQUE or popup, shadow = shadow
)

/** The keyboard's look, chosen in the app (Settings › Keyboard › Theme) and read by the keyboard. */
class KeyboardLookSettings(private val store: KeyValueStore) {
    object Key {
        const val THEME = "keyboardTheme"
        const val PHOTO = "keyboardPhoto"
        const val PHOTO_DIM = "keyboardPhotoDim"
    }

    var theme: KeyboardColorTheme
        get() = KeyboardColorTheme.fromRaw(store.getString(Key.THEME))
        set(value) = store.putString(Key.THEME, value.raw)

    /** "Use my photo" is on (Premium; see [KeyboardPhoto.shows]). */
    var photo: Boolean
        get() = store.getBoolean(Key.PHOTO) ?: false
        set(value) = store.putBoolean(Key.PHOTO, value)

    /** Dimming over the photo, in percent ([KeyboardPhoto.MIN_DIM]–[KeyboardPhoto.MAX_DIM]). */
    var photoDim: Int
        get() = store.getString(Key.PHOTO_DIM)?.toIntOrNull()?.let(KeyboardPhoto::clampDim) ?: KeyboardPhoto.DEFAULT_DIM
        set(value) = store.putString(Key.PHOTO_DIM, KeyboardPhoto.clampDim(value).toString())
}

/** WCAG 2 contrast between two opaque colours (1 to 21). */
object ColorContrast {
    fun ratio(a: Long, b: Long): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return (maxOf(la, lb) + 0.05) / (minOf(la, lb) + 0.05)
    }

    fun luminance(argb: Long): Double {
        fun channel(shift: Int): Double {
            val c = ((argb shr shift) and 0xFF) / 255.0
            return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }
}
