package com.kharagedition.yiglychecker.presentation.screens.profile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import java.net.URI
import javax.xml.parsers.DocumentBuilderFactory

/** "Get Yigly on your computer" (docs/design/KEYBOARD-FEATURE-PLAN.md, H4). */
class ComputerCardTest {

    @Test
    fun listsWindowsOnlyUntilTheMacAppExists() {
        assertEquals(listOf(ComputerCard.Platform.WINDOWS), ComputerCard.platforms)
    }

    @Test
    fun linkOpensTheWebsiteDesktopSection() {
        val uri = URI(ComputerCard.link)
        assertEquals("https", uri.scheme)
        assertEquals("yiglychecker.kharagedition.com", uri.host)
        // Web/landing DesktopAppSection: <section id="desktop">.
        assertEquals("desktop", uri.fragment)
    }

    @Test
    fun shareTextIsTheIntroThenTheLink() {
        assertEquals("Hi\n${ComputerCard.link}", ComputerCard.shareText("Hi"))
    }

    @Test
    fun claimsOnlyAccountPlanAndDictionaryAreShared() {
        val res = listOf(File("src/main/res"), File("app/src/main/res")).first { it.isDirectory }
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder()
            .parse(File(res, "values/strings_computer.xml")).documentElement
        val nodes = root.getElementsByTagName("string")
        val en = (0 until nodes.length).associate {
            val el = nodes.item(it) as Element
            el.getAttribute("name") to el.textContent.trim()
        }
        val promise = en.getValue("cc_same_everywhere")
        assertTrue(promise.contains("account, plan and personal dictionary are the same everywhere"))
        en.forEach { (k, v) ->
            assertFalse("$k mentions sync", v.contains("sync", ignoreCase = true))
            assertFalse("$k mentions history", v.contains("history", ignoreCase = true))
            assertFalse("$k mentions Mac", v.contains("Mac"))
        }
    }
}
