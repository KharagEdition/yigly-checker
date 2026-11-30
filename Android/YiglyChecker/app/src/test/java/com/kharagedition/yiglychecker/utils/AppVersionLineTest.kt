package com.kharagedition.yiglychecker.utils

import com.kharagedition.yiglychecker.BuildConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppVersionLineTest {

    @Test
    fun `version shows name and build number like iOS`() {
        assertEquals("1.60 (60)", AppVersionLine.version("1.60", 60))
        assertEquals("1.60-dev (60)", AppVersionLine.version("1.60-dev", 60))
    }

    @Test
    fun `date accepts only YYYY-MM-DD`() {
        assertEquals("2026-11-30", AppVersionLine.date("2026-11-30"))
        assertEquals("2026-11-30", AppVersionLine.date(" 2026-11-30\n"))
        assertNull(AppVersionLine.date(null))
        assertNull(AppVersionLine.date(""))
        assertNull(AppVersionLine.date("30/11/2026"))
        assertNull(AppVersionLine.date("2026-11-30T10:00"))
    }

    @Test
    fun `the build stamps a commit date, not a placeholder`() {
        // Set by app/build.gradle.kts from `git log -1` (or -PbuildDate); never the device clock.
        assertTrue(BuildConfig.BUILD_DATE, AppVersionLine.date(BuildConfig.BUILD_DATE) != null)
    }
}
