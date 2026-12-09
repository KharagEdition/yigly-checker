package com.kharagedition.yiglychecker.presentation.screens.setup

import com.kharagedition.yiglychecker.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Settings › Guides (docs/design/KEYBOARD-FEATURE-PLAN.md, H2). */
class GuidesTest {

    private val g = Guide("x", R.string.g_intro, seconds = 75)

    @Test
    fun guidesWithoutARecordingAreHidden() {
        assertEquals(emptyList<Pair<Guide, String>>(), Guides.visible("en", listOf(g)))
        val recorded = g.copy(urlEn = "https://example.org/en")
        assertEquals(listOf(recorded to "https://example.org/en"), Guides.visible("en", listOf(g, recorded)))
    }

    @Test
    fun tibetanReadersGetTheTibetanRecordingThenTheEnglish() {
        val both = g.copy(urlEn = "https://example.org/en", urlBo = "https://example.org/bo")
        assertEquals("https://example.org/bo", Guides.linkFor(both, "bo"))
        assertEquals("https://example.org/en", Guides.linkFor(both, "en"))
        assertEquals("https://example.org/en", Guides.linkFor(both.copy(urlBo = ""), "bo"))
        assertEquals("https://example.org/bo", Guides.linkFor(both.copy(urlEn = ""), "hi"))
    }

    @Test
    fun onlyHttpsLinksOpen() {
        assertNull(Guides.linkFor(g.copy(urlEn = "http://example.org/v"), "en"))
        assertNull(Guides.linkFor(g.copy(urlEn = "javascript:alert(1)"), "en"))
        assertNull(Guides.linkFor(g.copy(urlEn = "https://"), "en"))
    }

    @Test
    fun theListIsThePlannedOneMainVideoFirst() {
        assertEquals(
            listOf("intro", "keyboard_setup", "fix_sentence", "change_tone", "translate", "wylie", "desktop"),
            Guides.all.map { it.id },
        )
        assertEquals("ids are unique", Guides.all.size, Guides.all.map { it.id }.toSet().size)
        assertTrue(Guides.all.all { it.seconds in 1..600 })
        // Every link that is filled in must be https (an http or typo link would be silently hidden).
        Guides.all.flatMap { listOf(it.urlEn, it.urlBo, it.imageUrl) }.filter { it.isNotEmpty() }
            .forEach { assertTrue("$it is not https", Guides.isHttps(it)) }
    }

    @Test
    fun lengthIsMinutesAndSeconds() {
        assertEquals("2:00", Guides.length(120))
        assertEquals("0:45", Guides.length(45))
        assertEquals("1:05", Guides.length(65))
    }
}
