package com.kharagedition.yiglychecker.keyboard.core

// Port of YiglyCore/Typing/LongPressAlternates.swift and AlternatesStrip.swift.

/**
 * Extra characters a key offers when it is held down.
 *
 * English follows the usual phone-keyboard set (accented Latin letters and punctuation variants).
 * Tibetan follows the Monlam keyboard's lists. Aspirated Sanskrit letters are typed decomposed, because the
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

    /**
     * The lists of the Monlam keyboard, then the few characters its pages leave out, each on the
     * key it is related to. Digits offer their Latin digit.
     */
    internal val tibetan: Map<String, List<String>> = mapOf(
        "ར" to listOf("\u0FBC", "\u0F6C"),                             // fixed-form subjoined ra, RRA
        "ད" to listOf("\u0F51\u0FB7"),                                 // DHA
        "ག" to listOf("\u0F42\u0FB7"),                                 // GHA
        "ཀ" to listOf("\u0F40\u0FB5", "\u0F6B"),                       // KSSA, KKA
        "ཛ" to listOf("\u0F5B\u0FB7"),                                 // DZHA
        "བ" to listOf("\u0F56\u0FB7"),                                 // BHA
        "ཌ" to listOf("\u0F4C\u0FB7"),                                 // DDHA
        "་" to listOf("\u0F0C", "\u0FD2"),                             // non-breaking tsheg, nyis tsheg
        "\u0F7E" to listOf("\u0F83", "\u0F82", "\u0F86", "\u0F87", "\u0F88", "\u0F89", "\u0F8A", "\u0F85", "\u0F8B"),
        "།" to listOf("༎", "༏", "༐", "༑", "༒", "༓", "༔"),
        "༄" to listOf("༅", "༆", "\u0FD3", "\u0FD4", "༇", "\u0FD1", "༈", "༁", "༂", "༃"),
        "༼" to listOf("(", "༺"),
        "༽" to listOf(")", "༻"),
        "༕" to listOf("༖", "༗", "\u0F18", "\u0F19", "\u0F3E", "\u0F3F"),
        "࿂" to listOf("\u0FC0", "\u0FC1", "\u0FC3", "\u0FC4", "\u0FC5", "\u0FC6", "\u0FC7", "\u0FC8"),
        "༜" to listOf("༛", "༚", "༟", "\u0FCE", "༝", "༞", "\u0FCF"),
        "༴" to listOf("\u0F35", "\u0F37", "\u0FBE", "༶", "༸"),
        "”" to listOf("\"", "“", "„", "«", "»"),
        "-" to listOf("–", "—", "•"),
        "/" to listOf("\\"),
        "$" to listOf("€", "£", "¥", "₩", "₽", "¢", "₹"),
        "༡" to listOf("1"), "༢" to listOf("2"), "༣" to listOf("3"), "༤" to listOf("4"), "༥" to listOf("5"),
        "༦" to listOf("6"), "༧" to listOf("7"), "༨" to listOf("8"), "༩" to listOf("9"), "༠" to listOf("0"),
        // Not on Monlam's pages.
        "ཨ" to listOf("ༀ"),                                          // om
        "འ" to listOf("\u0F71"),                                     // a-chung sign
        "ལ" to listOf("\u0F63\u0F80", "\u0F63\u0F71\u0F80"),          // vocalic l, ll
        "\u0F72" to listOf("\u0F71\u0F72", "\u0F71\u0F80"),           // ii, long reversed i
        "\u0F74" to listOf("\u0F71\u0F74"),                          // uu
        "\u0F84" to listOf("\u0F39"),                                // tsa -phru
        "\u0FB1" to listOf("\u0FBB"),                                // fixed-form subjoined ya
        "\u0FB2" to listOf("\u0F6A", "\u0F62\u0F80", "\u0F62\u0F71\u0F80") // fixed-form ra, vocalic r, rr
    )

    /**
     * Tibetan strips show the key's own character too, under the finger when the strip opens, as
     * Monlam's do: holding a key and letting go types that key. English strips only show the others.
     */
    fun showsBase(layout: Layout): Boolean = layout == Layout.TIBETAN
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

/**
 * One hold on a key with a strip: which cell is chosen as the finger moves. Until the finger has
 * moved [slop] from [startX], where it went down, the key's own cell stays chosen: a key wider than a
 * cell (the ་ bar) is often held off its centre, and a trembling finger must not pick the neighbour.
 * From then on it is the cell under the finger, also when the finger comes back.
 */
class AlternatesHold(private val strip: AlternatesStrip, private val startX: Double, private val slop: Double = 9.0) {
    private var moved = false

    fun selection(atX: Double, belowKeyBottomBy: Double, cancelDistance: Double): Int? {
        if (Math.abs(atX - startX) >= slop) moved = true
        val under = strip.selection(atX, belowKeyBottomBy, cancelDistance) ?: return null
        return if (moved) under else strip.initialIndex
    }
}
