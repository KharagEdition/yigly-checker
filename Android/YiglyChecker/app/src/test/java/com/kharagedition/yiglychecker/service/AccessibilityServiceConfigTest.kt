package com.kharagedition.yiglychecker.service

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Least privilege for the accessibility service: it asks Android only for what the floating pill
 * needs, never claims to be an accessibility tool (Play allows that only for apps made for people
 * with disabilities), and never taps, swipes or presses keys in another app. Payment apps judge an
 * accessibility service by what it can do; a capability added here by accident would be a reason
 * to block it.
 */
class AccessibilityServiceConfigTest {
    private val android = "http://schemas.android.com/apk/res/android"
    private val main = File("src/main")

    private val config: Element = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        .newDocumentBuilder().parse(File(main, "res/xml/accessibility_service_config.xml")).documentElement

    private fun attr(name: String) = config.getAttributeNS(android, name)
    private fun set(name: String) = attr(name).split('|').map { it.trim() }.filter { it.isNotEmpty() }.toSet()

    @Test
    fun asksOnlyForWindowContent() {
        assertEquals("true", attr("canRetrieveWindowContent"))
        for (capability in listOf(
            "canPerformGestures",
            "canRequestFilterKeyEvents",
            "canTakeScreenshot",
            "canRequestTouchExplorationMode",
            "canRequestEnhancedWebAccessibility",
            "canControlMagnification",
            "canRequestFingerprintGestures"
        )) assertFalse(capability, config.hasAttributeNS(android, capability))
    }

    @Test
    fun flagsAndEventsAreTheOnesTheServiceUses() {
        assertEquals(setOf("flagReportViewIds", "flagRetrieveInteractiveWindows"), set("accessibilityFlags"))
        assertEquals(
            setOf("typeViewFocused", "typeViewTextChanged", "typeWindowStateChanged", "typeWindowsChanged"),
            set("accessibilityEventTypes")
        )
    }

    @Test
    fun doesNotClaimToBeAnAccessibilityTool() {
        assertEquals("false", attr("isAccessibilityTool"))
    }

    @Test
    fun serviceCodeNeverActsInOtherAppsBeyondWritingTheField() {
        val sources = File(main, "java/com/kharagedition/yiglychecker/service").walkTopDown()
            .filter { it.isFile && it.extension == "kt" }.toList()
        assertTrue(sources.isNotEmpty())
        val forbidden = listOf("dispatchGesture", "performGlobalAction", "takeScreenshot", "ACTION_CLICK", "ACTION_LONG_CLICK", "ACTION_SCROLL", "ACTION_PASTE")
        for (file in sources) {
            val text = file.readText()
            for (word in forbidden) assertFalse("${file.name} uses $word", word in text)
        }
        // The two actions there are: set the field's text, and put the cursor back.
        val actions = sources.flatMap { Regex("AccessibilityNodeInfo\\.(ACTION_[A-Z_]+)").findAll(it.readText()).map { m -> m.groupValues[1] } }
            .filterNot { it.startsWith("ACTION_ARGUMENT_") }.toSet()
        assertEquals(setOf("ACTION_SET_TEXT", "ACTION_SET_SELECTION"), actions)
    }
}
