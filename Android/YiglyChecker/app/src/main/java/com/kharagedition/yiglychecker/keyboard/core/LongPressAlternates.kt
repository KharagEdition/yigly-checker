package com.kharagedition.yiglychecker.keyboard.core

// Port of YiglyCore/Typing/LongPressAlternates.swift and AlternatesStrip.swift.

/**
 * Extra characters a key offers when it is held down.
 *
 * English follows the usual phone-keyboard set (accented Latin letters and punctuation variants).
 * Tibetan puts each Sanskrit letter or mark on the key it is related to, using only the Unicode
 * character names and decompositions. Aspirated Sanskrit letters are typed decomposed, because the
 * precomposed forms are composition exclusions. Wylie mode has no alternates.
 */
object LongPressAlternates {
    enum class Layout { ENGLISH, TIBETAN }

    /**
     * Alternates for the key that types [key], in display order (the base character itself is not
     * included). [uppercase] gives the capitals, for English with Shift on; an alternate without a
     * single-letter capital (ß) is dropped then.
     */
    fun alternates(key: String, layout: Layout, uppercase: Boolean = false): List<String> = when (layout) {
        Layout.TIBETAN -> tibetan[key] ?: emptyList()
        Layout.ENGLISH -> {
            val base = english[key.lowercase()] ?: emptyList()
            if (!uppercase) base
            else {
                val seen = HashSet<String>()
                base.mapNotNull { alternate ->
                    val upper = alternate.uppercase()
                    if (upper.codePointCount(0, upper.length) == 1 && seen.add(upper)) upper else null
                }
            }
        }
    }

    /** What to print on a key or cell for [text]: combining marks sit on a dotted circle (◌). */
    fun label(text: String): String {
        if (text.isEmpty()) return text
        return when (Character.getType(text.codePointAt(0))) {
            Character.NON_SPACING_MARK.toInt(), Character.COMBINING_SPACING_MARK.toInt(), Character.ENCLOSING_MARK.toInt() -> "◌$text"
            else -> text
        }
    }

    internal val english: Map<String, List<String>> = mapOf(
        "a" to listOf("à", "á", "â", "ä", "æ", "ã", "å", "ā"),
        "c" to listOf("ç", "ć", "č"),
        "e" to listOf("è", "é", "ê", "ë", "ē", "ė", "ę"),
        "i" to listOf("î", "ï", "í", "ī", "į", "ì"),
        "l" to listOf("ł"),
        "n" to listOf("ñ", "ń"),
        "o" to listOf("ô", "ö", "ò", "ó", "œ", "ø", "ō", "õ"),
        "s" to listOf("ß", "ś", "š"),
        "u" to listOf("û", "ü", "ù", "ú", "ū"),
        "y" to listOf("ÿ"),
        "z" to listOf("ž", "ź", "ż"),
        "0" to listOf("°"),
        "-" to listOf("–", "—", "•"),
        "/" to listOf("\\"),
        "$" to listOf("€", "£", "¥", "₹", "¢", "₩"),
        "&" to listOf("§"),
        "\"" to listOf("“", "”", "„", "«", "»"),
        "." to listOf("…"),
        "?" to listOf("¿"),
        "!" to listOf("¡"),
        "'" to listOf("’", "‘", "`"),
        "%" to listOf("‰")
    )

    internal val tibetan: Map<String, List<String>> = mapOf(
        // Retroflex and Sanskrit letters on their plain counterparts.
        "ཀ" to listOf("ཀྵ"),                                   // ཀ: ཀྵ KSSA
        "ག" to listOf("གྷ"),                                   // ག: གྷ GHA
        "ཏ" to listOf("ཊ"),                                         // ཏ: ཊ TTA
        "ཐ" to listOf("ཋ"),                                         // ཐ: ཋ TTHA
        "ད" to listOf("ཌ", "དྷ", "ཌྷ"),         // ད: ཌ DDA, དྷ DHA, ཌྷ DDHA
        "ན" to listOf("ཎ"),                                         // ན: ཎ NNA
        "བ" to listOf("བྷ"),                                   // བ: བྷ BHA
        "ཛ" to listOf("ཛྷ"),                                   // ཛ: ཛྷ DZHA
        "ཤ" to listOf("ཥ"),                                         // ཤ: ཥ SSA
        "ཧ" to listOf("ཿ"),                                         // ཧ: ཿ visarga
        "མ" to listOf("ཾ", "ྃ", "ྂ"),                     // མ: ཾ anusvara, ྃ sna ldan, ྂ nada
        "ར" to listOf("ཪ", "རྀ", "རཱྀ"),   // ར: ཪ fixed-form, vocalic r, rr
        "ལ" to listOf("ལྀ", "ལཱྀ"),             // ལ: vocalic l, ll
        "ཨ" to listOf("ༀ"),                                         // ཨ: ༀ om
        "འ" to listOf("ཱ"),                                         // འ: ཱ a-chung
        // Long and Sanskrit vowels on their short forms.
        "ི" to listOf("ཱི", "ྀ", "ཱྀ"),         // ི: ཱི, ྀ, ཱྀ
        "ུ" to listOf("ཱུ"),                                   // ུ: ཱུ
        "ེ" to listOf("ཻ"),                                         // ེ: ཻ
        "ོ" to listOf("ཽ"),                                         // ོ: ཽ
        // Punctuation: tsheg and shad variants, head marks.
        "་" to listOf("༌", "༔", "྄"),                     // ་: ༌ non-breaking, ༔ gter tsheg, ྄ halanta
        "།" to listOf("༎", "༑", "༏", "༐", "༈", "༄", "༅")
    )
}

/**
 * Geometry of the long-press strip: where its cells sit above the held key, and which cell the
 * finger is on. Plain numbers (pixels in the keyboard's coordinate space) so the view only draws it.
 */
class AlternatesStrip(
    count: Int,
    keyMinX: Double,
    keyWidth: Double,
    preferredCellWidth: Double,
    containerWidth: Double,
    margin: Double = 3.0
) {
    val count: Int = maxOf(count, 1)
    val cellWidth: Double
    /** Left edge of the first cell. */
    val originX: Double
    /** The cell selected before the finger moves: the one over the key. */
    val initialIndex: Int

    init {
        val usable = maxOf(containerWidth - 2 * margin, 1.0)
        val cell = minOf(preferredCellWidth, usable / this.count)
        val width = cell * this.count
        val keyMidX = keyMinX + keyWidth / 2
        val ideal = if (keyMidX < containerWidth / 2) keyMidX - cell / 2 else keyMidX + cell / 2 - width
        val origin = minOf(maxOf(ideal, margin), containerWidth - margin - width)
        cellWidth = cell
        originX = origin
        initialIndex = clampedIndex(keyMidX, origin, cell, this.count)
    }

    val width: Double get() = cellWidth * count

    fun cellMinX(index: Int): Double = originX + cellWidth * index

    /** The cell under [x]; past either end, the end cell. */
    fun index(atX: Double): Int = clampedIndex(atX, originX, cellWidth, count)

    /** The cell to insert on release, or null when the finger has slid more than [cancelDistance] below the key. */
    fun selection(atX: Double, belowKeyBottomBy: Double, cancelDistance: Double): Int? =
        if (belowKeyBottomBy > cancelDistance) null else index(atX)

    private companion object {
        fun clampedIndex(x: Double, origin: Double, cell: Double, count: Int): Int {
            if (cell <= 0) return 0
            val raw = Math.floor((x - origin) / cell).toInt()
            return minOf(maxOf(raw, 0), count - 1)
        }
    }
}
