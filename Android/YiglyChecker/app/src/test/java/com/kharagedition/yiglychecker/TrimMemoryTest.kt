package com.kharagedition.yiglychecker

import android.content.ComponentCallbacks2
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** When the app frees the on-device rules' QuickJS context ([YiglyCheckerApplication.onTrimMemory]). */
@Suppress("DEPRECATION")
class TrimMemoryTest {

    @Test
    fun `the rules context is freed in the background and when memory runs low or critical`() {
        assertTrue(shouldFreeRules(ComponentCallbacks2.TRIM_MEMORY_BACKGROUND))
        assertTrue(shouldFreeRules(ComponentCallbacks2.TRIM_MEMORY_MODERATE))
        assertTrue(shouldFreeRules(ComponentCallbacks2.TRIM_MEMORY_COMPLETE))
        assertTrue(shouldFreeRules(ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW))
        assertTrue(shouldFreeRules(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL))
    }

    @Test
    fun `the rules context stays while memory is only moderate or the UI is hidden`() {
        // UI_HIDDEN: the keyboard and the pill may still be in use, so it is kept.
        assertFalse(shouldFreeRules(ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE))
        assertFalse(shouldFreeRules(ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN))
    }
}
