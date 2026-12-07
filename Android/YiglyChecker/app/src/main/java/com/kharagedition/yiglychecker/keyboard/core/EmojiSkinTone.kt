package com.kharagedition.yiglychecker.keyboard.core

/**
 * The five Fitzpatrick skin tones (U+1F3FB–U+1F3FF) and the plain yellow default, for hand and
 * person emoji. The keyboard remembers one choice ([KeyboardSettings.emojiSkinTone]) and draws and
 * types every emoji that takes a tone with it; long-press such an emoji to choose another.
 */
enum class EmojiSkinTone(val raw: String, val modifier: String) {
    DEFAULT("default", ""),
    LIGHT("light", "🏻"),
    MEDIUM_LIGHT("mediumLight", "🏼"),
    MEDIUM("medium", "🏽"),
    MEDIUM_DARK("mediumDark", "🏾"),
    DARK("dark", "🏿");

    companion object {
        fun fromRaw(raw: String?): EmojiSkinTone = entries.firstOrNull { it.raw == raw } ?: DEFAULT

        /** Unicode `Emoji_Modifier_Base` (emoji-data.txt, Emoji 15): the emoji a tone may follow. */
        private val BASES: List<IntRange> = listOf(
            0x261D..0x261D, 0x26F9..0x26F9, 0x270A..0x270D, 0x1F385..0x1F385, 0x1F3C2..0x1F3C4,
            0x1F3C7..0x1F3C7, 0x1F3CA..0x1F3CC, 0x1F442..0x1F443, 0x1F446..0x1F450, 0x1F466..0x1F478,
            0x1F47C..0x1F47C, 0x1F481..0x1F483, 0x1F485..0x1F487, 0x1F48F..0x1F48F, 0x1F491..0x1F491,
            0x1F4AA..0x1F4AA, 0x1F574..0x1F575, 0x1F57A..0x1F57A, 0x1F590..0x1F590, 0x1F595..0x1F596,
            0x1F645..0x1F647, 0x1F64B..0x1F64F, 0x1F6A3..0x1F6A3, 0x1F6B4..0x1F6B6, 0x1F6C0..0x1F6C0,
            0x1F6CC..0x1F6CC, 0x1F90C..0x1F90C, 0x1F90F..0x1F90F, 0x1F918..0x1F91F, 0x1F926..0x1F926,
            0x1F930..0x1F939, 0x1F93C..0x1F93E, 0x1F977..0x1F977, 0x1F9B5..0x1F9B6, 0x1F9B8..0x1F9B9,
            0x1F9BB..0x1F9BB, 0x1F9CD..0x1F9CF, 0x1F9D1..0x1F9DD, 0x1FAC3..0x1FAC5, 0x1FAF0..0x1FAF8
        )
        private const val VARIATION_SELECTOR = 0xFE0F
        private val MODIFIERS = 0x1F3FB..0x1F3FF

        /** The emoji without any tone (and without the emoji presentation selector). */
        fun base(emoji: String): String {
            val kept = emoji.codePoints().filter { it != VARIATION_SELECTOR && it !in MODIFIERS }.toArray()
            return String(kept, 0, kept.size)
        }

        /** The same emoji, whatever its tone. */
        fun sameEmoji(a: String, b: String): Boolean = base(a) == base(b)

        /** True for a single hand or person emoji that a tone may follow. */
        fun takesTone(emoji: String): Boolean {
            val points = base(emoji).codePoints().toArray()
            return points.size == 1 && BASES.any { points[0] in it }
        }

        /** [emoji] in [tone]; emoji that take no tone come back unchanged. */
        fun apply(emoji: String, tone: EmojiSkinTone): String {
            if (!takesTone(emoji)) return emoji
            return base(emoji) + tone.modifier
        }
    }
}
