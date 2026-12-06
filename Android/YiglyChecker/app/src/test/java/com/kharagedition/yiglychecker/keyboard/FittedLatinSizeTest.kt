package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.ime.fittedLatinSize
import org.junit.Assert.assertEquals
import org.junit.Test

/** Long English suggestions shrink to fit their cell, down to a readable minimum, before "transac…". */
class FittedLatinSizeTest {

    @Test
    fun aWordThatFitsKeepsTheFullSize() {
        assertEquals(16f, fittedLatinSize(widthAtMaxPx = 200f, availablePx = 300f, maxSp = 16f, minSp = 11f), 0.001f)
        assertEquals(16f, fittedLatinSize(widthAtMaxPx = 300f, availablePx = 300f, maxSp = 16f, minSp = 11f), 0.001f)
    }

    @Test
    fun aLongerWordShrinksInProportion() {
        // "understanding" a little too wide for a third of the bar.
        assertEquals(12f, fittedLatinSize(widthAtMaxPx = 400f, availablePx = 300f, maxSp = 16f, minSp = 11f), 0.001f)
    }

    @Test
    fun aVeryLongWordStopsAtTheMinimum() {
        // "internationalization": shrinking all the way would be unreadable, so it is ellipsized at 11 sp.
        assertEquals(11f, fittedLatinSize(widthAtMaxPx = 900f, availablePx = 300f, maxSp = 16f, minSp = 11f), 0.001f)
    }

    @Test
    fun noRoomOrNoTextLeavesTheSizeAlone() {
        assertEquals(16f, fittedLatinSize(widthAtMaxPx = 0f, availablePx = 300f, maxSp = 16f, minSp = 11f), 0.001f)
        assertEquals(16f, fittedLatinSize(widthAtMaxPx = 400f, availablePx = 0f, maxSp = 16f, minSp = 11f), 0.001f)
    }
}
