package com.kharagedition.yiglychecker.service

import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.kharagedition.yiglychecker.service.managers.NodeTextHandler
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.unmockkStatic
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** AND-6: fixes are written only into the field the text was read from. */
class NodeTextHandlerTest {

    private val writes = mutableListOf<Pair<AccessibilityNodeInfo, String>>()
    private var cachedWriteWorks = true
    private lateinit var fieldA: AccessibilityNodeInfo

    private fun node(): AccessibilityNodeInfo = mockk(relaxed = true) {
        every { text } returns "hello"
        every { textSelectionStart } returns 5
        every { textSelectionEnd } returns 5
    }

    private fun root(focused: AccessibilityNodeInfo?): AccessibilityNodeInfo = mockk(relaxed = true) {
        every { findFocus(AccessibilityNodeInfo.FOCUS_INPUT) } returns focused
    }

    private fun handler(mayRead: (AccessibilityNodeInfo) -> Boolean = { true }) = NodeTextHandler(
        mayRead = mayRead,
        copy = { it },
        setText = { n, t -> if (n === fieldA && !cachedWriteWorks) false else { writes += n to t; true } }
    )

    @Before
    fun setUp() {
        mockkStatic(Log::class)
        every { Log.d(any(), any()) } returns 0
        every { Log.e(any(), any(), any()) } returns 0
        fieldA = node()
    }

    @After
    fun tearDown() = unmockkStatic(Log::class)

    @Test
    fun writesIntoTheFieldItWasReadFrom() {
        val h = handler()
        h.updateFocusedNode(fieldA)
        assertTrue(h.replaceText("fixed", root(node())))
        assertEquals(listOf(fieldA to "fixed"), writes)
    }

    @Test
    fun neverFallsBackToAnotherFocusedField() {
        val h = handler()
        h.updateFocusedNode(fieldA)
        cachedWriteWorks = false
        val fieldB = node()

        assertFalse(h.replaceText("fixed", root(fieldB)))
        assertTrue(writes.isEmpty())
    }

    @Test
    fun fallsBackToAFreshNodeOfTheSameField() {
        val h = handler()
        h.updateFocusedNode(fieldA)
        cachedWriteWorks = false
        val sameFieldFresh: AccessibilityNodeInfo = node()
        // Stand-in for AccessibilityNodeInfo.equals: same window and view id.
        every { sameFieldFresh == fieldA } returns true

        assertTrue(h.replaceText("fixed", root(sameFieldFresh)))
        assertEquals(listOf(sameFieldFresh to "fixed"), writes)
    }

    @Test
    fun writeBackTargetsTheFieldTextWasReadFrom() {
        // Field A had a focus event; focus is now in B with no event (restored focus, a WebView).
        val h = handler()
        h.updateFocusedNode(fieldA)
        val fieldB = node()

        assertEquals("hello", h.getText(root(fieldB)))
        assertTrue(h.takeFieldChange())
        assertFalse(h.takeFieldChange())
        assertTrue(h.replaceText("fixed", root(fieldB)))
        assertEquals(listOf(fieldB to "fixed"), writes)
    }

    @Test
    fun keyboardReopenedInTheSameFieldStillWritesBack() {
        // Keyboard hidden (cleanup), then shown again in the same field: no new focus event.
        val h = handler()
        h.updateFocusedNode(fieldA)
        h.cleanup()

        h.getText(root(fieldA))
        assertTrue(h.replaceText("fixed", root(fieldA)))
        assertEquals(listOf(fieldA to "fixed"), writes)
    }

    @Test
    fun emptyFocusedFieldIsNotReadAsTheOldFieldsText() {
        val h = handler()
        h.updateFocusedNode(fieldA)
        val emptyB: AccessibilityNodeInfo = mockk(relaxed = true) { every { text } returns null }

        assertEquals("", h.getText(root(emptyB)))
    }

    @Test
    fun textChangeInAnotherFieldMovesTheTarget() {
        val h = handler()
        h.updateFocusedNode(fieldA)
        val fieldB = node()
        assertFalse(h.follow(fieldA))
        assertTrue(h.follow(fieldB))
        assertTrue(h.replaceText("fixed", null))
        assertEquals(listOf(fieldB to "fixed"), writes)
    }

    @Test
    fun writesNothingWithoutARememberedField() {
        val h = handler()
        assertFalse(h.replaceText("fixed", root(node())))
        assertTrue(writes.isEmpty())
    }

    @Test
    fun refusesAFieldThePolicyNowBlocks() {
        var allowed = true
        val h = handler(mayRead = { allowed })
        h.updateFocusedNode(fieldA)
        allowed = false // switched to "show password", or the app was blocked meanwhile
        assertFalse(h.replaceText("fixed", root(fieldA)))
        assertTrue(writes.isEmpty())
    }

    @Test
    fun reportsWhenFocusMovesToADifferentField() {
        val h = handler()
        assertTrue(h.updateFocusedNode(fieldA))
        assertFalse(h.updateFocusedNode(fieldA))
        assertTrue(h.updateFocusedNode(node()))
    }
}
