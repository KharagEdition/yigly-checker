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

/** KBD-1 (floating assistant): a fix is written only into the text it was made on, and reports failure. */
class BubbleWriteTest {

    private val writes = mutableListOf<String>()
    private val cursors = mutableListOf<Int>()
    private var live: String? = "She dont"
    private var writeWorks = true
    private val field: AccessibilityNodeInfo = mockk(relaxed = true) {
        every { text } returns "She dont"
        every { textSelectionStart } returns 8
        every { textSelectionEnd } returns 8
    }

    private fun handler() = NodeTextHandler(
        copy = { it },
        setText = { _, t -> if (writeWorks) { writes += t; true } else false },
        liveText = { live },
        setCursor = { _, c -> cursors += c }
    ).also { it.updateFocusedNode(field) }

    @Before
    fun setUp() {
        mockkStatic(Log::class)
        every { Log.d(any(), any()) } returns 0
        every { Log.e(any(), any(), any()) } returns 0
    }

    @After
    fun tearDown() = unmockkStatic(Log::class)

    @Test
    fun writesWhenTheFieldStillHoldsTheText() {
        assertTrue(handler().replaceText("She don't", null, expected = "She dont", cursor = 9))
        assertEquals(listOf("She don't"), writes)
        assertEquals(listOf(9), cursors)
    }

    @Test
    fun typedMeanwhileWritesNothing() {
        live = "She dont like"
        assertFalse(handler().replaceText("She don't", null, expected = "She dont", cursor = 9))
        assertTrue(writes.isEmpty())
    }

    @Test
    fun refusedWriteIsReported() {
        writeWorks = false
        assertFalse(handler().replaceText("She don't", mockk(relaxed = true), expected = "She dont"))
    }
}
