package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import com.kharagedition.yiglychecker.keyboard.layout.EnglishLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The English symbol pages (1/2 and 2/2) have the letter page's grid, so tapping 123 does not
 * change the keyboard's shape: the digits on top, rows of 10, 10 and 7 keys, the bottom row.
 */
class SymbolPagesTest {
    private val symbolPages = listOf(KeyboardPage.NUMBERS, KeyboardPage.SYMBOLS)

    private fun texts(globe: Boolean) = symbolPages
        .flatMap { EnglishLayout.rows(it, globe, "return").flatten() }
        .mapNotNull { (it.action as? KeyAction.Text)?.text }
        .toSet()

    @Test
    fun symbolPagesHaveTheLetterGridWithTheDigitsOnTop() {
        for (globe in listOf(true, false)) {
            val letters = EnglishLayout.rows(KeyboardPage.LETTERS, globe, "return")
            for (page in symbolPages) {
                val rows = EnglishLayout.rows(page, globe, "return")
                assertEquals(letters.size + 1, rows.size)
                assertEquals("1234567890".map { it.toString() }, rows[0].map { it.label })
                assertEquals(listOf(10, 10, 9), rows.subList(1, 4).map { it.size })
                // Ten keys as wide as q…p, row 4 has ⇧ z…m ⌫'s widths, the bottom row the letters' width.
                for (row in rows.subList(0, 3)) assertTrue(row.all { it.width == 1.0 })
                assertEquals(letters[2].map { it.width }, rows[3].map { it.width })
                assertEquals(letters.last().sumOf { it.width }, rows.last().sumOf { it.width }, 0.001)
                assertEquals(letters.last().size + if (globe) 1 else 0, rows.last().size)
                assertEquals("ABC", rows.last().first().label)
                assertEquals(KeyAction.Backspace, rows[3].last().action)
            }
        }
    }

    @Test
    fun pageKeysSayWhichPageIsShowingAndFlipBetweenThem() {
        val one = EnglishLayout.rows(KeyboardPage.NUMBERS, true, "return")[3].first()
        val two = EnglishLayout.rows(KeyboardPage.SYMBOLS, true, "return")[3].first()
        assertEquals("1/2", one.label)
        assertEquals(KeyAction.Page(KeyboardPage.SYMBOLS), one.action)
        assertEquals("2/2", two.label)
        assertEquals(KeyAction.Page(KeyboardPage.NUMBERS), two.action)
    }

    @Test
    fun everySymbolTheOldPagesHadIsStillThere() {
        val old = "- / : ; ( ) $ & @ \" . , ? ! ' [ ] { } # % ^ * + = _ \\ | ~ < > € £ ¥ •".split(" ")
        for (globe in listOf(true, false)) {
            val now = texts(globe)
            for (s in old) assertTrue("$s missing (globe $globe)", s in now)
        }
    }

    @Test
    fun theRequestedRowsAreInOrder() {
        fun row(page: KeyboardPage, i: Int) = EnglishLayout.rows(page, true, "return")[i]
            .filter { it.action is KeyAction.Text }.joinToString(" ") { it.label }
        assertEquals("+ × ÷ = / _ < > [ ]", row(KeyboardPage.NUMBERS, 1))
        assertEquals("! @ # $ % ^ & * ( )", row(KeyboardPage.NUMBERS, 2))
        assertEquals("- ' \" : ; , ?", row(KeyboardPage.NUMBERS, 3))
        assertEquals("` ~ \\ | { } € £ ¥ ₹", row(KeyboardPage.SYMBOLS, 1))
        assertEquals("° • ○ ● □ ■ ♤ ♡ ◇ ♧", row(KeyboardPage.SYMBOLS, 2))
        assertEquals("☆ ▪ ¤ « » ¡ ¿", row(KeyboardPage.SYMBOLS, 3))
    }
}
