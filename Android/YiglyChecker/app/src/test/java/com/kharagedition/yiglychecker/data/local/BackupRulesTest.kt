package com.kharagedition.yiglychecker.data.local

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Tokens, the keyboard's learned words and cached documents must not leave the phone through
 * cloud backup or device-to-device transfer: backup is off and every rule set excludes everything.
 */
class BackupRulesTest {
    private val main = File("src/main")
    private val domains = setOf("root", "file", "database", "sharedpref", "external")

    private fun parse(path: String): Element {
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        return factory.newDocumentBuilder().parse(File(main, path)).documentElement
    }

    private fun Element.children(): List<Element> =
        (0 until childNodes.length).map { childNodes.item(it) }.filterIsInstance<Element>()

    private fun assertExcludesEverything(section: Element) {
        val rules = section.children()
        assertTrue("${section.tagName} has an <include>", rules.none { it.tagName == "include" })
        val excluded = rules.filter { it.tagName == "exclude" && it.getAttribute("path") == "." }
            .map { it.getAttribute("domain") }.toSet()
        assertEquals(section.tagName, domains, excluded)
    }

    @Test
    fun manifestTurnsBackupOff() {
        val app = parse("AndroidManifest.xml").getElementsByTagName("application").item(0) as Element
        assertEquals("false", app.getAttributeNS("http://schemas.android.com/apk/res/android", "allowBackup"))
    }

    @Test
    fun fullBackupContentExcludesEverything() {
        assertExcludesEverything(parse("res/xml/backup_rules.xml"))
    }

    @Test
    fun cloudBackupAndDeviceTransferExcludeEverything() {
        val sections = parse("res/xml/data_extraction_rules.xml").children().associateBy { it.tagName }
        assertExcludesEverything(sections.getValue("cloud-backup"))
        assertExcludesEverything(sections.getValue("device-transfer"))
    }
}
