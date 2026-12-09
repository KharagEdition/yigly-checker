package com.kharagedition.yiglychecker.keyboard.core

/**
 * The keyboard's heights in dp (the rules `KeyboardView.kt` draws with; iOS has the same portrait
 * rules in YiglyCore `KeyboardSizing`). Plain Kotlin so the rules are unit-tested.
 *
 * Portrait: a letter row is 50 × the "Keyboard height" scale (a slider, 0.8–1.3; landscape has its own), the
 * number row 82 % of that, 8 dp of padding, a 44 dp top bar. Every page keeps the letter page's
 * height, so 123 and the symbols don't change the keyboard's shape: a page with fewer rows gets
 * taller rows, and the English symbol pages, which always start with the digits, get shorter rows
 * when the letters have no number row. The emoji and clipboard pages and the ✨ panel keep at least
 * five rows, and the ✨ panel adds [ASSISTANT_EXTRA] so its results get room between its controls
 * and its buttons.
 *
 * Landscape ([landscapeScreenHeight] set): the phone is only ~400 dp tall, so 50 dp rows covered
 * most of the screen. Rows are [LANDSCAPE_ROW] × the scale, the bar is [LANDSCAPE_BAR_HEIGHT], the
 * ✨ panel gets no extra height, and the whole keyboard (bar + body, not the system navigation row under it) is at most
 * [LANDSCAPE_MAX_SHARE] of the screen: rows shrink to fit when the setting or a five-row page would
 * go past it.
 */
data class KeyboardSizing(
    val scale: Float = 1f,
    /** The number row setting is on. */
    val numberRow: Boolean = false,
    /** Rows of the page on screen, the number row included when it shows. */
    val pageRows: Int,
    /** The page on screen starts with a number row ([pageHasNumberRow]). */
    val pageHasNumberRow: Boolean = false,
    /** Rows of the current script's letter page, without the number row. */
    val letterPageRows: Int,
    val body: Body = Body.KEYS,
    /** The screen's height in dp when the phone is in landscape; null in portrait. */
    val landscapeScreenHeight: Float? = null
) {
    /** What replaces the keys, if anything. */
    enum class Body { KEYS, EMOJI, CLIPBOARD, ASSISTANT }

    val isLandscape: Boolean get() = landscapeScreenHeight != null

    val barHeight: Float get() = if (isLandscape) LANDSCAPE_BAR_HEIGHT else BAR_HEIGHT

    /** Vertical space around each key face, top and bottom (less in landscape, so faces stay big enough). */
    val keyVerticalInset: Float get() = if (isLandscape) 3f else 5f

    /**
     * Latin key labels follow the key face's height; landscape faces are short and wide, so their
     * labels are drawn a fifth larger than that rule gives.
     */
    val labelScale: Float get() = if (isLandscape) 1.2f else 1f

    private val baseRow: Float get() = (if (isLandscape) LANDSCAPE_ROW else BASE_ROW) * scale

    /** Body height with rows at [baseRow], before the landscape cap. */
    private val naturalBody: Float get() = bodyFor(baseRow)

    /** 1, or less in landscape when the keyboard would pass [LANDSCAPE_MAX_SHARE] of the screen. */
    val fit: Float
        get() {
            val screen = landscapeScreenHeight ?: return 1f
            val room = screen * LANDSCAPE_MAX_SHARE - barHeight - VERTICAL_PADDING
            val rows = naturalBody - VERTICAL_PADDING
            if (rows <= 0f || room <= 0f) return 1f
            return minOf(1f, room / rows)
        }

    val rowHeight: Float get() = baseRow * fit
    val numberRowHeight: Float get() = rowHeight * NUMBER_ROW_RATIO

    /** Height of the page's own rows plus padding. */
    val pageHeight: Float get() = pageFor(rowHeight)

    /** Height of the keys area (what the emoji/clipboard pages and the ✨ panel also get at least). */
    val keysHeight: Float get() = keysFor(rowHeight)

    /** Height under the top bar. */
    val bodyHeight: Float get() = bodyFor(rowHeight)

    /** The whole keyboard: top bar and body. */
    val totalHeight: Float get() = barHeight + bodyHeight

    /**
     * How much the page's rows are scaled to fill the keys area: above 1 for a page with fewer rows
     * than the letter page, below 1 for an English symbol page when the letters have no number row.
     */
    val stretch: Float
        get() {
            val page = pageHeight - VERTICAL_PADDING
            if (page <= 0f) return 1f
            return (keysHeight - VERTICAL_PADDING) / page
        }

    private fun pageFor(row: Float): Float {
        val letterRows = if (pageHasNumberRow) pageRows - 1 else pageRows
        return row * letterRows + (if (pageHasNumberRow) row * NUMBER_ROW_RATIO else 0f) + VERTICAL_PADDING
    }

    private fun keysFor(row: Float): Float {
        val letterPage = row * letterPageRows + (if (numberRow) row * NUMBER_ROW_RATIO else 0f) + VERTICAL_PADDING
        // A symbol page's own digit row (setting off) fits in the letter page's height; any other
        // page keeps at least that height.
        val keys = if (pageHasNumberRow && !numberRow) letterPage else maxOf(pageFor(row), letterPage)
        if (body == Body.KEYS) return keys
        return maxOf(keys, row * 5 + VERTICAL_PADDING)
    }

    private fun bodyFor(row: Float): Float =
        keysFor(row) + if (body == Body.ASSISTANT && !isLandscape) ASSISTANT_EXTRA else 0f

    companion object {
        const val BAR_HEIGHT = 44f
        const val BASE_ROW = 50f
        const val NUMBER_ROW_RATIO = 0.82f
        const val VERTICAL_PADDING = 8f
        /** Extra height while the ✨ panel shows, portrait only. */
        const val ASSISTANT_EXTRA = 120f

        const val LANDSCAPE_BAR_HEIGHT = 36f
        const val LANDSCAPE_ROW = 38f
        /** The most of a landscape screen the keyboard (bar + body) may cover. */
        const val LANDSCAPE_MAX_SHARE = 0.5f

        /**
         * The page starts with a number row (82 % high): letter pages when the setting is on, and
         * the English symbol pages (1/2, 2/2) always, since they start with the digits as the
         * letters do with the setting on. Tibetan's ༡༢༣ page has its own five rows of full height.
         */
        fun pageHasNumberRow(page: KeyboardPage, english: Boolean, numberRowSetting: Boolean): Boolean = when {
            page == KeyboardPage.LETTERS -> numberRowSetting
            else -> english
        }
    }
}
