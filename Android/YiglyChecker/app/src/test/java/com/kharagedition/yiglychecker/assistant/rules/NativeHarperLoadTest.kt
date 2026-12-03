package com.kharagedition.yiglychecker.assistant.rules

import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Harper that cannot load (no library for this phone's ABI) answers null, and stops trying. */
class NativeHarperLoadTest {

    @Test
    fun `a library that does not load gives null, and is tried only a few times`() = runTest {
        var tries = 0
        val harper = NativeHarper(loadLibrary = { tries++; throw UnsatisfiedLinkError("no libyigly_harper for this ABI") })
        repeat(5) { assertNull(harper.lint(listOf("She go home.")) { WordLists(emptyList(), emptySet()) }) }
        assertEquals(NativeHarper.MAX_LOAD_FAILURES, tries)
    }
}
