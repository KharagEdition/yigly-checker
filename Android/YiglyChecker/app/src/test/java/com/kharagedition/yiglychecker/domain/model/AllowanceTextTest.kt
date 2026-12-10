package com.kharagedition.yiglychecker.domain.model

import org.junit.Assert.assertEquals
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import java.util.Locale
import javax.xml.parsers.DocumentBuilderFactory

/**
 * The new plans' meter text and bar: the app's own string resources (values/, values-bo/) filled the
 * way allowanceLeftText() fills them, and the bar's share of [WordAllowance.usedPercent].
 */
class AllowanceTextTest {

    private val res = listOf(File("src/main/res"), File("app/src/main/res")).first { it.isDirectory }

    private fun template(dir: String, name: String): String {
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(File(res, "$dir/strings_screens.xml")).documentElement
        val nodes = root.getElementsByTagName("string")
        for (i in 0 until nodes.length) {
            val el = nodes.item(i) as Element
            if (el.getAttribute("name") == name) return el.textContent
        }
        error("$name not in $dir/strings_screens.xml")
    }

    /** What allowanceLeftText() shows for [a] in [dir] with [locale]. */
    private fun text(a: WordAllowance, dir: String, locale: Locale): String =
        String.format(
            template(dir, if (a.shared) "s_allowance_left_or" else "s_allowance_left_and"),
            allowanceCount(a.englishWordsLeft, locale),
            allowanceCount(a.tibetanSyllablesLeft, locale)
        )

    private val separate = WordAllowance(shared = false, usedPercent = 40.0, englishWordsLeft = 3_800, tibetanSyllablesLeft = 600)

    @Test
    fun `english says and when each language has its own allowance`() {
        assertEquals("≈ 3,800 English words and 600 Tibetan syllables left", text(separate, "values", Locale.ENGLISH))
    }

    @Test
    fun `english says or when one allowance serves both`() {
        assertEquals(
            "≈ 3,800 English words or 600 Tibetan syllables left",
            text(separate.copy(shared = true), "values", Locale.ENGLISH)
        )
    }

    @Test
    fun `tibetan uses tibetan digits without grouping`() {
        assertEquals(
            "དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་དང་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།",
            text(separate, "values-bo", Locale("bo"))
        )
        assertEquals(
            "དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་མམ་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།",
            text(separate.copy(shared = true), "values-bo", Locale("bo"))
        )
    }

    @Test
    fun `bar is filled to usedPercent and stays between empty and full`() {
        assertEquals(0.4f, separate.usedFraction, 1e-6f)
        assertEquals(0f, separate.copy(usedPercent = 0.0).usedFraction, 0f)
        assertEquals(1f, separate.copy(usedPercent = 100.0).usedFraction, 0f)
        assertEquals(1f, separate.copy(usedPercent = 150.0).usedFraction, 0f)
        assertEquals(0f, separate.copy(usedPercent = -3.0).usedFraction, 0f)
    }
}
